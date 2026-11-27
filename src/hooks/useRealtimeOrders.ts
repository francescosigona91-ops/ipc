import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  collection,
  deleteField,
  doc,
  getDoc,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  type Timestamp,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import type {
  ActiveUser,
  AdminMessageEntry,
  CatalogDraftEvent,
  DepartmentListKey,
  DepartmentStockItem,
  GastronomiaPickLog,
  LabProductionItem,
  ManagementLockTab,
  ManagementTabLock,
  MemberManagementDecision,
  MemberPermissionsPatch,
  MemberStatus,
  OrderEvent,
  OrderItem,
  OrderListLock,
  PaneState,
  RoomMemberPublic,
  RoomState,
  SoldLogEntry,
  SpecialPrivilege,
  Supplier,
  UserRole,
} from '../types/orders';
import {
  ALL_DEPARTMENT_LISTS,
  ALL_SPECIAL_PRIVILEGES,
  applyOrderEvent,
  buildManagementTabLock,
  canBypassManagementLock,
  canRolePerformOrderEvent,
  createDefaultPaneState,
  createDefaultRoomState,
  DEFAULT_ADMIN_EMAIL,
  DEFAULT_INTERMEDIATE_PRIVILEGES,
  ensureClosingCatalogHasBaguette,
  formatForeignManagementLockError,
  getDateKey,
  getEffectiveMemberAllowedLists,
  getEffectiveMemberPrivileges,
  getForeignManagementLock,
  getManagementTabForOrderEvent,
  getManagementTabsForDraftEvents,
  getRoleLabel,
  hasSpecialPrivilege,
  inferDefaultAllowedListsFromLegacyRole,
  isAuthorizedAdminEmail,
  isOwnManagementLock,
  MANAGEMENT_LOCK_CLOCK_SKEW_BUFFER_MS,
  MANAGEMENT_LOCK_TABS,
  MANAGEMENT_LOCK_TTL_MS,
  normalizeAccessLevel,
  normalizeDepartmentLists,
  normalizeEmail,
  normalizeRoomCode,
  normalizeSpecialPrivileges,
  pruneExpiredAdminMessages,
  pruneExpiredDepartmentStock,
  pruneExpiredGastronomiaLogs,
  pruneExpiredLabProduction,
  pruneExpiredManagementLocks,
  pruneExpiredSoldLogs,
  splitCatalogDraftByFirestoreDomain,
  syncPaneStateForToday,
} from '../utils/orderLogic';
import {
  extractAuthOrFirestoreCode,
  formatAuthErrorMessage,
  formatFirestoreWriteErrorMessage,
  isQuotaExceededError,
} from '../utils/authErrors';
import {
  hasValidRoomShapeForFirestore,
  sanitizeFirestorePayload,
} from '../utils/firestoreSanitize';
import {
  safeGetLocalStorage,
  safeGetSessionStorage,
  safeSetLocalStorage,
  safeSetSessionStorage,
} from '../utils/safeStorage';

const ROOM_STORAGE_KEY = 'listaordini_room_code_v4';
const DEPT_STORAGE_KEY = 'listaordini_dept_v5';
const CLIENT_SESSION_KEY = 'listaordini_client_id_v1';
const CACHE_PREFIX = 'listaordini_cache_v5_';
const PRESENCE_STALE_MS = 25 * 60 * 1000;
const PRESENCE_HEARTBEAT_MS = 10 * 60 * 1000;
const PRESENCE_VISIBILITY_COOLDOWN_MS = 5 * 60 * 1000;
const WRITE_DEBOUNCE_MS = 1200;

interface MemberSummaryEntry {
  uid: string;
  name: string;
  role: UserRole;
  status: MemberStatus;
  allowedLists: DepartmentListKey[];
  canAccessOrders: boolean;
  customPrivileges?: SpecialPrivilege[];
  updatedAtMs: number;
}

interface FirestorePresenceEntry {
  clientId: string;
  uid: string;
  name: string;
  role: UserRole;
  department?: DepartmentListKey;
  updatedAtMs: number;
}

function createClientId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `cli-${crypto.randomUUID()}`;
    }
  } catch {
    // Fallback if crypto.randomUUID throws in non-secure context
  }
  return `cli-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function getOrCreateClientId(): string {
  if (typeof window === 'undefined') return 'cli-ssr';
  const existing = safeGetSessionStorage(CLIENT_SESSION_KEY);
  if (existing && existing.trim()) return existing;
  const fresh = createClientId();
  safeSetSessionStorage(CLIENT_SESSION_KEY, fresh);
  return fresh;
}

function getInitialRoomCode(): string {
  if (typeof window === 'undefined') return 'GENERALE';
  try {
    const params = new URLSearchParams(window.location.search);
    const urlRoom = params.get('room');
    if (urlRoom && urlRoom.trim().length >= 2) {
      const normalized = normalizeRoomCode(urlRoom);
      safeSetLocalStorage(ROOM_STORAGE_KEY, normalized);
      return normalized;
    }
  } catch {
    // Ignore URL parsing issues
  }
  const saved = safeGetLocalStorage(ROOM_STORAGE_KEY);
  return saved ? normalizeRoomCode(saved) : 'GENERALE';
}

function getInitialDepartment(): DepartmentListKey {
  const saved = safeGetLocalStorage(DEPT_STORAGE_KEY);
  if (saved === 'negozio' || saved === 'laboratorio' || saved === 'cucina') {
    return saved;
  }
  return 'negozio';
}

function toIsoString(val: unknown): string {
  if (typeof val === 'string' && val) return val;
  if (val && typeof val === 'object' && 'toDate' in val) {
    try {
      return (val as Timestamp).toDate().toISOString();
    } catch {
      return new Date().toISOString();
    }
  }
  return new Date().toISOString();
}

function deriveSafeName(rawName: string | null | undefined, email: string): string {
  const clean = (rawName || '')
    .replace(/[\u0000-\u001F\u007F<>`]/g, '')
    .trim()
    .slice(0, 40);
  if (clean) return clean;
  const local = (email.split('@')[0] || 'Utente').replace(/[._-]+/g, ' ').trim();
  if (!local) return 'Utente';
  return (local.charAt(0).toUpperCase() + local.slice(1)).slice(0, 32);
}

function normalizeStatusValue(raw: unknown): MemberStatus {
  if (raw === 'pending' || raw === 'approved' || raw === 'rejected' || raw === 'expelled') {
    return raw;
  }
  return 'pending';
}

function migrateSupplier(raw: unknown): Supplier | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as Record<string, unknown>;
  if (typeof s.id !== 'string' || typeof s.name !== 'string') return null;

  const rawByDept =
    s.productsByDepartment && typeof s.productsByDepartment === 'object'
      ? (s.productsByDepartment as Partial<Record<DepartmentListKey, unknown[]>>)
      : null;

  const legacyProducts = Array.isArray(s.products) ? (s.products as Supplier['products']) || [] : [];

  return {
    id: s.id,
    name: s.name,
    days: Array.isArray(s.days) ? (s.days as Supplier['days']) : [],
    productsByDepartment: {
      negozio: Array.isArray(rawByDept?.negozio)
        ? (rawByDept.negozio as Supplier['productsByDepartment']['negozio'])
        : [...legacyProducts],
      laboratorio: Array.isArray(rawByDept?.laboratorio)
        ? (rawByDept.laboratorio as Supplier['productsByDepartment']['laboratorio'])
        : [],
      cucina: Array.isArray(rawByDept?.cucina)
        ? (rawByDept.cucina as Supplier['productsByDepartment']['cucina'])
        : [],
    },
  };
}

function normalizeOrderRecord(raw: unknown): Record<string, OrderItem[]> {
  if (!raw || typeof raw !== 'object') return {};
  const result: Record<string, OrderItem[]> = {};
  for (const [supId, list] of Object.entries(raw as Record<string, unknown>)) {
    if (!Array.isArray(list)) continue;
    result[supId] = list.map((item) => {
      const entry = item as Omit<Partial<OrderItem>, 'quantity'> & {
        quantity?: unknown;
        requestedBy?: unknown;
        quantityText?: unknown;
      };
      const isOk =
        entry.quantityText === 'ok' ||
        (typeof entry.quantity === 'string' && entry.quantity.trim().toLowerCase() === 'ok');
      const qty = isOk ? 1 : typeof entry.quantity === 'number' ? entry.quantity : 0;
      const cleanReqName =
        typeof entry.requestedByName === 'string' && entry.requestedByName.trim()
          ? entry.requestedByName.trim()
          : '';
      return {
        id: String(entry.id || `ord-${entry.productId || ''}`),
        productId: String(entry.productId || ''),
        name: String(entry.name || ''),
        quantity: qty,
        ...(isOk ? { quantityText: 'ok' as const } : {}),
        unit: String(entry.unit || 'pz'),
        ordered: Boolean(entry.ordered),
        requestedBy: normalizeAccessLevel(entry.requestedBy),
        ...(cleanReqName ? { requestedByName: cleanReqName } : {}),
        updatedAt: typeof entry.updatedAt === 'string' ? entry.updatedAt : new Date().toISOString(),
      };
    });
  }
  return result;
}

function isValidRoomDoc(data: unknown): data is Record<string, unknown> {
  if (!data || typeof data !== 'object') return false;
  const r = data as Record<string, unknown>;
  const hasOrders =
    Boolean(r.ordersByDepartment && typeof r.ordersByDepartment === 'object') ||
    Boolean(r.ordersBySupplier && typeof r.ordersBySupplier === 'object');
  return (
    typeof r.roomCode === 'string' &&
    Array.isArray(r.suppliers) &&
    hasOrders &&
    Boolean(r.extraSuppliersByDay && typeof r.extraSuppliersByDay === 'object') &&
    Boolean(r.permissionsByRole && typeof r.permissionsByRole === 'object') &&
    Array.isArray(r.accessRequests) &&
    Array.isArray(r.closingCatalog) &&
    Boolean(r.closingCounts && typeof r.closingCounts === 'object')
  );
}

function normalizePaneState(rawPane: unknown): PaneState {
  const defaults = createDefaultPaneState();
  if (!rawPane || typeof rawPane !== 'object') {
    return defaults;
  }
  const p = rawPane as Partial<PaneState>;
  const merged: PaneState = {
    baguetteCongelate: typeof p.baguetteCongelate === 'number' && Number.isFinite(p.baguetteCongelate)
      ? Math.max(0, Math.round(p.baguetteCongelate * 100) / 100)
      : defaults.baguetteCongelate,
    panePappaPomodoro: typeof p.panePappaPomodoro === 'number' && Number.isFinite(p.panePappaPomodoro)
      ? Math.max(0, Math.round(p.panePappaPomodoro * 100) / 100)
      : defaults.panePappaPomodoro,
    altroPaneName: typeof p.altroPaneName === 'string' ? p.altroPaneName.slice(0, 80) : '',
    altroPaneQty: typeof p.altroPaneQty === 'number' && Number.isFinite(p.altroPaneQty)
      ? Math.max(0, Math.round(p.altroPaneQty * 100) / 100)
      : 0,
    altroPaneItems: Array.isArray(p.altroPaneItems) ? p.altroPaneItems.slice(0, 40) : [],
    baguetteCotteNegozioOggi: typeof p.baguetteCotteNegozioOggi === 'number' && Number.isFinite(p.baguetteCotteNegozioOggi)
      ? Math.max(0, p.baguetteCotteNegozioOggi)
      : 0,
    baguetteLabAggiunteOggi: typeof p.baguetteLabAggiunteOggi === 'number' && Number.isFinite(p.baguetteLabAggiunteOggi)
      ? Math.max(0, p.baguetteLabAggiunteOggi)
      : 0,
    baguetteChiusuraAggiunteOggi: typeof p.baguetteChiusuraAggiunteOggi === 'number' && Number.isFinite(p.baguetteChiusuraAggiunteOggi)
      ? Math.max(0, p.baguetteChiusuraAggiunteOggi)
      : 0,
    dateKey: typeof p.dateKey === 'string' && p.dateKey ? p.dateKey : defaults.dateKey,
    updatedAt: typeof p.updatedAt === 'string' && p.updatedAt ? p.updatedAt : defaults.updatedAt,
    ...(typeof p.updatedByName === 'string' && p.updatedByName ? { updatedByName: p.updatedByName } : {}),
  };
  return syncPaneStateForToday(merged, getDateKey());
}

function mapRoomDocToState(code: string, raw: Record<string, unknown>): RoomState {
  const defaults = createDefaultRoomState(code);
  const rawPerms = (raw.permissionsByRole || {}) as Record<string, unknown>;
  const rawExtras = (raw.extraSuppliersByDay || {}) as Partial<RoomState['extraSuppliersByDay']>;

  const suppliers = Array.isArray(raw.suppliers)
    ? raw.suppliers.map(migrateSupplier).filter((s): s is Supplier => s !== null)
    : defaults.suppliers;

  const rawByDept =
    raw.ordersByDepartment && typeof raw.ordersByDepartment === 'object'
      ? (raw.ordersByDepartment as Record<string, unknown>)
      : null;
  const legacyOrders = normalizeOrderRecord(raw.ordersBySupplier);

  const ordersByDepartment: RoomState['ordersByDepartment'] = rawByDept
    ? {
        negozio: normalizeOrderRecord(rawByDept.negozio),
        laboratorio: normalizeOrderRecord(rawByDept.laboratorio),
        cucina: normalizeOrderRecord(rawByDept.cucina),
      }
    : {
        negozio: legacyOrders,
        laboratorio: {},
        cucina: {},
      };

  const basePerms = Array.isArray(rawPerms.base)
    ? (rawPerms.base as RoomState['permissionsByRole']['base'])
    : Array.isArray(rawPerms.negozio) ||
        Array.isArray(rawPerms.laboratorio) ||
        Array.isArray(rawPerms.cucina)
      ? Array.from(
          new Set([
            ...(Array.isArray(rawPerms.negozio) ? rawPerms.negozio : []),
            ...(Array.isArray(rawPerms.laboratorio) ? rawPerms.laboratorio : []),
            ...(Array.isArray(rawPerms.cucina) ? rawPerms.cucina : []),
            'pane',
            'gastronomia',
            'whatsapp',
            'closing_inventory',
          ])
        ) as RoomState['permissionsByRole']['base']
      : defaults.permissionsByRole.base;

  const intermedioPerms = Array.isArray(rawPerms.intermedio)
    ? (rawPerms.intermedio as RoomState['permissionsByRole']['intermedio'])
    : defaults.permissionsByRole.intermedio;

  const rawSchemaVersion = typeof raw.schemaVersion === 'number' ? raw.schemaVersion : 1;
  const normalizedPrivs = normalizeSpecialPrivileges(raw.intermediatePrivileges);
  const migratedIntermedioPrivs =
    rawSchemaVersion < 2 &&
    (normalizedPrivs.length === 0 ||
      (normalizedPrivs.length === 1 && normalizedPrivs[0] === 'orders_edit'))
      ? [...DEFAULT_INTERMEDIATE_PRIVILEGES]
      : normalizedPrivs;

  const rawClosingCatalog = Array.isArray(raw.closingCatalog)
    ? (raw.closingCatalog as RoomState['closingCatalog'])
    : defaults.closingCatalog;

  const rawOrderLocks =
    raw.orderLocks && typeof raw.orderLocks === 'object'
      ? (raw.orderLocks as Record<string, OrderListLock>)
      : {};

  const rawDeptStock =
    raw.departmentStock && typeof raw.departmentStock === 'object'
      ? (raw.departmentStock as Partial<Record<'negozio' | 'cucina', unknown[]>>)
      : null;

  return {
    roomCode: code,
    schemaVersion: rawSchemaVersion >= 2 ? rawSchemaVersion : 2,
    suppliers: suppliers.length > 0 ? suppliers : defaults.suppliers,
    ordersByDepartment,
    extraSuppliersByDay: {
      mon: Array.isArray(rawExtras.mon) ? rawExtras.mon : defaults.extraSuppliersByDay.mon,
      tue: Array.isArray(rawExtras.tue) ? rawExtras.tue : defaults.extraSuppliersByDay.tue,
      wed: Array.isArray(rawExtras.wed) ? rawExtras.wed : defaults.extraSuppliersByDay.wed,
      thu: Array.isArray(rawExtras.thu) ? rawExtras.thu : defaults.extraSuppliersByDay.thu,
      fri: Array.isArray(rawExtras.fri) ? rawExtras.fri : defaults.extraSuppliersByDay.fri,
      sat: Array.isArray(rawExtras.sat) ? rawExtras.sat : defaults.extraSuppliersByDay.sat,
      sun: Array.isArray(rawExtras.sun) ? rawExtras.sun : defaults.extraSuppliersByDay.sun,
    },
    permissionsByRole: {
      base: basePerms,
      intermedio: intermedioPerms,
      admin: defaults.permissionsByRole.admin,
    },
    intermediatePrivileges: migratedIntermedioPrivs,
    accessRequests: Array.isArray(raw.accessRequests)
      ? (raw.accessRequests as RoomState['accessRequests']).map((req) => ({
          ...req,
          role: normalizeAccessLevel((req as { role?: unknown }).role),
        }))
      : [],
    closingCatalog: ensureClosingCatalogHasBaguette(rawClosingCatalog),
    closingCounts: (raw.closingCounts as RoomState['closingCounts']) || {},
    paneState: normalizePaneState(raw.paneState),
    orderLocks: rawOrderLocks,
    managementLocks: pruneExpiredManagementLocks(
      raw.managementLocks as RoomState['managementLocks']
    ),
    adminMessages: pruneExpiredAdminMessages(
      Array.isArray(raw.adminMessages) ? (raw.adminMessages as AdminMessageEntry[]) : []
    ),
    labProduction: pruneExpiredLabProduction(
      Array.isArray(raw.labProduction) ? (raw.labProduction as LabProductionItem[]) : []
    ),
    gastronomiaPickLogs: pruneExpiredGastronomiaLogs(
      Array.isArray(raw.gastronomiaPickLogs)
        ? (raw.gastronomiaPickLogs as GastronomiaPickLog[])
        : []
    ),
    departmentStock: {
      negozio: pruneExpiredDepartmentStock(
        Array.isArray(rawDeptStock?.negozio) ? (rawDeptStock.negozio as DepartmentStockItem[]) : []
      ),
      cucina: pruneExpiredDepartmentStock(
        Array.isArray(rawDeptStock?.cucina) ? (rawDeptStock.cucina as DepartmentStockItem[]) : []
      ),
    },
    soldLogs: pruneExpiredSoldLogs(
      Array.isArray(raw.soldLogs) ? (raw.soldLogs as SoldLogEntry[]) : []
    ),
    adminEmail:
      typeof raw.adminEmail === 'string' && raw.adminEmail
        ? raw.adminEmail
        : DEFAULT_ADMIN_EMAIL,
    updatedAt: toIsoString(raw.updatedAt),
  };
}

function buildFirestoreRoomPayload(
  state: RoomState,
  memberSummaries: Record<string, MemberSummaryEntry>
) {
  return sanitizeFirestorePayload({
    roomCode: state.roomCode,
    schemaVersion: state.schemaVersion ?? 2,
    adminEmail: DEFAULT_ADMIN_EMAIL,
    suppliers: state.suppliers,
    ordersByDepartment: state.ordersByDepartment,
    extraSuppliersByDay: {
      mon: Array.isArray(state.extraSuppliersByDay?.mon) ? state.extraSuppliersByDay.mon : [],
      tue: Array.isArray(state.extraSuppliersByDay?.tue) ? state.extraSuppliersByDay.tue : [],
      wed: Array.isArray(state.extraSuppliersByDay?.wed) ? state.extraSuppliersByDay.wed : [],
      thu: Array.isArray(state.extraSuppliersByDay?.thu) ? state.extraSuppliersByDay.thu : [],
      fri: Array.isArray(state.extraSuppliersByDay?.fri) ? state.extraSuppliersByDay.fri : [],
      sat: Array.isArray(state.extraSuppliersByDay?.sat) ? state.extraSuppliersByDay.sat : [],
      sun: Array.isArray(state.extraSuppliersByDay?.sun) ? state.extraSuppliersByDay.sun : [],
    },
    permissionsByRole: {
      base: state.permissionsByRole.base,
      intermedio: state.permissionsByRole.intermedio,
      admin: state.permissionsByRole.admin,
    },
    intermediatePrivileges: state.intermediatePrivileges,
    accessRequests: state.accessRequests,
    closingCatalog: ensureClosingCatalogHasBaguette(state.closingCatalog),
    closingCounts: state.closingCounts || {},
    paneState: state.paneState || createDefaultPaneState(),
    orderLocks: state.orderLocks || {},
    managementLocks: pruneExpiredManagementLocks(
      state.managementLocks,
      Date.now(),
      MANAGEMENT_LOCK_CLOCK_SKEW_BUFFER_MS
    ),
    adminMessages: pruneExpiredAdminMessages(state.adminMessages),
    labProduction: pruneExpiredLabProduction(state.labProduction || []),
    gastronomiaPickLogs: pruneExpiredGastronomiaLogs(state.gastronomiaPickLogs || []),
    departmentStock: {
      negozio: pruneExpiredDepartmentStock(state.departmentStock?.negozio || []),
      cucina: pruneExpiredDepartmentStock(state.departmentStock?.cucina || []),
    },
    soldLogs: pruneExpiredSoldLogs(state.soldLogs || []),
    memberSummaries: memberSummaries || {},
    updatedAt: serverTimestamp(),
  });
}

function mapMemberDocToPublic(
  id: string,
  roomCode: string,
  data: Record<string, unknown>
): RoomMemberPublic {
  const level = normalizeAccessLevel(data.role);
  const fallbackLists = inferDefaultAllowedListsFromLegacyRole(data.role);
  const allowedLists =
    level === 'admin'
      ? [...ALL_DEPARTMENT_LISTS]
      : normalizeDepartmentLists(data.allowedLists, fallbackLists);
  const canAccessOrders =
    level === 'admin'
      ? true
      : typeof data.canAccessOrders === 'boolean'
        ? data.canAccessOrders
        : true;
  const customPrivileges =
    level === 'intermedio' && Array.isArray(data.customPrivileges)
      ? normalizeSpecialPrivileges(data.customPrivileges)
      : undefined;

  return {
    id,
    roomCode: typeof data.roomCode === 'string' ? data.roomCode : roomCode,
    email: typeof data.email === 'string' ? data.email : '',
    name: typeof data.name === 'string' ? data.name : 'Utente',
    role: level,
    status: normalizeStatusValue(data.status),
    allowedLists,
    canAccessOrders,
    ...(customPrivileges ? { customPrivileges } : {}),
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

function buildMemberSummary(member: RoomMemberPublic): MemberSummaryEntry {
  return {
    uid: member.id,
    name: member.name,
    role: member.role,
    status: member.status,
    allowedLists: member.allowedLists,
    canAccessOrders: member.canAccessOrders,
    ...(member.role === 'intermedio' && Array.isArray(member.customPrivileges)
      ? { customPrivileges: member.customPrivileges }
      : {}),
    updatedAtMs: Date.now(),
  };
}

function mapSummaryToMemberPublic(
  roomCode: string,
  entry: MemberSummaryEntry
): RoomMemberPublic {
  const level = normalizeAccessLevel(entry.role);
  const fallbackLists = inferDefaultAllowedListsFromLegacyRole(entry.role);
  const allowedLists =
    level === 'admin'
      ? [...ALL_DEPARTMENT_LISTS]
      : normalizeDepartmentLists(entry.allowedLists, fallbackLists);
  return {
    id: entry.uid,
    roomCode,
    email: entry.name,
    name: entry.name,
    role: level,
    status: normalizeStatusValue(entry.status),
    allowedLists,
    canAccessOrders:
      level === 'admin'
        ? true
        : typeof entry.canAccessOrders === 'boolean'
          ? entry.canAccessOrders
          : true,
    ...(level === 'intermedio' && Array.isArray(entry.customPrivileges)
      ? { customPrivileges: normalizeSpecialPrivileges(entry.customPrivileges) }
      : {}),
    createdAt: new Date(entry.updatedAtMs || Date.now()).toISOString(),
    updatedAt: new Date(entry.updatedAtMs || Date.now()).toISOString(),
  };
}

function getPatchFieldsForEvent(
  event: OrderEvent,
  nextState: RoomState,
  prevState?: RoomState
): Record<string, unknown> {
  switch (event.type) {
    case 'order:set_qty':
    case 'order:toggle_ordered':
    case 'order:clear_supplier': {
      const dept = event.department || 'negozio';
      const patch: Record<string, unknown> = {
        [`ordersByDepartment.${dept}`]: nextState.ordersByDepartment[dept],
        orderLocks: nextState.orderLocks,
        updatedAt: serverTimestamp(),
      };
      if (event.overrideMessage) {
        patch.adminMessages = nextState.adminMessages;
      }
      return patch;
    }
    case 'day:add_extra_supplier':
    case 'day:remove_extra_supplier':
      return {
        extraSuppliersByDay: nextState.extraSuppliersByDay,
        updatedAt: serverTimestamp(),
      };
    case 'closing:set_count':
    case 'closing:toggle_checked':
      return {
        closingCounts: nextState.closingCounts,
        updatedAt: serverTimestamp(),
      };
    case 'pane:add_baguette_from_lab':
    case 'pane:cook_baguette_from_negozio':
    case 'pane:set_baguette_manual':
    case 'pane:set_pappa_pomodoro':
    case 'pane:set_altro_pane':
    case 'pane:altro_item_add':
    case 'pane:altro_item_update':
    case 'pane:altro_item_delete':
      return {
        paneState: nextState.paneState,
        updatedAt: serverTimestamp(),
      };
    case 'pane:add_baguette_from_chiusura':
      return {
        paneState: nextState.paneState,
        closingCounts: nextState.closingCounts,
        updatedAt: serverTimestamp(),
      };
    case 'messages:log_override':
    case 'messages:mark_read':
    case 'messages:mark_all_read':
    case 'messages:delete':
    case 'messages:prune_expired':
      return {
        adminMessages: nextState.adminMessages,
        updatedAt: serverTimestamp(),
      };
    case 'lab:production_add':
    case 'lab:production_delete':
      return {
        labProduction: nextState.labProduction,
        updatedAt: serverTimestamp(),
      };
    case 'gastronomia:pick':
      return {
        labProduction: nextState.labProduction,
        gastronomiaPickLogs: nextState.gastronomiaPickLogs,
        departmentStock: nextState.departmentStock,
        updatedAt: serverTimestamp(),
      };
    case 'dept_stock:set_available': {
      const patch: Record<string, unknown> = {
        departmentStock: nextState.departmentStock,
        updatedAt: serverTimestamp(),
      };
      if (!prevState || nextState.soldLogs !== prevState.soldLogs) {
        patch.soldLogs = nextState.soldLogs;
      }
      return patch;
    }
    case 'admin:gastronomia_reset':
      if (event.scope === 'venduto') {
        return {
          departmentStock: nextState.departmentStock,
          soldLogs: nextState.soldLogs,
          updatedAt: serverTimestamp(),
        };
      }
      return {
        labProduction: nextState.labProduction,
        gastronomiaPickLogs: nextState.gastronomiaPickLogs,
        departmentStock: nextState.departmentStock,
        soldLogs: nextState.soldLogs,
        updatedAt: serverTimestamp(),
      };
    case 'access:request':
      return {
        accessRequests: nextState.accessRequests,
        updatedAt: serverTimestamp(),
      };
    case 'admin:access_resolve':
    case 'admin:permission_toggle':
      return {
        accessRequests: nextState.accessRequests,
        permissionsByRole: nextState.permissionsByRole,
        updatedAt: serverTimestamp(),
      };
    case 'admin:intermediate_privileges_set':
      return {
        schemaVersion: nextState.schemaVersion ?? 2,
        intermediatePrivileges: nextState.intermediatePrivileges,
        permissionsByRole: nextState.permissionsByRole,
        updatedAt: serverTimestamp(),
      };
    case 'admin:closing_item_add':
    case 'admin:closing_item_delete':
    case 'admin:closing_reset':
      return {
        closingCatalog: nextState.closingCatalog,
        closingCounts: nextState.closingCounts,
        updatedAt: serverTimestamp(),
      };
    case 'admin:supplier_create':
    case 'admin:supplier_update':
    case 'admin:supplier_delete':
      return {
        suppliers: nextState.suppliers,
        ordersByDepartment: nextState.ordersByDepartment,
        orderLocks: nextState.orderLocks,
        extraSuppliersByDay: nextState.extraSuppliersByDay,
        updatedAt: serverTimestamp(),
      };
    case 'admin:product_add':
    case 'admin:product_update':
    case 'admin:product_delete':
    case 'admin:product_move':
    case 'admin:product_reorder':
      return {
        suppliers: nextState.suppliers,
        ordersByDepartment: nextState.ordersByDepartment,
        orderLocks: nextState.orderLocks,
        updatedAt: serverTimestamp(),
      };
    case 'admin:catalog_commit': {
      const patch: Record<string, unknown> = {};
      if (!prevState || nextState.suppliers !== prevState.suppliers) {
        patch.suppliers = nextState.suppliers;
      }
      if (!prevState || nextState.ordersByDepartment !== prevState.ordersByDepartment) {
        patch.ordersByDepartment = nextState.ordersByDepartment;
      }
      if (!prevState || nextState.orderLocks !== prevState.orderLocks) {
        patch.orderLocks = nextState.orderLocks;
      }
      if (!prevState || nextState.extraSuppliersByDay !== prevState.extraSuppliersByDay) {
        patch.extraSuppliersByDay = nextState.extraSuppliersByDay;
      }
      if (!prevState || nextState.closingCatalog !== prevState.closingCatalog) {
        patch.closingCatalog = nextState.closingCatalog;
      }
      if (!prevState || nextState.closingCounts !== prevState.closingCounts) {
        patch.closingCounts = nextState.closingCounts;
      }
      if (!prevState || nextState.permissionsByRole !== prevState.permissionsByRole) {
        patch.permissionsByRole = nextState.permissionsByRole;
      }
      if (!prevState || nextState.intermediatePrivileges !== prevState.intermediatePrivileges) {
        patch.intermediatePrivileges = nextState.intermediatePrivileges;
      }
      if (!prevState || nextState.schemaVersion !== prevState.schemaVersion) {
        patch.schemaVersion = nextState.schemaVersion ?? 2;
      }
      if (!prevState || nextState.accessRequests !== prevState.accessRequests) {
        patch.accessRequests = nextState.accessRequests;
      }
      if (Object.keys(patch).length === 0) {
        return {};
      }
      patch.updatedAt = serverTimestamp();
      return patch;
    }
    default:
      return {
        updatedAt: serverTimestamp(),
      };
  }
}

export type SyncStatus = 'connecting' | 'connected' | 'offline';
export type { ActiveUser };

export interface UseRealtimeOrdersOptions {
  syncPaused?: boolean;
}

export function useRealtimeOrders(options?: UseRealtimeOrdersOptions) {
  const syncPaused = Boolean(options?.syncPaused);
  const [clientId, setClientId] = useState<string>(getOrCreateClientId);
  const [roomCode, setRoomCodeState] = useState<string>(getInitialRoomCode);

  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authInitializing, setAuthInitializing] = useState<boolean>(true);
  const [currentMember, setCurrentMember] = useState<RoomMemberPublic | null>(null);
  const [members, setMembers] = useState<RoomMemberPublic[]>([]);
  const [memberSummaries, setMemberSummaries] = useState<Record<string, MemberSummaryEntry>>({});
  const [adminClaimed, setAdminClaimed] = useState<boolean>(true);
  const [authSubmitting, setAuthSubmitting] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string>('');
  const [suggestExternalBrowser, setSuggestExternalBrowser] = useState<boolean>(false);

  const [activeDepartment, setActiveDepartmentState] = useState<DepartmentListKey>(getInitialDepartment);
  const [userName, setUserNameState] = useState<string>('Utente');
  const [roomState, setRoomState] = useState<RoomState>(() => {
    const initialCode = getInitialRoomCode();
    try {
      const cached = safeGetLocalStorage(`${CACHE_PREFIX}${initialCode}`);
      if (cached) {
        const parsed = JSON.parse(cached) as unknown;
        if (isValidRoomDoc(parsed)) {
          return mapRoomDocToState(initialCode, parsed);
        }
      }
    } catch {
      // Ignore invalid local cache
    }
    return createDefaultRoomState(initialCode);
  });
  const [activeUsers, setActiveUsers] = useState<ActiveUser[]>([]);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('offline');
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [actionError, setActionError] = useState<string>('');
  const [kickedReason, setKickedReason] = useState<string>('');
  const [latestAdminAlert, setLatestAdminAlert] = useState<AdminMessageEntry | null>(null);

  const currentMemberRef = useRef<RoomMemberPublic | null>(currentMember);
  const activeDepartmentRef = useRef<DepartmentListKey>(activeDepartment);
  const userNameRef = useRef<string>(userName);
  const clientIdRef = useRef<string>(clientId);
  const roomStateRef = useRef<RoomState>(roomState);
  const lastCommittedStateRef = useRef<RoomState>(roomState);
  const memberSummariesRef = useRef<Record<string, MemberSummaryEntry>>(memberSummaries);
  const firebaseUserRef = useRef<User | null>(firebaseUser);
  const pendingPatchRef = useRef<Record<string, unknown> | null>(null);
  const pendingPatchDomainRef = useRef<string | null>(null);
  const isFlushingPatchRef = useRef<string | null>(null);
  const debounceTimerRef = useRef<number | null>(null);
  const bootstrapInFlightRef = useRef<Map<string, Promise<boolean>>>(new Map());
  const seenMessageIdsRef = useRef<Set<string> | null>(null);
  const repairedRoomCodesRef = useRef<Set<string>>(new Set());
  const attemptedRoomCreateRef = useRef<Set<string>>(new Set());
  const hasReceivedRoomSnapshotRef = useRef<boolean>(false);
  const lastSyncedSummariesSigRef = useRef<string>('');
  const lastPresenceWriteRef = useRef<{ sig: string; atMs: number } | null>(null);
  const stalePresenceClientIdsRef = useRef<string[]>([]);
  const quotaExhaustedRef = useRef<boolean>(false);
  const syncPausedRef = useRef<boolean>(syncPaused);
  syncPausedRef.current = syncPaused;

  currentMemberRef.current = currentMember;
  activeDepartmentRef.current = activeDepartment;
  userNameRef.current = userName;
  clientIdRef.current = clientId;
  roomStateRef.current = roomState;
  memberSummariesRef.current = memberSummaries;
  firebaseUserRef.current = firebaseUser;

  const accountRole: UserRole = currentMember?.role || 'base';
  const allowedLists = getEffectiveMemberAllowedLists(currentMember);
  const effectivePrivileges = getEffectiveMemberPrivileges(roomState, currentMember);

  const isAuthenticatedApproved = Boolean(
    firebaseUser && currentMember && currentMember.status === 'approved' && !kickedReason
  );

  const isRootAdminUser = Boolean(
    firebaseUser?.emailVerified && isAuthorizedAdminEmail(firebaseUser.email, DEFAULT_ADMIN_EMAIL)
  );
  const isEffectiveAdmin = isRootAdminUser || accountRole === 'admin';

  // Clamp activeDepartment strictly to user's permitted department lists
  useEffect(() => {
    if (!currentMember) return;
    const lists = getEffectiveMemberAllowedLists(currentMember);
    if (!lists.includes(activeDepartment)) {
      const nextDept = lists[0] || 'negozio';
      setActiveDepartmentState(nextDept);
      activeDepartmentRef.current = nextDept;
      safeSetLocalStorage(DEPT_STORAGE_KEY, nextDept);
    }
  }, [currentMember, activeDepartment]);

  const commitRoomPatchWithRecovery = useCallback(
    async (patch: Record<string, unknown>, targetRoomCode: string): Promise<boolean> => {
      const path = `rooms/${targetRoomCode}`;
      const roomRef = doc(db, 'rooms', targetRoomCode);
      const cleanPatch = sanitizeFirestorePayload(patch);

      const recordFailure = (err: unknown, op: OperationType) => {
        if (isQuotaExceededError(err)) {
          quotaExhaustedRef.current = true;
          pendingPatchRef.current = null;
          pendingPatchDomainRef.current = null;
          if (debounceTimerRef.current !== null) {
            window.clearTimeout(debounceTimerRef.current);
            debounceTimerRef.current = null;
          }
        }
        setActionError(formatFirestoreWriteErrorMessage(err, 'salvataggio dati'));
        try {
          handleFirestoreError(err, op, path);
        } catch {
          // Structured error already logged by handleFirestoreError; avoid unhandled rejection
        }
        // Roll back local optimistic state to last Firestore-confirmed state so phantom items never linger then vanish
        const confirmed = lastCommittedStateRef.current;
        if (confirmed && confirmed.roomCode === targetRoomCode) {
          setRoomState(confirmed);
          roomStateRef.current = confirmed;
          safeSetLocalStorage(`${CACHE_PREFIX}${targetRoomCode}`, JSON.stringify(confirmed));
        }
      };

      if (quotaExhaustedRef.current) {
        setActionError(formatFirestoreWriteErrorMessage({ code: 'resource-exhausted' }, 'salvataggio dati'));
        const confirmed = lastCommittedStateRef.current;
        if (confirmed && confirmed.roomCode === targetRoomCode) {
          setRoomState(confirmed);
          roomStateRef.current = confirmed;
          safeSetLocalStorage(`${CACHE_PREFIX}${targetRoomCode}`, JSON.stringify(confirmed));
        }
        return false;
      }

      try {
        await updateDoc(roomRef, cleanPatch);
        lastCommittedStateRef.current = roomStateRef.current;
        setSyncStatus(navigator.onLine ? 'connected' : 'offline');
        return true;
      } catch (error) {
        const { code } = extractAuthOrFirestoreCode(error);
        if (isQuotaExceededError(error)) {
          recordFailure(error, OperationType.UPDATE);
          return false;
        }
        const canRootRepair =
          isRootAdminUser &&
          (code === 'not-found' || code === 'permission-denied' || code === 'invalid-argument');

        if (canRootRepair) {
          try {
            const currentSummaries = memberSummariesRef.current;
            const safeSummaries: Record<string, MemberSummaryEntry> =
              Object.keys(currentSummaries).length > 0
                ? currentSummaries
                : firebaseUserRef.current && currentMemberRef.current
                  ? {
                      [firebaseUserRef.current.uid]: buildMemberSummary(currentMemberRef.current),
                    }
                  : {};
            await setDoc(
              roomRef,
              buildFirestoreRoomPayload(roomStateRef.current, safeSummaries)
            );
            lastCommittedStateRef.current = roomStateRef.current;
            setSyncStatus(navigator.onLine ? 'connected' : 'offline');
            return true;
          } catch (repairError) {
            recordFailure(repairError, OperationType.WRITE);
            return false;
          }
        }

        recordFailure(error, OperationType.UPDATE);
        return false;
      }
    },
    [isRootAdminUser]
  );

  const flushPendingRoomPatch = useCallback(async (): Promise<boolean> => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    const patch = pendingPatchRef.current;
    const domain = pendingPatchDomainRef.current;
    if (!patch) return true;
    pendingPatchRef.current = null;
    pendingPatchDomainRef.current = null;
    isFlushingPatchRef.current = domain;

    try {
      return await commitRoomPatchWithRecovery(patch, roomCode);
    } finally {
      if (isFlushingPatchRef.current === domain) {
        isFlushingPatchRef.current = null;
      }
    }
  }, [roomCode, commitRoomPatchWithRecovery]);

  const acquireManagementLock = useCallback(
    async (tab: ManagementLockTab): Promise<boolean> => {
      if (
        syncPausedRef.current ||
        quotaExhaustedRef.current ||
        !navigator.onLine ||
        !firebaseUserRef.current ||
        currentMemberRef.current?.status !== 'approved'
      ) {
        return false;
      }
      const uid = firebaseUserRef.current.uid;
      const cid = clientIdRef.current;
      const nowMs = Date.now();
      const localLocks = roomStateRef.current.managementLocks || {};
      const existingLocal = localLocks[tab];

      if (getForeignManagementLock(roomStateRef.current, tab, uid, cid, nowMs)) {
        return false;
      }
      if (
        isOwnManagementLock(existingLocal, uid, cid) &&
        existingLocal &&
        existingLocal.expiresAtMs - nowMs > 45_000
      ) {
        return true;
      }

      const actorRole: UserRole = isRootAdminUser ? 'admin' : currentMemberRef.current.role;
      const actorName =
        userNameRef.current || currentMemberRef.current.name || getRoleLabel(actorRole);
      const roomRef = doc(db, 'rooms', roomCode);

      try {
        const res = await runTransaction(db, async (tx) => {
          const snap = await tx.get(roomRef);
          if (!snap.exists()) return { ok: false as const };
          const raw = snap.data() as Record<string, unknown>;
          const txNowMs = Date.now();
          const freshLocks = pruneExpiredManagementLocks(
            raw.managementLocks as RoomState['managementLocks'],
            txNowMs,
            MANAGEMENT_LOCK_CLOCK_SKEW_BUFFER_MS,
            uid,
            cid
          );
          const foreign = getForeignManagementLock(
            { managementLocks: freshLocks },
            tab,
            uid,
            cid,
            txNowMs - MANAGEMENT_LOCK_CLOCK_SKEW_BUFFER_MS
          );
          if (foreign) {
            return { ok: false as const, nextLocks: freshLocks };
          }
          const currentOwn = freshLocks[tab];
          if (
            isOwnManagementLock(currentOwn, uid, cid) &&
            currentOwn &&
            currentOwn.expiresAtMs - txNowMs > 45_000
          ) {
            return { ok: true as const, nextLocks: freshLocks };
          }

          const nextLock = buildManagementTabLock({
            tab,
            holderUid: uid,
            holderClientId: cid,
            holderName: actorName,
            holderRole: actorRole,
            nowMs: txNowMs,
            ttlMs: MANAGEMENT_LOCK_TTL_MS,
            previousLock: currentOwn,
          });
          const nextLocks: Partial<Record<ManagementLockTab, ManagementTabLock>> = {
            ...freshLocks,
            [tab]: nextLock,
          };
          tx.update(
            roomRef,
            sanitizeFirestorePayload({
              managementLocks: nextLocks,
              updatedAt: serverTimestamp(),
            })
          );
          return { ok: true as const, nextLocks };
        });

        if (res.nextLocks) {
          const updatedState = { ...roomStateRef.current, managementLocks: res.nextLocks };
          roomStateRef.current = updatedState;
          setRoomState(updatedState);
        }
        return res.ok;
      } catch (error) {
        const { code } = extractAuthOrFirestoreCode(error);
        if (isQuotaExceededError(error)) {
          quotaExhaustedRef.current = true;
        }
        const canBypassLockError =
          canBypassManagementLock(
            isRootAdminUser ? 'admin' : currentMemberRef.current?.role || 'base'
          ) &&
          (code === 'aborted' || code === 'permission-denied');
        if (code !== 'aborted' && !canBypassLockError) {
          setActionError(formatFirestoreWriteErrorMessage(error, 'blocco scheda Gestione'));
          try {
            handleFirestoreError(error, OperationType.UPDATE, `rooms/${roomCode}`);
          } catch {
            // Structured error already logged
          }
        }
        return false;
      }
    },
    [roomCode, isRootAdminUser]
  );

  const syncManagementLocks = useCallback(
    async (
      desiredTabsInput: ManagementLockTab[],
      targetRoomCode: string = roomCode
    ): Promise<boolean> => {
      if (
        syncPausedRef.current ||
        quotaExhaustedRef.current ||
        !navigator.onLine ||
        !firebaseUserRef.current ||
        currentMemberRef.current?.status !== 'approved'
      ) {
        return false;
      }

      const desiredTabs = Array.from(new Set(desiredTabsInput));
      const desiredSet = new Set<ManagementLockTab>(desiredTabs);
      const uid = firebaseUserRef.current.uid;
      const cid = clientIdRef.current;
      const nowMs = Date.now();
      const localLocks = roomStateRef.current.managementLocks || {};

      if (targetRoomCode === roomCode) {
        const hasOwnToRelease = MANAGEMENT_LOCK_TABS.some(
          (t) => !desiredSet.has(t) && isOwnManagementLock(localLocks[t], uid, cid)
        );
        const needsAcquireOrRefresh = desiredTabs.some((t) => {
          if (
            getForeignManagementLock(
              roomStateRef.current,
              t,
              uid,
              cid,
              nowMs - MANAGEMENT_LOCK_CLOCK_SKEW_BUFFER_MS
            )
          ) {
            return false;
          }
          const own = localLocks[t];
          return !(isOwnManagementLock(own, uid, cid) && own && own.expiresAtMs - nowMs > 45_000);
        });
        if (!hasOwnToRelease && !needsAcquireOrRefresh) {
          return desiredTabs.every(
            (t) => !getForeignManagementLock(roomStateRef.current, t, uid, cid, nowMs)
          );
        }
      }

      const actorRole: UserRole = isRootAdminUser ? 'admin' : currentMemberRef.current.role;
      const actorName =
        userNameRef.current || currentMemberRef.current.name || getRoleLabel(actorRole);
      const roomRef = doc(db, 'rooms', targetRoomCode);

      try {
        const res = await runTransaction(db, async (tx) => {
          const snap = await tx.get(roomRef);
          if (!snap.exists()) return { ok: false as const };
          const raw = snap.data() as Record<string, unknown>;
          const txNowMs = Date.now();
          const rawLocks =
            raw.managementLocks && typeof raw.managementLocks === 'object'
              ? (raw.managementLocks as Record<string, unknown>)
              : {};
          const pruned = pruneExpiredManagementLocks(
            raw.managementLocks as RoomState['managementLocks'],
            txNowMs,
            MANAGEMENT_LOCK_CLOCK_SKEW_BUFFER_MS,
            uid,
            cid
          );
          let changed =
            Object.keys(rawLocks).length !== Object.keys(pruned).length ||
            Object.keys(rawLocks).some((k) => !(k in pruned));

          for (const tabKey of MANAGEMENT_LOCK_TABS) {
            if (!desiredSet.has(tabKey) && isOwnManagementLock(pruned[tabKey], uid, cid)) {
              delete pruned[tabKey];
              changed = true;
            }
          }

          let allDesiredHeld = true;
          for (const tab of desiredTabs) {
            const foreign = getForeignManagementLock(
              { managementLocks: pruned },
              tab,
              uid,
              cid,
              txNowMs - MANAGEMENT_LOCK_CLOCK_SKEW_BUFFER_MS
            );
            if (foreign) {
              allDesiredHeld = false;
              continue;
            }
            const currentOwn = pruned[tab];
            if (
              isOwnManagementLock(currentOwn, uid, cid) &&
              currentOwn &&
              currentOwn.expiresAtMs - txNowMs > 45_000
            ) {
              continue;
            }
            pruned[tab] = buildManagementTabLock({
              tab,
              holderUid: uid,
              holderClientId: cid,
              holderName: actorName,
              holderRole: actorRole,
              nowMs: txNowMs,
              ttlMs: MANAGEMENT_LOCK_TTL_MS,
              previousLock: currentOwn,
            });
            changed = true;
          }

          if (changed) {
            tx.update(
              roomRef,
              sanitizeFirestorePayload({
                managementLocks: pruned,
                updatedAt: serverTimestamp(),
              })
            );
          }

          return { ok: allDesiredHeld, nextLocks: pruned };
        });

        if (res.nextLocks && targetRoomCode === roomCode) {
          const updatedState = { ...roomStateRef.current, managementLocks: res.nextLocks };
          roomStateRef.current = updatedState;
          setRoomState(updatedState);
        }
        return res.ok;
      } catch (error) {
        const { code } = extractAuthOrFirestoreCode(error);
        if (isQuotaExceededError(error)) {
          quotaExhaustedRef.current = true;
        }
        const canBypassLockError =
          canBypassManagementLock(
            isRootAdminUser ? 'admin' : currentMemberRef.current?.role || 'base'
          ) &&
          (code === 'aborted' || code === 'permission-denied');
        if (code !== 'aborted' && !canBypassLockError) {
          setActionError(formatFirestoreWriteErrorMessage(error, 'blocco scheda Gestione'));
          try {
            handleFirestoreError(error, OperationType.UPDATE, `rooms/${targetRoomCode}`);
          } catch {
            // Structured error already logged
          }
        }
        return false;
      }
    },
    [roomCode, isRootAdminUser]
  );

  const releaseManagementLock = useCallback(
    async (
      tabsInput: ManagementLockTab | ManagementLockTab[],
      targetRoomCode: string = roomCode
    ): Promise<void> => {
      const tabs = Array.isArray(tabsInput) ? tabsInput : [tabsInput];
      if (
        tabs.length === 0 ||
        quotaExhaustedRef.current ||
        !navigator.onLine ||
        !firebaseUserRef.current ||
        currentMemberRef.current?.status !== 'approved'
      ) {
        return;
      }
      const uid = firebaseUserRef.current.uid;
      const cid = clientIdRef.current;
      const localLocks = roomStateRef.current.managementLocks || {};
      const holdsAnyLocally = tabs.some((t) => isOwnManagementLock(localLocks[t], uid, cid));
      if (!holdsAnyLocally && targetRoomCode === roomCode) {
        return;
      }

      const roomRef = doc(db, 'rooms', targetRoomCode);
      try {
        const nextLocks = await runTransaction(db, async (tx) => {
          const snap = await tx.get(roomRef);
          if (!snap.exists()) return null;
          const raw = snap.data() as Record<string, unknown>;
          const txNowMs = Date.now();
          const rawLocks =
            raw.managementLocks && typeof raw.managementLocks === 'object'
              ? (raw.managementLocks as Record<string, unknown>)
              : {};
          const pruned = pruneExpiredManagementLocks(
            raw.managementLocks as RoomState['managementLocks'],
            txNowMs,
            MANAGEMENT_LOCK_CLOCK_SKEW_BUFFER_MS,
            uid,
            cid
          );
          let changed =
            Object.keys(rawLocks).length !== Object.keys(pruned).length ||
            Object.keys(rawLocks).some((k) => !(k in pruned));

          for (const tabKey of tabs) {
            if (isOwnManagementLock(pruned[tabKey], uid, cid)) {
              delete pruned[tabKey];
              changed = true;
            }
          }

          if (!changed) return pruned;

          tx.update(
            roomRef,
            sanitizeFirestorePayload({
              managementLocks: pruned,
              updatedAt: serverTimestamp(),
            })
          );
          return pruned;
        });

        if (nextLocks && targetRoomCode === roomCode) {
          const updatedState = { ...roomStateRef.current, managementLocks: nextLocks };
          roomStateRef.current = updatedState;
          setRoomState(updatedState);
        }
      } catch (error) {
        if (isQuotaExceededError(error)) {
          quotaExhaustedRef.current = true;
        }
      }
    },
    [roomCode]
  );

  const commitCatalogEventsTransactional = useCallback(
    async (
      events: CatalogDraftEvent[],
      uid: string,
      cid: string,
      targetRoomCode: string,
      allowRootRepair: boolean,
      bypassManagementLock = false
    ): Promise<
      { ok: true } | { ok: false; foreignLock?: ManagementTabLock; fallbackNeeded?: boolean }
    > => {
      const roomRef = doc(db, 'rooms', targetRoomCode);
      const touchedTabs = getManagementTabsForDraftEvents(events);

      try {
        const txResult = await runTransaction(db, async (tx) => {
          const snap = await tx.get(roomRef);
          if (!snap.exists()) {
            return { ok: false as const, fallbackNeeded: allowRootRepair };
          }
          const freshRaw = snap.data() as Record<string, unknown>;
          if (!isValidRoomDoc(freshRaw)) {
            return { ok: false as const, fallbackNeeded: allowRootRepair };
          }
          const freshState = mapRoomDocToState(targetRoomCode, freshRaw);

          if (!bypassManagementLock) {
            const skewCheckNowMs = Date.now() - MANAGEMENT_LOCK_CLOCK_SKEW_BUFFER_MS;
            for (const lockTab of touchedTabs) {
              const foreign = getForeignManagementLock(freshState, lockTab, uid, cid, skewCheckNowMs);
              if (foreign) {
                return {
                  ok: false as const,
                  foreignLock: foreign,
                  freshState,
                };
              }
            }
          }

          const commitEv: OrderEvent = { type: 'admin:catalog_commit', events };
          const freshNext = applyOrderEvent(freshState, commitEv);
          if (freshNext === freshState) {
            return { ok: true as const, nextState: freshState };
          }

          const patch = sanitizeFirestorePayload(
            getPatchFieldsForEvent(commitEv, freshNext, freshState)
          );
          if (Object.keys(patch).length === 0) {
            return { ok: true as const, nextState: freshNext };
          }

          tx.update(roomRef, patch);
          return { ok: true as const, nextState: freshNext };
        });

        if (!txResult.ok) {
          if ('freshState' in txResult && txResult.freshState) {
            lastCommittedStateRef.current = txResult.freshState;
            setRoomState(txResult.freshState);
            roomStateRef.current = txResult.freshState;
            safeSetLocalStorage(
              `${CACHE_PREFIX}${targetRoomCode}`,
              JSON.stringify(txResult.freshState)
            );
          } else if (!txResult.foreignLock && !txResult.fallbackNeeded) {
            setActionError(
              'Impossibile completare il salvataggio in Gestione: documento stanza non trovato o formato non valido. Ricarica la pagina.'
            );
          }
          return txResult;
        }

        if (txResult.nextState) {
          lastCommittedStateRef.current = txResult.nextState;
          setRoomState(txResult.nextState);
          roomStateRef.current = txResult.nextState;
          safeSetLocalStorage(
            `${CACHE_PREFIX}${targetRoomCode}`,
            JSON.stringify(txResult.nextState)
          );
        }
        setSyncStatus(navigator.onLine ? 'connected' : 'offline');
        return { ok: true };
      } catch (error) {
        const { code } = extractAuthOrFirestoreCode(error);
        if (isQuotaExceededError(error)) {
          quotaExhaustedRef.current = true;
          setActionError(formatFirestoreWriteErrorMessage(error, 'salvataggio Gestione'));
          const confirmed = lastCommittedStateRef.current;
          if (confirmed && confirmed.roomCode === targetRoomCode) {
            setRoomState(confirmed);
            roomStateRef.current = confirmed;
            safeSetLocalStorage(`${CACHE_PREFIX}${targetRoomCode}`, JSON.stringify(confirmed));
          }
          return { ok: false };
        }
        if (
          allowRootRepair &&
          (code === 'not-found' || code === 'permission-denied' || code === 'invalid-argument')
        ) {
          return { ok: false, fallbackNeeded: true };
        }
        setActionError(formatFirestoreWriteErrorMessage(error, 'salvataggio Gestione'));
        try {
          handleFirestoreError(error, OperationType.UPDATE, `rooms/${targetRoomCode}`);
        } catch {
          // Structured error already logged by handleFirestoreError
        }
        const confirmed = lastCommittedStateRef.current;
        if (confirmed && confirmed.roomCode === targetRoomCode) {
          setRoomState(confirmed);
          roomStateRef.current = confirmed;
          safeSetLocalStorage(`${CACHE_PREFIX}${targetRoomCode}`, JSON.stringify(confirmed));
        }
        return { ok: false };
      }
    },
    []
  );

  useEffect(() => {
    const handleFlush = () => {
      void flushPendingRoomPatch();
      void releaseManagementLock([...MANAGEMENT_LOCK_TABS]);
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        void flushPendingRoomPatch();
      }
    };
    window.addEventListener('pagehide', handleFlush);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('pagehide', handleFlush);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [flushPendingRoomPatch, releaseManagementLock]);

  const syncSignedInMember = useCallback(
    (
      user: User,
      displayNameInput = '',
      createMissingNonAdmin = false
    ): Promise<boolean> => {
      const lockKey = `${roomCode}:${user.uid}:${createMissingNonAdmin ? 'submit' : 'auto'}`;
      const baseLockKey = `${roomCode}:${user.uid}`;
      const existingInFlight = bootstrapInFlightRef.current.get(baseLockKey);
      if (existingInFlight) {
        return existingInFlight;
      }

      const task = (async (): Promise<boolean> => {
        if (!user.email) {
          throw new Error('auth/invalid-email');
        }
        if (!user.emailVerified) {
          setAuthError('L’account Google selezionato non ha un indirizzo email verificato.');
          return false;
        }

        const email = normalizeEmail(user.email);
        const safeName =
          deriveSafeName(displayNameInput || user.displayName, email) || 'Utente';
        const isAdminAccount = isAuthorizedAdminEmail(email, DEFAULT_ADMIN_EMAIL);
        const memberPath = `rooms/${roomCode}/members/${user.uid}`;
        const roomPath = `rooms/${roomCode}`;
        const memberRef = doc(db, 'rooms', roomCode, 'members', user.uid);
        const roomRef = doc(db, 'rooms', roomCode);

        if (isAdminAccount) {
          try {
            const roomSnap = await getDoc(roomRef);
            const adminName =
              deriveSafeName(displayNameInput || user.displayName, email) || 'Admin';
            const adminSummary: MemberSummaryEntry = {
              uid: user.uid,
              name: adminName,
              role: 'admin',
              status: 'approved',
              allowedLists: [...ALL_DEPARTMENT_LISTS],
              canAccessOrders: true,
              updatedAtMs: Date.now(),
            };

            if (!roomSnap.exists()) {
              const defaultState = createDefaultRoomState(roomCode);
              await setDoc(
                roomRef,
                buildFirestoreRoomPayload(defaultState, { [user.uid]: adminSummary })
              );
            } else {
              const rawRoom = roomSnap.data() as Record<string, unknown>;
              const isSchemaValid = hasValidRoomShapeForFirestore(
                rawRoom,
                roomCode,
                DEFAULT_ADMIN_EMAIL
              );
              const needsV2Migration =
                typeof rawRoom.schemaVersion !== 'number' ||
                rawRoom.schemaVersion < 2 ||
                !('paneState' in rawRoom);
              if (
                (!isSchemaValid || needsV2Migration) &&
                !repairedRoomCodesRef.current.has(roomCode) &&
                !quotaExhaustedRef.current
              ) {
                const migrated = mapRoomDocToState(roomCode, rawRoom);
                const existingSummaries =
                  rawRoom.memberSummaries && typeof rawRoom.memberSummaries === 'object'
                    ? (rawRoom.memberSummaries as Record<string, MemberSummaryEntry>)
                    : {};
                // Overwrite atomically with setDoc once so legacy fields & v1.9.0 schema upgrades apply cleanly
                await setDoc(
                  roomRef,
                  buildFirestoreRoomPayload(migrated, {
                    ...existingSummaries,
                    [user.uid]: adminSummary,
                  })
                );
                repairedRoomCodesRef.current.add(roomCode);
              }
            }
          } catch (error) {
            if (isQuotaExceededError(error)) {
              quotaExhaustedRef.current = true;
              setActionError(formatFirestoreWriteErrorMessage(error));
            }
            handleFirestoreError(error, OperationType.WRITE, roomPath);
          }

          try {
            const memberSnap = await getDoc(memberRef);
            if (!memberSnap.exists()) {
              await setDoc(memberRef, {
                uid: user.uid,
                roomCode,
                email,
                name: safeName,
                role: 'admin',
                status: 'approved',
                allowedLists: [...ALL_DEPARTMENT_LISTS],
                canAccessOrders: true,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            } else {
              const existing = memberSnap.data() as Record<string, unknown>;
              const needsAdminUpdate =
                existing.role !== 'admin' ||
                existing.status !== 'approved' ||
                existing.canAccessOrders !== true ||
                !Array.isArray(existing.allowedLists) ||
                (existing.allowedLists as string[]).length < 3 ||
                Boolean(displayNameInput.trim() && existing.name !== safeName);

              if (needsAdminUpdate) {
                await updateDoc(memberRef, {
                  role: 'admin',
                  status: 'approved',
                  name: displayNameInput.trim()
                    ? safeName
                    : typeof existing.name === 'string' && existing.name
                      ? existing.name
                      : safeName,
                  allowedLists: [...ALL_DEPARTMENT_LISTS],
                  canAccessOrders: true,
                  updatedAt: serverTimestamp(),
                });
              }
            }
          } catch (error) {
            handleFirestoreError(error, OperationType.WRITE, memberPath);
          }

          setAdminClaimed(true);
          return true;
        }

        if (!createMissingNonAdmin) {
          return true;
        }

        let existingSnap;
        try {
          existingSnap = await getDoc(memberRef);
        } catch (error) {
          handleFirestoreError(error, OperationType.GET, memberPath);
        }

        if (!existingSnap.exists()) {
          try {
            await setDoc(memberRef, {
              uid: user.uid,
              roomCode,
              email,
              name: safeName,
              role: 'base',
              status: 'pending',
              allowedLists: ['negozio'],
              canAccessOrders: true,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } catch (error) {
            handleFirestoreError(error, OperationType.CREATE, memberPath);
          }
          return true;
        }

        const existing = existingSnap.data() as Record<string, unknown>;
        if (existing.status === 'expelled') {
          setKickedReason('Il tuo account è stato espulso da questa stanza dall’Admin.');
          return false;
        }
        if (existing.status === 'rejected' || existing.status === 'pending') {
          try {
            await updateDoc(memberRef, {
              name: safeName,
              status: 'pending',
              updatedAt: serverTimestamp(),
            });
          } catch (error) {
            handleFirestoreError(error, OperationType.UPDATE, memberPath);
          }
        }
        return true;
      })().finally(() => {
        if (bootstrapInFlightRef.current.get(baseLockKey) === task) {
          bootstrapInFlightRef.current.delete(baseLockKey);
        }
        void lockKey;
      });

      bootstrapInFlightRef.current.set(baseLockKey, task);
      return task;
    },
    [roomCode]
  );

  // 1. Firebase Auth Session Listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      if (!user) {
        setCurrentMember(null);
        currentMemberRef.current = null;
        setMembers([]);
        setActiveUsers([]);
        setSyncStatus('offline');
        setKickedReason('');
        setAuthInitializing(false);
      }
    });
    return () => unsubscribe();
  }, []);

  // 2. Listen to current user's persistent membership record in Firestore
  useEffect(() => {
    if (!firebaseUser) return;

    let active = true;
    const uid = firebaseUser.uid;
    const memberPath = `rooms/${roomCode}/members/${uid}`;
    const memberRef = doc(db, 'rooms', roomCode, 'members', uid);

    void syncSignedInMember(firebaseUser, '', false).catch((error) => {
      if (!active) return;
      const host = typeof window !== 'undefined' ? window.location.hostname : '';
      const formatted = formatAuthErrorMessage(error, host);
      setAuthError(formatted.message);
      setSuggestExternalBrowser(formatted.suggestExternalBrowser);
      setAuthInitializing(false);
    });

    const unsubscribe = onSnapshot(
      memberRef,
      (snap) => {
        if (!active) return;
        if (!snap.exists()) {
          setCurrentMember(null);
          currentMemberRef.current = null;
          setKickedReason('');
          setAuthInitializing(false);
          return;
        }
        const mapped = mapMemberDocToPublic(
          snap.id,
          roomCode,
          snap.data() as Record<string, unknown>
        );
        setCurrentMember(mapped);
        currentMemberRef.current = mapped;

        if (mapped.status === 'expelled') {
          setKickedReason('Il tuo account è stato espulso da questa stanza dall’Admin.');
          setSyncStatus('offline');
        } else {
          setKickedReason('');
        }

        setUserNameState(mapped.name);
        userNameRef.current = mapped.name;
        if (mapped.role === 'admin') {
          setAdminClaimed(true);
        }
        setAuthInitializing(false);
      },
      (error) => {
        if (!active) return;
        const host = typeof window !== 'undefined' ? window.location.hostname : '';
        const formatted = formatAuthErrorMessage(error, host);
        setAuthError(formatted.message);
        setSuggestExternalBrowser(formatted.suggestExternalBrowser);
        setAuthInitializing(false);
        console.error('Errore lettura profilo membro Firestore:', error);
      }
    );

    return () => {
      active = false;
      unsubscribe();
    };
  }, [firebaseUser, roomCode, syncSignedInMember]);

  // 3. Approved Workspace Sync: Room Document + Presence + Persistent Members Roster
  useEffect(() => {
    if (!firebaseUser || !currentMember || currentMember.status !== 'approved') {
      setSyncStatus('offline');
      setActiveUsers([]);
      setMembers([]);
      return;
    }

    let disposed = false;
    hasReceivedRoomSnapshotRef.current = false;
    lastSyncedSummariesSigRef.current = '';
    stalePresenceClientIdsRef.current = [];
    setIsLoading(true);
    setSyncStatus('connecting');

    const roomPath = `rooms/${roomCode}`;
    const roomRef = doc(db, 'rooms', roomCode);
    const presencePath = `rooms/${roomCode}/meta/presence`;
    const presenceRef = doc(db, 'rooms', roomCode, 'meta', 'presence');
    const currentIsAdmin = isRootAdminUser || currentMember.role === 'admin';

    const unsubRoom = onSnapshot(
      roomRef,
      (snap) => {
        if (disposed) return;
        if (!snap.exists()) {
          if (
            isRootAdminUser &&
            !syncPausedRef.current &&
            !snap.metadata.fromCache &&
            !quotaExhaustedRef.current &&
            !attemptedRoomCreateRef.current.has(roomCode)
          ) {
            attemptedRoomCreateRef.current.add(roomCode);
            const defaultState = createDefaultRoomState(roomCode);
            const initSummary: Record<string, MemberSummaryEntry> = {
              [firebaseUser.uid]: buildMemberSummary(currentMember),
            };
            void setDoc(roomRef, buildFirestoreRoomPayload(defaultState, initSummary)).catch(
              (err) => {
                if (isQuotaExceededError(err)) {
                  quotaExhaustedRef.current = true;
                }
                setActionError(formatFirestoreWriteErrorMessage(err));
              }
            );
          }
          setIsLoading(false);
          return;
        }
        const raw = snap.data() as Record<string, unknown>;
        if (isValidRoomDoc(raw)) {
          hasReceivedRoomSnapshotRef.current = true;
          const incomingState = mapRoomDocToState(roomCode, raw);
          lastCommittedStateRef.current = incomingState;

          // Preserve active debounced local domain until its pending flush completes
          const activeDebounceDomain =
            pendingPatchDomainRef.current || isFlushingPatchRef.current;
          let effectiveState = incomingState;
          if (activeDebounceDomain) {
            const localState = roomStateRef.current;
            if (activeDebounceDomain === 'closing') {
              effectiveState = {
                ...incomingState,
                closingCounts: localState.closingCounts,
              };
            } else if (activeDebounceDomain.startsWith('orders:')) {
              const dept = activeDebounceDomain.replace('orders:', '') as DepartmentListKey;
              effectiveState = {
                ...incomingState,
                ordersByDepartment: {
                  ...incomingState.ordersByDepartment,
                  [dept]: localState.ordersByDepartment[dept],
                },
                orderLocks: localState.orderLocks,
              };
            }
          }

          setRoomState(effectiveState);
          roomStateRef.current = effectiveState;
          safeSetLocalStorage(`${CACHE_PREFIX}${roomCode}`, JSON.stringify(effectiveState));

          const needsV2SnapshotUpgrade =
            typeof raw.schemaVersion !== 'number' ||
            raw.schemaVersion < 2 ||
            !('paneState' in raw);

          // Root Admin seamlessly repairs legacy/malformed rooms or upgrades v1 rooms at most once per room
          if (
            isRootAdminUser &&
            !syncPausedRef.current &&
            !snap.metadata.fromCache &&
            !quotaExhaustedRef.current &&
            !repairedRoomCodesRef.current.has(roomCode) &&
            (needsV2SnapshotUpgrade ||
              !hasValidRoomShapeForFirestore(raw, roomCode, DEFAULT_ADMIN_EMAIL))
          ) {
            repairedRoomCodesRef.current.add(roomCode);
            const legacySummaries =
              raw.memberSummaries && typeof raw.memberSummaries === 'object'
                ? (raw.memberSummaries as Record<string, MemberSummaryEntry>)
                : { [firebaseUser.uid]: buildMemberSummary(currentMember) };
            void setDoc(
              roomRef,
              buildFirestoreRoomPayload(effectiveState, legacySummaries)
            ).catch((err) => {
              if (isQuotaExceededError(err)) {
                quotaExhaustedRef.current = true;
                setActionError(formatFirestoreWriteErrorMessage(err));
              }
            });
          }

          // Live Admin alert for new unread cross-user override messages
          if (currentIsAdmin) {
            const activeMessages = effectiveState.adminMessages || [];
            if (seenMessageIdsRef.current === null) {
              seenMessageIdsRef.current = new Set(activeMessages.map((m) => m.id));
            } else {
              const unseenNew = activeMessages.find(
                (m) =>
                  !m.readByAdmin &&
                  m.senderUid !== firebaseUser.uid &&
                  !seenMessageIdsRef.current!.has(m.id)
              );
              for (const m of activeMessages) {
                seenMessageIdsRef.current.add(m.id);
              }
              if (unseenNew) {
                setLatestAdminAlert(unseenNew);
                if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
                  try {
                    new Notification(`Modifica lista ${unseenNew.supplierName}`, {
                      body: `${unseenNew.senderName} ha modificato una lista compilata da ${unseenNew.previousEditorName}.`,
                      tag: `override-${unseenNew.id}`,
                    });
                  } catch {
                    // Ignore browser notification restrictions
                  }
                }
              }
            }
          }

          const rawSummaries = (raw.memberSummaries || {}) as Record<string, MemberSummaryEntry>;
          setMemberSummaries(rawSummaries);
          memberSummariesRef.current = rawSummaries;

          // Promoted non-root Admin OR Utente Intermedio with manage_members / manage_access read non-PII roster safely
          const memberView = currentMemberRef.current;
          const canReadSummaryRoster =
            !isRootAdminUser &&
            (memberView?.role === 'admin' ||
              (memberView?.role === 'intermedio' &&
                (hasSpecialPrivilege(
                  effectiveState,
                  'intermedio',
                  'manage_members',
                  memberView.customPrivileges
                ) ||
                  hasSpecialPrivilege(
                    effectiveState,
                    'intermedio',
                    'manage_access',
                    memberView.customPrivileges
                  ))));

          if (canReadSummaryRoster) {
            const rosterList: RoomMemberPublic[] = Object.values(rawSummaries)
              .filter((entry) => entry && typeof entry.uid === 'string')
              .sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0))
              .map((entry) => mapSummaryToMemberPublic(roomCode, entry));
            setMembers(rosterList);
          }
        }
        setSyncStatus(navigator.onLine ? 'connected' : 'offline');
        setIsLoading(false);
      },
      (error) => {
        if (!disposed) {
          setIsLoading(false);
          setSyncStatus('offline');
          handleFirestoreError(error, OperationType.GET, roomPath);
        }
      }
    );

    const writeOwnPresence = async (force = false, fromVisibility = false) => {
      if (
        disposed ||
        syncPausedRef.current ||
        quotaExhaustedRef.current ||
        !navigator.onLine ||
        !firebaseUserRef.current ||
        currentMemberRef.current?.status !== 'approved'
      ) {
        return;
      }
      const resolvedName = userNameRef.current || currentMemberRef.current.name;
      const presenceSig = `${roomCode}:${clientIdRef.current}:${firebaseUserRef.current.uid}:${resolvedName}:${currentMemberRef.current.role}:${activeDepartmentRef.current}`;
      const nowMs = Date.now();
      if (!force && lastPresenceWriteRef.current && lastPresenceWriteRef.current.sig === presenceSig) {
        const minElapsed = fromVisibility
          ? PRESENCE_VISIBILITY_COOLDOWN_MS
          : PRESENCE_HEARTBEAT_MS - 30_000;
        if (nowMs - lastPresenceWriteRef.current.atMs < minElapsed) {
          return;
        }
      }

      const entry: FirestorePresenceEntry = {
        clientId: clientIdRef.current,
        uid: firebaseUserRef.current.uid,
        name: resolvedName,
        role: currentMemberRef.current.role,
        department: activeDepartmentRef.current,
        updatedAtMs: nowMs,
      };
      try {
        const updatePayload: Record<string, unknown> = {
          roomCode,
          [`users.${entry.clientId}`]: entry,
          updatedAt: serverTimestamp(),
        };
        if (stalePresenceClientIdsRef.current.length > 0) {
          for (const staleId of stalePresenceClientIdsRef.current) {
            if (staleId && staleId !== entry.clientId) {
              updatePayload[`users.${staleId}`] = deleteField();
            }
          }
        }
        await updateDoc(presenceRef, updatePayload);
        lastPresenceWriteRef.current = { sig: presenceSig, atMs: nowMs };
      } catch (err) {
        const { code } = extractAuthOrFirestoreCode(err);
        if (code === 'not-found') {
          try {
            await setDoc(presenceRef, {
              roomCode,
              users: { [entry.clientId]: entry },
              updatedAt: serverTimestamp(),
            });
            lastPresenceWriteRef.current = { sig: presenceSig, atMs: nowMs };
            return;
          } catch (createErr) {
            if (isQuotaExceededError(createErr)) {
              quotaExhaustedRef.current = true;
              setActionError(formatFirestoreWriteErrorMessage(createErr));
            }
          }
        } else if (isQuotaExceededError(err)) {
          quotaExhaustedRef.current = true;
          setActionError(formatFirestoreWriteErrorMessage(err));
        }
        // Non-blocking presence update failure
      }
    };

    void writeOwnPresence();
    const heartbeatTimer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void writeOwnPresence();
      }
    }, PRESENCE_HEARTBEAT_MS);

    const handleVisibilityResume = () => {
      if (document.visibilityState === 'visible') {
        void writeOwnPresence(false, true);
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityResume);

    const unsubPresence = onSnapshot(
      presenceRef,
      (snap) => {
        if (disposed) return;
        if (!snap.exists()) {
          stalePresenceClientIdsRef.current = [];
          setActiveUsers([]);
          return;
        }
        const usersMap = (snap.data()?.users || {}) as Record<string, FirestorePresenceEntry>;
        const now = Date.now();
        const staleIds: string[] = [];
        const activeList: ActiveUser[] = [];

        for (const [k, u] of Object.entries(usersMap)) {
          const isFresh =
            Boolean(u) && typeof u.updatedAtMs === 'number' && now - u.updatedAtMs < PRESENCE_STALE_MS;
          if (!isFresh) {
            if (k !== clientIdRef.current) {
              staleIds.push(k);
            }
            continue;
          }
          activeList.push({
            clientId: u.clientId,
            name: u.name,
            role: normalizeAccessLevel(u.role),
            department:
              u.department === 'negozio' || u.department === 'laboratorio' || u.department === 'cucina'
                ? u.department
                : undefined,
          });
        }
        stalePresenceClientIdsRef.current = staleIds;
        setActiveUsers(activeList);
      },
      (error) => {
        if (!disposed) {
          handleFirestoreError(error, OperationType.GET, presencePath);
        }
      }
    );

    // Root Admin authoritative member list (full Firestore subcollection with verified emails)
    let unsubMembers: (() => void) | null = null;
    if (isRootAdminUser) {
      const membersPath = `rooms/${roomCode}/members`;
      unsubMembers = onSnapshot(
        collection(db, 'rooms', roomCode, 'members'),
        (querySnap) => {
          if (disposed) return;
          const list: RoomMemberPublic[] = querySnap.docs
            .map((d) => mapMemberDocToPublic(d.id, roomCode, d.data() as Record<string, unknown>))
            .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
          setMembers(list);

          const nextSummaries: Record<string, MemberSummaryEntry> = {};
          for (const m of list) {
            nextSummaries[m.id] = buildMemberSummary(m);
          }

          const currentKeys = Object.keys(memberSummariesRef.current);
          const nextKeys = Object.keys(nextSummaries);
          const needsSummarySync =
            currentKeys.length !== nextKeys.length ||
            nextKeys.some((k) => {
              const prev = memberSummariesRef.current[k];
              const next = nextSummaries[k];
              if (!prev) return true;
              const prevLists = (prev.allowedLists || []).join(',');
              const nextLists = (next.allowedLists || []).join(',');
              const prevCustom = (prev.customPrivileges || []).join(',');
              const nextCustom = (next.customPrivileges || []).join(',');
              return (
                prev.status !== next.status ||
                prev.role !== next.role ||
                prev.name !== next.name ||
                prev.canAccessOrders !== next.canAccessOrders ||
                prevLists !== nextLists ||
                prevCustom !== nextCustom
              );
            });
          const nextSummariesSig = JSON.stringify(
            nextKeys
              .sort()
              .map((k) => {
                const s = nextSummaries[k];
                return [
                  k,
                  s.status,
                  s.role,
                  s.name,
                  s.canAccessOrders,
                  (s.allowedLists || []).join(','),
                  (s.customPrivileges || []).join(','),
                ];
              })
          );
          if (
            hasReceivedRoomSnapshotRef.current &&
            !syncPausedRef.current &&
            !quotaExhaustedRef.current &&
            needsSummarySync &&
            nextSummariesSig !== lastSyncedSummariesSigRef.current &&
            isValidRoomDoc(roomStateRef.current)
          ) {
            lastSyncedSummariesSigRef.current = nextSummariesSig;
            void updateDoc(roomRef, {
              memberSummaries: nextSummaries,
              updatedAt: serverTimestamp(),
            }).catch((err) => {
              if (isQuotaExceededError(err)) {
                quotaExhaustedRef.current = true;
                setActionError(formatFirestoreWriteErrorMessage(err));
              }
            });
          }
        },
        (error) => {
          if (!disposed && currentIsAdmin) {
            handleFirestoreError(error, OperationType.LIST, membersPath);
          }
        }
      );
    }

    return () => {
      disposed = true;
      hasReceivedRoomSnapshotRef.current = false;
      window.clearInterval(heartbeatTimer);
      document.removeEventListener('visibilitychange', handleVisibilityResume);
      unsubRoom();
      unsubPresence();
      if (unsubMembers) unsubMembers();
    };
  }, [firebaseUser, currentMember?.id, currentMember?.status, currentMember?.role, roomCode, isRootAdminUser]);

  const authAttemptCounterRef = useRef<number>(0);

  const cancelAuthAttempt = useCallback(() => {
    authAttemptCounterRef.current += 1;
    setAuthSubmitting(false);
    setAuthError(
      'Verifica annullata. Se il popup Google era bloccato o non si è chiuso correttamente, apri l’app in una nuova scheda di Safari o Chrome e riprova.'
    );
    setSuggestExternalBrowser(true);
  }, []);

  const submitAuthGate = useCallback(
    async (displayNameInput = '', forceAccountChooser = false) => {
      const attemptId = ++authAttemptCounterRef.current;
      setAuthError('');
      setSuggestExternalBrowser(false);
      setAuthSubmitting(true);
      try {
        let user = auth.currentUser;
        if (!user || forceAccountChooser) {
          // Call signInWithPopup immediately before any await to preserve mobile Safari user gesture
          const result = await signInWithPopup(auth, googleProvider);
          user = result.user;
        }
        if (authAttemptCounterRef.current !== attemptId) {
          return false;
        }
        if (!user || !user.email) {
          setAuthError('Accesso Google annullato o email non disponibile.');
          setAuthSubmitting(false);
          return false;
        }

        const ok = await syncSignedInMember(user, displayNameInput, true);
        if (authAttemptCounterRef.current === attemptId) {
          setAuthSubmitting(false);
        }
        return ok;
      } catch (err) {
        if (authAttemptCounterRef.current !== attemptId) {
          return false;
        }
        const host = typeof window !== 'undefined' ? window.location.hostname : '';
        const formatted = formatAuthErrorMessage(err, host);
        setAuthError(formatted.message);
        setSuggestExternalBrowser(formatted.suggestExternalBrowser);
        setAuthSubmitting(false);
        return false;
      }
    },
    [syncSignedInMember]
  );

  const refreshAuthStatus = useCallback(async () => {
    const user = auth.currentUser;
    if (!user) return;
    const memberPath = `rooms/${roomCode}/members/${user.uid}`;
    try {
      const snap = await getDoc(doc(db, 'rooms', roomCode, 'members', user.uid));
      if (snap.exists()) {
        const mapped = mapMemberDocToPublic(
          snap.id,
          roomCode,
          snap.data() as Record<string, unknown>
        );
        setCurrentMember(mapped);
        currentMemberRef.current = mapped;
        if (mapped.status === 'expelled') {
          setKickedReason('Il tuo account è stato espulso da questa stanza dall’Admin.');
        }
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, memberPath);
    }
  }, [roomCode]);

  const logout = useCallback(() => {
    const uid = firebaseUserRef.current?.uid || '';
    const cid = clientIdRef.current;
    const targetRoom = roomCode;
    const hasOwnLocks = Boolean(
      uid &&
        Object.values(roomStateRef.current.managementLocks || {}).some((l) =>
          isOwnManagementLock(l, uid, cid)
        )
    );

    const presenceRef = doc(db, 'rooms', targetRoom, 'meta', 'presence');
    const presenceCleanup = updateDoc(presenceRef, {
      roomCode: targetRoom,
      [`users.${cid}`]: deleteField(),
      updatedAt: serverTimestamp(),
    }).catch(() => {});

    const lockCleanup = hasOwnLocks
      ? releaseManagementLock([...MANAGEMENT_LOCK_TABS], targetRoom).catch(() => {})
      : Promise.resolve();

    void Promise.race([
      Promise.all([presenceCleanup, lockCleanup]),
      new Promise<void>((resolve) => window.setTimeout(resolve, 1200)),
    ]).finally(() => {
      void signOut(auth).catch(() => {});
    });

    setCurrentMember(null);
    currentMemberRef.current = null;
    setMembers([]);
    setActiveUsers([]);
    setAuthError('');
    setActionError('');
    setKickedReason('');
  }, [roomCode, releaseManagementLock]);

  const dispatchOrderEvent = useCallback(
    async (event: OrderEvent): Promise<boolean> => {
      if (syncPausedRef.current) {
        setActionError('Aggiornamento obbligatorio disponibile: aggiorna l’app prima di salvare.');
        return false;
      }
      if (!firebaseUserRef.current || currentMemberRef.current?.status !== 'approved') {
        setActionError('Sessione non autenticata.');
        return false;
      }
      const actorUid = firebaseUserRef.current.uid;
      const actorClientId = clientIdRef.current;
      const actorMember = currentMemberRef.current;
      const actorIsRootAdmin = Boolean(
        firebaseUserRef.current.emailVerified &&
          isAuthorizedAdminEmail(firebaseUserRef.current.email, DEFAULT_ADMIN_EMAIL)
      );
      const actorRole: UserRole = actorIsRootAdmin ? 'admin' : actorMember.role;
      if (
        !canRolePerformOrderEvent(
          roomStateRef.current,
          actorRole,
          actorIsRootAdmin,
          event,
          actorMember
        )
      ) {
        setActionError('Operazione non consentita per il reparto o i permessi assegnati.');
        return false;
      }
      setActionError('');

      const bypassManagementLock = canBypassManagementLock(actorRole);

      if (event.type === 'admin:catalog_commit') {
        const touchedTabs = getManagementTabsForDraftEvents(event.events);
        if (pendingPatchDomainRef.current === 'closing' && touchedTabs.includes('closing')) {
          await flushPendingRoomPatch();
        }

        if (!bypassManagementLock) {
          for (const lockTab of touchedTabs) {
            const foreign = getForeignManagementLock(
              roomStateRef.current,
              lockTab,
              actorUid,
              actorClientId
            );
            if (foreign) {
              setActionError(formatForeignManagementLockError(foreign));
              return false;
            }
          }
        }

        const commitPrevState = roomStateRef.current;
        const commitNextState = applyOrderEvent(commitPrevState, event);
        if (commitNextState === commitPrevState) {
          return true;
        }

        // For non-admin Intermedio users, firestore.rules separates catalog/closing/access branches
        const needsDomainSplit =
          !actorIsRootAdmin &&
          actorRole !== 'admin' &&
          splitCatalogDraftByFirestoreDomain(event.events).length > 1;

        if (navigator.onLine && !quotaExhaustedRef.current) {
          const groups = needsDomainSplit
            ? splitCatalogDraftByFirestoreDomain(event.events)
            : [event.events];

          for (const groupEvents of groups) {
            const txRes = await commitCatalogEventsTransactional(
              groupEvents,
              actorUid,
              actorClientId,
              roomCode,
              actorIsRootAdmin,
              bypassManagementLock
            );
            if (!txRes.ok) {
              if (txRes.foreignLock) {
                setActionError(formatForeignManagementLockError(txRes.foreignLock));
                return false;
              }
              if (txRes.fallbackNeeded) {
                const fallbackEvent: OrderEvent = {
                  type: 'admin:catalog_commit',
                  events: groupEvents,
                };
                const base = roomStateRef.current;
                const next = applyOrderEvent(base, fallbackEvent);
                if (next === base) continue;
                const patch = getPatchFieldsForEvent(fallbackEvent, next, base);
                if (Object.keys(patch).length === 0) continue;
                setRoomState(next);
                roomStateRef.current = next;
                safeSetLocalStorage(`${CACHE_PREFIX}${roomCode}`, JSON.stringify(next));
                const repairedOk = await commitRoomPatchWithRecovery(
                  sanitizeFirestorePayload(patch),
                  roomCode
                );
                if (!repairedOk) return false;
                continue;
              }
              return false;
            }
          }
          return true;
        }

        if (needsDomainSplit) {
          const domainGroups = splitCatalogDraftByFirestoreDomain(event.events);
          let rollingState = commitPrevState;
          for (const groupEvents of domainGroups) {
            const groupEvent: OrderEvent = { type: 'admin:catalog_commit', events: groupEvents };
            const groupNext = applyOrderEvent(rollingState, groupEvent);
            if (groupNext === rollingState) continue;
            const groupPatch = getPatchFieldsForEvent(groupEvent, groupNext, rollingState);
            if (Object.keys(groupPatch).length === 0) continue;

            setRoomState(groupNext);
            roomStateRef.current = groupNext;
            safeSetLocalStorage(`${CACHE_PREFIX}${roomCode}`, JSON.stringify(groupNext));
            const ok = await commitRoomPatchWithRecovery(
              sanitizeFirestorePayload(groupPatch),
              roomCode
            );
            if (!ok) return false;
            rollingState = groupNext;
          }
          return true;
        }

        const commitPatch = getPatchFieldsForEvent(event, commitNextState, commitPrevState);
        if (Object.keys(commitPatch).length === 0) {
          return true;
        }
        setRoomState(commitNextState);
        roomStateRef.current = commitNextState;
        safeSetLocalStorage(`${CACHE_PREFIX}${roomCode}`, JSON.stringify(commitNextState));
        return await commitRoomPatchWithRecovery(sanitizeFirestorePayload(commitPatch), roomCode);
      }

      const directManagementTab = getManagementTabForOrderEvent(event);
      if (directManagementTab && !bypassManagementLock) {
        const foreign = getForeignManagementLock(
          roomStateRef.current,
          directManagementTab,
          actorUid,
          actorClientId
        );
        if (foreign) {
          setActionError(formatForeignManagementLockError(foreign));
          return false;
        }
      }

      const prevState = roomStateRef.current;
      const nextState = applyOrderEvent(prevState, event);
      if (nextState === prevState) {
        return true;
      }

      const isDebouncedEvent =
        ((event.type === 'order:set_qty' ||
          event.type === 'closing:set_count' ||
          event.type === 'pane:set_pappa_pomodoro' ||
          event.type === 'pane:set_altro_pane' ||
          event.type === 'pane:altro_item_add' ||
          event.type === 'pane:altro_item_update' ||
          event.type === 'pane:altro_item_delete' ||
          event.type === 'lab:production_add' ||
          event.type === 'lab:production_delete' ||
          event.type === 'dept_stock:set_available') &&
          !('overrideMessage' in event && Boolean(event.overrideMessage)));

      const eventDomain =
        event.type === 'closing:set_count'
          ? 'closing'
          : event.type === 'order:set_qty'
            ? `orders:${event.department || 'negozio'}`
            : event.type === 'pane:set_pappa_pomodoro' ||
                event.type === 'pane:set_altro_pane' ||
                event.type === 'pane:altro_item_add' ||
                event.type === 'pane:altro_item_update' ||
                event.type === 'pane:altro_item_delete'
              ? 'pane'
              : event.type === 'lab:production_add' || event.type === 'lab:production_delete'
                ? 'lab'
                : event.type === 'dept_stock:set_available'
                  ? `dept_stock:${event.department}`
                  : null;

      // Never merge patches across incompatible Firestore rule domains or abort on a stale flush error
      if (!isDebouncedEvent || (pendingPatchDomainRef.current && pendingPatchDomainRef.current !== eventDomain)) {
        await flushPendingRoomPatch();
      }

      setRoomState(nextState);
      roomStateRef.current = nextState;
      safeSetLocalStorage(`${CACHE_PREFIX}${roomCode}`, JSON.stringify(nextState));

      const patch = sanitizeFirestorePayload(getPatchFieldsForEvent(event, nextState, prevState));
      if (Object.keys(patch).length === 0) {
        return true;
      }

      if (isDebouncedEvent && eventDomain) {
        pendingPatchDomainRef.current = eventDomain;
        pendingPatchRef.current = {
          ...(pendingPatchRef.current || {}),
          ...patch,
        };
        if (debounceTimerRef.current !== null) {
          window.clearTimeout(debounceTimerRef.current);
        }
        debounceTimerRef.current = window.setTimeout(() => {
          void flushPendingRoomPatch();
        }, WRITE_DEBOUNCE_MS);
        return true;
      }

      return await commitRoomPatchWithRecovery(patch, roomCode);
    },
    [
      roomCode,
      flushPendingRoomPatch,
      commitRoomPatchWithRecovery,
      commitCatalogEventsTransactional,
    ]
  );

  const resolveMemberRequest = useCallback(
    async (
      memberId: string,
      decision: MemberManagementDecision,
      patchOrRole?: UserRole | MemberPermissionsPatch
    ): Promise<boolean> => {
      if (syncPausedRef.current) {
        setActionError('Aggiornamento obbligatorio disponibile: aggiorna l’app per continuare.');
        return false;
      }
      if (!firebaseUserRef.current) return false;
      setActionError('');

      const actorUid = firebaseUserRef.current.uid;
      const actorCid = clientIdRef.current;
      const actorRole: UserRole = isRootAdminUser
        ? 'admin'
        : currentMemberRef.current?.role || 'base';
      const bypassPermLock = canBypassManagementLock(actorRole);

      if (!bypassPermLock) {
        const localPermLock = getForeignManagementLock(
          roomStateRef.current,
          'permissions',
          actorUid,
          actorCid
        );
        if (localPermLock) {
          setActionError(formatForeignManagementLockError(localPermLock));
          return false;
        }
      }

      const summaryFallback = memberSummariesRef.current[memberId]
        ? mapSummaryToMemberPublic(roomCode, memberSummariesRef.current[memberId])
        : undefined;
      const targetMember = members.find((m) => m.id === memberId) || summaryFallback;
      if (targetMember && isAuthorizedAdminEmail(targetMember.email, DEFAULT_ADMIN_EMAIL)) {
        return false;
      }

      const memberRef = doc(db, 'rooms', roomCode, 'members', memberId);
      const roomRef = doc(db, 'rooms', roomCode);
      const presenceRef = doc(db, 'rooms', roomCode, 'meta', 'presence');
      const memberPath = `rooms/${roomCode}/members/${memberId}`;

      try {
        if (!bypassPermLock && navigator.onLine) {
          const freshRoomSnap = await getDoc(roomRef);
          if (freshRoomSnap.exists()) {
            const checkNowMs = Date.now();
            const freshLocks = pruneExpiredManagementLocks(
              (freshRoomSnap.data() as Record<string, unknown>)
                .managementLocks as RoomState['managementLocks'],
              checkNowMs,
              MANAGEMENT_LOCK_CLOCK_SKEW_BUFFER_MS,
              actorUid,
              actorCid
            );
            const freshPermLock = getForeignManagementLock(
              { managementLocks: freshLocks },
              'permissions',
              actorUid,
              actorCid,
              checkNowMs - MANAGEMENT_LOCK_CLOCK_SKEW_BUFFER_MS
            );
            if (freshPermLock) {
              setActionError(formatForeignManagementLockError(freshPermLock));
              return false;
            }
          }
        }

        const batch = writeBatch(db);

        if (decision === 'delete') {
          batch.delete(memberRef);
          batch.update(roomRef, {
            [`memberSummaries.${memberId}`]: deleteField(),
            updatedAt: serverTimestamp(),
          });
          await batch.commit();

          // Clean up any online presence tabs belonging to deleted uid
          try {
            const presenceSnap = await getDoc(presenceRef);
            if (presenceSnap.exists()) {
              const users = (presenceSnap.data()?.users || {}) as Record<
                string,
                FirestorePresenceEntry
              >;
              const removePatch: Record<string, unknown> = {};
              let hasRemovals = false;
              for (const [cid, entry] of Object.entries(users)) {
                if (entry?.uid === memberId) {
                  removePatch[`users.${cid}`] = deleteField();
                  hasRemovals = true;
                }
              }
              if (hasRemovals) {
                removePatch.roomCode = roomCode;
                removePatch.updatedAt = serverTimestamp();
                await updateDoc(presenceRef, removePatch).catch(() => {});
              }
            }
          } catch {
            // Non-blocking cleanup
          }
          return true;
        }

        const patch: MemberPermissionsPatch =
          typeof patchOrRole === 'string'
            ? { role: patchOrRole }
            : patchOrRole || {};

        let nextRole: UserRole = patch.role
          ? normalizeAccessLevel(patch.role)
          : targetMember?.role || 'base';

        // Non-root room admins cannot elevate another member to Admin; Intermedio managers only touch Base
        if (!isRootAdminUser && currentMemberRef.current?.role !== 'admin') {
          nextRole = 'base';
        } else if (!isRootAdminUser && nextRole === 'admin') {
          nextRole = 'intermedio';
        }

        const currentLists = targetMember?.allowedLists || ['negozio'];
        const nextAllowedLists: DepartmentListKey[] =
          nextRole === 'admin'
            ? [...ALL_DEPARTMENT_LISTS]
            : normalizeDepartmentLists(patch.allowedLists, currentLists);

        const nextCanAccessOrders: boolean =
          nextRole === 'admin'
            ? true
            : typeof patch.canAccessOrders === 'boolean'
              ? patch.canAccessOrders
              : targetMember?.canAccessOrders ?? true;

        const nextStatus: MemberStatus =
          decision === 'role_update' || decision === 'permissions_update'
            ? targetMember?.status === 'pending'
              ? 'pending'
              : targetMember?.status === 'rejected'
                ? 'rejected'
                : targetMember?.status === 'expelled'
                  ? 'expelled'
                  : 'approved'
            : decision;

        const actorCanEditCustomPrivileges =
          isRootAdminUser || currentMemberRef.current?.role === 'admin';

        // Build minimal partial update so untouched fields (e.g. legacy roles or permissions_update) never trigger false rules conflicts
        const memberUpdatePayload: Record<string, unknown> = {
          updatedAt: serverTimestamp(),
        };
        if (decision !== 'permissions_update') {
          memberUpdatePayload.status = nextStatus;
        }
        if (patch.role !== undefined || (nextRole === 'admin' && targetMember?.role !== 'admin')) {
          memberUpdatePayload.role = nextRole;
        }
        if (patch.allowedLists !== undefined || (patch.role !== undefined && nextRole === 'admin')) {
          memberUpdatePayload.allowedLists = nextAllowedLists;
        }
        if (
          typeof patch.canAccessOrders === 'boolean' ||
          (patch.role !== undefined && nextRole === 'admin')
        ) {
          memberUpdatePayload.canAccessOrders = nextCanAccessOrders;
        }

        let resolvedCustomForSummary: SpecialPrivilege[] | undefined;
        if (actorCanEditCustomPrivileges) {
          if (patch.customPrivileges === null || (patch.role !== undefined && nextRole !== 'intermedio')) {
            memberUpdatePayload.customPrivileges = deleteField();
            resolvedCustomForSummary = undefined;
          } else if (Array.isArray(patch.customPrivileges)) {
            const normalizedCustom = normalizeSpecialPrivileges(patch.customPrivileges);
            memberUpdatePayload.customPrivileges = normalizedCustom;
            resolvedCustomForSummary = normalizedCustom;
          } else if (
            nextRole === 'intermedio' &&
            Array.isArray(targetMember?.customPrivileges)
          ) {
            resolvedCustomForSummary = normalizeSpecialPrivileges(
              targetMember.customPrivileges
            );
          }
        }

        const summaryEntry: MemberSummaryEntry = {
          uid: memberId,
          name: targetMember?.name || 'Utente',
          role: nextRole,
          status: nextStatus,
          allowedLists: nextAllowedLists,
          canAccessOrders: nextCanAccessOrders,
          ...(resolvedCustomForSummary ? { customPrivileges: resolvedCustomForSummary } : {}),
          updatedAtMs: Date.now(),
        };

        batch.update(memberRef, sanitizeFirestorePayload(memberUpdatePayload));
        batch.update(
          roomRef,
          sanitizeFirestorePayload({
            [`memberSummaries.${memberId}`]: summaryEntry,
            updatedAt: serverTimestamp(),
          })
        );

        await batch.commit();
        return true;
      } catch (error) {
        if (isQuotaExceededError(error)) {
          quotaExhaustedRef.current = true;
        }
        setActionError(formatFirestoreWriteErrorMessage(error, 'permessi team'));
        try {
          handleFirestoreError(error, OperationType.WRITE, memberPath);
        } catch {
          // Structured error already logged
        }
        return false;
      }
    },
    [roomCode, members, isRootAdminUser]
  );

  const kickUser = useCallback(
    async (targetClientId: string, targetMemberId?: string) => {
      if (!firebaseUserRef.current) return;
      setActionError('');
      const presenceRef = doc(db, 'rooms', roomCode, 'meta', 'presence');

      try {
        let resolvedMemberId = targetMemberId;
        if (targetClientId) {
          const presenceSnap = await getDoc(presenceRef);
          if (presenceSnap.exists()) {
            const users = (presenceSnap.data()?.users || {}) as Record<
              string,
              FirestorePresenceEntry
            >;
            if (!resolvedMemberId && users[targetClientId]?.uid) {
              resolvedMemberId = users[targetClientId].uid;
            }
          }
          await updateDoc(presenceRef, {
            roomCode,
            [`users.${targetClientId}`]: deleteField(),
            updatedAt: serverTimestamp(),
          }).catch(() => {});
        }

        if (resolvedMemberId) {
          await resolveMemberRequest(resolvedMemberId, 'expelled');
        }
      } catch (error) {
        setActionError('Impossibile espellere l’utente.');
        handleFirestoreError(error, OperationType.UPDATE, `rooms/${roomCode}/meta/presence`);
      }
    },
    [roomCode, resolveMemberRequest]
  );

  const changeRoomCode = useCallback(
    (rawCode: string) => {
      const nextCode = normalizeRoomCode(rawCode);
      if (nextCode === roomCode) return;
      void releaseManagementLock([...MANAGEMENT_LOCK_TABS], roomCode);
      safeSetLocalStorage(ROOM_STORAGE_KEY, nextCode);
      try {
        const url = new URL(window.location.href);
        url.searchParams.set('room', nextCode);
        window.history.replaceState({}, '', url.toString());
      } catch {
        // Ignore history restrictions in sandboxed webviews
      }
      setRoomCodeState(nextCode);
    },
    [roomCode, releaseManagementLock]
  );

  const syncProfileToFirestore = useCallback(
    async (nextName: string, nextDept: DepartmentListKey) => {
      const user = firebaseUserRef.current;
      if (!user || currentMemberRef.current?.status !== 'approved') return;

      const presenceRef = doc(db, 'rooms', roomCode, 'meta', 'presence');
      try {
        await updateDoc(presenceRef, {
          roomCode,
          [`users.${clientIdRef.current}`]: {
            clientId: clientIdRef.current,
            uid: user.uid,
            name: nextName,
            role: currentMemberRef.current.role,
            department: nextDept,
            updatedAtMs: Date.now(),
          },
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Ignore transient presence sync errors
      }
    },
    [roomCode]
  );

  const changeDepartment = useCallback(
    (nextDept: DepartmentListKey) => {
      const lists = getEffectiveMemberAllowedLists(currentMemberRef.current);
      if (currentMemberRef.current?.role !== 'admin' && !lists.includes(nextDept)) {
        return;
      }
      setActiveDepartmentState(nextDept);
      activeDepartmentRef.current = nextDept;
      safeSetLocalStorage(DEPT_STORAGE_KEY, nextDept);
      void syncProfileToFirestore(userNameRef.current, nextDept);
    },
    [syncProfileToFirestore]
  );

  const changeUserName = useCallback(
    (rawName: string) => {
      const nextName = rawName.trim().slice(0, 32) || getRoleLabel(accountRole);
      setUserNameState(nextName);
      userNameRef.current = nextName;

      const user = firebaseUserRef.current;
      if (user && currentMemberRef.current?.status === 'approved') {
        if (isEffectiveAdmin) {
          void updateDoc(doc(db, 'rooms', roomCode, 'members', user.uid), {
            name: nextName,
            updatedAt: serverTimestamp(),
          }).catch(() => {});
        }
        void syncProfileToFirestore(nextName, activeDepartmentRef.current);
      }
    },
    [roomCode, accountRole, isEffectiveAdmin, syncProfileToFirestore]
  );

  const rejoinWithNewSession = useCallback(() => {
    const fresh = createClientId();
    if (typeof window !== 'undefined') {
      safeSetSessionStorage(CLIENT_SESSION_KEY, fresh);
    }
    logout();
    setClientId(fresh);
  }, [logout]);

  const dismissLatestAdminAlert = useCallback(() => {
    setLatestAdminAlert(null);
  }, []);

  const clearActionError = useCallback(() => {
    setActionError('');
  }, []);

  return {
    clientId,
    currentUid: firebaseUser?.uid || '',
    roomCode,
    role: accountRole,
    accountRole,
    activeDepartment,
    allowedLists,
    effectivePrivileges,
    isRootAdminUser,
    isEffectiveAdmin,
    userName,
    userEmail: firebaseUser?.email || currentMember?.email || '',
    signedInEmail: firebaseUser?.email || '',
    currentMember,
    members,
    authInitializing,
    isAuthenticatedApproved,
    adminClaimed,
    adminEmail: roomState.adminEmail || DEFAULT_ADMIN_EMAIL,
    authSubmitting,
    authError,
    suggestExternalBrowser,
    roomState,
    activeUsers,
    syncStatus,
    isLoading,
    actionError,
    clearActionError,
    kickedReason,
    latestAdminAlert,
    dismissLatestAdminAlert,
    submitAuthGate,
    cancelAuthAttempt,
    refreshAuthStatus,
    logout,
    dispatchOrderEvent,
    acquireManagementLock,
    releaseManagementLock,
    syncManagementLocks,
    resolveMemberRequest,
    kickUser,
    changeRoomCode,
    changeDepartment,
    changeUserName,
    rejoinWithNewSession,
  };
}

export { ALL_SPECIAL_PRIVILEGES };
