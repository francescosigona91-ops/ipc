import {
  APP_SECTIONS,
  DEPARTMENT_LISTS,
  SPECIAL_PRIVILEGE_GROUPS,
  USER_ROLES,
  WEEKDAYS,
  type AccessRequest,
  type AdminMessageEntry,
  type AltroPaneItem,
  type AppSection,
  type CatalogDraftEvent,
  type CatalogProduct,
  type ClosingCountEntry,
  type ClosingInventoryItem,
  type DepartmentListKey,
  type DepartmentStockItem,
  type ExportScope,
  type GastronomiaPickLog,
  MANAGEMENT_LOCK_TABS,
  type LabProductionItem,
  type ManagementLockTab,
  type ManagementTabLock,
  type OrderEvent,
  type OrderItem,
  type OrderListLock,
  type PaneState,
  type RoomMemberPublic,
  type RoomState,
  type SoldLogEntry,
  type SpecialPrivilege,
  type Supplier,
  type UserRole,
  type WeekdayKey,
} from '../types/orders.ts';

export const DEFAULT_ADMIN_EMAIL = 'francescosigona91@gmail.com';
export const ALL_DEPARTMENT_LISTS: DepartmentListKey[] = ['negozio', 'laboratorio', 'cucina'];
export const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
export const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
export { MANAGEMENT_LOCK_TABS };
export const MANAGEMENT_LOCK_TTL_MS = 150_000;
export const MANAGEMENT_LOCK_HEARTBEAT_MS = 75_000;
export const MANAGEMENT_LOCK_CLOCK_SKEW_BUFFER_MS = 20_000;
export const CLOSING_BAGUETTE_ID = 'cl-baguette-congelate';
const VALID_DEPARTMENT_SET = new Set<DepartmentListKey>(ALL_DEPARTMENT_LISTS);
const VALID_MANAGEMENT_LOCK_TABS = new Set<ManagementLockTab>(MANAGEMENT_LOCK_TABS);

export const DEFAULT_INTERMEDIATE_PRIVILEGES: SpecialPrivilege[] = [
  'orders_edit',
  'orders_clear',
  'manage_products',
  'manage_suppliers_calendar',
  'manage_closing_catalog',
];

export function normalizeEmail(raw: string | undefined | null): string {
  return (raw || '').trim().toLowerCase();
}

export function isAuthorizedAdminEmail(
  email: string | undefined | null,
  adminEmail: string = DEFAULT_ADMIN_EMAIL
): boolean {
  const expected = normalizeEmail(adminEmail || DEFAULT_ADMIN_EMAIL);
  const actual = normalizeEmail(email);
  return Boolean(expected && actual && actual === expected);
}

export function normalizeAccessLevel(raw: unknown): UserRole {
  if (raw === 'admin' || raw === 'intermedio' || raw === 'base') {
    return raw;
  }
  return 'base';
}

export function inferDefaultAllowedListsFromLegacyRole(rawRole: unknown): DepartmentListKey[] {
  if (rawRole === 'admin') return [...ALL_DEPARTMENT_LISTS];
  if (rawRole === 'laboratorio' || rawRole === 'negozio' || rawRole === 'cucina') {
    return [rawRole];
  }
  return ['negozio'];
}

export function normalizeDepartmentLists(
  raw: unknown,
  fallback: DepartmentListKey[] = ['negozio']
): DepartmentListKey[] {
  if (!Array.isArray(raw)) return [...fallback];
  const unique = new Set<DepartmentListKey>();
  for (const entry of raw) {
    if (typeof entry === 'string' && VALID_DEPARTMENT_SET.has(entry as DepartmentListKey)) {
      unique.add(entry as DepartmentListKey);
    }
  }
  const result = Array.from(unique);
  return result.length > 0 ? result : [...fallback];
}

export function getDepartmentLabel(dept: DepartmentListKey): string {
  return DEPARTMENT_LISTS.find((d) => d.id === dept)?.label || 'Negozio';
}

export function getDepartmentShortLabel(dept: DepartmentListKey): string {
  return DEPARTMENT_LISTS.find((d) => d.id === dept)?.shortLabel || 'Negozio';
}

export function parseQuantityInput(raw: string): number {
  const normalized = raw.trim().replace(/,/g, '.');
  if (!normalized) return 0;

  const mixedMatch = normalized.match(/^(\d+)\s+(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/);
  if (mixedMatch) {
    const whole = Number(mixedMatch[1]);
    const num = Number(mixedMatch[2]);
    const den = Number(mixedMatch[3]);
    if (!Number.isFinite(whole) || !Number.isFinite(num) || !Number.isFinite(den) || den <= 0) {
      return 0;
    }
    const result = whole + num / den;
    return Number.isFinite(result) && result > 0 ? Math.round(result * 100) / 100 : 0;
  }

  const fractionMatch = normalized.match(/^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/);
  if (fractionMatch) {
    const num = Number(fractionMatch[1]);
    const den = Number(fractionMatch[2]);
    if (!Number.isFinite(num) || !Number.isFinite(den) || den <= 0) {
      return 0;
    }
    const result = num / den;
    return Number.isFinite(result) && result > 0 ? Math.round(result * 100) / 100 : 0;
  }

  const parsed = Number(normalized);
  if (!Number.isFinite(parsed) || parsed <= 0) return 0;
  return Math.round(parsed * 100) / 100;
}

export function parseOrderQuantityInput(raw: string): {
  quantity: number;
  quantityText?: 'ok';
} {
  const trimmed = raw.trim();
  if (!trimmed) return { quantity: 0 };
  if (/^ok$/i.test(trimmed)) {
    return { quantity: 1, quantityText: 'ok' };
  }
  return { quantity: parseQuantityInput(trimmed) };
}

export function formatOrderItemQuantity(
  item: Pick<OrderItem, 'quantity' | 'quantityText' | 'unit'>
): string {
  if (item.quantityText === 'ok') {
    return 'OK';
  }
  return `${item.quantity} ${item.unit}`;
}

export function normalizeRoomCode(raw: string): string {
  const cleaned = raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24);
  return cleaned.length >= 2 ? cleaned : 'GENERALE';
}

export function getWeekdayKeyFromDate(date: Date = new Date()): WeekdayKey {
  const jsDay = date.getDay();
  const map: WeekdayKey[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  return map[jsDay];
}

export function getWeekdayLabel(key: WeekdayKey): string {
  return WEEKDAYS.find((d) => d.key === key)?.label || 'Oggi';
}

export function getRoleLabel(role: UserRole): string {
  return USER_ROLES.find((r) => r.id === role)?.label || 'Base';
}

export function getSectionLabel(section: AppSection): string {
  return APP_SECTIONS.find((s) => s.id === section)?.label || section;
}

export const ALL_SPECIAL_PRIVILEGES: SpecialPrivilege[] = SPECIAL_PRIVILEGE_GROUPS.flatMap(
  (g) => g.items.map((item) => item.id)
);

export const MANAGEMENT_PRIVILEGES: SpecialPrivilege[] = [
  'manage_products',
  'manage_suppliers_calendar',
  'manage_closing_catalog',
  'manage_access',
  'manage_members',
];

const VALID_SPECIAL_PRIVILEGES = new Set<SpecialPrivilege>(ALL_SPECIAL_PRIVILEGES);

export function normalizeSpecialPrivileges(raw: unknown): SpecialPrivilege[] {
  if (!Array.isArray(raw)) return [...DEFAULT_INTERMEDIATE_PRIVILEGES];
  const unique = new Set<SpecialPrivilege>();
  for (const item of raw) {
    if (typeof item === 'string' && VALID_SPECIAL_PRIVILEGES.has(item as SpecialPrivilege)) {
      unique.add(item as SpecialPrivilege);
    }
  }
  return Array.from(unique);
}

export function isAdminEvent(event: OrderEvent): boolean {
  return event.type.startsWith('admin:');
}

export function getEffectiveMemberAllowedLists(
  member: Pick<RoomMemberPublic, 'role' | 'allowedLists'> | null | undefined
): DepartmentListKey[] {
  if (!member) return ['negozio'];
  if (member.role === 'admin') return [...ALL_DEPARTMENT_LISTS];
  return normalizeDepartmentLists(member.allowedLists, ['negozio']);
}

export function getEffectiveMemberPrivileges(
  state: Pick<RoomState, 'intermediatePrivileges'> | undefined,
  member: Pick<RoomMemberPublic, 'role' | 'customPrivileges'> | null | undefined
): SpecialPrivilege[] {
  if (!member) return [];
  if (member.role === 'admin') return [...ALL_SPECIAL_PRIVILEGES];
  if (member.role !== 'intermedio') return [];
  if (Array.isArray(member.customPrivileges)) {
    return normalizeSpecialPrivileges(member.customPrivileges);
  }
  return normalizeSpecialPrivileges(state?.intermediatePrivileges);
}

export function hasSpecialPrivilege(
  state: Pick<RoomState, 'intermediatePrivileges' | 'permissionsByRole'> | undefined,
  role: UserRole,
  privilege: SpecialPrivilege,
  memberCustomPrivileges?: SpecialPrivilege[]
): boolean {
  if (role === 'admin') return true;
  if (role !== 'intermedio') return false;
  const list = Array.isArray(memberCustomPrivileges)
    ? normalizeSpecialPrivileges(memberCustomPrivileges)
    : state?.intermediatePrivileges || DEFAULT_INTERMEDIATE_PRIVILEGES;
  if (list.includes(privilege)) return true;
  if (privilege === 'orders_edit' && !Array.isArray(memberCustomPrivileges)) {
    return (state?.permissionsByRole?.intermedio || []).includes('orders');
  }
  return false;
}

export function hasAnyManagementPrivilege(
  state: Pick<RoomState, 'intermediatePrivileges' | 'permissionsByRole'> | undefined,
  role: UserRole,
  memberCustomPrivileges?: SpecialPrivilege[]
): boolean {
  if (role === 'admin') return true;
  if (role !== 'intermedio') return false;
  return MANAGEMENT_PRIVILEGES.some((p) =>
    hasSpecialPrivilege(state, role, p, memberCustomPrivileges)
  );
}

export function canAccessGastronomiaSection(
  role: UserRole,
  allowedLists: DepartmentListKey[]
): boolean {
  if (role === 'admin' || role === 'intermedio') return true;
  return allowedLists.includes('negozio') || allowedLists.includes('cucina');
}

export function hasRoleAccess(
  permissionsByRole: Record<UserRole, AppSection[]> | undefined,
  role: UserRole,
  section: AppSection,
  intermediatePrivileges?: SpecialPrivilege[],
  memberOverride?: (Pick<RoomMemberPublic, 'role' | 'canAccessOrders' | 'customPrivileges'> & {
    allowedLists?: DepartmentListKey[];
  }) | null
): boolean {
  if (role === 'admin') return true;
  if (section === 'admin') return false;
  // Pane, WhatsApp export, and Closing Inventory are always available to all approved users
  if (section === 'closing_inventory' || section === 'whatsapp' || section === 'pane') {
    return true;
  }
  if (section === 'gastronomia') {
    if (role === 'intermedio') return true;
    const lists = memberOverride?.allowedLists || ['negozio'];
    return lists.includes('negozio') || lists.includes('cucina');
  }
  if (memberOverride && memberOverride.canAccessOrders === false && section === 'orders') {
    return false;
  }
  if (role === 'intermedio' && section === 'orders') {
    const activePrivs = Array.isArray(memberOverride?.customPrivileges)
      ? memberOverride.customPrivileges
      : intermediatePrivileges;
    if (Array.isArray(activePrivs)) {
      return activePrivs.includes('orders_edit');
    }
    return (permissionsByRole?.intermedio || ['orders']).includes('orders');
  }
  if (!permissionsByRole) return section === 'orders';
  const list = permissionsByRole[role] || ['orders'];
  return list.includes(section);
}

export function canRolePerformOrderEvent(
  state: RoomState,
  role: UserRole,
  isRealAdmin: boolean,
  event: OrderEvent,
  member?: Pick<RoomMemberPublic, 'role' | 'allowedLists' | 'canAccessOrders' | 'customPrivileges'> | null
): boolean {
  if (isRealAdmin || role === 'admin') return true;

  const allowedLists = member
    ? getEffectiveMemberAllowedLists({ role, allowedLists: member.allowedLists })
    : [...ALL_DEPARTMENT_LISTS];
  const memberCustomPrivs = member?.customPrivileges;
  const canOrders = hasRoleAccess(
    state.permissionsByRole,
    role,
    'orders',
    state.intermediatePrivileges,
    member
  );

  switch (event.type) {
    case 'admin:intermediate_privileges_set':
    case 'admin:gastronomia_reset':
    case 'admin:set_pin':
    case 'messages:mark_read':
    case 'messages:mark_all_read':
    case 'messages:delete':
      return false;
    case 'admin:product_add':
    case 'admin:product_update':
    case 'admin:product_delete':
    case 'admin:product_reorder':
    case 'admin:product_move':
      return role === 'intermedio' && hasSpecialPrivilege(state, role, 'manage_products', memberCustomPrivs);
    case 'admin:supplier_create':
    case 'admin:supplier_update':
    case 'admin:supplier_delete':
      return role === 'intermedio' && hasSpecialPrivilege(state, role, 'manage_suppliers_calendar', memberCustomPrivs);
    case 'admin:catalog_commit':
      return (
        Array.isArray(event.events) &&
        event.events.length > 0 &&
        event.events.every((sub) =>
          canRolePerformOrderEvent(state, role, isRealAdmin, sub, member)
        )
      );
    case 'admin:closing_item_add':
    case 'admin:closing_item_delete':
    case 'admin:closing_reset':
      return role === 'intermedio' && hasSpecialPrivilege(state, role, 'manage_closing_catalog', memberCustomPrivs);
    case 'admin:access_resolve':
    case 'admin:permission_toggle':
      return role === 'intermedio' && hasSpecialPrivilege(state, role, 'manage_access', memberCustomPrivs);
    case 'order:clear_supplier':
      if (!allowedLists.includes(event.department)) return false;
      if (role === 'intermedio') {
        return (
          canOrders &&
          hasSpecialPrivilege(state, role, 'orders_clear', memberCustomPrivs)
        );
      }
      return canOrders;
    case 'order:set_qty':
    case 'order:toggle_ordered':
      return canOrders && allowedLists.includes(event.department);
    case 'day:add_extra_supplier':
    case 'day:remove_extra_supplier':
      return canOrders;
    case 'lab:production_add':
    case 'lab:production_delete':
      return allowedLists.includes('laboratorio');
    case 'gastronomia:pick':
      return allowedLists.includes(event.log.targetDepartment);
    case 'dept_stock:set_available':
      return allowedLists.includes(event.department);
    case 'closing:set_count':
    case 'closing:toggle_checked':
    case 'access:request':
    case 'pane:add_baguette_from_lab':
    case 'pane:add_baguette_from_chiusura':
    case 'pane:cook_baguette_from_negozio':
    case 'pane:set_baguette_manual':
    case 'pane:set_pappa_pomodoro':
    case 'pane:set_altro_pane':
    case 'pane:altro_item_add':
    case 'pane:altro_item_update':
    case 'pane:altro_item_delete':
      return true;
    case 'messages:log_override':
      return canOrders;
    case 'messages:prune_expired':
      return false;
    default:
      return false;
  }
}

export function getSupplierProducts(
  supplier: Supplier | undefined,
  department: DepartmentListKey
): CatalogProduct[] {
  if (!supplier) return [];
  if (supplier.productsByDepartment && Array.isArray(supplier.productsByDepartment[department])) {
    return supplier.productsByDepartment[department];
  }
  return Array.isArray(supplier.products) ? supplier.products : [];
}

export function getOrdersForDepartment(
  state: Pick<RoomState, 'ordersByDepartment'>,
  department: DepartmentListKey
): Record<string, OrderItem[]> {
  return state.ordersByDepartment?.[department] || {};
}

export function getOrderLockKey(department: DepartmentListKey, supplierId: string): string {
  return `${department}__${supplierId}`;
}

export function getForeignOrderListLock(
  state: Pick<RoomState, 'ordersByDepartment' | 'orderLocks'>,
  department: DepartmentListKey,
  supplierId: string,
  currentUid: string,
  currentUserName?: string
): OrderListLock | null {
  const items = state.ordersByDepartment?.[department]?.[supplierId] || [];
  const hasActiveItems = items.some((item) => item.quantity > 0);
  if (!hasActiveItems) return null;

  const lockKey = getOrderLockKey(department, supplierId);
  const lock = state.orderLocks?.[lockKey];
  if (lock && lock.editorUid) {
    if (currentUid && lock.editorUid !== currentUid) {
      return lock;
    }
    if (!currentUid && currentUserName && lock.editorName.toLowerCase() !== currentUserName.trim().toLowerCase()) {
      return lock;
    }
    return null;
  }

  // Fallback for legacy compiled lists that predate orderLocks: check requestedByName
  const firstNamedItem = items.find((i) => i.quantity > 0 && i.requestedByName);
  if (firstNamedItem?.requestedByName && currentUserName) {
    if (firstNamedItem.requestedByName.trim().toLowerCase() !== currentUserName.trim().toLowerCase()) {
      return {
        editorUid: `legacy:${firstNamedItem.requestedByName.trim().toLowerCase()}`,
        editorName: firstNamedItem.requestedByName.trim(),
        editorRole: firstNamedItem.requestedBy,
        updatedAtMs: Date.parse(firstNamedItem.updatedAt) || Date.now(),
        updatedAt: firstNamedItem.updatedAt,
      };
    }
  }
  return null;
}

export function isManagementLockTab(value: unknown): value is ManagementLockTab {
  return typeof value === 'string' && VALID_MANAGEMENT_LOCK_TABS.has(value as ManagementLockTab);
}

export function getManagementLockTabLabel(tab: ManagementLockTab): string {
  switch (tab) {
    case 'products':
      return 'Prodotti';
    case 'suppliers':
      return 'Fornitori';
    case 'closing':
      return 'Chiusura';
    case 'permissions':
      return 'Team';
  }
}

export function isManagementLockActive(
  lock: ManagementTabLock | undefined | null,
  nowMs: number = Date.now()
): boolean {
  if (!lock || typeof lock !== 'object') return false;
  if (!lock.holderUid || typeof lock.holderUid !== 'string') return false;
  if (typeof lock.expiresAtMs !== 'number' || !Number.isFinite(lock.expiresAtMs)) return false;
  return lock.expiresAtMs > nowMs;
}

export function isOwnManagementLock(
  lock: ManagementTabLock | undefined | null,
  currentUid: string,
  currentClientId: string
): boolean {
  if (!lock || !currentUid) return false;
  if (lock.holderUid !== currentUid) return false;
  if (!currentClientId) return true;
  return lock.holderClientId === currentClientId;
}

export function getForeignManagementLock(
  state: Pick<RoomState, 'managementLocks'> | undefined,
  tab: ManagementLockTab,
  currentUid: string,
  currentClientId: string,
  nowMs: number = Date.now()
): ManagementTabLock | null {
  const lock = state?.managementLocks?.[tab];
  if (!lock || !isManagementLockActive(lock, nowMs)) {
    return null;
  }
  if (isOwnManagementLock(lock, currentUid, currentClientId)) {
    return null;
  }
  return lock;
}

export function canBypassManagementLock(role: UserRole): boolean {
  return role === 'intermedio';
}

export function isManagementTabBlockedForRole(
  role: UserRole,
  foreignLock: ManagementTabLock | null | undefined
): boolean {
  if (!foreignLock) return false;
  return !canBypassManagementLock(role);
}

const LOCK_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

export function isValidManagementLockShape(
  lock: unknown,
  expectedTab?: ManagementLockTab
): lock is ManagementTabLock {
  if (!lock || typeof lock !== 'object' || Array.isArray(lock)) return false;
  const entry = lock as Record<string, unknown>;
  const keys = Object.keys(entry);
  if (keys.length !== 8) return false;
  if (!isManagementLockTab(entry.tab)) return false;
  if (expectedTab && entry.tab !== expectedTab) return false;
  if (typeof entry.holderUid !== 'string' || !LOCK_ID_REGEX.test(entry.holderUid)) return false;
  if (
    typeof entry.holderClientId !== 'string' ||
    entry.holderClientId.length < 3 ||
    entry.holderClientId.length > 80
  ) {
    return false;
  }
  if (
    typeof entry.holderName !== 'string' ||
    entry.holderName.length < 1 ||
    entry.holderName.length > 40
  ) {
    return false;
  }
  if (
    entry.holderRole !== 'base' &&
    entry.holderRole !== 'intermedio' &&
    entry.holderRole !== 'admin'
  ) {
    return false;
  }
  if (typeof entry.acquiredAtMs !== 'number' || !Number.isFinite(entry.acquiredAtMs)) {
    return false;
  }
  if (typeof entry.expiresAtMs !== 'number' || !Number.isFinite(entry.expiresAtMs)) {
    return false;
  }
  if (
    typeof entry.updatedAt !== 'string' ||
    entry.updatedAt.length < 8 ||
    entry.updatedAt.length > 40
  ) {
    return false;
  }
  return true;
}

export function pruneExpiredManagementLocks(
  locks: RoomState['managementLocks'] | undefined,
  nowMs: number = Date.now(),
  foreignExpirationGraceMs: number = 0,
  ownUid?: string,
  ownClientId?: string
): Partial<Record<ManagementLockTab, ManagementTabLock>> {
  if (!locks || typeof locks !== 'object') return {};
  const graceMs = Math.max(0, foreignExpirationGraceMs);
  const cleaned: Partial<Record<ManagementLockTab, ManagementTabLock>> = {};
  for (const tab of MANAGEMENT_LOCK_TABS) {
    const entry = locks[tab];
    if (!entry || !isValidManagementLockShape(entry, tab)) {
      continue;
    }
    const isOwn = Boolean(ownUid && isOwnManagementLock(entry, ownUid, ownClientId || ''));
    const checkNowMs = isOwn ? nowMs : nowMs - graceMs;
    if (!isManagementLockActive(entry, checkNowMs)) {
      continue;
    }
    // Preserve exact verbatim entry so prevLocks[tab] == nextLocks[tab] holds in firestore.rules
    cleaned[tab] = entry;
  }
  return cleaned;
}

export function buildManagementTabLock(params: {
  tab: ManagementLockTab;
  holderUid: string;
  holderClientId: string;
  holderName: string;
  holderRole: UserRole;
  nowMs?: number;
  ttlMs?: number;
  previousLock?: ManagementTabLock;
}): ManagementTabLock {
  const nowMs = params.nowMs ?? Date.now();
  const ttlMs = params.ttlMs ?? MANAGEMENT_LOCK_TTL_MS;
  const acquiredAtMs =
    params.previousLock &&
    isOwnManagementLock(params.previousLock, params.holderUid, params.holderClientId) &&
    typeof params.previousLock.acquiredAtMs === 'number'
      ? params.previousLock.acquiredAtMs
      : nowMs;
  const cleanClientId = params.holderClientId.trim().slice(0, 80);

  return {
    tab: params.tab,
    holderUid: params.holderUid,
    holderClientId: cleanClientId.length >= 3 ? cleanClientId : 'cli-unknown',
    holderName: params.holderName.trim().slice(0, 40) || getRoleLabel(params.holderRole),
    holderRole: normalizeAccessLevel(params.holderRole),
    acquiredAtMs,
    expiresAtMs: nowMs + ttlMs,
    updatedAt: new Date(nowMs).toISOString(),
  };
}

export function getManagementTabForDraftEvent(
  event: CatalogDraftEvent
): ManagementLockTab {
  switch (event.type) {
    case 'admin:product_add':
    case 'admin:product_update':
    case 'admin:product_delete':
    case 'admin:product_move':
    case 'admin:product_reorder':
      return 'products';
    case 'admin:supplier_create':
    case 'admin:supplier_update':
    case 'admin:supplier_delete':
      return 'suppliers';
    case 'admin:closing_item_add':
    case 'admin:closing_item_delete':
    case 'admin:closing_reset':
      return 'closing';
    case 'admin:intermediate_privileges_set':
    case 'admin:permission_toggle':
    case 'admin:access_resolve':
      return 'permissions';
  }
}

export function getManagementTabsForDraftEvents(
  events: CatalogDraftEvent[]
): ManagementLockTab[] {
  const seen = new Set<ManagementLockTab>();
  for (const ev of events) {
    seen.add(getManagementTabForDraftEvent(ev));
  }
  return Array.from(seen);
}

export function getManagementTabForOrderEvent(
  event: OrderEvent
): ManagementLockTab | null {
  switch (event.type) {
    case 'admin:product_add':
    case 'admin:product_update':
    case 'admin:product_delete':
    case 'admin:product_move':
    case 'admin:product_reorder':
      return 'products';
    case 'admin:supplier_create':
    case 'admin:supplier_update':
    case 'admin:supplier_delete':
      return 'suppliers';
    case 'admin:closing_item_add':
    case 'admin:closing_item_delete':
    case 'admin:closing_reset':
      return 'closing';
    case 'admin:intermediate_privileges_set':
    case 'admin:permission_toggle':
    case 'admin:access_resolve':
      return 'permissions';
    default:
      return null;
  }
}

export function formatForeignManagementLockError(lock: ManagementTabLock): string {
  return `Scheda ${getManagementLockTabLabel(lock.tab)} bloccata: ${lock.holderName} (${getRoleLabel(lock.holderRole)}) ci sta lavorando. Attendi che chiuda la scheda prima di modificare o salvare.`;
}

export function pruneExpiredAdminMessages(
  messages: AdminMessageEntry[] | undefined,
  nowMs: number = Date.now()
): AdminMessageEntry[] {
  if (!Array.isArray(messages)) return [];
  return messages.filter((msg) => {
    if (!msg || typeof msg.createdAtMs !== 'number') return false;
    const expiresAt = typeof msg.expiresAtMs === 'number' ? msg.expiresAtMs : msg.createdAtMs + SEVEN_DAYS_MS;
    return nowMs < expiresAt && nowMs - msg.createdAtMs < SEVEN_DAYS_MS;
  });
}

export function pruneExpiredLabProduction(
  items: LabProductionItem[] | undefined,
  nowMs: number = Date.now()
): LabProductionItem[] {
  if (!Array.isArray(items)) return [];
  return items.filter((item) => {
    if (!item || typeof item !== 'object') return false;
    const createdAtMs = typeof item.createdAtMs === 'number' && Number.isFinite(item.createdAtMs)
      ? item.createdAtMs
      : Date.parse(item.createdAt || '');
    if (!Number.isFinite(createdAtMs) || createdAtMs <= 0) return true;
    const expiresAt =
      typeof item.expiresAtMs === 'number' && Number.isFinite(item.expiresAtMs)
        ? item.expiresAtMs
        : createdAtMs + THIRTY_DAYS_MS;
    return nowMs < expiresAt && nowMs - createdAtMs < THIRTY_DAYS_MS;
  });
}

export function pruneExpiredGastronomiaLogs(
  logs: GastronomiaPickLog[] | undefined,
  nowMs: number = Date.now()
): GastronomiaPickLog[] {
  if (!Array.isArray(logs)) return [];
  return logs.filter((log) => {
    if (!log || typeof log !== 'object') return false;
    const createdAtMs = typeof log.createdAtMs === 'number' && Number.isFinite(log.createdAtMs)
      ? log.createdAtMs
      : Date.parse(log.createdAt || '');
    if (!Number.isFinite(createdAtMs) || createdAtMs <= 0) return true;
    const expiresAt =
      typeof log.expiresAtMs === 'number' && Number.isFinite(log.expiresAtMs)
        ? log.expiresAtMs
        : createdAtMs + THIRTY_DAYS_MS;
    return nowMs < expiresAt && nowMs - createdAtMs < THIRTY_DAYS_MS;
  });
}

export function isLabProductionAvailable(
  item: Pick<LabProductionItem, 'quantity' | 'portions' | 'initialPortions'> | undefined | null
): boolean {
  if (!item) return false;
  if (item.initialPortions > 0) {
    return item.portions > 0;
  }
  return item.quantity > 0 || item.portions > 0;
}

export function pruneExpiredDepartmentStock(
  items: DepartmentStockItem[] | undefined,
  nowMs: number = Date.now()
): DepartmentStockItem[] {
  if (!Array.isArray(items)) return [];
  return items.filter((item) => {
    if (!item || typeof item !== 'object') return false;
    const updatedAtMs = typeof item.updatedAtMs === 'number' && Number.isFinite(item.updatedAtMs)
      ? item.updatedAtMs
      : Date.parse(item.updatedAt || '');
    if (!Number.isFinite(updatedAtMs) || updatedAtMs <= 0) return true;
    const expiresAt =
      typeof item.expiresAtMs === 'number' && Number.isFinite(item.expiresAtMs)
        ? item.expiresAtMs
        : updatedAtMs + THIRTY_DAYS_MS;
    return nowMs < expiresAt && nowMs - updatedAtMs < THIRTY_DAYS_MS;
  });
}

export function pruneExpiredSoldLogs(
  logs: SoldLogEntry[] | undefined,
  nowMs: number = Date.now()
): SoldLogEntry[] {
  if (!Array.isArray(logs)) return [];
  return logs.filter((log) => {
    if (!log || typeof log !== 'object') return false;
    const createdAtMs = typeof log.createdAtMs === 'number' && Number.isFinite(log.createdAtMs)
      ? log.createdAtMs
      : Date.parse(log.createdAt || '');
    if (!Number.isFinite(createdAtMs) || createdAtMs <= 0) return true;
    const expiresAt =
      typeof log.expiresAtMs === 'number' && Number.isFinite(log.expiresAtMs)
        ? log.expiresAtMs
        : createdAtMs + THIRTY_DAYS_MS;
    return nowMs < expiresAt && nowMs - createdAtMs < THIRTY_DAYS_MS;
  });
}

export function isClosingBaguetteItem(item: Pick<ClosingInventoryItem, 'id' | 'name'>): boolean {
  if (item.id === CLOSING_BAGUETTE_ID) return true;
  return item.name.trim().toLowerCase().includes('baguette congelat');
}

export function ensureClosingCatalogHasBaguette(
  catalog: ClosingInventoryItem[]
): ClosingInventoryItem[] {
  if (catalog.some((item) => isClosingBaguetteItem(item))) {
    return catalog;
  }
  return [
    { id: CLOSING_BAGUETTE_ID, name: 'Baguette congelate', unit: 'pz' },
    ...catalog,
  ];
}

export function createDefaultPaneState(nowIso: string = new Date().toISOString()): PaneState {
  const dateKey = getDateKey(new Date());
  return {
    baguetteCongelate: 0,
    panePappaPomodoro: 0,
    altroPaneName: '',
    altroPaneQty: 0,
    altroPaneItems: [],
    baguetteCotteNegozioOggi: 0,
    baguetteLabAggiunteOggi: 0,
    baguetteChiusuraAggiunteOggi: 0,
    dateKey,
    updatedAt: nowIso,
  };
}

export function syncPaneStateForToday(pane: PaneState, todayKey: string): PaneState {
  if (pane.dateKey === todayKey) return pane;
  return {
    ...pane,
    baguetteCotteNegozioOggi: 0,
    baguetteLabAggiunteOggi: 0,
    baguetteChiusuraAggiunteOggi: 0,
    dateKey: todayKey,
  };
}

export function getDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isClosingInventoryTime(date: Date = new Date()): boolean {
  return date.getHours() >= 20;
}

export function shouldTriggerOrderNotification(
  date: Date,
  lastNotifiedDateKey: string | null
): boolean {
  if (date.getDay() === 6) return false;
  if (date.getHours() < 15) return false;
  const todayKey = getDateKey(date);
  return lastNotifiedDateKey !== todayKey;
}

export function getNextOrderNotificationLabel(date: Date = new Date()): string {
  const day = date.getDay();
  const hour = date.getHours();
  if (day === 6) {
    return 'Prossima notifica: Domenica alle 15:00 (Sabato escluso)';
  }
  if (hour < 15) {
    return 'Notifica ordini programmata oggi alle 15:00';
  }
  if (day === 5) {
    return 'Prossima notifica: Domenica alle 15:00 (Sabato escluso)';
  }
  return 'Prossima notifica: domani alle 15:00';
}

export function getSuppliersForDay(
  state: RoomState,
  day: WeekdayKey
): {
  proposed: Supplier[];
  extras: Supplier[];
  availableToAdd: Supplier[];
  activeForDay: Supplier[];
} {
  const proposed = state.suppliers.filter((s) => s.days.includes(day));
  const proposedIds = new Set(proposed.map((s) => s.id));
  const extraIds = new Set((state.extraSuppliersByDay[day] || []).filter((id) => !proposedIds.has(id)));
  const extras = state.suppliers.filter((s) => extraIds.has(s.id));
  const activeIds = new Set([...proposedIds, ...extraIds]);
  const availableToAdd = state.suppliers.filter((s) => !activeIds.has(s.id));

  return {
    proposed,
    extras,
    availableToAdd,
    activeForDay: [...proposed, ...extras],
  };
}

export function getSupplierCompiledCount(
  ordersBySupplier: Record<string, OrderItem[]>,
  supplierId: string
): number {
  const items = ordersBySupplier[supplierId] || [];
  return items.filter((item) => item.quantity > 0).length;
}

export function findMissingSuggestedSuppliers(params: {
  proposedSuppliers: Supplier[];
  activeSuppliersForDay: Supplier[];
  ordersBySupplier: Record<string, OrderItem[]>;
  selectedSupplier?: Supplier;
  scope?: ExportScope;
  department?: DepartmentListKey;
}): Supplier[] {
  const {
    proposedSuppliers,
    activeSuppliersForDay,
    ordersBySupplier,
    selectedSupplier,
    scope = 'day_all',
    department,
  } = params;

  const hasProductsForDept = (sup: Supplier): boolean => {
    if (!department) return true;
    return getSupplierProducts(sup, department).length > 0 || (ordersBySupplier[sup.id] || []).length > 0;
  };

  const uniqueSuggested = new Map<string, Supplier>();
  for (const sup of activeSuppliersForDay) {
    if (hasProductsForDept(sup)) {
      uniqueSuggested.set(sup.id, sup);
    }
  }
  for (const sup of proposedSuppliers) {
    if (!uniqueSuggested.has(sup.id) && hasProductsForDept(sup)) {
      uniqueSuggested.set(sup.id, sup);
    }
  }

  const missing: Supplier[] = [];
  if (
    scope === 'supplier' &&
    selectedSupplier &&
    hasProductsForDept(selectedSupplier) &&
    getSupplierCompiledCount(ordersBySupplier, selectedSupplier.id) === 0
  ) {
    missing.push(selectedSupplier);
  }

  for (const sup of uniqueSuggested.values()) {
    if (missing.some((m) => m.id === sup.id)) continue;
    if (getSupplierCompiledCount(ordersBySupplier, sup.id) === 0) {
      missing.push(sup);
    }
  }

  return missing;
}

export function getDayOrderChecklistProgress(
  suggestedSuppliers: Supplier[],
  ordersBySupplier: Record<string, OrderItem[]>,
  department?: DepartmentListKey
): {
  total: number;
  compiled: number;
  missing: Supplier[];
} {
  const unique = new Map<string, Supplier>();
  for (const sup of suggestedSuppliers) {
    if (department) {
      const hasDeptProducts =
        getSupplierProducts(sup, department).length > 0 || (ordersBySupplier[sup.id] || []).length > 0;
      if (!hasDeptProducts) continue;
    }
    unique.set(sup.id, sup);
  }
  const list = Array.from(unique.values());
  const missing = list.filter(
    (sup) => getSupplierCompiledCount(ordersBySupplier, sup.id) === 0
  );
  return {
    total: list.length,
    compiled: list.length - missing.length,
    missing,
  };
}

export function validateProductName(name: string): { valid: true; name: string } | { valid: false; error: string } {
  const cleaned = name.trim();
  if (cleaned.length < 1) {
    return { valid: false, error: 'Inserisci il nome del prodotto.' };
  }
  if (cleaned.length > 80) {
    return { valid: false, error: 'Il nome non può superare 80 caratteri.' };
  }
  return { valid: true, name: cleaned };
}

export function validateSupplierName(name: string): { valid: true; name: string } | { valid: false; error: string } {
  const cleaned = name.trim();
  if (cleaned.length < 2) {
    return { valid: false, error: 'Inserisci il nome del fornitore (almeno 2 caratteri).' };
  }
  if (cleaned.length > 60) {
    return { valid: false, error: 'Il nome del fornitore non può superare 60 caratteri.' };
  }
  return { valid: true, name: cleaned };
}

export function formatSupplierWhatsAppText(
  supplier: Supplier,
  items: OrderItem[],
  options: { onlyPending?: boolean; date?: Date; department?: DepartmentListKey } = {}
): string {
  const onlyPending = options.onlyPending ?? true;
  const dateObj = options.date ?? new Date();
  const dateStr = dateObj.toLocaleDateString('it-IT', {
    weekday: 'long',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  const formattedDate = dateStr.charAt(0).toUpperCase() + dateStr.slice(1);
  const deptSuffix = options.department ? ` (${getDepartmentLabel(options.department).toUpperCase()})` : '';

  const filtered = items.filter((item) => item.quantity > 0 && (!onlyPending || !item.ordered));

  const lines: string[] = [
    `*ORDINE ${supplier.name.toUpperCase()}${deptSuffix}*`,
    formattedDate,
    '',
  ];

  if (filtered.length === 0) {
    lines.push('Nessun prodotto da ordinare.');
    return lines.join('\n');
  }

  for (const item of filtered) {
    lines.push(`${item.name}: ${formatOrderItemQuantity(item)}`);
  }

  return lines.join('\n');
}

export function formatDayWhatsAppText(
  suppliers: Supplier[],
  ordersBySupplier: Record<string, OrderItem[]>,
  day: WeekdayKey,
  options: { onlyPending?: boolean; date?: Date; department?: DepartmentListKey } = {}
): string {
  const onlyPending = options.onlyPending ?? true;
  const dateObj = options.date ?? new Date();
  const dateStr = dateObj.toLocaleDateString('it-IT', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  const deptTag = options.department ? ` ${getDepartmentLabel(options.department).toUpperCase()}` : '';

  const blocks: string[] = [
    `*RIEPILOGO ORDINI${deptTag} — ${getWeekdayLabel(day).toUpperCase()} (${dateStr})*`,
    '',
  ];
  let totalProducts = 0;

  for (const supplier of suppliers) {
    const items = (ordersBySupplier[supplier.id] || []).filter(
      (item) => item.quantity > 0 && (!onlyPending || !item.ordered)
    );
    if (items.length === 0) continue;

    blocks.push(`*${supplier.name}*`);
    for (const item of items) {
      blocks.push(`${item.name}: ${formatOrderItemQuantity(item)}`);
      totalProducts += 1;
    }
    blocks.push('');
  }

  if (totalProducts === 0) {
    blocks.push('Nessun prodotto da ordinare per i fornitori selezionati.');
  }

  return blocks.join('\n').trimEnd();
}

export function formatClosingInventoryText(
  catalog: ClosingInventoryItem[],
  counts: Record<string, ClosingCountEntry>,
  date: Date = new Date()
): string {
  const dateStr = date.toLocaleDateString('it-IT', {
    weekday: 'long',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  const formattedDate = dateStr.charAt(0).toUpperCase() + dateStr.slice(1);
  const lines: string[] = ['*INVENTARIO CHIUSURA*', formattedDate, ''];

  if (catalog.length === 0) {
    lines.push('Nessuna voce configurata.');
    return lines.join('\n');
  }

  for (const item of catalog) {
    const entry = counts[item.id];
    const qty = entry ? entry.quantity : 0;
    const status = entry?.checked ? ' (verificato)' : '';
    lines.push(`${item.name}: ${qty} ${item.unit}${status}`);
  }

  return lines.join('\n');
}

function roundQty(val: number): number {
  return Math.max(0, Math.round(val * 100) / 100);
}

function updateOrderLockOnMutation(
  currentLocks: Record<string, OrderListLock>,
  department: DepartmentListKey,
  supplierId: string,
  nextItems: OrderItem[],
  actorUid: string | undefined,
  actorName: string | undefined,
  actorRole: UserRole | undefined,
  nowIso: string
): Record<string, OrderListLock> {
  const lockKey = getOrderLockKey(department, supplierId);
  const nextLocks = { ...(currentLocks || {}) };
  const hasAnyActive = nextItems.some((item) => item.quantity > 0);

  if (!hasAnyActive) {
    delete nextLocks[lockKey];
    return nextLocks;
  }

  if (actorUid && actorName) {
    nextLocks[lockKey] = {
      editorUid: actorUid,
      editorName: actorName.trim().slice(0, 40) || 'Utente',
      editorRole: actorRole || 'base',
      updatedAtMs: Date.now(),
      updatedAt: nowIso,
    };
  }
  return nextLocks;
}

function appendOverrideMessageIfPresent(
  messages: AdminMessageEntry[] | undefined,
  overrideMessage: AdminMessageEntry | undefined
): AdminMessageEntry[] {
  const pruned = pruneExpiredAdminMessages(messages);
  if (!overrideMessage) return pruned;
  if (pruned.some((m) => m.id === overrideMessage.id)) return pruned;
  return [overrideMessage, ...pruned];
}

export function applyOrderEvent(state: RoomState, event: OrderEvent): RoomState {
  const now = new Date().toISOString();
  const todayKey = getDateKey();

  switch (event.type) {
    case 'order:set_qty': {
      const dept = event.department || 'negozio';
      const deptOrders = state.ordersByDepartment[dept] || {};
      const currentItems = deptOrders[event.supplierId] || [];
      const isOk = event.quantityText === 'ok';
      const roundedQty = isOk ? 1 : roundQty(event.quantity);
      const existingIdx = currentItems.findIndex((i) => i.productId === event.productId);

      if (roundedQty <= 0 && existingIdx < 0 && !event.overrideMessage) {
        return state;
      }

      if (roundedQty > 0 && existingIdx >= 0 && !event.overrideMessage) {
        const existing = currentItems[existingIdx];
        const existingIsOk = existing.quantityText === 'ok';
        const lockKey = getOrderLockKey(dept, event.supplierId);
        const existingLock = state.orderLocks?.[lockKey];
        const cleanActorName = event.requestedByName
          ? event.requestedByName.trim().slice(0, 40) || 'Utente'
          : '';
        const lockAlreadyMatches =
          !event.actorUid ||
          !event.requestedByName ||
          (existingLock?.editorUid === event.actorUid &&
            existingLock?.editorName === cleanActorName);

        if (
          existing.quantity === roundedQty &&
          existingIsOk === isOk &&
          existing.name === event.name &&
          existing.unit === event.unit &&
          (event.requestedByName === undefined || existing.requestedByName === event.requestedByName) &&
          lockAlreadyMatches
        ) {
          return state;
        }
      }

      let nextItems: OrderItem[];
      if (roundedQty <= 0) {
        nextItems = currentItems.filter((i) => i.productId !== event.productId);
      } else if (existingIdx >= 0) {
        nextItems = currentItems.map((item, idx) => {
          if (idx !== existingIdx) return item;
          const resolvedName = event.requestedByName ?? item.requestedByName;
          const { quantityText: _prevQtyText, ...restItem } = item;
          return {
            ...restItem,
            name: event.name,
            unit: event.unit,
            quantity: roundedQty,
            ...(isOk ? { quantityText: 'ok' as const } : {}),
            requestedBy: event.requestedBy,
            ...(typeof resolvedName === 'string' && resolvedName
              ? { requestedByName: resolvedName }
              : {}),
            updatedAt: event.updatedAt || now,
          };
        });
      } else {
        const newItem: OrderItem = {
          id: `ord-${event.productId}`,
          productId: event.productId,
          name: event.name,
          quantity: roundedQty,
          ...(isOk ? { quantityText: 'ok' as const } : {}),
          unit: event.unit,
          ordered: false,
          requestedBy: event.requestedBy,
          ...(typeof event.requestedByName === 'string' && event.requestedByName
            ? { requestedByName: event.requestedByName }
            : {}),
          updatedAt: event.updatedAt || now,
        };
        nextItems = [...currentItems, newItem];
      }

      const nextLocks = updateOrderLockOnMutation(
        state.orderLocks,
        dept,
        event.supplierId,
        nextItems,
        event.actorUid,
        event.requestedByName,
        event.requestedBy,
        event.updatedAt || now
      );

      return {
        ...state,
        updatedAt: now,
        ordersByDepartment: {
          ...state.ordersByDepartment,
          [dept]: {
            ...deptOrders,
            [event.supplierId]: nextItems,
          },
        },
        orderLocks: nextLocks,
        adminMessages: appendOverrideMessageIfPresent(state.adminMessages, event.overrideMessage),
      };
    }

    case 'order:toggle_ordered': {
      const dept = event.department || 'negozio';
      const deptOrders = state.ordersByDepartment[dept] || {};
      const currentItems = deptOrders[event.supplierId] || [];
      const targetItem = currentItems.find((item) => item.productId === event.productId);
      if (!targetItem && !event.overrideMessage) {
        return state;
      }
      if (targetItem && targetItem.ordered === event.ordered && !event.overrideMessage) {
        const lockKey = getOrderLockKey(dept, event.supplierId);
        const existingLock = state.orderLocks?.[lockKey];
        const cleanActorName = event.requestedByName
          ? event.requestedByName.trim().slice(0, 40) || 'Utente'
          : '';
        const lockAlreadyMatches =
          !event.actorUid ||
          !event.requestedByName ||
          (existingLock?.editorUid === event.actorUid &&
            existingLock?.editorName === cleanActorName);
        if (lockAlreadyMatches) {
          return state;
        }
      }

      const nextItems = currentItems.map((item) =>
        item.productId === event.productId
          ? {
              ...item,
              ordered: event.ordered,
              updatedAt: event.updatedAt || now,
            }
          : item
      );

      const nextLocks = updateOrderLockOnMutation(
        state.orderLocks,
        dept,
        event.supplierId,
        nextItems,
        event.actorUid,
        event.requestedByName,
        event.requestedBy,
        event.updatedAt || now
      );

      return {
        ...state,
        updatedAt: now,
        ordersByDepartment: {
          ...state.ordersByDepartment,
          [dept]: {
            ...deptOrders,
            [event.supplierId]: nextItems,
          },
        },
        orderLocks: nextLocks,
        adminMessages: appendOverrideMessageIfPresent(state.adminMessages, event.overrideMessage),
      };
    }

    case 'order:clear_supplier': {
      const dept = event.department || 'negozio';
      const deptOrders = state.ordersByDepartment[dept] || {};
      const currentItems = deptOrders[event.supplierId] || [];
      const nextItems = event.onlyOrdered ? currentItems.filter((i) => !i.ordered) : [];

      if (nextItems.length === currentItems.length && !event.overrideMessage) {
        return state;
      }

      const nextLocks = updateOrderLockOnMutation(
        state.orderLocks,
        dept,
        event.supplierId,
        nextItems,
        event.actorUid,
        event.requestedByName,
        event.requestedBy,
        event.updatedAt || now
      );

      return {
        ...state,
        updatedAt: now,
        ordersByDepartment: {
          ...state.ordersByDepartment,
          [dept]: {
            ...deptOrders,
            [event.supplierId]: nextItems,
          },
        },
        orderLocks: nextLocks,
        adminMessages: appendOverrideMessageIfPresent(state.adminMessages, event.overrideMessage),
      };
    }

    case 'day:add_extra_supplier': {
      const existing = state.extraSuppliersByDay[event.day] || [];
      if (existing.includes(event.supplierId)) return state;
      if (!state.suppliers.some((s) => s.id === event.supplierId)) return state;
      return {
        ...state,
        updatedAt: now,
        extraSuppliersByDay: {
          ...state.extraSuppliersByDay,
          [event.day]: [...existing, event.supplierId],
        },
      };
    }

    case 'day:remove_extra_supplier': {
      const existing = state.extraSuppliersByDay[event.day] || [];
      if (!existing.includes(event.supplierId)) return state;
      return {
        ...state,
        updatedAt: now,
        extraSuppliersByDay: {
          ...state.extraSuppliersByDay,
          [event.day]: existing.filter((id) => id !== event.supplierId),
        },
      };
    }

    case 'access:request': {
      if (event.request.section === 'admin' || event.request.role === 'admin') {
        return state;
      }
      if (state.accessRequests.some((r) => r.id === event.request.id)) {
        return state;
      }
      const alreadyPending = state.accessRequests.some(
        (r) =>
          r.role === event.request.role &&
          r.section === event.request.section &&
          r.status === 'pending' &&
          r.uid === event.request.uid
      );
      if (alreadyPending) return state;

      return {
        ...state,
        updatedAt: now,
        accessRequests: [event.request, ...state.accessRequests],
      };
    }

    case 'admin:access_resolve': {
      const targetReq = state.accessRequests.find((r) => r.id === event.requestId);
      if (!targetReq || targetReq.section === 'admin') return state;

      const updatedRequests = state.accessRequests.map((r) =>
        r.id === event.requestId ? { ...r, status: event.decision } : r
      );

      let nextPermissions = state.permissionsByRole;
      if (event.decision === 'approved') {
        const currentRolePerms = state.permissionsByRole[targetReq.role] || [];
        if (!currentRolePerms.includes(targetReq.section)) {
          nextPermissions = {
            ...state.permissionsByRole,
            [targetReq.role]: [...currentRolePerms, targetReq.section],
          };
        }
      }

      return {
        ...state,
        updatedAt: now,
        accessRequests: updatedRequests,
        permissionsByRole: nextPermissions,
      };
    }

    case 'admin:permission_toggle': {
      if (event.targetRole === 'admin' || event.section === 'admin') return state;
      const current = state.permissionsByRole[event.targetRole] || [];
      const next = event.enabled
        ? current.includes(event.section)
          ? current
          : [...current, event.section]
        : current.filter((s) => s !== event.section);

      let nextIntermediate = state.intermediatePrivileges || [...DEFAULT_INTERMEDIATE_PRIVILEGES];
      if (event.targetRole === 'intermedio' && event.section === 'orders') {
        nextIntermediate = event.enabled
          ? Array.from(new Set([...nextIntermediate, 'orders_edit']))
          : nextIntermediate.filter((p) => p !== 'orders_edit');
      }

      const roleUnchanged =
        next.length === current.length && next.every((sec, idx) => sec === current[idx]);
      const prevIntermediate = state.intermediatePrivileges || [];
      const intermediateUnchanged =
        nextIntermediate.length === prevIntermediate.length &&
        nextIntermediate.every((p, idx) => p === prevIntermediate[idx]);
      if (roleUnchanged && intermediateUnchanged) {
        return state;
      }

      return {
        ...state,
        updatedAt: now,
        intermediatePrivileges: nextIntermediate,
        permissionsByRole: {
          ...state.permissionsByRole,
          [event.targetRole]: next,
        },
      };
    }

    case 'admin:intermediate_privileges_set': {
      const nextPrivileges = normalizeSpecialPrivileges(event.privileges);
      const currentIntermedioSections = state.permissionsByRole.intermedio || [];
      const hasOrdersEdit = nextPrivileges.includes('orders_edit');
      const nextIntermedioSections: AppSection[] = hasOrdersEdit
        ? Array.from(new Set([...currentIntermedioSections, 'orders', 'pane', 'gastronomia', 'closing_inventory']))
        : currentIntermedioSections.filter((s) => s !== 'orders');

      const prevPrivileges = state.intermediatePrivileges || [];
      const privilegesUnchanged =
        nextPrivileges.length === prevPrivileges.length &&
        nextPrivileges.every((p, idx) => p === prevPrivileges[idx]);
      const sectionsUnchanged =
        nextIntermedioSections.length === currentIntermedioSections.length &&
        nextIntermedioSections.every((s, idx) => s === currentIntermedioSections[idx]);
      if (privilegesUnchanged && sectionsUnchanged && state.schemaVersion === 2) {
        return state;
      }

      return {
        ...state,
        schemaVersion: 2,
        updatedAt: now,
        intermediatePrivileges: nextPrivileges,
        permissionsByRole: {
          ...state.permissionsByRole,
          intermedio: nextIntermedioSections,
        },
      };
    }

    case 'admin:set_pin': {
      const cleanedPin = event.pin.replace(/\s+/g, '').slice(0, 12);
      return {
        ...state,
        updatedAt: now,
        adminPin: cleanedPin,
      };
    }

    case 'closing:set_count': {
      const roundedQty = roundQty(event.quantity);
      const prev = state.closingCounts[event.itemId];
      if ((!prev && roundedQty <= 0) || (prev && prev.quantity === roundedQty)) {
        return state;
      }
      return {
        ...state,
        updatedAt: now,
        closingCounts: {
          ...state.closingCounts,
          [event.itemId]: {
            itemId: event.itemId,
            quantity: roundedQty,
            checked: prev?.checked ?? false,
            updatedBy: event.updatedBy,
            updatedAt: event.updatedAt || now,
          },
        },
      };
    }

    case 'closing:toggle_checked': {
      const prev = state.closingCounts[event.itemId];
      if (Boolean(prev?.checked) === event.checked) {
        return state;
      }
      return {
        ...state,
        updatedAt: now,
        closingCounts: {
          ...state.closingCounts,
          [event.itemId]: {
            itemId: event.itemId,
            quantity: prev?.quantity ?? 0,
            checked: event.checked,
            updatedBy: event.updatedBy,
            updatedAt: event.updatedAt || now,
          },
        },
      };
    }

    case 'admin:closing_item_add': {
      if (state.closingCatalog.some((i) => i.id === event.item.id)) return state;
      return {
        ...state,
        updatedAt: now,
        closingCatalog: [...state.closingCatalog, event.item],
      };
    }

    case 'admin:closing_item_delete': {
      // Protect linked Baguette congelate row from accidental removal
      if (event.itemId === CLOSING_BAGUETTE_ID) return state;
      const nextCounts = { ...state.closingCounts };
      delete nextCounts[event.itemId];
      return {
        ...state,
        updatedAt: now,
        closingCatalog: state.closingCatalog.filter((i) => i.id !== event.itemId),
        closingCounts: nextCounts,
      };
    }

    case 'admin:closing_reset': {
      if (Object.keys(state.closingCounts).length === 0) return state;
      return {
        ...state,
        updatedAt: event.updatedAt || now,
        closingCounts: {},
      };
    }

    case 'admin:supplier_create': {
      if (state.suppliers.some((s) => s.id === event.supplier.id)) return state;
      return {
        ...state,
        updatedAt: now,
        suppliers: [...state.suppliers, event.supplier],
      };
    }

    case 'admin:supplier_update': {
      return {
        ...state,
        updatedAt: now,
        suppliers: state.suppliers.map((s) =>
          s.id === event.supplierId
            ? {
                ...s,
                name: event.name.trim() || s.name,
                days: [...event.days],
              }
            : s
        ),
      };
    }

    case 'admin:supplier_delete': {
      const hasOrdersEntry =
        event.supplierId in (state.ordersByDepartment.negozio || {}) ||
        event.supplierId in (state.ordersByDepartment.laboratorio || {}) ||
        event.supplierId in (state.ordersByDepartment.cucina || {});
      let nextByDept = state.ordersByDepartment;
      if (hasOrdersEntry) {
        nextByDept = {
          negozio: { ...state.ordersByDepartment.negozio },
          laboratorio: { ...state.ordersByDepartment.laboratorio },
          cucina: { ...state.ordersByDepartment.cucina },
        };
        delete nextByDept.negozio[event.supplierId];
        delete nextByDept.laboratorio[event.supplierId];
        delete nextByDept.cucina[event.supplierId];
      }

      const lockKeys = [
        getOrderLockKey('negozio', event.supplierId),
        getOrderLockKey('laboratorio', event.supplierId),
        getOrderLockKey('cucina', event.supplierId),
      ];
      const hasLocksEntry = lockKeys.some((k) => k in state.orderLocks);
      let nextLocks = state.orderLocks;
      if (hasLocksEntry) {
        nextLocks = { ...state.orderLocks };
        for (const k of lockKeys) {
          delete nextLocks[k];
        }
      }

      const hasExtrasEntry = WEEKDAYS.some((d) =>
        (state.extraSuppliersByDay[d.key] || []).includes(event.supplierId)
      );
      let nextExtras = state.extraSuppliersByDay;
      if (hasExtrasEntry) {
        nextExtras = { ...state.extraSuppliersByDay };
        for (const d of WEEKDAYS) {
          nextExtras[d.key] = (nextExtras[d.key] || []).filter((id) => id !== event.supplierId);
        }
      }

      return {
        ...state,
        updatedAt: now,
        suppliers: state.suppliers.filter((s) => s.id !== event.supplierId),
        ordersByDepartment: nextByDept,
        orderLocks: nextLocks,
        extraSuppliersByDay: nextExtras,
      };
    }

    case 'admin:product_add': {
      const dept = event.department || 'negozio';
      return {
        ...state,
        updatedAt: now,
        suppliers: state.suppliers.map((s) => {
          if (s.id !== event.supplierId) return s;
          const existingList = getSupplierProducts(s, dept);
          if (existingList.some((p) => p.id === event.product.id)) return s;
          return {
            ...s,
            productsByDepartment: {
              negozio: getSupplierProducts(s, 'negozio'),
              laboratorio: getSupplierProducts(s, 'laboratorio'),
              cucina: getSupplierProducts(s, 'cucina'),
              [dept]: [...existingList, event.product],
            },
          };
        }),
      };
    }

    case 'admin:product_update': {
      const dept = event.department || 'negozio';
      const cleanName = event.name.trim();
      if (!cleanName) return state;
      const cleanUnit = event.unit.trim() || 'pz';

      const currentSupOrders = state.ordersByDepartment[dept]?.[event.supplierId];
      const hasMatchingOrder = Boolean(
        currentSupOrders?.some((item) => item.productId === event.productId)
      );
      const nextOrdersByDepartment = hasMatchingOrder
        ? {
            ...state.ordersByDepartment,
            [dept]: {
              ...(state.ordersByDepartment[dept] || {}),
              [event.supplierId]: currentSupOrders!.map((item) =>
                item.productId === event.productId
                  ? { ...item, name: cleanName, unit: cleanUnit }
                  : item
              ),
            },
          }
        : state.ordersByDepartment;

      return {
        ...state,
        updatedAt: now,
        suppliers: state.suppliers.map((s) => {
          if (s.id !== event.supplierId) return s;
          const currentDeptProducts = getSupplierProducts(s, dept);
          return {
            ...s,
            productsByDepartment: {
              negozio: getSupplierProducts(s, 'negozio'),
              laboratorio: getSupplierProducts(s, 'laboratorio'),
              cucina: getSupplierProducts(s, 'cucina'),
              [dept]: currentDeptProducts.map((p) =>
                p.id === event.productId ? { ...p, name: cleanName, unit: cleanUnit } : p
              ),
            },
          };
        }),
        ordersByDepartment: nextOrdersByDepartment,
      };
    }

    case 'admin:product_delete': {
      const dept = event.department || 'negozio';
      const currentSupOrders = state.ordersByDepartment[dept]?.[event.supplierId];
      const hasMatchingOrder = Boolean(
        currentSupOrders?.some((item) => item.productId === event.productId)
      );
      const nextOrdersByDepartment = hasMatchingOrder
        ? {
            ...state.ordersByDepartment,
            [dept]: {
              ...(state.ordersByDepartment[dept] || {}),
              [event.supplierId]: currentSupOrders!.filter(
                (item) => item.productId !== event.productId
              ),
            },
          }
        : state.ordersByDepartment;

      return {
        ...state,
        updatedAt: now,
        suppliers: state.suppliers.map((s) => {
          if (s.id !== event.supplierId) return s;
          const currentDeptProducts = getSupplierProducts(s, dept);
          return {
            ...s,
            productsByDepartment: {
              negozio: getSupplierProducts(s, 'negozio'),
              laboratorio: getSupplierProducts(s, 'laboratorio'),
              cucina: getSupplierProducts(s, 'cucina'),
              [dept]: currentDeptProducts.filter((p) => p.id !== event.productId),
            },
          };
        }),
        ordersByDepartment: nextOrdersByDepartment,
      };
    }

    case 'admin:product_move': {
      const fromDept = event.fromDepartment || 'negozio';
      const toDept = event.toDepartment || fromDept;
      if (event.fromSupplierId === event.toSupplierId && fromDept === toDept) {
        return state;
      }

      const sourceSupplier = state.suppliers.find((s) => s.id === event.fromSupplierId);
      const targetSupplier = state.suppliers.find((s) => s.id === event.toSupplierId);
      if (!sourceSupplier || !targetSupplier) return state;

      const sourceList = getSupplierProducts(sourceSupplier, fromDept);
      const movedProduct = sourceList.find((p) => p.id === event.productId);
      if (!movedProduct) return state;

      const nextSuppliers = state.suppliers.map((s) => {
        const neg = getSupplierProducts(s, 'negozio');
        const lab = getSupplierProducts(s, 'laboratorio');
        const cuc = getSupplierProducts(s, 'cucina');
        const byDept: Record<DepartmentListKey, CatalogProduct[]> = {
          negozio: neg,
          laboratorio: lab,
          cucina: cuc,
        };

        if (s.id === event.fromSupplierId) {
          byDept[fromDept] = byDept[fromDept].filter((p) => p.id !== event.productId);
        }
        if (s.id === event.toSupplierId) {
          const destList = byDept[toDept];
          if (!destList.some((p) => p.id === movedProduct.id)) {
            byDept[toDept] = [...destList, movedProduct];
          }
        }

        if (s.id === event.fromSupplierId || s.id === event.toSupplierId) {
          return {
            ...s,
            productsByDepartment: byDept,
          };
        }
        return s;
      });

      const sourceOrders = state.ordersByDepartment?.[fromDept]?.[event.fromSupplierId] || [];
      const matchingOrder = sourceOrders.find((i) => i.productId === event.productId);

      let nextOrdersByDepartment = state.ordersByDepartment;
      let nextLocks = state.orderLocks;

      if (matchingOrder) {
        nextOrdersByDepartment = {
          negozio: { ...(state.ordersByDepartment.negozio || {}) },
          laboratorio: { ...(state.ordersByDepartment.laboratorio || {}) },
          cucina: { ...(state.ordersByDepartment.cucina || {}) },
        };

        const remainingSourceOrders = sourceOrders.filter((i) => i.productId !== event.productId);
        nextOrdersByDepartment[fromDept][event.fromSupplierId] = remainingSourceOrders;

        const sourceLockKey = getOrderLockKey(fromDept, event.fromSupplierId);
        if (!remainingSourceOrders.some((i) => i.quantity > 0) && sourceLockKey in state.orderLocks) {
          nextLocks = { ...state.orderLocks };
          delete nextLocks[sourceLockKey];
        }

        if (matchingOrder.quantity > 0) {
          const targetOrders = nextOrdersByDepartment[toDept][event.toSupplierId] || [];
          if (!targetOrders.some((i) => i.productId === matchingOrder.productId)) {
            nextOrdersByDepartment[toDept][event.toSupplierId] = [...targetOrders, matchingOrder];
          }
        }
      }

      return {
        ...state,
        updatedAt: now,
        suppliers: nextSuppliers,
        ordersByDepartment: nextOrdersByDepartment,
        orderLocks: nextLocks,
      };
    }

    case 'admin:product_reorder': {
      const dept = event.department || 'negozio';
      if (!Array.isArray(event.orderedProductIds) || event.orderedProductIds.length === 0) {
        return state;
      }
      return {
        ...state,
        updatedAt: now,
        suppliers: state.suppliers.map((s) => {
          if (s.id !== event.supplierId) return s;
          const currentDeptProducts = getSupplierProducts(s, dept);
          const productById = new Map(currentDeptProducts.map((p) => [p.id, p]));
          const seen = new Set<string>();
          const reordered: CatalogProduct[] = [];

          for (const pid of event.orderedProductIds) {
            const match = productById.get(pid);
            if (match && !seen.has(pid)) {
              reordered.push(match);
              seen.add(pid);
            }
          }
          for (const orig of currentDeptProducts) {
            if (!seen.has(orig.id)) {
              reordered.push(orig);
              seen.add(orig.id);
            }
          }

          return {
            ...s,
            productsByDepartment: {
              negozio: getSupplierProducts(s, 'negozio'),
              laboratorio: getSupplierProducts(s, 'laboratorio'),
              cucina: getSupplierProducts(s, 'cucina'),
              [dept]: reordered,
            },
          };
        }),
      };
    }

    case 'admin:catalog_commit': {
      if (!Array.isArray(event.events) || event.events.length === 0) return state;
      return event.events.reduce((acc, sub) => applyOrderEvent(acc, sub), state);
    }

    // -------------------------------------------------------------------------
    // PANE & LINKED BAGUETTE CONGELATE
    // -------------------------------------------------------------------------
    case 'pane:add_baguette_from_lab': {
      const added = roundQty(event.quantity);
      if (added <= 0) return state;
      const synced = syncPaneStateForToday(state.paneState, event.dateKey || todayKey);
      return {
        ...state,
        updatedAt: now,
        paneState: {
          ...synced,
          baguetteCongelate: roundQty(synced.baguetteCongelate + added),
          baguetteLabAggiunteOggi: roundQty(synced.baguetteLabAggiunteOggi + added),
          updatedAt: event.updatedAt || now,
          ...(event.actorName ? { updatedByName: event.actorName } : {}),
        },
      };
    }

    case 'pane:add_baguette_from_chiusura': {
      const added = roundQty(event.quantity);
      if (added <= 0) return state;
      const synced = syncPaneStateForToday(state.paneState, event.dateKey || todayKey);
      const prevClosing = state.closingCounts[event.itemId];
      const nextClosingQty = roundQty((prevClosing?.quantity ?? 0) + added);
      return {
        ...state,
        updatedAt: now,
        paneState: {
          ...synced,
          baguetteCongelate: roundQty(synced.baguetteCongelate + added),
          baguetteChiusuraAggiunteOggi: roundQty(synced.baguetteChiusuraAggiunteOggi + added),
          updatedAt: event.updatedAt || now,
          ...(event.actorName ? { updatedByName: event.actorName } : {}),
        },
        closingCounts: {
          ...state.closingCounts,
          [event.itemId]: {
            itemId: event.itemId,
            quantity: nextClosingQty,
            checked: prevClosing?.checked ?? false,
            updatedBy: event.updatedBy,
            updatedAt: event.updatedAt || now,
          },
        },
      };
    }

    case 'pane:cook_baguette_from_negozio': {
      const cooked = roundQty(event.quantity);
      if (cooked <= 0) return state;
      const synced = syncPaneStateForToday(state.paneState, event.dateKey || todayKey);
      return {
        ...state,
        updatedAt: now,
        paneState: {
          ...synced,
          baguetteCongelate: roundQty(synced.baguetteCongelate - cooked),
          baguetteCotteNegozioOggi: roundQty(synced.baguetteCotteNegozioOggi + cooked),
          updatedAt: event.updatedAt || now,
          ...(event.actorName ? { updatedByName: event.actorName } : {}),
        },
      };
    }

    case 'pane:set_baguette_manual': {
      const synced = syncPaneStateForToday(state.paneState, todayKey);
      return {
        ...state,
        updatedAt: now,
        paneState: {
          ...synced,
          baguetteCongelate: roundQty(event.quantity),
          updatedAt: event.updatedAt || now,
          ...(event.actorName ? { updatedByName: event.actorName } : {}),
        },
      };
    }

    case 'pane:set_pappa_pomodoro': {
      const synced = syncPaneStateForToday(state.paneState, todayKey);
      return {
        ...state,
        updatedAt: now,
        paneState: {
          ...synced,
          panePappaPomodoro: roundQty(event.quantity),
          updatedAt: event.updatedAt || now,
          ...(event.actorName ? { updatedByName: event.actorName } : {}),
        },
      };
    }

    case 'pane:set_altro_pane': {
      const synced = syncPaneStateForToday(state.paneState, todayKey);
      return {
        ...state,
        updatedAt: now,
        paneState: {
          ...synced,
          altroPaneName: event.name.slice(0, 80),
          altroPaneQty: roundQty(event.quantity),
          updatedAt: event.updatedAt || now,
          ...(event.actorName ? { updatedByName: event.actorName } : {}),
        },
      };
    }

    case 'pane:altro_item_add': {
      const synced = syncPaneStateForToday(state.paneState, todayKey);
      return {
        ...state,
        updatedAt: now,
        paneState: {
          ...synced,
          altroPaneItems: [event.item, ...synced.altroPaneItems],
          updatedAt: event.updatedAt || now,
        },
      };
    }

    case 'pane:altro_item_update': {
      const synced = syncPaneStateForToday(state.paneState, todayKey);
      return {
        ...state,
        updatedAt: now,
        paneState: {
          ...synced,
          altroPaneItems: synced.altroPaneItems.map((it) =>
            it.id === event.itemId
              ? {
                  ...it,
                  name: event.name.slice(0, 80),
                  quantity: roundQty(event.quantity),
                  updatedAt: event.updatedAt || now,
                }
              : it
          ),
          updatedAt: event.updatedAt || now,
        },
      };
    }

    case 'pane:altro_item_delete': {
      const synced = syncPaneStateForToday(state.paneState, todayKey);
      return {
        ...state,
        updatedAt: now,
        paneState: {
          ...synced,
          altroPaneItems: synced.altroPaneItems.filter((it) => it.id !== event.itemId),
          updatedAt: event.updatedAt || now,
        },
      };
    }

    // -------------------------------------------------------------------------
    // 7-DAY MESSAGES INBOX
    // -------------------------------------------------------------------------
    case 'messages:log_override': {
      const active = pruneExpiredAdminMessages(state.adminMessages, event.nowMs);
      if (active.some((m) => m.id === event.message.id)) return state;
      return {
        ...state,
        updatedAt: now,
        adminMessages: [event.message, ...active],
      };
    }

    case 'messages:mark_read': {
      const active = pruneExpiredAdminMessages(state.adminMessages);
      const targetMsg = active.find((m) => m.id === event.messageId);
      if (active.length === state.adminMessages.length && (!targetMsg || targetMsg.readByAdmin)) {
        return state;
      }
      return {
        ...state,
        updatedAt: now,
        adminMessages: active.map((m) =>
          m.id === event.messageId ? { ...m, readByAdmin: true } : m
        ),
      };
    }

    case 'messages:mark_all_read': {
      const active = pruneExpiredAdminMessages(state.adminMessages);
      if (active.length === state.adminMessages.length && active.every((m) => m.readByAdmin)) {
        return state;
      }
      return {
        ...state,
        updatedAt: now,
        adminMessages: active.map((m) => ({ ...m, readByAdmin: true })),
      };
    }

    case 'messages:delete': {
      const active = pruneExpiredAdminMessages(state.adminMessages);
      if (
        active.length === state.adminMessages.length &&
        !active.some((m) => m.id === event.messageId)
      ) {
        return state;
      }
      return {
        ...state,
        updatedAt: now,
        adminMessages: active.filter((m) => m.id !== event.messageId),
      };
    }

    case 'messages:prune_expired': {
      const active = pruneExpiredAdminMessages(state.adminMessages, event.nowMs);
      if (active.length === state.adminMessages.length) return state;
      return {
        ...state,
        updatedAt: now,
        adminMessages: active,
      };
    }

    // -------------------------------------------------------------------------
    // LABORATORIO DAILY PRODUCTION + GASTRONOMIA WITHDRAWALS & HISTORY
    // -------------------------------------------------------------------------
    case 'lab:production_add': {
      if (!event.item.productName.trim()) return state;
      const baseNowMs = typeof event.item.createdAtMs === 'number' ? event.item.createdAtMs : Date.now();
      const cleanItem: LabProductionItem = {
        ...event.item,
        productName: event.item.productName.trim().slice(0, 80),
        quantity: roundQty(event.item.quantity),
        initialQuantity: roundQty(event.item.initialQuantity),
        portions: roundQty(event.item.portions),
        initialPortions: roundQty(event.item.initialPortions),
        unit: event.item.unit.trim().slice(0, 20) || 'kg',
        expiresAtMs:
          typeof event.item.expiresAtMs === 'number'
            ? event.item.expiresAtMs
            : baseNowMs + THIRTY_DAYS_MS,
      };
      const activeProduction = pruneExpiredLabProduction(state.labProduction);
      return {
        ...state,
        updatedAt: now,
        labProduction: [cleanItem, ...activeProduction],
      };
    }

    case 'lab:production_delete': {
      return {
        ...state,
        updatedAt: now,
        labProduction: state.labProduction.filter((item) => item.id !== event.itemId),
      };
    }

    case 'gastronomia:pick': {
      const pickedQty = roundQty(event.log.quantityPicked);
      const pickedPortions = roundQty(event.log.portionsPicked);
      if (pickedQty <= 0 && pickedPortions <= 0) return state;

      const baseLogMs = typeof event.log.createdAtMs === 'number' ? event.log.createdAtMs : Date.now();
      const cleanLog: GastronomiaPickLog = {
        ...event.log,
        quantityPicked: pickedQty,
        portionsPicked: pickedPortions,
        expiresAtMs:
          typeof event.log.expiresAtMs === 'number'
            ? event.log.expiresAtMs
            : baseLogMs + THIRTY_DAYS_MS,
      };

      const nextProduction = pruneExpiredLabProduction(state.labProduction).map((prod) => {
        if (prod.id !== event.log.productionItemId) return prod;
        const effectiveQtyDecrement =
          pickedQty > 0
            ? pickedQty
            : prod.initialPortions <= 0 && pickedPortions > 0
              ? pickedPortions
              : 0;
        return {
          ...prod,
          quantity: roundQty(prod.quantity - effectiveQtyDecrement),
          portions: roundQty(prod.portions - pickedPortions),
        };
      });

      const activeLogs = pruneExpiredGastronomiaLogs(state.gastronomiaPickLogs);

      const dept = cleanLog.targetDepartment;
      const addedPieces = pickedPortions > 0 ? pickedPortions : pickedQty;
      const currentStockMap = state.departmentStock || { negozio: [], cucina: [] };
      const currentDeptStock = pruneExpiredDepartmentStock(currentStockMap[dept]);
      const stockId = `stk-${dept}-${cleanLog.productionItemId}`;
      const existingIdx = currentDeptStock.findIndex(
        (s) => s.id === stockId || s.productionItemId === cleanLog.productionItemId
      );

      let nextDeptStock: DepartmentStockItem[];
      if (existingIdx >= 0) {
        const existingItem = currentDeptStock[existingIdx];
        const updatedItem: DepartmentStockItem = {
          ...existingItem,
          totalPicked: roundQty(existingItem.totalPicked + addedPieces),
          available: roundQty(existingItem.available + addedPieces),
          updatedAtMs: baseLogMs,
          expiresAtMs: baseLogMs + THIRTY_DAYS_MS,
          updatedAt: cleanLog.createdAt,
          updatedByName: cleanLog.pickedByName,
        };
        nextDeptStock = currentDeptStock.map((it, idx) => (idx === existingIdx ? updatedItem : it));
      } else {
        const newItem: DepartmentStockItem = {
          id: stockId,
          department: dept,
          productionItemId: cleanLog.productionItemId,
          productName: cleanLog.productName,
          unit: 'pz',
          totalPicked: addedPieces,
          available: addedPieces,
          sold: 0,
          updatedAtMs: baseLogMs,
          expiresAtMs: baseLogMs + THIRTY_DAYS_MS,
          updatedAt: cleanLog.createdAt,
          updatedByName: cleanLog.pickedByName,
        };
        nextDeptStock = [newItem, ...currentDeptStock];
      }

      return {
        ...state,
        updatedAt: now,
        labProduction: nextProduction,
        gastronomiaPickLogs: [cleanLog, ...activeLogs],
        departmentStock: {
          negozio: dept === 'negozio' ? nextDeptStock : currentStockMap.negozio || [],
          cucina: dept === 'cucina' ? nextDeptStock : currentStockMap.cucina || [],
        },
      };
    }

    case 'dept_stock:set_available': {
      const dept = event.department;
      const currentStockMap = state.departmentStock || { negozio: [], cucina: [] };
      const currentDeptStock = pruneExpiredDepartmentStock(currentStockMap[dept]);
      const target = currentDeptStock.find((it) => it.id === event.stockItemId);
      if (!target) return state;

      const nextAvail = Math.max(0, roundQty(event.nextAvailable));
      if (nextAvail === target.available) return state;

      const nowMs = typeof event.nowMs === 'number' ? event.nowMs : Date.now();
      const updatedAtIso = event.updatedAt || now;
      const dropDelta = target.available > nextAvail ? roundQty(target.available - nextAvail) : 0;

      const updatedItem: DepartmentStockItem = {
        ...target,
        available: nextAvail,
        sold: dropDelta > 0 ? roundQty(target.sold + dropDelta) : target.sold,
        updatedAtMs: nowMs,
        expiresAtMs: nowMs + THIRTY_DAYS_MS,
        updatedAt: updatedAtIso,
        ...(event.actorName ? { updatedByName: event.actorName.trim().slice(0, 40) } : {}),
      };

      const nextDeptStock = currentDeptStock.map((it) =>
        it.id === event.stockItemId ? updatedItem : it
      );

      let nextSoldLogs = state.soldLogs || [];
      if (dropDelta > 0) {
        const activeSoldLogs = pruneExpiredSoldLogs(state.soldLogs);
        const soldLog: SoldLogEntry = {
          id: `sold-${nowMs}-${Math.random().toString(36).slice(2, 7)}`,
          stockItemId: target.id,
          productionItemId: target.productionItemId,
          productName: target.productName,
          department: dept,
          quantitySold: dropDelta,
          remainingAvailable: nextAvail,
          soldByName: event.actorName?.trim().slice(0, 40) || 'Utente',
          createdAtMs: nowMs,
          expiresAtMs: nowMs + THIRTY_DAYS_MS,
          createdAt: updatedAtIso,
        };
        nextSoldLogs = [soldLog, ...activeSoldLogs];
      }

      return {
        ...state,
        updatedAt: now,
        departmentStock: {
          negozio: dept === 'negozio' ? nextDeptStock : currentStockMap.negozio || [],
          cucina: dept === 'cucina' ? nextDeptStock : currentStockMap.cucina || [],
        },
        soldLogs: nextSoldLogs,
      };
    }

    case 'admin:gastronomia_reset': {
      const currentStockMap = state.departmentStock || { negozio: [], cucina: [] };
      const negStock = currentStockMap.negozio || [];
      const cucStock = currentStockMap.cucina || [];

      if (event.scope === 'venduto') {
        const hasSoldCount =
          negStock.some((it) => it.sold > 0) || cucStock.some((it) => it.sold > 0);
        if (!hasSoldCount && (state.soldLogs || []).length === 0) {
          return state;
        }
        return {
          ...state,
          updatedAt: now,
          departmentStock: {
            negozio: negStock.map((it) => (it.sold > 0 ? { ...it, sold: 0 } : it)),
            cucina: cucStock.map((it) => (it.sold > 0 ? { ...it, sold: 0 } : it)),
          },
          soldLogs: [],
        };
      }

      const hasAnyData =
        (state.labProduction || []).length > 0 ||
        (state.gastronomiaPickLogs || []).length > 0 ||
        negStock.length > 0 ||
        cucStock.length > 0 ||
        (state.soldLogs || []).length > 0;

      if (!hasAnyData) {
        return state;
      }

      return {
        ...state,
        updatedAt: now,
        labProduction: [],
        gastronomiaPickLogs: [],
        departmentStock: {
          negozio: [],
          cucina: [],
        },
        soldLogs: [],
      };
    }
  }
}

export function createDefaultRoomState(roomCode: string): RoomState {
  const normalized = normalizeRoomCode(roomCode);
  const now = new Date().toISOString();

  const suppliers: Supplier[] = [
    {
      id: 'sup-latteria',
      name: 'Latteria Locale',
      days: ['mon', 'wed', 'fri'],
      productsByDepartment: {
        negozio: [
          { id: 'p-neg-latte', name: 'Latte fresco banco bar', unit: 'L' },
          { id: 'p-neg-latte-sl', name: 'Latte senza lattosio', unit: 'L' },
          { id: 'p-neg-panna', name: 'Panna spray caffetteria', unit: 'pz' },
        ],
        laboratorio: [
          { id: 'p-lab-burro', name: 'Burro panetto sfoglia 2kg', unit: 'kg' },
          { id: 'p-lab-panna', name: 'Panna fresca pasticceria', unit: 'L' },
          { id: 'p-lab-ricotta', name: 'Ricotta ovina setacciata', unit: 'kg' },
        ],
        cucina: [
          { id: 'p-cuc-mozzarella', name: 'Mozzarella fiordilatte', unit: 'kg' },
          { id: 'p-cuc-panna', name: 'Panna fresca da cucina', unit: 'L' },
          { id: 'p-cuc-parmigiano', name: 'Parmigiano grattugiato', unit: 'kg' },
        ],
      },
    },
    {
      id: 'sup-torrefazione',
      name: 'Torrefazione Milano',
      days: ['tue', 'fri'],
      productsByDepartment: {
        negozio: [
          { id: 'p-neg-caffe', name: 'Caffè in grani Miscela Bar', unit: 'kg' },
          { id: 'p-neg-dec', name: 'Caffè decaffeinato capsule', unit: 'conf' },
          { id: 'p-neg-zucchero', name: 'Zucchero in bustine', unit: 'conf' },
          { id: 'p-neg-ciocc', name: 'Cioccolata calda monoporzione', unit: 'conf' },
        ],
        laboratorio: [
          { id: 'p-lab-pasta-caffe', name: 'Pasta aromatizzante caffè', unit: 'kg' },
          { id: 'p-lab-cacao', name: 'Cacao amaro polvere 1kg', unit: 'kg' },
        ],
        cucina: [
          { id: 'p-cuc-ginseng', name: 'Preparato solubile dessert', unit: 'conf' },
        ],
      },
    },
    {
      id: 'sup-ortofrutta',
      name: 'Ortofrutta Fresca',
      days: ['mon', 'tue', 'thu', 'sat'],
      productsByDepartment: {
        negozio: [
          { id: 'p-neg-limoni', name: 'Limoni spremuta', unit: 'kg' },
          { id: 'p-neg-arance', name: 'Arance bionde succo', unit: 'kg' },
        ],
        laboratorio: [
          { id: 'p-lab-fragole', name: 'Fragole fresche guarnizione', unit: 'kg' },
          { id: 'p-lab-frutti-bosco', name: 'Frutti di bosco vaschette', unit: 'conf' },
          { id: 'p-lab-mele', name: 'Mele renette per torte', unit: 'kg' },
        ],
        cucina: [
          { id: 'p-cuc-pomodori', name: 'Pomodori San Marzano', unit: 'kg' },
          { id: 'p-cuc-insalata', name: 'Insalata mista lavata', unit: 'kg' },
          { id: 'p-cuc-patate', name: 'Patate pasta gialla', unit: 'kg' },
        ],
      },
    },
    {
      id: 'sup-bevande',
      name: 'Distribuzione Bevande',
      days: ['wed', 'sat'],
      productsByDepartment: {
        negozio: [
          { id: 'p-neg-acqua-nat', name: 'Acqua naturale 50cl', unit: 'cartoni' },
          { id: 'p-neg-acqua-friz', name: 'Acqua frizzante 50cl', unit: 'cartoni' },
          { id: 'p-neg-bibite', name: 'Bibite vetro banco', unit: 'cartoni' },
        ],
        laboratorio: [
          { id: 'p-lab-rum', name: 'Bagna al Rhum pasticceria', unit: 'L' },
        ],
        cucina: [
          { id: 'p-cuc-vino-bianco', name: 'Vino bianco da cucina', unit: 'cartoni' },
          { id: 'p-cuc-aceto', name: 'Aceto di vino / balsamico', unit: 'pz' },
        ],
      },
    },
    {
      id: 'sup-pulizia',
      name: 'CleanPro Forniture',
      days: ['thu', 'fri'],
      productsByDepartment: {
        negozio: [
          { id: 'p-neg-tovaglioli', name: 'Tovaglioli banco bar', unit: 'conf' },
          { id: 'p-neg-bicchieri', name: 'Bicchieri asporto', unit: 'conf' },
        ],
        laboratorio: [
          { id: 'p-lab-carta', name: 'Carta forno teglie 60x40', unit: 'conf' },
          { id: 'p-lab-guanti', name: 'Guanti nitrile alimentari', unit: 'scatole' },
        ],
        cucina: [
          { id: 'p-cuc-detergente', name: 'Sgrassatore piastre cucina', unit: 'L' },
          { id: 'p-cuc-sacchi', name: 'Sacchi umido resistenti', unit: 'conf' },
        ],
      },
    },
  ];

  const closingCatalog: ClosingInventoryItem[] = [
    { id: CLOSING_BAGUETTE_ID, name: 'Baguette congelate', unit: 'pz' },
    { id: 'cl-latte', name: 'Latte rimasto in frigo', unit: 'L' },
    { id: 'cl-caffe', name: 'Caffè in tramoggia', unit: 'kg' },
    { id: 'cl-mozzarella', name: 'Mozzarella in cella', unit: 'kg' },
    { id: 'cl-impasto', name: 'Impasto / basi pronte', unit: 'pz' },
    { id: 'cl-bicchieri', name: 'Bicchieri asporto', unit: 'conf' },
  ];

  return {
    roomCode: normalized,
    schemaVersion: 2,
    suppliers,
    ordersByDepartment: {
      negozio: {
        'sup-latteria': [
          {
            id: 'ord-p-neg-latte',
            productId: 'p-neg-latte',
            name: 'Latte fresco banco bar',
            quantity: 24,
            unit: 'L',
            ordered: false,
            requestedBy: 'base',
            updatedAt: now,
          },
        ],
        'sup-torrefazione': [
          {
            id: 'ord-p-neg-caffe',
            productId: 'p-neg-caffe',
            name: 'Caffè in grani Miscela Bar',
            quantity: 6,
            unit: 'kg',
            ordered: false,
            requestedBy: 'base',
            updatedAt: now,
          },
        ],
      },
      laboratorio: {
        'sup-latteria': [
          {
            id: 'ord-p-lab-burro',
            productId: 'p-lab-burro',
            name: 'Burro panetto sfoglia 2kg',
            quantity: 4,
            unit: 'kg',
            ordered: false,
            requestedBy: 'base',
            updatedAt: now,
          },
        ],
        'sup-pulizia': [
          {
            id: 'ord-p-lab-carta',
            productId: 'p-lab-carta',
            name: 'Carta forno teglie 60x40',
            quantity: 3,
            unit: 'conf',
            ordered: true,
            requestedBy: 'base',
            updatedAt: now,
          },
        ],
      },
      cucina: {
        'sup-latteria': [
          {
            id: 'ord-p-cuc-mozzarella',
            productId: 'p-cuc-mozzarella',
            name: 'Mozzarella fiordilatte',
            quantity: 5,
            unit: 'kg',
            ordered: false,
            requestedBy: 'base',
            updatedAt: now,
          },
        ],
      },
    },
    extraSuppliersByDay: {
      mon: [],
      tue: [],
      wed: [],
      thu: [],
      fri: [],
      sat: [],
      sun: [],
    },
    permissionsByRole: {
      base: ['orders', 'pane', 'gastronomia', 'whatsapp', 'closing_inventory'],
      intermedio: ['orders', 'pane', 'gastronomia', 'whatsapp', 'closing_inventory'],
      admin: ['orders', 'pane', 'gastronomia', 'whatsapp', 'closing_inventory', 'admin'],
    },
    intermediatePrivileges: [...DEFAULT_INTERMEDIATE_PRIVILEGES],
    accessRequests: [],
    closingCatalog,
    closingCounts: {},
    paneState: createDefaultPaneState(now),
    orderLocks: {},
    managementLocks: {},
    adminMessages: [],
    labProduction: [],
    gastronomiaPickLogs: [],
    departmentStock: {
      negozio: [],
      cucina: [],
    },
    soldLogs: [],
    adminEmail: DEFAULT_ADMIN_EMAIL,
    updatedAt: now,
  };
}

export function buildCatalogProduct(name: string, unit: string): CatalogProduct {
  return {
    id: `prod-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: name.trim(),
    unit: unit.trim() || 'pz',
  };
}

export function buildSupplier(name: string, days: WeekdayKey[]): Supplier {
  return {
    id: `sup-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: name.trim(),
    days: [...days],
    productsByDepartment: {
      negozio: [],
      laboratorio: [],
      cucina: [],
    },
  };
}

export function buildClosingItem(name: string, unit: string): ClosingInventoryItem {
  return {
    id: `cl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: name.trim(),
    unit: unit.trim() || 'pz',
  };
}

export function buildAltroPaneItem(name: string, quantity: number, unit: string = 'pz'): AltroPaneItem {
  return {
    id: `pane-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: name.trim().slice(0, 80) || 'Altro pane',
    quantity: Math.max(0, Math.round(quantity * 100) / 100),
    unit: unit.trim() || 'pz',
    updatedAt: new Date().toISOString(),
  };
}

export function buildOrderOverrideMessage(params: {
  senderUid: string;
  senderName: string;
  senderRole: UserRole;
  lock: OrderListLock;
  department: DepartmentListKey;
  supplierId: string;
  supplierName: string;
  actionSummary: string;
  note?: string;
  nowMs?: number;
}): AdminMessageEntry {
  const nowMs = params.nowMs ?? Date.now();
  return {
    id: `msg-${nowMs}-${Math.random().toString(36).slice(2, 7)}`,
    type: 'order_override',
    senderUid: params.senderUid,
    senderName: params.senderName.trim().slice(0, 40) || 'Utente',
    senderRole: params.senderRole,
    previousEditorUid: params.lock.editorUid,
    previousEditorName: params.lock.editorName,
    previousEditorRole: params.lock.editorRole,
    department: params.department,
    supplierId: params.supplierId,
    supplierName: params.supplierName,
    actionSummary: params.actionSummary.trim().slice(0, 140),
    ...(params.note && params.note.trim() ? { note: params.note.trim().slice(0, 160) } : {}),
    createdAtMs: nowMs,
    expiresAtMs: nowMs + SEVEN_DAYS_MS,
    readByAdmin: false,
  };
}

export function buildLabProductionItem(params: {
  productName: string;
  quantity: number;
  unit: string;
  portions: number;
  dateKey?: string;
  createdByUid: string;
  createdByName: string;
  nowMs?: number;
}): LabProductionItem {
  const nowMs = params.nowMs ?? Date.now();
  const cleanQty = Math.max(0, Math.round(params.quantity * 100) / 100);
  const cleanPortions = Math.max(0, Math.round(params.portions * 100) / 100);
  return {
    id: `lab-${nowMs}-${Math.random().toString(36).slice(2, 7)}`,
    productName: params.productName.trim().slice(0, 80),
    quantity: cleanQty,
    initialQuantity: cleanQty,
    unit: params.unit.trim().slice(0, 20) || 'kg',
    portions: cleanPortions,
    initialPortions: cleanPortions,
    dateKey: params.dateKey || getDateKey(new Date(nowMs)),
    createdByUid: params.createdByUid,
    createdByName: params.createdByName.trim().slice(0, 40) || 'Laboratorio',
    createdAtMs: nowMs,
    expiresAtMs: nowMs + THIRTY_DAYS_MS,
    createdAt: new Date(nowMs).toISOString(),
  };
}

export function buildGastronomiaPickLog(params: {
  productionItem: Pick<LabProductionItem, 'id' | 'productName' | 'unit'>;
  quantityPicked: number;
  portionsPicked: number;
  targetDepartment: 'negozio' | 'cucina';
  pickedByUid: string;
  pickedByName: string;
  pickedByRole: UserRole;
  nowMs?: number;
}): GastronomiaPickLog {
  const nowMs = params.nowMs ?? Date.now();
  return {
    id: `pick-${nowMs}-${Math.random().toString(36).slice(2, 7)}`,
    productionItemId: params.productionItem.id,
    productName: params.productionItem.productName,
    quantityPicked: Math.max(0, Math.round(params.quantityPicked * 100) / 100),
    portionsPicked: Math.max(0, Math.round(params.portionsPicked * 100) / 100),
    unit: params.productionItem.unit,
    targetDepartment: params.targetDepartment,
    pickedByUid: params.pickedByUid,
    pickedByName: params.pickedByName.trim().slice(0, 40) || 'Utente',
    pickedByRole: params.pickedByRole,
    createdAtMs: nowMs,
    expiresAtMs: nowMs + THIRTY_DAYS_MS,
    createdAt: new Date(nowMs).toISOString(),
  };
}

export function getCatalogDraftRuleDomain(
  event: CatalogDraftEvent
): 'suppliers' | 'products' | 'closing' | 'access' {
  switch (event.type) {
    case 'admin:supplier_create':
    case 'admin:supplier_update':
    case 'admin:supplier_delete':
      return 'suppliers';
    case 'admin:closing_item_add':
    case 'admin:closing_item_delete':
    case 'admin:closing_reset':
      return 'closing';
    case 'admin:intermediate_privileges_set':
    case 'admin:permission_toggle':
    case 'admin:access_resolve':
      return 'access';
    default:
      return 'products';
  }
}

export function splitCatalogDraftByFirestoreDomain(
  events: CatalogDraftEvent[]
): CatalogDraftEvent[][] {
  const byDomain: Record<'suppliers' | 'products' | 'closing' | 'access', CatalogDraftEvent[]> = {
    suppliers: [],
    products: [],
    closing: [],
    access: [],
  };

  for (const ev of events) {
    byDomain[getCatalogDraftRuleDomain(ev)].push(ev);
  }

  return (['suppliers', 'products', 'closing', 'access'] as const)
    .map((key) => byDomain[key])
    .filter((group) => group.length > 0);
}

export function buildAccessRequest(
  role: UserRole,
  userName: string,
  section: AppSection,
  department?: DepartmentListKey,
  uid?: string
): AccessRequest {
  return {
    id: `req-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    ...(uid ? { uid } : {}),
    role,
    ...(department ? { department } : {}),
    userName: userName.trim() || getRoleLabel(role),
    section,
    status: 'pending',
    createdAt: new Date().toISOString(),
  };
}

export type LocalExtraSupplierOverrides = Partial<
  Record<WeekdayKey, { added: string[]; removed: string[] }>
>;

export function applyLocalOrderSetQty(
  ordersByDepartment: Record<DepartmentListKey, Record<string, OrderItem[]>>,
  params: {
    department: DepartmentListKey;
    supplierId: string;
    productId: string;
    name: string;
    unit: string;
    quantity: number;
    quantityText?: 'ok';
    requestedBy: UserRole;
    requestedByName?: string;
    updatedAt?: string;
  }
): Record<DepartmentListKey, Record<string, OrderItem[]>> {
  const dept = params.department || 'negozio';
  const deptOrders = ordersByDepartment[dept] || {};
  const currentItems = deptOrders[params.supplierId] || [];
  const isOk = params.quantityText === 'ok';
  const roundedQty = isOk ? 1 : roundQty(params.quantity);
  const existingIdx = currentItems.findIndex((i) => i.productId === params.productId);
  const nowIso = params.updatedAt || new Date().toISOString();

  if (roundedQty <= 0 && existingIdx < 0) {
    return ordersByDepartment;
  }

  if (roundedQty > 0 && existingIdx >= 0) {
    const existing = currentItems[existingIdx];
    const existingIsOk = existing.quantityText === 'ok';
    if (
      existing.quantity === roundedQty &&
      existingIsOk === isOk &&
      existing.name === params.name &&
      existing.unit === params.unit &&
      (params.requestedByName === undefined || existing.requestedByName === params.requestedByName)
    ) {
      return ordersByDepartment;
    }
  }

  let nextItems: OrderItem[];
  if (roundedQty <= 0) {
    nextItems = currentItems.filter((i) => i.productId !== params.productId);
  } else if (existingIdx >= 0) {
    nextItems = currentItems.map((item, idx) => {
      if (idx !== existingIdx) return item;
      const resolvedName = params.requestedByName ?? item.requestedByName;
      const { quantityText: _prevQtyText, ...restItem } = item;
      return {
        ...restItem,
        name: params.name,
        unit: params.unit,
        quantity: roundedQty,
        ...(isOk ? { quantityText: 'ok' as const } : {}),
        requestedBy: params.requestedBy,
        ...(typeof resolvedName === 'string' && resolvedName
          ? { requestedByName: resolvedName }
          : {}),
        updatedAt: nowIso,
      };
    });
  } else {
    const newItem: OrderItem = {
      id: `ord-${params.productId}`,
      productId: params.productId,
      name: params.name,
      quantity: roundedQty,
      ...(isOk ? { quantityText: 'ok' as const } : {}),
      unit: params.unit,
      ordered: false,
      requestedBy: params.requestedBy,
      ...(typeof params.requestedByName === 'string' && params.requestedByName
        ? { requestedByName: params.requestedByName }
        : {}),
      updatedAt: nowIso,
    };
    nextItems = [...currentItems, newItem];
  }

  return {
    ...ordersByDepartment,
    [dept]: {
      ...deptOrders,
      [params.supplierId]: nextItems,
    },
  };
}

export function applyLocalOrderToggleOrdered(
  ordersByDepartment: Record<DepartmentListKey, Record<string, OrderItem[]>>,
  params: {
    department: DepartmentListKey;
    supplierId: string;
    productId: string;
    ordered: boolean;
    updatedAt?: string;
  }
): Record<DepartmentListKey, Record<string, OrderItem[]>> {
  const dept = params.department || 'negozio';
  const deptOrders = ordersByDepartment[dept] || {};
  const currentItems = deptOrders[params.supplierId] || [];
  const targetItem = currentItems.find((item) => item.productId === params.productId);
  if (!targetItem || targetItem.ordered === params.ordered) {
    return ordersByDepartment;
  }

  const nowIso = params.updatedAt || new Date().toISOString();
  const nextItems = currentItems.map((item) =>
    item.productId === params.productId
      ? {
          ...item,
          ordered: params.ordered,
          updatedAt: nowIso,
        }
      : item
  );

  return {
    ...ordersByDepartment,
    [dept]: {
      ...deptOrders,
      [params.supplierId]: nextItems,
    },
  };
}

export function applyLocalOrderClearSupplier(
  ordersByDepartment: Record<DepartmentListKey, Record<string, OrderItem[]>>,
  params: {
    department: DepartmentListKey;
    supplierId: string;
    onlyOrdered: boolean;
  }
): Record<DepartmentListKey, Record<string, OrderItem[]>> {
  const dept = params.department || 'negozio';
  const deptOrders = ordersByDepartment[dept] || {};
  const currentItems = deptOrders[params.supplierId] || [];
  const nextItems = params.onlyOrdered ? currentItems.filter((i) => !i.ordered) : [];

  if (nextItems.length === currentItems.length) {
    return ordersByDepartment;
  }

  return {
    ...ordersByDepartment,
    [dept]: {
      ...deptOrders,
      [params.supplierId]: nextItems,
    },
  };
}

export function applyLocalAddExtraSupplier(
  overrides: LocalExtraSupplierOverrides,
  day: WeekdayKey,
  supplierId: string
): LocalExtraSupplierOverrides {
  const current = overrides[day] || { added: [], removed: [] };
  const nextAdded = current.added.includes(supplierId)
    ? current.added
    : [...current.added, supplierId];
  const nextRemoved = current.removed.filter((id) => id !== supplierId);
  if (
    nextAdded.length === current.added.length &&
    nextRemoved.length === current.removed.length
  ) {
    return overrides;
  }
  return {
    ...overrides,
    [day]: {
      added: nextAdded,
      removed: nextRemoved,
    },
  };
}

export function applyLocalRemoveExtraSupplier(
  overrides: LocalExtraSupplierOverrides,
  day: WeekdayKey,
  supplierId: string
): LocalExtraSupplierOverrides {
  const current = overrides[day] || { added: [], removed: [] };
  const nextAdded = current.added.filter((id) => id !== supplierId);
  const nextRemoved = current.removed.includes(supplierId)
    ? current.removed
    : [...current.removed, supplierId];
  if (
    nextAdded.length === current.added.length &&
    nextRemoved.length === current.removed.length
  ) {
    return overrides;
  }
  return {
    ...overrides,
    [day]: {
      added: nextAdded,
      removed: nextRemoved,
    },
  };
}

export function getLocalSuppliersForDay(
  state: Pick<RoomState, 'suppliers' | 'extraSuppliersByDay'>,
  day: WeekdayKey,
  overrides: LocalExtraSupplierOverrides
): {
  proposed: Supplier[];
  extras: Supplier[];
  availableToAdd: Supplier[];
  activeForDay: Supplier[];
} {
  const proposed = state.suppliers.filter((s) => s.days.includes(day));
  const proposedIds = new Set(proposed.map((s) => s.id));
  const dayOverride = overrides[day] || { added: [], removed: [] };
  const removedSet = new Set(dayOverride.removed);
  const baseExtras = (state.extraSuppliersByDay[day] || []).filter(
    (id) => !proposedIds.has(id) && !removedSet.has(id)
  );
  const extraIds = new Set([
    ...baseExtras,
    ...dayOverride.added.filter((id) => !proposedIds.has(id)),
  ]);
  const extras = state.suppliers.filter((s) => extraIds.has(s.id));
  const activeIds = new Set([...proposedIds, ...extraIds]);
  const availableToAdd = state.suppliers.filter((s) => !activeIds.has(s.id));

  return {
    proposed,
    extras,
    availableToAdd,
    activeForDay: [...proposed, ...extras],
  };
}

