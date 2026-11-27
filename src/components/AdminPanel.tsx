import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowRightLeft,
  ArrowUp,
  BarChart3,
  Check,
  ChevronDown,
  ChevronUp,
  ChefHat,
  Clock,
  GripVertical,
  History,
  KeyRound,
  Lock,
  Mail,
  MailCheck,
  MoonStar,
  MoreHorizontal,
  Package,
  PackagePlus,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Search,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Store,
  Trash2,
  TrendingDown,
  UserCheck,
  UserX,
  Users,
  X,
} from 'lucide-react';
import type {
  AccessRequest,
  ActiveUser,
  AdminMessageEntry,
  AppSection,
  CatalogDraftEvent,
  ClosingCountEntry,
  ClosingInventoryItem,
  DepartmentListKey,
  DepartmentStockItem,
  GastronomiaPickLog,
  LabProductionItem,
  ManagementLockTab,
  ManagementTabLock,
  MemberManagementDecision,
  MemberPermissionsPatch,
  OrderEvent,
  OrderItem,
  RoomMemberPublic,
  RoomState,
  SoldLogEntry,
  SpecialPrivilege,
  Supplier,
  UserRole,
  WeekdayKey,
} from '../types/orders';
import {
  DEPARTMENT_LISTS,
  PRODUCT_UNITS,
  SPECIAL_PRIVILEGE_GROUPS,
  USER_ROLES,
  USER_SECTIONS,
  WEEKDAYS,
} from '../types/orders';
import {
  ALL_DEPARTMENT_LISTS,
  ALL_SPECIAL_PRIVILEGES,
  applyOrderEvent,
  buildCatalogProduct,
  buildClosingItem,
  buildSupplier,
  getDepartmentLabel,
  getForeignManagementLock,
  canBypassManagementLock,
  isManagementTabBlockedForRole,
  getManagementLockTabLabel,
  getManagementTabForDraftEvent,
  getManagementTabsForDraftEvents,
  getRoleLabel,
  getSectionLabel,
  getSupplierProducts,
  hasRoleAccess,
  isAuthorizedAdminEmail,
  isClosingBaguetteItem,
  isLabProductionAvailable,
  isManagementLockTab,
  MANAGEMENT_LOCK_HEARTBEAT_MS,
  pruneExpiredAdminMessages,
  SEVEN_DAYS_MS,
  validateProductName,
  validateSupplierName,
} from '../utils/orderLogic';

interface AdminPanelProps {
  suppliers: Supplier[];
  ordersByDepartment?: Record<DepartmentListKey, Record<string, OrderItem[]>>;
  activeDepartment: DepartmentListKey;
  allowedLists?: DepartmentListKey[];
  onChangeDepartment?: (dept: DepartmentListKey) => void;
  closingCatalog: ClosingInventoryItem[];
  closingCounts: Record<string, ClosingCountEntry>;
  permissionsByRole: Record<UserRole, AppSection[]>;
  intermediatePrivileges: SpecialPrivilege[];
  accessRequests: AccessRequest[];
  adminMessages: AdminMessageEntry[];
  labProduction: LabProductionItem[];
  gastronomiaPickLogs: GastronomiaPickLog[];
  departmentStock: Record<'negozio' | 'cucina', DepartmentStockItem[]>;
  soldLogs: SoldLogEntry[];
  members: RoomMemberPublic[];
  activeUsers: ActiveUser[];
  currentUid?: string;
  myClientId: string;
  adminEmail: string;
  isRootAdmin?: boolean;
  isFullAdmin?: boolean;
  canEditOrders?: boolean;
  canViewPickHistory?: boolean;
  grantedPrivileges?: SpecialPrivilege[];
  managementLocks?: Partial<Record<ManagementLockTab, ManagementTabLock>>;
  initialTab?: AdminTab;
  initialTabRequestKey?: number;
  catalogDraftEvents?: CatalogDraftEvent[];
  actionError?: string;
  onDismissActionError?: () => void;
  onAcquireManagementLock?: (tab: ManagementLockTab) => Promise<boolean> | boolean | void;
  onReleaseManagementLock?: (tabs: ManagementLockTab | ManagementLockTab[]) => Promise<void> | void;
  onSyncManagementLocks?: (desiredTabs: ManagementLockTab[]) => Promise<boolean> | boolean | void;
  onQueueCatalogDraft?: (event: CatalogDraftEvent) => void;
  onCommitCatalogDraft?: () => Promise<boolean> | boolean | void;
  onDiscardCatalogDraft?: () => void;
  onDispatch: (event: OrderEvent) => Promise<boolean> | void;
  onResolveMember: (
    memberId: string,
    decision: MemberManagementDecision,
    patchOrRole?: UserRole | MemberPermissionsPatch
  ) => void;
  onKickUser: (targetClientId: string, targetMemberId?: string) => void;
}

export type PrimaryAdminTab = 'products' | 'suppliers' | 'closing' | 'permissions' | 'report';
export type ReportSubTab = 'history' | 'venduto' | 'messages';
export type AdminTab =
  | PrimaryAdminTab
  | 'calendar'
  | 'history'
  | 'venduto'
  | 'messages';

export const AdminPanel: React.FC<AdminPanelProps> = ({
  suppliers,
  activeDepartment,
  allowedLists,
  onChangeDepartment,
  closingCatalog,
  closingCounts,
  permissionsByRole,
  intermediatePrivileges,
  accessRequests,
  adminMessages,
  labProduction,
  gastronomiaPickLogs,
  departmentStock,
  soldLogs,
  members,
  activeUsers,
  currentUid = '',
  myClientId,
  adminEmail,
  isRootAdmin = false,
  isFullAdmin = true,
  canViewPickHistory = false,
  grantedPrivileges = [],
  managementLocks = {},
  initialTab,
  initialTabRequestKey = 0,
  catalogDraftEvents = [],
  actionError = '',
  onDismissActionError,
  onAcquireManagementLock,
  onReleaseManagementLock,
  onSyncManagementLocks,
  onQueueCatalogDraft,
  onCommitCatalogDraft,
  onDiscardCatalogDraft,
  onDispatch,
  onResolveMember,
  onKickUser,
}) => {
  const canProducts = isFullAdmin || grantedPrivileges.includes('manage_products');
  const canCalendarSuppliers =
    isFullAdmin || grantedPrivileges.includes('manage_suppliers_calendar');
  const canClosingCatalog =
    isFullAdmin || grantedPrivileges.includes('manage_closing_catalog');
  const canManageAccess = isFullAdmin || grantedPrivileges.includes('manage_access');
  const canManageMembers = isFullAdmin || grantedPrivileges.includes('manage_members');

  const effectiveAllowedLists = isFullAdmin
    ? ALL_DEPARTMENT_LISTS
    : allowedLists && allowedLists.length > 0
      ? allowedLists
      : ALL_DEPARTMENT_LISTS;
  const manageableDepartments = DEPARTMENT_LISTS.filter((d) =>
    effectiveAllowedLists.includes(d.id)
  );
  const catalogDepartments = canProducts ? DEPARTMENT_LISTS : manageableDepartments;
  const resolvedInitialCatalogDept: DepartmentListKey = catalogDepartments.some(
    (d) => d.id === activeDepartment
  )
    ? activeDepartment
    : catalogDepartments[0]?.id || activeDepartment;

  const canHistory = isFullAdmin || canViewPickHistory;
  const canVenduto = isFullAdmin;
  const canMessages = isFullAdmin;
  const canReport = canHistory || canVenduto || canMessages;

  const activeMessages = pruneExpiredAdminMessages(adminMessages);
  const unreadMessagesCount = activeMessages.filter((m) => !m.readByAdmin).length;
  const totalSoldNegozio = (departmentStock?.negozio || []).reduce((acc, it) => acc + (it.sold || 0), 0);
  const totalSoldCucina = (departmentStock?.cucina || []).reduce((acc, it) => acc + (it.sold || 0), 0);
  const totalSoldAll = totalSoldNegozio + totalSoldCucina;
  const hasAnyGastronomiaHistory =
    labProduction.length > 0 ||
    gastronomiaPickLogs.length > 0 ||
    (departmentStock?.negozio || []).length > 0 ||
    (departmentStock?.cucina || []).length > 0 ||
    soldLogs.length > 0;
  const hasAnyVendutoHistory = totalSoldAll > 0 || soldLogs.length > 0;

  const availableTabs: PrimaryAdminTab[] = [
    ...(canProducts ? (['products'] as const) : []),
    ...(canCalendarSuppliers ? (['suppliers'] as const) : []),
    ...(canClosingCatalog ? (['closing'] as const) : []),
    ...(canManageAccess || canManageMembers ? (['permissions'] as const) : []),
    ...(canReport ? (['report'] as const) : []),
  ];

  const availableReportSubTabs: ReportSubTab[] = [
    ...(canHistory ? (['history'] as const) : []),
    ...(canVenduto ? (['venduto'] as const) : []),
    ...(canMessages ? (['messages'] as const) : []),
  ];

  const resolvePrimaryTab = (requested?: AdminTab): PrimaryAdminTab | undefined => {
    if (!requested) return undefined;
    if (requested === 'calendar') return 'suppliers';
    if (requested === 'history' || requested === 'venduto' || requested === 'messages' || requested === 'report') {
      return 'report';
    }
    return requested;
  };

  const resolveReportSubTab = (requested?: AdminTab): ReportSubTab | undefined => {
    if (requested === 'history' || requested === 'venduto' || requested === 'messages') {
      return requested;
    }
    return undefined;
  };

  const initialPrimary = resolvePrimaryTab(initialTab);
  const initialReport = resolveReportSubTab(initialTab);

  const [tab, setTab] = useState<PrimaryAdminTab>(
    initialPrimary && availableTabs.includes(initialPrimary)
      ? initialPrimary
      : availableTabs[0] || 'products'
  );
  const [reportSubTab, setReportSubTab] = useState<ReportSubTab>(
    initialReport && availableReportSubTabs.includes(initialReport)
      ? initialReport
      : availableReportSubTabs[0] || 'history'
  );
  const [selectedSupplierId, setSelectedSupplierId] = useState<string>(suppliers[0]?.id || '');
  const [catalogDepartment, setCatalogDepartment] = useState<DepartmentListKey>(
    resolvedInitialCatalogDept
  );

  useEffect(() => {
    const mappedPrimary = resolvePrimaryTab(initialTab);
    if (mappedPrimary && availableTabs.includes(mappedPrimary)) {
      setTab(mappedPrimary);
    }
    const mappedSub = resolveReportSubTab(initialTab);
    if (mappedSub && availableReportSubTabs.includes(mappedSub)) {
      setReportSubTab(mappedSub);
    }
  }, [initialTab, initialTabRequestKey, availableTabs.join(','), availableReportSubTabs.join(',')]);

  useEffect(() => {
    if (availableTabs.length > 0 && !availableTabs.includes(tab)) {
      setTab(availableTabs[0]);
    }
  }, [availableTabs.join(','), tab]);

  useEffect(() => {
    if (availableReportSubTabs.length > 0 && !availableReportSubTabs.includes(reportSubTab)) {
      setReportSubTab(availableReportSubTabs[0]);
    }
  }, [availableReportSubTabs.join(','), reportSubTab]);

  // Collapsible creation drawers & compact action menus (all closed initially)
  const [showAddProductForm, setShowAddProductForm] = useState<boolean>(false);
  const [showAddSupplierForm, setShowAddSupplierForm] = useState<boolean>(false);
  const [showAddClosingForm, setShowAddClosingForm] = useState<boolean>(false);
  const [openProductMenuId, setOpenProductMenuId] = useState<string | null>(null);

  // Add Product form state
  const [prodName, setProdName] = useState('');
  const [prodUnit, setProdUnit] = useState<string>('kg');
  const [prodError, setProdError] = useState('');

  // Inline Edit Product state
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [editProdName, setEditProdName] = useState('');
  const [editProdUnit, setEditProdUnit] = useState<string>('kg');
  const [editProdError, setEditProdError] = useState('');

  // Inline Move & Drag-Drop Reorder Product state
  const [movingProductId, setMovingProductId] = useState<string | null>(null);
  const [moveTargetSupplierId, setMoveTargetSupplierId] = useState<string>(suppliers[0]?.id || '');
  const [moveTargetDepartment, setMoveTargetDepartment] = useState<DepartmentListKey>(
    resolvedInitialCatalogDept
  );
  const [draggedProductId, setDraggedProductId] = useState<string | null>(null);
  const [dragOverProductId, setDragOverProductId] = useState<string | null>(null);

  const prevActiveDepartmentRef = useRef<DepartmentListKey>(activeDepartment);
  useEffect(() => {
    if (prevActiveDepartmentRef.current !== activeDepartment) {
      prevActiveDepartmentRef.current = activeDepartment;
      const nextDept = catalogDepartments.some((d) => d.id === activeDepartment)
        ? activeDepartment
        : catalogDepartments[0]?.id || activeDepartment;
      setCatalogDepartment(nextDept);
      setMoveTargetDepartment(nextDept);
    } else if (!catalogDepartments.some((d) => d.id === catalogDepartment)) {
      const fallbackDept = catalogDepartments[0]?.id || activeDepartment;
      setCatalogDepartment(fallbackDept);
      setMoveTargetDepartment(fallbackDept);
    }
  }, [activeDepartment, canProducts, effectiveAllowedLists.join(','), catalogDepartment]);

  // Inline Rename Supplier state
  const [editingSupplierId, setEditingSupplierId] = useState<string | null>(null);
  const [editSupplierName, setEditSupplierName] = useState('');
  const [editSupplierError, setEditSupplierError] = useState('');

  // Add Closing Item form state
  const [closingName, setClosingName] = useState('');
  const [closingUnit, setClosingUnit] = useState<string>('pz');
  const [closingError, setClosingError] = useState('');

  // Add Supplier form state
  const [supName, setSupName] = useState('');
  const [supDays, setSupDays] = useState<WeekdayKey[]>(['mon', 'fri']);
  const [supError, setSupError] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmDeleteMemberId, setConfirmDeleteMemberId] = useState<string | null>(null);
  const [confirmGastronomiaReset, setConfirmGastronomiaReset] = useState<boolean>(false);
  const [confirmVendutoReset, setConfirmVendutoReset] = useState<boolean>(false);
  const [memberSearch, setMemberSearch] = useState('');
  const [historyFilter, setHistoryFilter] = useState<'all' | 'negozio' | 'cucina'>('all');
  const [vendutoFilter, setVendutoFilter] = useState<'all' | 'negozio' | 'cucina'>('all');

  // Pending member approval drafts
  const [roleDraftByMember, setRoleDraftByMember] = useState<Record<string, UserRole>>({});
  const [listsDraftByMember, setListsDraftByMember] = useState<Record<string, DepartmentListKey[]>>({});

  // Collapsible accordions inside Permissions tab (ALL closed by default)
  const [expandedMemberId, setExpandedMemberId] = useState<string | null>(null);
  const [showPendingMembersCard, setShowPendingMembersCard] = useState<boolean>(false);
  const [showIntermediateGlobalCard, setShowIntermediateGlobalCard] = useState<boolean>(false);
  const [showAccessRequestsCard, setShowAccessRequestsCard] = useState<boolean>(false);
  const [showConnectedUsersCard, setShowConnectedUsersCard] = useState<boolean>(false);

  const [catalogSavedNotice, setCatalogSavedNotice] = useState(false);
  const [isCommittingCatalog, setIsCommittingCatalog] = useState(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const savedNoticeTimerRef = useRef<number | null>(null);
  const prevHeldTabsRef = useRef<ManagementLockTab[]>([]);

  useEffect(() => {
    return () => {
      if (savedNoticeTimerRef.current !== null) {
        window.clearTimeout(savedNoticeTimerRef.current);
      }
    };
  }, []);

  const hasAnyLocksInRoom = Object.keys(managementLocks || {}).length > 0;
  useEffect(() => {
    if (!hasAnyLocksInRoom) return;
    setNowMs(Date.now());
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 10_000);
    return () => window.clearInterval(timer);
  }, [hasAnyLocksInRoom]);

  const actorManagementRole: UserRole = isFullAdmin ? 'admin' : 'intermedio';
  const bypassManagementLocks = canBypassManagementLock(actorManagementRole);

  const currentLockTab: ManagementLockTab | null = isManagementLockTab(tab) ? tab : null;
  const activeTabForeignLock = useMemo(
    () =>
      currentLockTab
        ? getForeignManagementLock({ managementLocks }, currentLockTab, currentUid, myClientId, nowMs)
        : null,
    [currentLockTab, managementLocks, currentUid, myClientId, nowMs]
  );
  const isCurrentTabLockedByOther = isManagementTabBlockedForRole(
    actorManagementRole,
    activeTabForeignLock
  );

  const foreignLocksByTab = useMemo(() => {
    return {
      products: getForeignManagementLock({ managementLocks }, 'products', currentUid, myClientId, nowMs),
      suppliers: getForeignManagementLock({ managementLocks }, 'suppliers', currentUid, myClientId, nowMs),
      closing: getForeignManagementLock({ managementLocks }, 'closing', currentUid, myClientId, nowMs),
      permissions: getForeignManagementLock({ managementLocks }, 'permissions', currentUid, myClientId, nowMs),
    };
  }, [managementLocks, currentUid, myClientId, nowMs]);

  const draftLockTabs = useMemo(
    () => getManagementTabsForDraftEvents(catalogDraftEvents),
    [catalogDraftEvents]
  );

  const lockedDraftLock = useMemo(() => {
    if (bypassManagementLocks) return null;
    for (const dt of draftLockTabs) {
      const f = foreignLocksByTab[dt];
      if (f) return f;
    }
    return null;
  }, [bypassManagementLocks, draftLockTabs, foreignLocksByTab]);

  const desiredLockTabsKey = useMemo(() => {
    const desired = new Set<ManagementLockTab>();
    if (currentLockTab && !foreignLocksByTab[currentLockTab]) {
      const hasEditPermission =
        (currentLockTab === 'products' && canProducts) ||
        (currentLockTab === 'suppliers' && canCalendarSuppliers) ||
        (currentLockTab === 'closing' && canClosingCatalog) ||
        (currentLockTab === 'permissions' && (canManageAccess || canManageMembers));
      if (hasEditPermission) {
        desired.add(currentLockTab);
      }
    }
    for (const dt of draftLockTabs) {
      if (!foreignLocksByTab[dt]) {
        desired.add(dt);
      }
    }
    return Array.from(desired).sort().join(',');
  }, [
    currentLockTab,
    foreignLocksByTab,
    canProducts,
    canCalendarSuppliers,
    canClosingCatalog,
    canManageAccess,
    canManageMembers,
    draftLockTabs,
  ]);

  useEffect(() => {
    const nextHeldTabs = desiredLockTabsKey
      ? (desiredLockTabsKey.split(',') as ManagementLockTab[])
      : [];
    const prevHeld = prevHeldTabsRef.current;
    const toRelease = prevHeld.filter((t) => !nextHeldTabs.includes(t));
    prevHeldTabsRef.current = nextHeldTabs;

    if (onSyncManagementLocks) {
      void onSyncManagementLocks(nextHeldTabs);
    } else {
      if (toRelease.length > 0) {
        void onReleaseManagementLock?.(toRelease);
      }
      for (const lockTab of nextHeldTabs) {
        void onAcquireManagementLock?.(lockTab);
      }
    }

    if (nextHeldTabs.length === 0) return;

    const heartbeat = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        if (onSyncManagementLocks) {
          void onSyncManagementLocks(nextHeldTabs);
        } else {
          for (const lockTab of nextHeldTabs) {
            void onAcquireManagementLock?.(lockTab);
          }
        }
      }
    }, MANAGEMENT_LOCK_HEARTBEAT_MS);

    return () => {
      window.clearInterval(heartbeat);
    };
  }, [desiredLockTabsKey, onSyncManagementLocks, onAcquireManagementLock, onReleaseManagementLock]);

  useEffect(() => {
    if (!isCurrentTabLockedByOther) return;
    setShowAddProductForm(false);
    setEditingProductId(null);
    setMovingProductId(null);
    setOpenProductMenuId(null);
    setShowAddSupplierForm(false);
    setEditingSupplierId(null);
    setConfirmDeleteId(null);
    setShowAddClosingForm(false);
    setConfirmDeleteMemberId(null);
  }, [isCurrentTabLockedByOther]);

  const {
    effectiveSuppliers,
    effectiveClosingCatalog,
    effectiveClosingCounts,
    effectivePermissionsByRole,
    effectiveIntermediatePrivileges,
    effectiveAccessRequests,
  } = useMemo(() => {
    if (catalogDraftEvents.length === 0) {
      return {
        effectiveSuppliers: suppliers,
        effectiveClosingCatalog: closingCatalog,
        effectiveClosingCounts: closingCounts,
        effectivePermissionsByRole: permissionsByRole,
        effectiveIntermediatePrivileges: intermediatePrivileges,
        effectiveAccessRequests: accessRequests,
      };
    }
    const baseStub: RoomState = {
      roomCode: 'DRAFT',
      suppliers,
      ordersByDepartment: { negozio: {}, laboratorio: {}, cucina: {} },
      extraSuppliersByDay: { mon: [], tue: [], wed: [], thu: [], fri: [], sat: [], sun: [] },
      permissionsByRole,
      intermediatePrivileges,
      accessRequests,
      closingCatalog,
      closingCounts,
      paneState: {
        baguetteCongelate: 0,
        panePappaPomodoro: 0,
        altroPaneName: '',
        altroPaneQty: 0,
        altroPaneItems: [],
        baguetteCotteNegozioOggi: 0,
        baguetteLabAggiunteOggi: 0,
        baguetteChiusuraAggiunteOggi: 0,
        dateKey: '',
        updatedAt: '',
      },
      orderLocks: {},
      adminMessages,
      labProduction,
      gastronomiaPickLogs,
      departmentStock,
      soldLogs,
      adminEmail,
      updatedAt: '',
    };
    const folded = catalogDraftEvents.reduce((acc, ev) => applyOrderEvent(acc, ev), baseStub);
    return {
      effectiveSuppliers: folded.suppliers,
      effectiveClosingCatalog: folded.closingCatalog,
      effectiveClosingCounts: folded.closingCounts,
      effectivePermissionsByRole: folded.permissionsByRole,
      effectiveIntermediatePrivileges: folded.intermediatePrivileges,
      effectiveAccessRequests: folded.accessRequests,
    };
  }, [
    catalogDraftEvents,
    suppliers,
    permissionsByRole,
    intermediatePrivileges,
    accessRequests,
    closingCatalog,
    closingCounts,
    adminMessages,
    labProduction,
    gastronomiaPickLogs,
    departmentStock,
    soldLogs,
    adminEmail,
  ]);

  const activeSupplier =
    effectiveSuppliers.find((s) => s.id === selectedSupplierId) || effectiveSuppliers[0];
  const activeSupplierProducts = getSupplierProducts(activeSupplier, catalogDepartment);

  const pendingMembers = members.filter((m) => m.status === 'pending');
  const registeredUsers = members.filter(
    (m) => !isAuthorizedAdminEmail(m.email, adminEmail)
  );

  const onlineNames = new Set(
    activeUsers.map((u) => u.name.trim().toLowerCase()).filter(Boolean)
  );

  const filteredRegisteredUsers = memberSearch.trim()
    ? registeredUsers.filter((m) => {
        const q = memberSearch.trim().toLowerCase();
        return m.email.toLowerCase().includes(q) || m.name.toLowerCase().includes(q);
      })
    : registeredUsers;

  const assignableMemberRoles = USER_ROLES.filter((r) => {
    if (r.id === 'admin') return isRootAdmin;
    if (r.id === 'intermedio') return isFullAdmin;
    return true;
  });

  const pendingRequests = effectiveAccessRequests.filter(
    (r) => r.status === 'pending' && r.section === 'orders'
  );
  const totalPermissionAlerts =
    (canManageMembers ? pendingMembers.length : 0) +
    (canManageAccess ? pendingRequests.length : 0);
  const hasClosingCounts = Object.keys(effectiveClosingCounts).length > 0;

  const queueCatalogDraft = (event: CatalogDraftEvent) => {
    const targetTab = getManagementTabForDraftEvent(event);
    if (!bypassManagementLocks && foreignLocksByTab[targetTab]) {
      return;
    }
    setCatalogSavedNotice(false);
    if (onQueueCatalogDraft) {
      onQueueCatalogDraft(event);
    } else {
      onDispatch(event);
    }
  };

  const handleSafeResolveMember: AdminPanelProps['onResolveMember'] = (
    memberId,
    decision,
    patchOrRole
  ) => {
    if (!bypassManagementLocks && foreignLocksByTab.permissions) return;
    onResolveMember(memberId, decision, patchOrRole);
  };

  const handleSafeKickUser: AdminPanelProps['onKickUser'] = (targetClientId, targetMemberId) => {
    if (!bypassManagementLocks && foreignLocksByTab.permissions) return;
    onKickUser(targetClientId, targetMemberId);
  };

  const handleCommitCatalogDraft = async () => {
    if (catalogDraftEvents.length === 0 || isCommittingCatalog || lockedDraftLock) return;
    setIsCommittingCatalog(true);
    try {
      const result = onCommitCatalogDraft
        ? await onCommitCatalogDraft()
        : await onDispatch({ type: 'admin:catalog_commit', events: catalogDraftEvents });
      if (result === false) {
        setCatalogSavedNotice(false);
        return;
      }
      setCatalogSavedNotice(true);
      if (savedNoticeTimerRef.current !== null) {
        window.clearTimeout(savedNoticeTimerRef.current);
      }
      savedNoticeTimerRef.current = window.setTimeout(() => {
        setCatalogSavedNotice(false);
        savedNoticeTimerRef.current = null;
      }, 4000);
    } finally {
      setIsCommittingCatalog(false);
    }
  };

  const handleDiscardCatalogDraft = () => {
    if (onDiscardCatalogDraft) {
      onDiscardCatalogDraft();
    }
    setCatalogSavedNotice(false);
  };

  const handleAddProduct = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSupplier || isCurrentTabLockedByOther) return;
    const validation = validateProductName(prodName);
    if (!validation.valid) {
      setProdError(validation.error);
      return;
    }
    setProdError('');
    const product = buildCatalogProduct(validation.name, prodUnit);
    queueCatalogDraft({
      type: 'admin:product_add',
      department: catalogDepartment,
      supplierId: activeSupplier.id,
      product,
    });
    setProdName('');
  };

  const handleDeleteProduct = (supplierId: string, productId: string) => {
    queueCatalogDraft({
      type: 'admin:product_delete',
      department: catalogDepartment,
      supplierId,
      productId,
    });
  };

  const handleSaveProductEdit = (e: React.FormEvent, supplierId: string, productId: string) => {
    e.preventDefault();
    const validation = validateProductName(editProdName);
    if (!validation.valid) {
      setEditProdError(validation.error);
      return;
    }
    setEditProdError('');
    queueCatalogDraft({
      type: 'admin:product_update',
      department: catalogDepartment,
      supplierId,
      productId,
      name: validation.name,
      unit: editProdUnit,
    });
    setEditingProductId(null);
  };

  const handleReorderProducts = (supplierId: string, orderedIds: string[]) => {
    queueCatalogDraft({
      type: 'admin:product_reorder',
      department: catalogDepartment,
      supplierId,
      orderedProductIds: orderedIds,
    });
  };

  const handleStepMoveProduct = (supplierId: string, productId: string, delta: -1 | 1) => {
    const idx = activeSupplierProducts.findIndex((p) => p.id === productId);
    const targetIdx = idx + delta;
    if (idx < 0 || targetIdx < 0 || targetIdx >= activeSupplierProducts.length) return;
    const ids = activeSupplierProducts.map((p) => p.id);
    const [moved] = ids.splice(idx, 1);
    ids.splice(targetIdx, 0, moved);
    handleReorderProducts(supplierId, ids);
  };

  const handleDropReorderProduct = (supplierId: string, targetProductId: string) => {
    if (!draggedProductId || draggedProductId === targetProductId) {
      setDraggedProductId(null);
      setDragOverProductId(null);
      return;
    }
    const ids = activeSupplierProducts.map((p) => p.id);
    const fromIdx = ids.indexOf(draggedProductId);
    const toIdx = ids.indexOf(targetProductId);
    if (fromIdx >= 0 && toIdx >= 0) {
      const [moved] = ids.splice(fromIdx, 1);
      ids.splice(toIdx, 0, moved);
      handleReorderProducts(supplierId, ids);
    }
    setDraggedProductId(null);
    setDragOverProductId(null);
  };

  const handleConfirmMoveProduct = (e: React.FormEvent, productId: string) => {
    e.preventDefault();
    if (!activeSupplier) return;
    queueCatalogDraft({
      type: 'admin:product_move',
      fromSupplierId: activeSupplier.id,
      fromDepartment: catalogDepartment,
      toSupplierId: moveTargetSupplierId || activeSupplier.id,
      toDepartment: moveTargetDepartment,
      productId,
    });
    setMovingProductId(null);
  };

  const handleSaveSupplierRename = (e: React.FormEvent, supplier: Supplier) => {
    e.preventDefault();
    const validation = validateSupplierName(editSupplierName);
    if (!validation.valid) {
      setEditSupplierError(validation.error);
      return;
    }
    setEditSupplierError('');
    queueCatalogDraft({
      type: 'admin:supplier_update',
      supplierId: supplier.id,
      name: validation.name,
      days: supplier.days,
    });
    setEditingSupplierId(null);
  };

  const handleAddClosingItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (isCurrentTabLockedByOther) return;
    const validation = validateProductName(closingName);
    if (!validation.valid) {
      setClosingError(validation.error);
      return;
    }
    setClosingError('');
    const item = buildClosingItem(validation.name, closingUnit);
    queueCatalogDraft({
      type: 'admin:closing_item_add',
      item,
    });
    setClosingName('');
  };

  const handleToggleDay = (supplier: Supplier, day: WeekdayKey) => {
    const hasDay = supplier.days.includes(day);
    const nextDays = hasDay
      ? supplier.days.filter((d) => d !== day)
      : [...supplier.days, day];
    queueCatalogDraft({
      type: 'admin:supplier_update',
      supplierId: supplier.id,
      name: supplier.name,
      days: nextDays,
    });
  };

  const handleCreateSupplier = (e: React.FormEvent) => {
    e.preventDefault();
    if (isCurrentTabLockedByOther) return;
    const validation = validateSupplierName(supName);
    if (!validation.valid) {
      setSupError(validation.error);
      return;
    }
    setSupError('');
    const supplier = buildSupplier(validation.name, supDays);
    queueCatalogDraft({ type: 'admin:supplier_create', supplier });
    setSelectedSupplierId(supplier.id);
    setSupName('');
  };

  const toggleSinglePrivilege = (privilege: SpecialPrivilege) => {
    const exists = effectiveIntermediatePrivileges.includes(privilege);
    const next = exists
      ? effectiveIntermediatePrivileges.filter((p) => p !== privilege)
      : [...effectiveIntermediatePrivileges, privilege];
    queueCatalogDraft({ type: 'admin:intermediate_privileges_set', privileges: next });
  };

  const togglePrivilegeGroup = (groupItems: SpecialPrivilege[], allSelected: boolean) => {
    const groupSet = new Set(groupItems);
    const next = allSelected
      ? effectiveIntermediatePrivileges.filter((p) => !groupSet.has(p))
      : Array.from(new Set([...effectiveIntermediatePrivileges, ...groupItems]));
    queueCatalogDraft({ type: 'admin:intermediate_privileges_set', privileges: next });
  };

  const setAllPrivileges = (enabled: boolean) => {
    queueCatalogDraft({
      type: 'admin:intermediate_privileges_set',
      privileges: enabled ? [...ALL_SPECIAL_PRIVILEGES] : [],
    });
  };

  const toggleMemberAllowedList = (member: RoomMemberPublic, dept: DepartmentListKey) => {
    if (member.role === 'admin') return;
    const current = member.allowedLists || ['negozio'];
    const has = current.includes(dept);
    if (has && current.length <= 1) return; // Require at least 1 assigned list
    const next = has ? current.filter((d) => d !== dept) : [...current, dept];
    handleSafeResolveMember(member.id, 'permissions_update', { allowedLists: next });
  };

  const toggleMemberCustomPrivilege = (member: RoomMemberPublic, priv: SpecialPrivilege) => {
    const baseList = Array.isArray(member.customPrivileges)
      ? member.customPrivileges
      : effectiveIntermediatePrivileges;
    const has = baseList.includes(priv);
    const next = has ? baseList.filter((p) => p !== priv) : [...baseList, priv];
    handleSafeResolveMember(member.id, 'permissions_update', { customPrivileges: next });
  };

  return (
    <section
      aria-label={isFullAdmin ? 'Gestione App' : 'Gestione Autorizzata'}
      className="space-y-3"
    >
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-4 space-y-3">
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 w-9 rounded-xl bg-slate-900 dark:bg-teal-700 text-white flex items-center justify-center shrink-0">
              {isFullAdmin ? (
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Sparkles className="h-4 w-4" aria-hidden="true" />
              )}
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
                Gestione
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {isFullAdmin
                  ? 'Prodotti, fornitori con giorni, chiusura, team e report'
                  : 'Sezioni autorizzate e report produzione'}
              </p>
            </div>
          </div>
        </div>

        {/* 5 Clean Consolidated Tabs */}
        <div
          className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl"
          role="tablist"
          aria-label="Sezioni Gestione"
        >
          {canProducts && (
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'products'}
              data-testid="admin-tab-products"
              onClick={() => setTab('products')}
              className={`min-h-[38px] px-3 text-xs font-semibold rounded-lg transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 ${
                tab === 'products'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <PackagePlus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Prodotti</span>
              {foreignLocksByTab.products && (
                <Lock className="h-3 w-3 text-amber-600 dark:text-amber-400 shrink-0" aria-label="In uso" />
              )}
            </button>
          )}

          {canCalendarSuppliers && (
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'suppliers'}
              data-testid="admin-tab-suppliers"
              onClick={() => setTab('suppliers')}
              className={`min-h-[38px] px-3 text-xs font-semibold rounded-lg transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 ${
                tab === 'suppliers'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Store className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Fornitori</span>
              {foreignLocksByTab.suppliers && (
                <Lock className="h-3 w-3 text-amber-600 dark:text-amber-400 shrink-0" aria-label="In uso" />
              )}
            </button>
          )}

          {canClosingCatalog && (
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'closing'}
              data-testid="admin-tab-closing"
              onClick={() => setTab('closing')}
              className={`min-h-[38px] px-3 text-xs font-semibold rounded-lg transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 ${
                tab === 'closing'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <MoonStar className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Chiusura</span>
              {foreignLocksByTab.closing && (
                <Lock className="h-3 w-3 text-amber-600 dark:text-amber-400 shrink-0" aria-label="In uso" />
              )}
            </button>
          )}

          {(canManageAccess || canManageMembers) && (
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'permissions'}
              onClick={() => setTab('permissions')}
              data-testid="admin-tab-permissions"
              className={`min-h-[38px] px-3 text-xs font-semibold rounded-lg transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 tabular-nums ${
                tab === 'permissions'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <KeyRound className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                Team{totalPermissionAlerts > 0 ? ` (${totalPermissionAlerts})` : ''}
              </span>
              {foreignLocksByTab.permissions && (
                <Lock className="h-3 w-3 text-amber-600 dark:text-amber-400 shrink-0" aria-label="In uso" />
              )}
            </button>
          )}

          {canReport && (
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'report'}
              onClick={() => setTab('report')}
              data-testid="admin-tab-report"
              className={`min-h-[38px] px-3 text-xs font-semibold rounded-lg transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 tabular-nums ${
                tab === 'report'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                Report{unreadMessagesCount > 0 ? ` (${unreadMessagesCount})` : ''}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* INLINE ERROR ALERT INSIDE GESTIONE SO USERS SEE FIRESTORE REJECTIONS IMMEDIATELY */}
      {actionError && (
        <div
          role="alert"
          data-testid="admin-action-error"
          className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/70 px-3.5 py-2.5 text-xs font-semibold text-rose-800 dark:text-rose-200 flex items-center justify-between gap-2"
        >
          <span>{actionError}</span>
          {onDismissActionError && (
            <button
              type="button"
              onClick={onDismissActionError}
              aria-label="Chiudi avviso errore"
              className="min-h-[28px] min-w-[28px] flex items-center justify-center rounded-lg hover:bg-rose-100 dark:hover:bg-rose-900/60 shrink-0"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      )}

      {/* ACTIVE MUTUAL-EXCLUSION TAB LOCK NOTICE (NON-BLOCKING FOR UTENTE INTERMEDIO) */}
      {activeTabForeignLock && (
        <div
          role="status"
          data-testid="admin-tab-locked-banner"
          className="rounded-2xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/60 p-3.5 sm:px-4 flex items-start gap-2.5"
        >
          <Lock
            className="h-4 w-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <div className="min-w-0 space-y-0.5">
            <p className="text-xs sm:text-sm font-bold text-amber-950 dark:text-amber-100">
              {bypassManagementLocks
                ? `Altra sessione attiva su ${getManagementLockTabLabel(activeTabForeignLock.tab)}: ${activeTabForeignLock.holderName} (${getRoleLabel(activeTabForeignLock.holderRole)})`
                : `Scheda ${getManagementLockTabLabel(activeTabForeignLock.tab)} in uso da ${activeTabForeignLock.holderName} (${getRoleLabel(activeTabForeignLock.holderRole)})`}
            </p>
            <p className="text-[11px] sm:text-xs text-amber-900 dark:text-amber-200">
              {bypassManagementLocks
                ? 'Puoi comunque modificare e salvare normalmente anche mentre ci sono altre sessioni aperte.'
                : 'Modifiche bloccate in sola lettura finché non esce dalla scheda (o dopo 2 minuti e mezzo di inattività).'}
            </p>
          </div>
        </div>
      )}

      {/* SINGLE STICKY UNSAVED DRAFT BAR FOR ALL MANAGEMENT TABS */}
      {catalogDraftEvents.length > 0 && (
        <div
          role="status"
          data-testid="admin-catalog-draft-banner"
          className="sticky top-[56px] lg:top-[68px] z-20 rounded-2xl border border-amber-300 dark:border-amber-700 bg-amber-50/95 dark:bg-amber-950/95 backdrop-blur-sm shadow-md p-3.5 sm:px-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
        >
          <div className="min-w-0">
            <p className="text-xs sm:text-sm font-bold text-amber-950 dark:text-amber-100">
              {catalogDraftEvents.length === 1
                ? '1 modifica in bozza (non ancora caricata)'
                : `${catalogDraftEvents.length} modifiche in bozza (non ancora caricate)`}
            </p>
            <p className="text-[11px] sm:text-xs text-amber-900 dark:text-amber-200">
              {lockedDraftLock
                ? `Salvataggio bloccato: ${lockedDraftLock.holderName} sta lavorando in ${getManagementLockTabLabel(lockedDraftLock.tab)}.`
                : 'Premi “Salva modifiche” per caricare tutto con 1 solo invio su Firestore.'}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              data-testid="admin-save-catalog-btn"
              disabled={isCommittingCatalog || Boolean(lockedDraftLock)}
              onClick={() => void handleCommitCatalogDraft()}
              className="min-h-[40px] px-3.5 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-xs font-semibold text-white flex items-center gap-1.5 whitespace-nowrap"
            >
              <Save className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                {isCommittingCatalog
                  ? 'Salvataggio...'
                  : `Salva modifiche (${catalogDraftEvents.length})`}
              </span>
            </button>
            <button
              type="button"
              data-testid="admin-discard-catalog-btn"
              disabled={isCommittingCatalog}
              onClick={handleDiscardCatalogDraft}
              className="min-h-[40px] px-3 rounded-xl border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 disabled:opacity-60 text-xs font-semibold text-amber-950 dark:text-amber-200 hover:bg-amber-100/60 whitespace-nowrap"
            >
              Annulla
            </button>
          </div>
        </div>
      )}

      {catalogSavedNotice && catalogDraftEvents.length === 0 && (
        <div
          role="status"
          data-testid="admin-catalog-saved-notice"
          className="rounded-xl border border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/60 px-3.5 py-2.5 text-xs font-semibold text-teal-900 dark:text-teal-200 flex items-center gap-2"
        >
          <Check className="h-4 w-4 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
          <span>Tutte le modifiche salvate in 1 solo invio.</span>
        </div>
      )}

      {/* TAB 1: PRODUCTS CATALOG (GUIDED FLOW: 1. REPARTO -> 2. FORNITORE + COLLAPSIBLE NEW FORM) */}
      {tab === 'products' && canProducts && (
        <div className="space-y-3">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
            <div>
              <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                1. Reparto del catalogo
              </span>
              {catalogDepartments.length > 1 ? (
                <div
                  className="grid grid-flow-col auto-cols-fr gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl"
                  role="group"
                  aria-label="Reparto prodotti"
                >
                  {catalogDepartments.map((d) => {
                    const active = catalogDepartment === d.id;
                    return (
                      <button
                        key={d.id}
                        type="button"
                        data-testid={`admin-catalog-dept-${d.id}`}
                        onClick={() => {
                          setCatalogDepartment(d.id);
                          setMoveTargetDepartment(d.id);
                          setOpenProductMenuId(null);
                          if (isFullAdmin || effectiveAllowedLists.includes(d.id)) {
                            onChangeDepartment?.(d.id);
                          }
                        }}
                        aria-pressed={active}
                        className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-teal-700 text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {d.label}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="min-h-[38px] px-3 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center text-xs text-slate-700 dark:text-slate-200">
                  <span>
                    Reparto assegnato:{' '}
                    <strong className="text-teal-700 dark:text-teal-400">
                      {getDepartmentLabel(catalogDepartment)}
                    </strong>
                  </span>
                </div>
              )}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-end gap-2">
              <div className="flex-1 min-w-0">
                <label htmlFor="admin-supplier-select" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  2. Fornitore ({getDepartmentLabel(catalogDepartment)})
                </label>
                <select
                  id="admin-supplier-select"
                  value={activeSupplier?.id || ''}
                  onChange={(e) => {
                    setSelectedSupplierId(e.target.value);
                    setOpenProductMenuId(null);
                  }}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm font-semibold text-slate-900 dark:text-slate-100 focus:border-teal-600 focus:outline-none"
                >
                  {effectiveSuppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({getSupplierProducts(s, catalogDepartment).length})
                    </option>
                  ))}
                </select>
              </div>

              {activeSupplier && (
                <button
                  type="button"
                  data-testid="toggle-new-product-form"
                  disabled={isCurrentTabLockedByOther}
                  onClick={() => setShowAddProductForm((v) => !v)}
                  aria-expanded={showAddProductForm}
                  className={`min-h-[44px] px-4 rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${
                    showAddProductForm
                      ? 'border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                      : 'bg-teal-700 hover:bg-teal-800 text-white'
                  }`}
                >
                  {showAddProductForm ? (
                    <>
                      <X className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Chiudi</span>
                    </>
                  ) : (
                    <>
                      <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Nuovo prodotto</span>
                    </>
                  )}
                </button>
              )}
            </div>

            {activeSupplier && showAddProductForm && (
              <form onSubmit={handleAddProduct} className="space-y-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
                <div>
                  <label htmlFor="admin-prod-name" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Aggiungi in {activeSupplier.name} · {getDepartmentLabel(catalogDepartment)}
                  </label>
                  <input
                    id="admin-prod-name"
                    type="text"
                    value={prodName}
                    onChange={(e) => {
                      setProdName(e.target.value);
                      if (prodError) setProdError('');
                    }}
                    placeholder={`Es. prodotto per ${getDepartmentLabel(catalogDepartment)}...`}
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 text-sm text-slate-900 dark:text-slate-100 focus:border-teal-600 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-12 gap-2">
                  <div className="col-span-5">
                    <label htmlFor="admin-prod-unit" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                      Unità
                    </label>
                    <select
                      id="admin-prod-unit"
                      value={prodUnit}
                      onChange={(e) => setProdUnit(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100 focus:border-teal-600 focus:outline-none"
                    >
                      {PRODUCT_UNITS.map((u) => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="col-span-7 flex items-end">
                    <button
                      type="submit"
                      className="w-full min-h-[44px] rounded-xl bg-teal-700 px-4 text-sm font-semibold text-white hover:bg-teal-800 flex items-center justify-center gap-1.5 whitespace-nowrap"
                    >
                      <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Aggiungi alla lista</span>
                    </button>
                  </div>
                </div>

                {prodError && (
                  <p role="alert" className="text-xs font-semibold text-rose-700 dark:text-rose-400">
                    {prodError}
                  </p>
                )}
              </form>
            )}
          </div>

          {activeSupplier && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-visible">
              <div className="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span className="font-semibold text-slate-700 dark:text-slate-200 truncate">
                  {activeSupplier.name} · {getDepartmentLabel(catalogDepartment)}
                </span>
                <span className="tabular-nums shrink-0">
                  <strong className="text-slate-900 dark:text-white">{activeSupplierProducts.length}</strong> prodotti
                  <span className="hidden sm:inline"> · trascina per riordinare</span>
                </span>
              </div>

              {activeSupplierProducts.length === 0 ? (
                <p className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  Nessun prodotto in {getDepartmentLabel(catalogDepartment)} per {activeSupplier.name}. Premi &ldquo;+ Nuovo prodotto&rdquo; per iniziare.
                </p>
              ) : (
                activeSupplierProducts.map((prod, idx) => {
                  const isEditingProd = editingProductId === prod.id;
                  const isMovingProd = movingProductId === prod.id;
                  const isMenuOpen = openProductMenuId === prod.id;
                  const isDragOver = dragOverProductId === prod.id && draggedProductId !== prod.id;
                  const isDragging = draggedProductId === prod.id;

                  return (
                    <div
                      key={prod.id}
                      data-testid="admin-product-row"
                      draggable={!isEditingProd && !isMovingProd && !isCurrentTabLockedByOther}
                      onDragStart={() => {
                        if (isCurrentTabLockedByOther) return;
                        setDraggedProductId(prod.id);
                      }}
                      onDragOver={(e) => {
                        if (!isCurrentTabLockedByOther && draggedProductId && draggedProductId !== prod.id) {
                          e.preventDefault();
                          setDragOverProductId(prod.id);
                        }
                      }}
                      onDragLeave={() => {
                        if (dragOverProductId === prod.id) setDragOverProductId(null);
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        if (isCurrentTabLockedByOther) return;
                        handleDropReorderProduct(activeSupplier.id, prod.id);
                      }}
                      onDragEnd={() => {
                        setDraggedProductId(null);
                        setDragOverProductId(null);
                      }}
                      className={`border-b border-slate-100 dark:border-slate-800 last:border-b-0 px-3.5 py-2 transition-colors ${
                        isDragOver
                          ? 'bg-teal-50/70 dark:bg-teal-950/50 border-t-2 border-t-teal-600'
                          : isDragging
                            ? 'opacity-50 bg-slate-50 dark:bg-slate-800'
                            : 'bg-white dark:bg-slate-900'
                      }`}
                    >
                      {isEditingProd ? (
                        <form
                          onSubmit={(e) => handleSaveProductEdit(e, activeSupplier.id, prod.id)}
                          className="space-y-2 py-1"
                        >
                          <div className="flex flex-col sm:flex-row gap-2">
                            <input
                              type="text"
                              value={editProdName}
                              onChange={(e) => {
                                setEditProdName(e.target.value);
                                if (editProdError) setEditProdError('');
                              }}
                              aria-label="Nuovo nome prodotto"
                              className="flex-1 min-h-[38px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100 focus:border-teal-600 focus:outline-none"
                            />
                            <select
                              value={editProdUnit}
                              onChange={(e) => setEditProdUnit(e.target.value)}
                              aria-label="Unità prodotto"
                              className="sm:w-28 min-h-[38px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-sm text-slate-900 dark:text-slate-100 focus:border-teal-600 focus:outline-none"
                            >
                              {PRODUCT_UNITS.map((u) => (
                                <option key={u} value={u}>
                                  {u}
                                </option>
                              ))}
                            </select>
                          </div>
                          {editProdError && (
                            <p role="alert" className="text-xs font-semibold text-rose-700 dark:text-rose-400">
                              {editProdError}
                            </p>
                          )}
                          <div className="flex items-center gap-2">
                            <button
                              type="submit"
                              aria-label="Applica modifica alla bozza"
                              className="min-h-[34px] px-3 rounded-xl bg-teal-700 text-xs font-semibold text-white hover:bg-teal-800 flex items-center gap-1"
                            >
                              <Check className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Applica</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingProductId(null);
                                setEditProdError('');
                              }}
                              className="min-h-[34px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300"
                            >
                              Annulla
                            </button>
                          </div>
                        </form>
                      ) : (
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0 flex-1">
                              <span
                                className="text-slate-300 dark:text-slate-600 cursor-grab active:cursor-grabbing shrink-0"
                                title="Trascina per riordinare"
                                aria-hidden="true"
                              >
                                <GripVertical className="h-4 w-4" />
                              </span>
                              <div className="min-w-0 flex-1">
                                <p className="text-sm font-semibold text-slate-900 dark:text-white truncate leading-tight">
                                  {prod.name}
                                </p>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-tight mt-0.5">
                                  {prod.unit} · {getDepartmentLabel(catalogDepartment)}
                                </p>
                              </div>
                            </div>

                            {/* Only 2 clean actions per row: Modifica + More (...) */}
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                disabled={isCurrentTabLockedByOther}
                                onClick={() => {
                                  setOpenProductMenuId(null);
                                  setMovingProductId(null);
                                  setEditingProductId(prod.id);
                                  setEditProdName(prod.name);
                                  setEditProdUnit(prod.unit);
                                  setEditProdError('');
                                }}
                                aria-label={`Modifica prodotto ${prod.name}`}
                                className="min-h-[38px] px-2.5 flex items-center justify-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
                              >
                                <Pencil className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                <span className="hidden sm:inline">Modifica</span>
                              </button>

                              <button
                                type="button"
                                disabled={isCurrentTabLockedByOther}
                                onClick={() =>
                                  setOpenProductMenuId((prev) => (prev === prod.id ? null : prod.id))
                                }
                                aria-expanded={isMenuOpen}
                                aria-label={`Altre azioni per ${prod.name}`}
                                className={`min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl border transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${
                                  isMenuOpen
                                    ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-200'
                                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                                }`}
                              >
                                <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                              </button>
                            </div>
                          </div>

                          {/* Clean Inline Overflow Action Bar when ... is tapped */}
                          {isMenuOpen && (
                            <div className="flex flex-wrap items-center gap-1.5 pt-1.5 pl-6 border-t border-slate-100 dark:border-slate-800">
                              <button
                                type="button"
                                disabled={idx === 0 || isCurrentTabLockedByOther}
                                onClick={() => handleStepMoveProduct(activeSupplier.id, prod.id, -1)}
                                className="min-h-[34px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-35 flex items-center gap-1"
                              >
                                <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Su</span>
                              </button>
                              <button
                                type="button"
                                disabled={idx === activeSupplierProducts.length - 1 || isCurrentTabLockedByOther}
                                onClick={() => handleStepMoveProduct(activeSupplier.id, prod.id, 1)}
                                className="min-h-[34px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-35 flex items-center gap-1"
                              >
                                <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Giù</span>
                              </button>
                              <button
                                type="button"
                                disabled={isCurrentTabLockedByOther}
                                onClick={() => {
                                  setOpenProductMenuId(null);
                                  setEditingProductId(null);
                                  setMovingProductId(isMovingProd ? null : prod.id);
                                  setMoveTargetSupplierId(activeSupplier.id);
                                  setMoveTargetDepartment(catalogDepartment);
                                }}
                                className="min-h-[34px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-teal-800 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/50 disabled:opacity-45 disabled:cursor-not-allowed flex items-center gap-1"
                              >
                                <ArrowRightLeft className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Sposta fornitore/reparto</span>
                              </button>
                              <button
                                type="button"
                                disabled={isCurrentTabLockedByOther}
                                onClick={() => {
                                  setOpenProductMenuId(null);
                                  handleDeleteProduct(activeSupplier.id, prod.id);
                                }}
                                className="min-h-[34px] px-2.5 rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/50 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-950/70 disabled:opacity-45 disabled:cursor-not-allowed flex items-center gap-1"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Elimina</span>
                              </button>
                            </div>
                          )}

                          {isMovingProd && (
                            <form
                              onSubmit={(e) => handleConfirmMoveProduct(e, prod.id)}
                              className="rounded-xl border border-teal-200 dark:border-teal-800 bg-teal-50/50 dark:bg-teal-950/30 p-2.5 space-y-2"
                            >
                              <p className="text-[11px] font-bold text-teal-950 dark:text-teal-200">
                                Sposta &ldquo;{prod.name}&rdquo; verso:
                              </p>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                <select
                                  value={moveTargetSupplierId}
                                  onChange={(e) => setMoveTargetSupplierId(e.target.value)}
                                  aria-label="Fornitore di destinazione"
                                  className="min-h-[36px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-xs font-semibold text-slate-900 dark:text-white"
                                >
                                  {effectiveSuppliers.map((s) => (
                                    <option key={s.id} value={s.id}>
                                      {s.name}
                                    </option>
                                  ))}
                                </select>
                                <select
                                  value={moveTargetDepartment}
                                  onChange={(e) =>
                                    setMoveTargetDepartment(e.target.value as DepartmentListKey)
                                  }
                                  aria-label="Reparto di destinazione"
                                  className="min-h-[36px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-xs font-semibold text-slate-900 dark:text-white"
                                >
                                  {catalogDepartments.map((d) => (
                                    <option key={d.id} value={d.id}>
                                      {d.label}
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="submit"
                                  className="min-h-[34px] px-3 rounded-lg bg-teal-700 hover:bg-teal-800 text-xs font-semibold text-white"
                                >
                                  Conferma spostamento
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setMovingProductId(null)}
                                  className="min-h-[34px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300"
                                >
                                  Annulla
                                </button>
                              </div>
                            </form>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: UNIFIED FORNITORI & GIORNI SETTIMANALI (ONE PLACE FOR NAME, ACTIONS & DELIVERY DAYS) */}
      {tab === 'suppliers' && canCalendarSuppliers && (
        <div className="space-y-3">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2.5">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Fornitori e Giorni di consegna ({effectiveSuppliers.length})
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Gestisci nome, elenco e giorni settimanali in un’unica scheda
                </p>
              </div>
              <button
                type="button"
                data-testid="toggle-new-supplier-form"
                disabled={isCurrentTabLockedByOther}
                onClick={() => setShowAddSupplierForm((v) => !v)}
                aria-expanded={showAddSupplierForm}
                className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${
                  showAddSupplierForm
                    ? 'border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                    : 'bg-teal-700 hover:bg-teal-800 text-white'
                }`}
              >
                {showAddSupplierForm ? (
                  <>
                    <X className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Chiudi</span>
                  </>
                ) : (
                  <>
                    <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Nuovo fornitore</span>
                  </>
                )}
              </button>
            </div>

            {showAddSupplierForm && (
              <form onSubmit={handleCreateSupplier} className="space-y-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                <div>
                  <label htmlFor="admin-sup-name" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Nome fornitore (condiviso tra Negozio, Lab e Cucina)
                  </label>
                  <input
                    id="admin-sup-name"
                    type="text"
                    value={supName}
                    onChange={(e) => {
                      setSupName(e.target.value);
                      if (supError) setSupError('');
                    }}
                    placeholder="Es. Panificio Artigianale, Macelleria..."
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 text-sm text-slate-900 dark:text-slate-100 focus:border-teal-600 focus:outline-none"
                  />
                </div>

                <div>
                  <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                    Giorni di proposta automatica
                  </span>
                  <div className="grid grid-cols-7 gap-1">
                    {WEEKDAYS.map((d) => {
                      const active = supDays.includes(d.key);
                      return (
                        <button
                          key={d.key}
                          type="button"
                          onClick={() =>
                            setSupDays((prev) =>
                              prev.includes(d.key) ? prev.filter((x) => x !== d.key) : [...prev, d.key]
                            )
                          }
                          aria-pressed={active}
                          className={`min-h-[40px] rounded-lg text-xs font-semibold transition-colors ${
                            active
                              ? 'bg-slate-900 dark:bg-teal-700 text-white'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {d.short}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {supError && (
                  <p role="alert" className="text-xs font-semibold text-rose-700 dark:text-rose-400">
                    {supError}
                  </p>
                )}

                <button
                  type="submit"
                  className="w-full min-h-[44px] rounded-xl bg-teal-700 text-sm font-semibold text-white hover:bg-teal-800 flex items-center justify-center gap-1.5"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>Crea fornitore</span>
                </button>
              </form>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
            {effectiveSuppliers.map((supplier) => {
              const negCount = getSupplierProducts(supplier, 'negozio').length;
              const labCount = getSupplierProducts(supplier, 'laboratorio').length;
              const cucCount = getSupplierProducts(supplier, 'cucina').length;
              const isConfirming = confirmDeleteId === supplier.id;
              const isRenaming = editingSupplierId === supplier.id;

              return (
                <div key={supplier.id} className="p-4 space-y-3">
                  {isRenaming ? (
                    <form
                      onSubmit={(e) => handleSaveSupplierRename(e, supplier)}
                      className="space-y-2"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          value={editSupplierName}
                          onChange={(e) => {
                            setEditSupplierName(e.target.value);
                            if (editSupplierError) setEditSupplierError('');
                          }}
                          aria-label="Rinomina fornitore"
                          className="flex-1 min-w-[160px] min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm font-semibold text-slate-900 dark:text-slate-100"
                        />
                        <button
                          type="submit"
                          aria-label="Applica rinomina alla bozza"
                          className="min-h-[40px] px-3 rounded-xl bg-teal-700 text-xs font-semibold text-white"
                        >
                          Applica
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingSupplierId(null);
                            setEditSupplierError('');
                          }}
                          className="min-h-[40px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300"
                        >
                          Annulla
                        </button>
                      </div>
                      {editSupplierError && (
                        <p role="alert" className="text-xs font-semibold text-rose-700 dark:text-rose-400">
                          {editSupplierError}
                        </p>
                      )}
                    </form>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold text-slate-900 dark:text-white truncate">{supplier.name}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          Neg {negCount} · Lab {labCount} · Cuc {cucCount}
                          <span aria-hidden="true"> · </span>
                          <span>{supplier.days.length}/7 gg</span>
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={isCurrentTabLockedByOther}
                          onClick={() => {
                            setEditingSupplierId(supplier.id);
                            setEditSupplierName(supplier.name);
                            setEditSupplierError('');
                          }}
                          aria-label={`Rinomina fornitore ${supplier.name}`}
                          className="min-h-[38px] px-2.5 flex items-center justify-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-teal-700 dark:hover:text-teal-400 disabled:opacity-45 disabled:cursor-not-allowed"
                        >
                          <Pencil className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span className="hidden sm:inline">Rinomina</span>
                        </button>

                        {effectiveSuppliers.length > 1 &&
                          (isConfirming ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                disabled={isCurrentTabLockedByOther}
                                onClick={() => {
                                  queueCatalogDraft({ type: 'admin:supplier_delete', supplierId: supplier.id });
                                  setConfirmDeleteId(null);
                                }}
                                className="min-h-[38px] px-2.5 rounded-xl bg-rose-600 text-xs font-semibold text-white disabled:opacity-45"
                              >
                                Conferma
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="min-h-[38px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
                              >
                                No
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={isCurrentTabLockedByOther}
                              onClick={() => setConfirmDeleteId(supplier.id)}
                              aria-label={`Elimina fornitore ${supplier.name}`}
                              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-slate-400 hover:bg-rose-50 dark:hover:bg-rose-950/60 hover:text-rose-700 dark:hover:text-rose-400 disabled:opacity-45 disabled:cursor-not-allowed"
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </button>
                          ))}
                      </div>
                    </div>
                  )}

                  {/* Inline 7-Day Delivery Schedule inside the exact same card */}
                  <div className="grid grid-cols-7 gap-1">
                    {WEEKDAYS.map((d) => {
                      const active = supplier.days.includes(d.key);
                      return (
                        <button
                          key={d.key}
                          type="button"
                          disabled={isCurrentTabLockedByOther}
                          onClick={() => handleToggleDay(supplier, d.key)}
                          aria-pressed={active}
                          aria-label={`${d.label} per ${supplier.name}`}
                          className={`min-h-[40px] rounded-lg text-xs font-semibold transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${
                            active
                              ? 'bg-teal-700 text-white'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                          }`}
                        >
                          {d.short}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 3: CLOSING INVENTORY ITEMS */}
      {tab === 'closing' && canClosingCatalog && (
        <div className="space-y-3">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Voci Inventario Chiusura ({effectiveClosingCatalog.length})
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Accessibile a tutto il team approvato (attivo dopo le 20:00)
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {hasClosingCounts && (
                  <button
                    type="button"
                    disabled={isCurrentTabLockedByOther}
                    onClick={() =>
                      queueCatalogDraft({
                        type: 'admin:closing_reset',
                        updatedAt: new Date().toISOString(),
                      })
                    }
                    className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center gap-1.5 whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Azzera conteggi</span>
                  </button>
                )}
                <button
                  type="button"
                  data-testid="toggle-new-closing-form"
                  disabled={isCurrentTabLockedByOther}
                  onClick={() => setShowAddClosingForm((v) => !v)}
                  aria-expanded={showAddClosingForm}
                  className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${
                    showAddClosingForm
                      ? 'border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                      : 'bg-teal-700 hover:bg-teal-800 text-white'
                  }`}
                >
                  {showAddClosingForm ? (
                    <>
                      <X className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Chiudi</span>
                    </>
                  ) : (
                    <>
                      <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Nuova voce</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {showAddClosingForm && (
              <form onSubmit={handleAddClosingItem} className="space-y-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
                <div>
                  <label htmlFor="admin-closing-name" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Nuova voce chiusura
                  </label>
                  <input
                    id="admin-closing-name"
                    type="text"
                    value={closingName}
                    onChange={(e) => {
                      setClosingName(e.target.value);
                      if (closingError) setClosingError('');
                    }}
                    placeholder="Es. Ghiaccio macchina, Pane avanzato..."
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 text-sm text-slate-900 dark:text-slate-100 focus:border-teal-600 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-12 gap-2">
                  <div className="col-span-5">
                    <label htmlFor="admin-closing-unit" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                      Unità
                    </label>
                    <select
                      id="admin-closing-unit"
                      value={closingUnit}
                      onChange={(e) => setClosingUnit(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100 focus:border-teal-600 focus:outline-none"
                    >
                      {PRODUCT_UNITS.map((u) => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="col-span-7 flex items-end">
                    <button
                      type="submit"
                      className="w-full min-h-[44px] rounded-xl bg-teal-700 px-4 text-sm font-semibold text-white hover:bg-teal-800 flex items-center justify-center gap-1.5 whitespace-nowrap"
                    >
                      <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Aggiungi voce</span>
                    </button>
                  </div>
                </div>

                {closingError && (
                  <p role="alert" className="text-xs font-semibold text-rose-700 dark:text-rose-400">
                    {closingError}
                  </p>
                )}
              </form>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            {effectiveClosingCatalog.length === 0 ? (
              <p className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                Nessuna voce nell’inventario di chiusura.
              </p>
            ) : (
              effectiveClosingCatalog.map((item) => {
                const isLinkedBaguette = isClosingBaguetteItem(item);
                return (
                  <div
                    key={item.id}
                    className="border-b border-slate-100 dark:border-slate-800 last:border-b-0 px-4 py-2.5 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">{item.name}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">Unità: {item.unit}</p>
                    </div>
                    {isLinkedBaguette ? (
                      <span className="text-xs font-semibold text-teal-700 dark:text-teal-400 shrink-0">
                        Collegata a Pane
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={isCurrentTabLockedByOther}
                        onClick={() =>
                          queueCatalogDraft({
                            type: 'admin:closing_item_delete',
                            itemId: item.id,
                          })
                        }
                        aria-label={`Rimuovi voce chiusura ${item.name}`}
                        className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:bg-rose-50 dark:hover:bg-rose-950/60 hover:text-rose-700 dark:hover:text-rose-400 transition-colors shrink-0 disabled:opacity-45 disabled:cursor-not-allowed"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* TAB 4: USERS, INDIVIDUAL PER-USER PERMISSIONS, MULTI-LIST ACCESS & INTERMEDIATE PRIVILEGES */}
      {tab === 'permissions' && (canManageAccess || canManageMembers) && (
        <div className="space-y-3">
          {/* 1. Pending Registrations (Shown prominently whenever pending > 0) */}
          {/* 1. Collapsible Pending Registrations (Always closed initially) */}
          {canManageMembers && pendingMembers.length > 0 && (
            <div className="rounded-2xl border border-amber-300 dark:border-amber-800 bg-white dark:bg-slate-900 overflow-hidden">
              <button
                type="button"
                onClick={() => setShowPendingMembersCard((v) => !v)}
                aria-expanded={showPendingMembersCard}
                className="w-full p-3.5 sm:p-4 flex items-center justify-between gap-2.5 text-left hover:bg-amber-50/40 dark:hover:bg-amber-950/20 transition-colors"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <UserCheck className="h-4 w-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Nuove richieste di registrazione ({pendingMembers.length})
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Scegli livello e liste accessibili (Negozio, Laboratorio, Cucina) prima di accettare.
                    </p>
                  </div>
                </div>
                {showPendingMembersCard ? (
                  <ChevronUp className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
                )}
              </button>

              {showPendingMembersCard && (
                <div className="px-3.5 pb-3.5 sm:px-4 sm:pb-4 border-t border-amber-100 dark:border-amber-900/50 pt-3">
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                    {pendingMembers.map((member) => {
                      const chosenRole = roleDraftByMember[member.id] || 'base';
                      const chosenLists =
                        chosenRole === 'admin'
                          ? ALL_DEPARTMENT_LISTS
                          : listsDraftByMember[member.id] || member.allowedLists || ['negozio'];

                      return (
                        <div
                          key={member.id}
                          data-testid="pending-member-row"
                          className="p-3 bg-white dark:bg-slate-900 space-y-2.5"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                              {member.email}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                              Nome: {member.name}
                            </p>
                          </div>

                          <div className="space-y-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <select
                                aria-label={`Livello per ${member.email}`}
                                disabled={isCurrentTabLockedByOther}
                                value={chosenRole}
                                onChange={(e) =>
                                  setRoleDraftByMember((prev) => ({
                                    ...prev,
                                    [member.id]: e.target.value as UserRole,
                                  }))
                                }
                                className="min-h-[38px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-xs font-semibold text-slate-900 dark:text-slate-100 disabled:opacity-45 disabled:cursor-not-allowed"
                              >
                                {assignableMemberRoles.map((r) => (
                                  <option key={r.id} value={r.id}>
                                    {r.label}
                                  </option>
                                ))}
                              </select>

                              {DEPARTMENT_LISTS.map((d) => {
                                const selected = chosenLists.includes(d.id);
                                return (
                                  <button
                                    key={d.id}
                                    type="button"
                                    disabled={chosenRole === 'admin' || isCurrentTabLockedByOther}
                                    onClick={() => {
                                      if (chosenRole === 'admin') return;
                                      const next = selected
                                        ? chosenLists.length > 1
                                          ? chosenLists.filter((x) => x !== d.id)
                                          : chosenLists
                                        : [...chosenLists, d.id];
                                      setListsDraftByMember((prev) => ({
                                        ...prev,
                                        [member.id]: next,
                                      }));
                                    }}
                                    aria-pressed={selected}
                                    className={`min-h-[38px] px-2.5 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed ${
                                      selected
                                        ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/60 text-teal-900 dark:text-teal-200'
                                        : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                                    }`}
                                  >
                                    {d.shortLabel}
                                  </button>
                                );
                              })}
                            </div>

                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={isCurrentTabLockedByOther}
                                onClick={() =>
                                  handleSafeResolveMember(member.id, 'approved', {
                                    role: chosenRole,
                                    allowedLists: chosenLists,
                                    canAccessOrders: true,
                                  })
                                }
                                className="min-h-[38px] px-3 rounded-xl bg-teal-700 text-xs font-semibold text-white hover:bg-teal-800 flex items-center gap-1 disabled:opacity-45 disabled:cursor-not-allowed"
                              >
                                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Accetta</span>
                              </button>

                              <button
                                type="button"
                                disabled={isCurrentTabLockedByOther}
                                onClick={() => handleSafeResolveMember(member.id, 'rejected')}
                                className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-rose-50 dark:hover:bg-rose-950/60 hover:text-rose-700 dark:hover:text-rose-400 flex items-center gap-1 disabled:opacity-45 disabled:cursor-not-allowed"
                              >
                                <X className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Rifiuta</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 2. Per-User Directory, Multi-List Permissions, Expulsion & Direct Deletion */}
          {canManageMembers && (
            <div
              data-testid="registered-members-card"
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3"
            >
              <div className="flex items-start gap-2.5">
                <Users className="h-4 w-4 text-teal-700 dark:text-teal-400 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Utenti e permessi individuali ({registeredUsers.length})
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Assegna a ogni utente livello (Base, Intermedio, Admin), una o più liste (Negozio, Laboratorio, Cucina), espelli o elimina definitivamente.
                  </p>
                </div>
              </div>

              {registeredUsers.length > 4 && (
                <div className="relative">
                  <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                  <input
                    type="search"
                    value={memberSearch}
                    onChange={(e) => setMemberSearch(e.target.value)}
                    aria-label="Filtra utente registrato"
                    placeholder="Cerca email o nome utente..."
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 pl-9 pr-3 text-xs text-slate-900 dark:text-slate-100 focus:border-teal-600 focus:outline-none"
                  />
                </div>
              )}

              {filteredRegisteredUsers.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-1">
                  {registeredUsers.length === 0
                    ? 'Nessun altro utente registrato oltre all’Admin principale.'
                    : 'Nessun utente registrato corrisponde alla ricerca.'}
                </p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  {filteredRegisteredUsers.map((m) => {
                    const isOnline = onlineNames.has(m.name.trim().toLowerCase());
                    const isTargetAdmin = m.role === 'admin';
                    const canModifyTarget =
                      isRootAdmin ||
                      (isFullAdmin && !isTargetAdmin) ||
                      (!isFullAdmin && m.role === 'base');
                    const canDeleteTarget = isFullAdmin && !isTargetAdmin;
                    const isExpanded = expandedMemberId === m.id;
                    const isConfirmingDelete = confirmDeleteMemberId === m.id;
                    const hasCustomPrivs =
                      m.role === 'intermedio' && Array.isArray(m.customPrivileges);
                    const effectiveUserPrivs = hasCustomPrivs
                      ? m.customPrivileges || []
                      : effectiveIntermediatePrivileges;

                    const statusLabel =
                      m.status === 'approved'
                        ? 'Approvato'
                        : m.status === 'pending'
                          ? 'In attesa'
                          : m.status === 'rejected'
                            ? 'Rifiutato'
                            : 'Espulso';

                    const listsSummary =
                      m.role === 'admin'
                        ? 'Tutte le liste'
                        : m.allowedLists.map((d) => getDepartmentLabel(d)).join(', ');

                    return (
                      <div
                        key={m.id}
                        data-testid="registered-member-row"
                        className="p-3 bg-white dark:bg-slate-900 space-y-2.5"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex items-center gap-2 flex-wrap">
                              <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                                {m.name}
                              </p>
                              <span
                                className={`text-[11px] font-semibold px-1.5 py-0.5 rounded-md ${
                                  m.status === 'approved'
                                    ? 'bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300'
                                    : m.status === 'pending'
                                      ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                                      : 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300'
                                }`}
                              >
                                {statusLabel}
                              </span>
                              {isOnline && (
                                <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                                  · Online
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-500 dark:text-slate-400 break-words">
                              <strong className="text-slate-700 dark:text-slate-200">{getRoleLabel(m.role)}</strong>
                              <span aria-hidden="true"> · </span>
                              <span>{listsSummary}</span>
                              {m.email && m.email !== m.name && (
                                <>
                                  <span aria-hidden="true"> · </span>
                                  <span className="font-mono break-all">{m.email}</span>
                                </>
                              )}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            {canModifyTarget && (
                              <button
                                type="button"
                                disabled={isCurrentTabLockedByOther}
                                onClick={() =>
                                  setExpandedMemberId((prev) => (prev === m.id ? null : m.id))
                                }
                                aria-expanded={isExpanded}
                                data-testid={`member-permissions-toggle-${m.id}`}
                                className={`min-h-[36px] px-2.5 rounded-lg border text-xs font-semibold flex items-center gap-1 transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${
                                  isExpanded
                                    ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/60 text-teal-900 dark:text-teal-200'
                                    : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
                                }`}
                              >
                                <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                <span>Permessi</span>
                                {isExpanded ? (
                                  <ChevronUp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                ) : (
                                  <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                )}
                              </button>
                            )}

                            {canModifyTarget && m.status !== 'approved' && (
                              <button
                                type="button"
                                disabled={isCurrentTabLockedByOther}
                                onClick={() => handleSafeResolveMember(m.id, 'approved')}
                                aria-label={`Approva o riammetti ${m.name}`}
                                className="min-h-[36px] px-2.5 rounded-lg bg-teal-700 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-45 disabled:cursor-not-allowed"
                              >
                                {m.status === 'expelled' ? 'Riammetti' : 'Approva'}
                              </button>
                            )}

                            {canModifyTarget && m.status !== 'expelled' && (
                              <button
                                type="button"
                                disabled={isCurrentTabLockedByOther}
                                data-testid="expel-registered-member-btn"
                                onClick={() => handleSafeResolveMember(m.id, 'expelled')}
                                aria-label={`Espelli utente ${m.name}`}
                                className="min-h-[36px] px-2.5 rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/60 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-100 flex items-center gap-1 disabled:opacity-45 disabled:cursor-not-allowed"
                              >
                                <UserX className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                <span>Espelli</span>
                              </button>
                            )}

                            {canDeleteTarget &&
                              (isConfirmingDelete ? (
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    disabled={isCurrentTabLockedByOther}
                                    data-testid="confirm-delete-member-btn"
                                    onClick={() => {
                                      handleSafeResolveMember(m.id, 'delete');
                                      setConfirmDeleteMemberId(null);
                                    }}
                                    className="min-h-[36px] px-2.5 rounded-lg bg-rose-600 text-xs font-semibold text-white disabled:opacity-45"
                                  >
                                    Conferma
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteMemberId(null)}
                                    className="min-h-[36px] px-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300"
                                  >
                                    No
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  disabled={isCurrentTabLockedByOther}
                                  data-testid="delete-registered-member-btn"
                                  onClick={() => setConfirmDeleteMemberId(m.id)}
                                  aria-label={`Elimina utente ${m.name}`}
                                  className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-rose-50 dark:hover:bg-rose-950/50 hover:text-rose-700 dark:hover:text-rose-300 flex items-center gap-1 disabled:opacity-45 disabled:cursor-not-allowed"
                                >
                                  <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                  <span>Elimina</span>
                                </button>
                              ))}
                          </div>
                        </div>

                        {/* Expandable Per-User Permissions Drawer */}
                        {isExpanded && canModifyTarget && (
                          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3 space-y-3">
                            {/* Level Assignment */}
                            <div>
                              <span className="block text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1.5">
                                Livello utente
                              </span>
                              <div className="grid grid-cols-3 gap-1.5">
                                {assignableMemberRoles.map((r) => {
                                  const active = m.role === r.id;
                                  return (
                                    <button
                                      key={r.id}
                                      type="button"
                                      disabled={isCurrentTabLockedByOther}
                                      onClick={() =>
                                        handleSafeResolveMember(m.id, 'permissions_update', {
                                          role: r.id,
                                          allowedLists:
                                            r.id === 'admin' || (r.id === 'intermedio' && m.role === 'base')
                                              ? ALL_DEPARTMENT_LISTS
                                              : m.allowedLists,
                                        })
                                      }
                                      aria-pressed={active}
                                      className={`min-h-[38px] px-2 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed ${
                                        active
                                          ? 'border-teal-700 bg-teal-700 text-white'
                                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                                      }`}
                                    >
                                      {r.id === 'intermedio' ? 'Intermedio' : r.label}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>

                            {/* Multi-List Assignment */}
                            <div>
                              <div className="flex items-center justify-between gap-2 mb-1.5">
                                <span className="block text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                                  Liste accessibili (selezione multipla)
                                </span>
                                {m.role !== 'admin' && m.allowedLists.length < 3 && (
                                  <button
                                    type="button"
                                    disabled={isCurrentTabLockedByOther}
                                    onClick={() =>
                                      handleSafeResolveMember(m.id, 'permissions_update', {
                                        allowedLists: [...ALL_DEPARTMENT_LISTS],
                                      })
                                    }
                                    className="text-[11px] font-semibold text-teal-700 dark:text-teal-400 hover:underline disabled:opacity-45 disabled:cursor-not-allowed"
                                  >
                                    Attiva tutte
                                  </button>
                                )}
                              </div>
                              <div className="grid grid-cols-3 gap-1.5">
                                {DEPARTMENT_LISTS.map((d) => {
                                  const enabled =
                                    m.role === 'admin' || m.allowedLists.includes(d.id);
                                  return (
                                    <button
                                      key={d.id}
                                      type="button"
                                      disabled={m.role === 'admin' || isCurrentTabLockedByOther}
                                      onClick={() => toggleMemberAllowedList(m, d.id)}
                                      aria-pressed={enabled}
                                      className={`min-h-[38px] px-2 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed ${
                                        enabled
                                          ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/60 text-teal-900 dark:text-teal-200'
                                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                                      }`}
                                    >
                                      {d.label}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>

                            {/* Direct Order Compilation Access */}
                            {m.role !== 'admin' && (
                              <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200/70 dark:border-slate-800">
                                <div className="min-w-0">
                                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                                    Compilazione Ordini Fornitori
                                  </p>
                                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                    WhatsApp e Chiusura restano sempre attivi
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  disabled={isCurrentTabLockedByOther}
                                  aria-pressed={m.canAccessOrders}
                                  onClick={() =>
                                    handleSafeResolveMember(m.id, 'permissions_update', {
                                      canAccessOrders: !m.canAccessOrders,
                                    })
                                  }
                                  className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${
                                    m.canAccessOrders
                                      ? 'bg-teal-700 text-white'
                                      : 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                                  }`}
                                >
                                  {m.canAccessOrders ? 'Attivo' : 'Bloccato'}
                                </button>
                              </div>
                            )}

                            {/* Individual Utente Intermedio Privilege Overrides */}
                            {isFullAdmin && m.role === 'intermedio' && (
                              <div className="space-y-2 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="text-[11px] font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                                    Privilegi Utente Intermedio
                                  </span>
                                  <div className="flex items-center gap-1">
                                    <button
                                      type="button"
                                      disabled={isCurrentTabLockedByOther}
                                      onClick={() =>
                                        handleSafeResolveMember(m.id, 'permissions_update', {
                                          customPrivileges: null,
                                        })
                                      }
                                      className={`min-h-[30px] px-2 rounded-lg text-[11px] font-semibold disabled:opacity-45 disabled:cursor-not-allowed ${
                                        !hasCustomPrivs
                                          ? 'bg-slate-900 dark:bg-teal-700 text-white'
                                          : 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                                      }`}
                                    >
                                      Profilo comune
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isCurrentTabLockedByOther}
                                      onClick={() =>
                                        handleSafeResolveMember(m.id, 'permissions_update', {
                                          customPrivileges: [...effectiveIntermediatePrivileges],
                                        })
                                      }
                                      className={`min-h-[30px] px-2 rounded-lg text-[11px] font-semibold disabled:opacity-45 disabled:cursor-not-allowed ${
                                        hasCustomPrivs
                                          ? 'bg-slate-900 dark:bg-teal-700 text-white'
                                          : 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                                      }`}
                                    >
                                      Personalizzati
                                    </button>
                                  </div>
                                </div>

                                {hasCustomPrivs ? (
                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                    {SPECIAL_PRIVILEGE_GROUPS.flatMap((g) => g.items).map((item) => {
                                      const enabled = effectiveUserPrivs.includes(item.id);
                                      return (
                                        <button
                                          key={item.id}
                                          type="button"
                                          disabled={isCurrentTabLockedByOther}
                                          onClick={() => toggleMemberCustomPrivilege(m, item.id)}
                                          aria-pressed={enabled}
                                          className={`min-h-[38px] px-2.5 py-1.5 rounded-lg border text-left text-xs font-semibold flex items-center justify-between gap-2 disabled:opacity-45 disabled:cursor-not-allowed ${
                                            enabled
                                              ? 'border-teal-600 bg-white dark:bg-teal-950/50 text-slate-900 dark:text-white'
                                              : 'border-slate-200 dark:border-slate-800 bg-white/70 dark:bg-slate-900 text-slate-500 dark:text-slate-400'
                                          }`}
                                        >
                                          <span className="truncate">{item.label}</span>
                                          <span
                                            className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                              enabled
                                                ? 'bg-teal-700 text-white'
                                                : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                                            }`}
                                          >
                                            {enabled ? 'Sì' : 'No'}
                                          </span>
                                        </button>
                                      );
                                    })}
                                  </div>
                                ) : (
                                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                    Usa i {effectiveIntermediatePrivileges.length}/{ALL_SPECIAL_PRIVILEGES.length} privilegi comuni configurati per il profilo Utente Intermedio.
                                  </p>
                                )}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* 3. Shared Intermediate User Special Privileges Card (Collapsible, preserves single, group & all controls) */}
          {isFullAdmin && (
            <div
              data-testid="intermediate-privileges-card"
              className="rounded-2xl border border-teal-200 dark:border-teal-900 bg-white dark:bg-slate-900 overflow-hidden"
            >
              <button
                type="button"
                onClick={() => setShowIntermediateGlobalCard((v) => !v)}
                aria-expanded={showIntermediateGlobalCard}
                className="w-full p-4 flex items-center justify-between gap-3 text-left hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <Sparkles className="h-4 w-4 text-teal-700 dark:text-teal-400 shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Privilegi Speciali · Profilo Utente Intermedio
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {effectiveIntermediatePrivileges.length}/{ALL_SPECIAL_PRIVILEGES.length} attivi · Singoli, a gruppi o tutti
                    </p>
                  </div>
                </div>
                {showIntermediateGlobalCard ? (
                  <ChevronUp className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
                )}
              </button>

              {showIntermediateGlobalCard && (
                <div className="px-4 pb-4 space-y-3 border-t border-slate-100 dark:border-slate-800 pt-3">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      disabled={isCurrentTabLockedByOther}
                      data-testid="privileges-enable-all"
                      onClick={() => setAllPrivileges(true)}
                      className="min-h-[36px] px-3 rounded-xl bg-teal-700 hover:bg-teal-800 text-xs font-semibold text-white whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed"
                    >
                      Attiva tutti
                    </button>
                    <button
                      type="button"
                      disabled={isCurrentTabLockedByOther}
                      data-testid="privileges-disable-all"
                      onClick={() => setAllPrivileges(false)}
                      className="min-h-[36px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed"
                    >
                      Disattiva tutti
                    </button>
                  </div>

                  <div className="space-y-2.5">
                    {SPECIAL_PRIVILEGE_GROUPS.map((group) => {
                      const groupIds = group.items.map((item) => item.id);
                      const activeCount = groupIds.filter((id) =>
                        effectiveIntermediatePrivileges.includes(id)
                      ).length;
                      const allGroupSelected = activeCount === groupIds.length;

                      return (
                        <div
                          key={group.id}
                          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3 space-y-2.5"
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-slate-900 dark:text-white">
                                {group.label}{' '}
                                <span className="font-mono text-teal-700 dark:text-teal-400">
                                  ({activeCount}/{groupIds.length})
                                </span>
                              </p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                {group.description}
                              </p>
                            </div>

                            <button
                              type="button"
                              disabled={isCurrentTabLockedByOther}
                              data-testid={`privilege-group-toggle-${group.id}`}
                              aria-pressed={allGroupSelected}
                              onClick={() => togglePrivilegeGroup(groupIds, allGroupSelected)}
                              className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 disabled:opacity-45 disabled:cursor-not-allowed ${
                                allGroupSelected
                                  ? 'bg-slate-900 dark:bg-teal-700 text-white hover:bg-slate-800'
                                  : 'border border-teal-600/40 bg-white dark:bg-slate-800 text-teal-800 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/40'
                              }`}
                            >
                              {allGroupSelected ? 'Disattiva gruppo' : 'Attiva gruppo'}
                            </button>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {group.items.map((item) => {
                              const enabled = effectiveIntermediatePrivileges.includes(item.id);
                              return (
                                <button
                                  key={item.id}
                                  type="button"
                                  disabled={isCurrentTabLockedByOther}
                                  data-testid={`privilege-toggle-${item.id}`}
                                  aria-pressed={enabled}
                                  onClick={() => toggleSinglePrivilege(item.id)}
                                  className={`min-h-[52px] p-2.5 rounded-xl border text-left transition-colors flex items-start justify-between gap-2 disabled:opacity-45 disabled:cursor-not-allowed ${
                                    enabled
                                      ? 'border-teal-600 bg-white dark:bg-teal-950/40 text-slate-900 dark:text-white shadow-xs'
                                      : 'border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800'
                                  }`}
                                >
                                  <div className="min-w-0">
                                    <p className="text-xs font-bold leading-snug">{item.label}</p>
                                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug mt-0.5">
                                      {item.description}
                                    </p>
                                  </div>
                                  <span
                                    className={`text-[11px] font-bold shrink-0 px-2 py-0.5 rounded-md ${
                                      enabled
                                        ? 'bg-teal-700 text-white'
                                        : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                                    }`}
                                  >
                                    {enabled ? 'Attivo' : 'Off'}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 4. Collapsible Section Access Requests & Base Level Switch */}
          {canManageAccess && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
              <button
                type="button"
                onClick={() => setShowAccessRequestsCard((v) => !v)}
                aria-expanded={showAccessRequestsCard}
                className="w-full p-4 flex items-center justify-between gap-3 text-left hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
              >
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Richieste accesso &amp; regola generale Ordini ({pendingRequests.length})
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    WhatsApp e Chiusura sempre attivi per tutti
                  </p>
                </div>
                {showAccessRequestsCard ? (
                  <ChevronUp className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
                )}
              </button>

              {showAccessRequestsCard && (
                <div className="px-4 pb-4 space-y-3 border-t border-slate-100 dark:border-slate-800 pt-3">
                  {pendingRequests.length > 0 && (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                      {pendingRequests.map((req) => (
                        <div
                          key={req.id}
                          data-testid="pending-access-request"
                          className="p-3 bg-white dark:bg-slate-900 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-slate-900 dark:text-white">
                              {getRoleLabel(req.role)} · {req.userName}
                            </p>
                            <p className="text-xs text-teal-800 dark:text-teal-400 font-semibold">
                              Richiede: {getSectionLabel(req.section)}
                              {req.department ? ` (${getDepartmentLabel(req.department)})` : ''}
                            </p>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              disabled={isCurrentTabLockedByOther}
                              onClick={() =>
                                queueCatalogDraft({
                                  type: 'admin:access_resolve',
                                  requestId: req.id,
                                  decision: 'approved',
                                })
                              }
                              className="min-h-[40px] px-3 rounded-xl bg-teal-700 text-xs font-semibold text-white hover:bg-teal-800 flex items-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed"
                            >
                              <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                              <span>Approva</span>
                            </button>
                            <button
                              type="button"
                              disabled={isCurrentTabLockedByOther}
                              onClick={() =>
                                queueCatalogDraft({
                                  type: 'admin:access_resolve',
                                  requestId: req.id,
                                  decision: 'rejected',
                                })
                              }
                              className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-rose-50 dark:hover:bg-rose-950/60 hover:text-rose-700 dark:hover:text-rose-400 flex items-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed"
                            >
                              <X className="h-4 w-4 shrink-0" aria-hidden="true" />
                              <span>Rifiuta</span>
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {USER_SECTIONS.map((sec) => {
                    const enabled = hasRoleAccess(effectivePermissionsByRole, 'base', sec.id);
                    return (
                      <div key={sec.id} className="flex items-center justify-between gap-3 pt-1">
                        <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
                          Regola generale utenti Base · {sec.label}
                        </p>
                        <button
                          type="button"
                          disabled={isCurrentTabLockedByOther}
                          aria-pressed={enabled}
                          onClick={() =>
                            queueCatalogDraft({
                              type: 'admin:permission_toggle',
                              targetRole: 'base',
                              section: sec.id,
                              enabled: !enabled,
                            })
                          }
                          className={`min-h-[38px] px-3 rounded-xl border text-xs font-semibold transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${
                            enabled
                              ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/50 text-teal-950 dark:text-teal-200'
                              : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {enabled ? 'Attivo' : 'Bloccato'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* 5. Collapsible Connected Users Now */}
          {canManageMembers && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
              <button
                type="button"
                onClick={() => setShowConnectedUsersCard((v) => !v)}
                aria-expanded={showConnectedUsersCard}
                className="w-full p-4 flex items-center justify-between gap-3 text-left hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
              >
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Collegati ora ({activeUsers.length})
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    Admin principale: <span className="font-mono">{adminEmail}</span>
                  </p>
                </div>
                {showConnectedUsersCard ? (
                  <ChevronUp className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
                )}
              </button>

              {showConnectedUsersCard && (
                <div className="px-4 pb-4 border-t border-slate-100 dark:border-slate-800 pt-3">
                  {activeUsers.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400">Nessun utente collegato.</p>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                      {activeUsers.map((u) => {
                        const isMe = u.clientId === myClientId;
                        const isTargetAdmin =
                          u.role === 'admin' ||
                          (u.email && u.email.toLowerCase() === adminEmail.toLowerCase());
                        const canKick =
                          !isMe && !isTargetAdmin && (isFullAdmin || u.role !== 'intermedio');

                        return (
                          <div
                            key={u.clientId}
                            data-testid="admin-connected-user-row"
                            className="p-3 bg-white dark:bg-slate-900 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                                {u.name} {isMe ? '(Tu)' : ''}
                              </p>
                              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                                {getRoleLabel(u.role)}
                                {u.department ? ` · ${getDepartmentLabel(u.department)}` : ''}
                              </p>
                            </div>
                            {canKick && (
                              <button
                                type="button"
                                disabled={isCurrentTabLockedByOther}
                                onClick={() => handleSafeKickUser(u.clientId)}
                                aria-label={`Espelli ${u.name}`}
                                className="min-h-[38px] px-3 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/60 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-100 flex items-center gap-1.5 shrink-0 disabled:opacity-45 disabled:cursor-not-allowed"
                              >
                                <UserX className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                <span>Espelli</span>
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 5: UNIFIED REPORT (PRODUZIONE & PRELIEVI + VENDUTO + MESSAGGI) */}
      {tab === 'report' && canReport && (
        <div className="space-y-3">
          {availableReportSubTabs.length > 1 && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2">
              <div
                className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl"
                role="tablist"
                aria-label="Sotto-sezioni Report"
              >
                {canHistory && (
                  <button
                    type="button"
                    role="tab"
                    aria-selected={reportSubTab === 'history'}
                    onClick={() => setReportSubTab('history')}
                    data-testid="admin-tab-history"
                    className={`flex-1 min-h-[36px] px-3 text-xs font-semibold rounded-lg transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap ${
                      reportSubTab === 'history'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <History className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      Produzione &amp; Prelievi
                      {labProduction.length + gastronomiaPickLogs.length > 0
                        ? ` (${labProduction.length + gastronomiaPickLogs.length})`
                        : ''}
                    </span>
                  </button>
                )}

                {canVenduto && (
                  <button
                    type="button"
                    role="tab"
                    aria-selected={reportSubTab === 'venduto'}
                    onClick={() => setReportSubTab('venduto')}
                    data-testid="admin-tab-venduto"
                    className={`flex-1 min-h-[36px] px-3 text-xs font-semibold rounded-lg transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap ${
                      reportSubTab === 'venduto'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <TrendingDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Venduto{totalSoldAll > 0 ? ` (${totalSoldAll})` : ''}</span>
                  </button>
                )}

                {canMessages && (
                  <button
                    type="button"
                    role="tab"
                    aria-selected={reportSubTab === 'messages'}
                    onClick={() => setReportSubTab('messages')}
                    data-testid="admin-tab-messages"
                    className={`flex-1 min-h-[36px] px-3 text-xs font-semibold rounded-lg transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap ${
                      reportSubTab === 'messages'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Mail className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Messaggi{unreadMessagesCount > 0 ? ` (${unreadMessagesCount})` : ''}</span>
                  </button>
                )}
              </div>
            </div>
          )}

      {/* SUB-VIEW 1: PRODUZIONE E MAGAZZINO (LAB HISTORY + MAGAZZINO/DISPENSA + PICK LOGS) */}
      {reportSubTab === 'history' && canHistory && (
        <div data-testid="admin-gastronomia-history" className="space-y-3">
          {isFullAdmin && hasAnyGastronomiaHistory && (
            <div className="rounded-2xl border border-rose-200 dark:border-rose-900/70 bg-rose-50/70 dark:bg-rose-950/30 p-3.5 space-y-2.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-rose-900 dark:text-rose-200">
                    Pulizia dati di prova Gastronomia e storici
                  </p>
                  <p className="text-[11px] text-rose-700 dark:text-rose-300">
                    Svuota prodotti inseriti dal Laboratorio, Magazzino/Dispensa, storico prelievi e Venduto con 1 sola scrittura.
                  </p>
                </div>
                {!confirmGastronomiaReset && (
                  <button
                    type="button"
                    data-testid="admin-gastronomia-reset-open"
                    onClick={() => setConfirmGastronomiaReset(true)}
                    className="min-h-[40px] px-3.5 rounded-xl border border-rose-300 dark:border-rose-800 bg-white dark:bg-slate-900 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/60 flex items-center justify-center gap-1.5 shrink-0"
                  >
                    <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Svuota dati Gastronomia e storici</span>
                  </button>
                )}
              </div>

              {confirmGastronomiaReset && (
                <div className="rounded-xl border border-rose-300 dark:border-rose-800 bg-white dark:bg-slate-900 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Confermi di voler eliminare definitivamente prodotti di prova, prelievi, giacenze di reparto e Venduto?
                  </p>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setConfirmGastronomiaReset(false)}
                      className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200"
                    >
                      Annulla
                    </button>
                    <button
                      type="button"
                      data-testid="admin-gastronomia-reset-confirm"
                      onClick={() => {
                        onDispatch({ type: 'admin:gastronomia_reset', scope: 'all' });
                        setConfirmGastronomiaReset(false);
                      }}
                      className="min-h-[38px] px-3.5 rounded-xl bg-rose-700 hover:bg-rose-800 text-xs font-semibold text-white"
                    >
                      Conferma svuota tutto
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 1. Cronologia prodotti inseriti dal Laboratorio */}
          <div
            data-testid="admin-lab-production-history"
            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ChefHat className="h-4 w-4 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Cronologia prodotti inseriti dal Laboratorio ({labProduction.length})
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Include sia i lotti ancora disponibili in Gastronomia sia quelli esauriti (conservati 30 giorni).
                  </p>
                </div>
              </div>
            </div>

            {labProduction.length === 0 ? (
              <p className="py-5 text-center text-xs text-slate-500 dark:text-slate-400">
                Nessun prodotto inserito dal Laboratorio negli ultimi 30 giorni.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                {labProduction.map((prod) => {
                  const available = isLabProductionAvailable(prod);
                  const initialPieces =
                    prod.initialPortions > 0 ? prod.initialPortions : prod.initialQuantity;
                  const remainingPieces =
                    prod.initialPortions > 0
                      ? prod.portions
                      : prod.portions > 0
                        ? prod.portions
                        : prod.quantity;
                  const timeStr = new Date(
                    prod.createdAtMs || Date.parse(prod.createdAt)
                  ).toLocaleString('it-IT', {
                    day: '2-digit',
                    month: '2-digit',
                    hour: '2-digit',
                    minute: '2-digit',
                  });

                  return (
                    <div
                      key={prod.id}
                      data-testid="admin-lab-history-row"
                      className={`p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 ${
                        available
                          ? 'bg-white dark:bg-slate-900'
                          : 'bg-slate-50/70 dark:bg-slate-950/40'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="text-sm font-bold text-slate-900 dark:text-white">
                            {prod.productName}
                          </p>
                          <span
                            className={`text-[11px] font-semibold px-2 py-0.5 rounded-md ${
                              available
                                ? 'bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300'
                                : 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300'
                            }`}
                          >
                            {available ? `Disponibile (${remainingPieces} pz)` : 'Esaurito'}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300">
                          Inserito da <strong>{prod.createdByName}</strong> il{' '}
                          <span className="font-mono">{prod.dateKey}</span> · Iniziali:{' '}
                          <strong className="font-mono">{initialPieces} pz</strong>
                          {prod.initialQuantity > 0 && prod.unit !== 'pz'
                            ? ` (${prod.initialQuantity} ${prod.unit})`
                            : ''}
                        </p>
                      </div>
                      <span className="text-[11px] font-mono text-slate-400 dark:text-slate-500 shrink-0">
                        {timeStr}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* 2. Disponibili in Magazzino (Negozio) e Dispensa (Cucina) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {(['negozio', 'cucina'] as const).map((deptKey) => {
              const stockList = departmentStock?.[deptKey] || [];
              const totalAvail = stockList.reduce((acc, it) => acc + it.available, 0);
              return (
                <div
                  key={deptKey}
                  data-testid={`admin-stock-summary-${deptKey}`}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Package className="h-4 w-4 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                        {deptKey === 'negozio' ? 'Magazzino Negozio' : 'Dispensa Cucina'}
                      </h3>
                    </div>
                    <span className="text-xs font-mono font-bold text-teal-700 dark:text-teal-400 shrink-0">
                      {totalAvail} pz
                    </span>
                  </div>

                  {stockList.length === 0 ? (
                    <p className="py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                      Nessun prodotto presente al momento.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                      {stockList.map((item) => (
                        <div
                          key={item.id}
                          className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-bold text-slate-900 dark:text-white truncate">
                              {item.productName}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                              Prelevati: {item.totalPicked} pz
                              {item.sold > 0 ? ` · Scaricati: ${item.sold} pz` : ''}
                            </p>
                          </div>
                          <span
                            className={`font-mono font-bold px-2 py-0.5 rounded-md shrink-0 ${
                              item.available > 0
                                ? 'bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {item.available} pz
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* 3. Storico prelievi dal Laboratorio */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Storico prelievi dal Laboratorio ({gastronomiaPickLogs.length})
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Aggiornato in tempo reale quando Negozio o Cucina prelevano da Gastronomia.
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl shrink-0">
                {(['all', 'negozio', 'cucina'] as const).map((filterKey) => (
                  <button
                    key={filterKey}
                    type="button"
                    onClick={() => setHistoryFilter(filterKey)}
                    aria-pressed={historyFilter === filterKey}
                    className={`min-h-[34px] px-2.5 rounded-lg text-xs font-semibold transition-colors ${
                      historyFilter === filterKey
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {filterKey === 'all' ? 'Tutti' : getDepartmentLabel(filterKey)}
                  </button>
                ))}
              </div>
            </div>

            {gastronomiaPickLogs.filter((l) =>
              historyFilter === 'all' ? true : l.targetDepartment === historyFilter
            ).length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                Nessun prelievo registrato finora.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                {gastronomiaPickLogs
                  .filter((l) =>
                    historyFilter === 'all' ? true : l.targetDepartment === historyFilter
                  )
                  .map((log) => {
                    const timeStr = new Date(log.createdAtMs || Date.parse(log.createdAt)).toLocaleString('it-IT', {
                      day: '2-digit',
                      month: '2-digit',
                      hour: '2-digit',
                      minute: '2-digit',
                    });
                    return (
                      <div
                        key={log.id}
                        data-testid="admin-gastronomia-log-row"
                        className="p-3 bg-white dark:bg-slate-900 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="text-sm font-bold text-slate-900 dark:text-white">
                              {log.productName}
                            </p>
                            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300">
                              Verso {getDepartmentLabel(log.targetDepartment)}
                            </span>
                          </div>
                          <p className="text-xs text-slate-600 dark:text-slate-300">
                            {log.pickedByName} ({getRoleLabel(log.pickedByRole)}) ha prelevato{' '}
                            <strong className="font-mono">
                              {log.portionsPicked > 0
                                ? `${log.portionsPicked} pz`
                                : log.quantityPicked > 0
                                  ? `${log.quantityPicked} ${log.unit}`
                                  : ''}
                            </strong>
                          </p>
                        </div>
                        <span className="text-[11px] font-mono text-slate-400 dark:text-slate-500 shrink-0">
                          {timeStr}
                        </span>
                      </div>
                    );
                  })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUB-VIEW 2: VENDUTO (ADMIN ONLY — TRACKS REDUCTIONS IN NEGOZIO MAGAZZINO & CUCINA DISPENSA) */}
      {reportSubTab === 'venduto' && canVenduto && (
        <div data-testid="admin-venduto-panel" className="space-y-3">
          {hasAnyVendutoHistory && (
            <div className="rounded-2xl border border-rose-200 dark:border-rose-900/70 bg-rose-50/70 dark:bg-rose-950/30 p-3.5 space-y-2.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-rose-900 dark:text-rose-200">
                    Azzeramento Venduto e cronologia scarichi
                  </p>
                  <p className="text-[11px] text-rose-700 dark:text-rose-300">
                    Azzera solo i contatori venduti e gli scarichi mantenendo attivi i prodotti in Laboratorio e le disponibilità correnti.
                  </p>
                </div>
                {!confirmVendutoReset && (
                  <button
                    type="button"
                    data-testid="admin-venduto-reset-open"
                    onClick={() => setConfirmVendutoReset(true)}
                    className="min-h-[40px] px-3.5 rounded-xl border border-rose-300 dark:border-rose-800 bg-white dark:bg-slate-900 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/60 flex items-center justify-center gap-1.5 shrink-0"
                  >
                    <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Azzera storico Venduto</span>
                  </button>
                )}
              </div>

              {confirmVendutoReset && (
                <div className="rounded-xl border border-rose-300 dark:border-rose-800 bg-white dark:bg-slate-900 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Confermi di voler azzerare tutti i conteggi Venduto e la cronologia scarichi?
                  </p>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setConfirmVendutoReset(false)}
                      className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200"
                    >
                      Annulla
                    </button>
                    <button
                      type="button"
                      data-testid="admin-venduto-reset-confirm"
                      onClick={() => {
                        onDispatch({ type: 'admin:gastronomia_reset', scope: 'venduto' });
                        setConfirmVendutoReset(false);
                      }}
                      className="min-h-[38px] px-3.5 rounded-xl bg-rose-700 hover:bg-rose-800 text-xs font-semibold text-white"
                    >
                      Conferma azzera Venduto
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* KPI Summary */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 text-center">
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Totale Venduto
              </p>
              <p className="font-mono text-lg sm:text-xl font-bold text-teal-700 dark:text-teal-400 tabular-nums mt-0.5">
                {totalSoldAll} pz
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 text-center">
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Negozio
              </p>
              <p className="font-mono text-lg sm:text-xl font-bold text-slate-900 dark:text-white tabular-nums mt-0.5">
                {totalSoldNegozio} pz
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 text-center">
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Cucina
              </p>
              <p className="font-mono text-lg sm:text-xl font-bold text-slate-900 dark:text-white tabular-nums mt-0.5">
                {totalSoldCucina} pz
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Conteggio Venduto per prodotto
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Ogni volta che Negozio (magazzino) o Cucina (dispensa) riducono la disponibilità, i pezzi scesi vengono sommati qui.
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl shrink-0">
                {(['all', 'negozio', 'cucina'] as const).map((filterKey) => (
                  <button
                    key={filterKey}
                    type="button"
                    onClick={() => setVendutoFilter(filterKey)}
                    aria-pressed={vendutoFilter === filterKey}
                    className={`min-h-[34px] px-2.5 rounded-lg text-xs font-semibold transition-colors ${
                      vendutoFilter === filterKey
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {filterKey === 'all' ? 'Tutti' : getDepartmentLabel(filterKey)}
                  </button>
                ))}
              </div>
            </div>

            {(() => {
              const allSoldItems = [
                ...(vendutoFilter === 'all' || vendutoFilter === 'negozio'
                  ? departmentStock?.negozio || []
                  : []),
                ...(vendutoFilter === 'all' || vendutoFilter === 'cucina'
                  ? departmentStock?.cucina || []
                  : []),
              ].filter((it) => it.sold > 0);

              if (allSoldItems.length === 0) {
                return (
                  <p className="py-5 text-center text-xs text-slate-500 dark:text-slate-400">
                    Nessun prodotto venduto o scaricato finora.
                  </p>
                );
              }

              return (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  {allSoldItems.map((it) => (
                    <div
                      key={it.id}
                      data-testid="admin-venduto-product-row"
                      className="p-3 bg-white dark:bg-slate-900 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="text-sm font-bold text-slate-900 dark:text-white">
                            {it.productName}
                          </p>
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                            {getDepartmentLabel(it.department)}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                          Prelevati: {it.totalPicked} pz · Rimasti: {it.available} pz
                        </p>
                      </div>
                      <span className="font-mono text-sm font-bold px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 shrink-0">
                        {it.sold} pz venduti
                      </span>
                    </div>
                  ))}
                </div>
              );
            })()}
          </div>

          {/* Chronological drop logs */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Cronologia scarichi ({soldLogs.filter((l) =>
                vendutoFilter === 'all' ? true : l.department === vendutoFilter
              ).length})
            </h3>
            {soldLogs.filter((l) =>
              vendutoFilter === 'all' ? true : l.department === vendutoFilter
            ).length === 0 ? (
              <p className="py-5 text-center text-xs text-slate-500 dark:text-slate-400">
                Nessuno scarico registrato finora.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                {soldLogs
                  .filter((l) => (vendutoFilter === 'all' ? true : l.department === vendutoFilter))
                  .map((log) => {
                    const timeStr = new Date(
                      log.createdAtMs || Date.parse(log.createdAt)
                    ).toLocaleString('it-IT', {
                      day: '2-digit',
                      month: '2-digit',
                      hour: '2-digit',
                      minute: '2-digit',
                    });
                    return (
                      <div
                        key={log.id}
                        data-testid="admin-venduto-log-row"
                        className="p-3 bg-white dark:bg-slate-900 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="text-sm font-bold text-slate-900 dark:text-white">
                              {log.productName}
                            </p>
                            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300">
                              {getDepartmentLabel(log.department)}
                            </span>
                          </div>
                          <p className="text-xs text-slate-600 dark:text-slate-300">
                            <strong>{log.soldByName}</strong> ha registrato{' '}
                            <strong className="font-mono text-amber-700 dark:text-amber-300">
                              −{log.quantitySold} pz
                            </strong>{' '}
                            · Rimasti in reparto: <span className="font-mono">{log.remainingAvailable} pz</span>
                          </p>
                        </div>
                        <span className="text-[11px] font-mono text-slate-400 dark:text-slate-500 shrink-0">
                          {timeStr}
                        </span>
                      </div>
                    );
                  })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUB-VIEW 3: 7-DAY MESSAGES INBOX FOR CROSS-USER ORDER OVERRIDES (ADMIN ONLY) */}
      {reportSubTab === 'messages' && canMessages && (
        <div
          data-testid="admin-messages-inbox"
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Casella Messaggi Admin ({activeMessages.length})
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Log di tutte le modifiche confermate su liste ordini di altri utenti. Eliminazione automatica dopo 7 giorni.
              </p>
            </div>
            {unreadMessagesCount > 0 && (
              <button
                type="button"
                onClick={() => onDispatch({ type: 'messages:mark_all_read' })}
                className="min-h-[38px] px-3 rounded-xl bg-slate-900 dark:bg-teal-700 text-xs font-semibold text-white hover:bg-slate-800 dark:hover:bg-teal-600 flex items-center gap-1.5 whitespace-nowrap shrink-0 self-start sm:self-auto"
              >
                <MailCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Segna tutti letti</span>
              </button>
            )}
          </div>

          {activeMessages.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
              Nessuna notifica in casella. I messaggi si eliminano automaticamente trascorsi 7 giorni.
            </p>
          ) : (
            <div className="space-y-2">
              {activeMessages.map((msg) => {
                const createdStr = new Date(msg.createdAtMs).toLocaleString('it-IT', {
                  day: '2-digit',
                  month: '2-digit',
                  hour: '2-digit',
                  minute: '2-digit',
                });
                const remainingMs = Math.max(
                  0,
                  (msg.expiresAtMs || msg.createdAtMs + SEVEN_DAYS_MS) - Date.now()
                );
                const remainingDays = Math.floor(remainingMs / (24 * 60 * 60 * 1000));
                const remainingHours = Math.max(
                  1,
                  Math.ceil((remainingMs % (24 * 60 * 60 * 1000)) / (60 * 60 * 1000))
                );

                return (
                  <div
                    key={msg.id}
                    data-testid="admin-message-row"
                    className={`rounded-xl border p-3.5 space-y-2 ${
                      !msg.readByAdmin
                        ? 'border-amber-300 dark:border-amber-700 bg-amber-50/60 dark:bg-amber-950/30'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <ShieldAlert className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
                          <p className="text-sm font-bold text-slate-900 dark:text-white">
                            {msg.supplierName} · {getDepartmentLabel(msg.department)}
                          </p>
                          {!msg.readByAdmin && (
                            <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-amber-600 text-white">
                              Nuovo
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-700 dark:text-slate-200">
                          <strong>{msg.senderName}</strong> ({getRoleLabel(msg.senderRole)}) ha confermato la modifica su lista compilata da{' '}
                          <strong>{msg.previousEditorName}</strong> ({getRoleLabel(msg.previousEditorRole)}).
                        </p>
                        <p className="text-xs font-medium text-teal-800 dark:text-teal-300">
                          Operazione: {msg.actionSummary}
                        </p>
                        {msg.note && (
                          <p className="text-xs text-slate-600 dark:text-slate-300 italic">
                            Nota: “{msg.note}”
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        {!msg.readByAdmin && (
                          <button
                            type="button"
                            onClick={() => onDispatch({ type: 'messages:mark_read', messageId: msg.id })}
                            className="min-h-[34px] px-2.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100"
                          >
                            Segna letto
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onDispatch({ type: 'messages:delete', messageId: msg.id })}
                          aria-label="Elimina messaggio"
                          className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 dark:hover:bg-rose-950/60 hover:text-rose-700 dark:hover:text-rose-400"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-200/70 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
                      <span>Inviato: {createdStr}</span>
                      <span className="inline-flex items-center gap-1 font-mono">
                        <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                        Scade tra {remainingDays}g {remainingHours}h
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
        </div>
      )}
    </section>
  );
};
