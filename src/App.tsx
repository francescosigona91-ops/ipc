import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  BookOpen,
  Calendar,
  ChefHat,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Croissant,
  Mail,
  MessageCircle,
  Moon,
  MoonStar,
  Plus,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { AccessRequestPanel } from './components/AccessRequestPanel';
import { AdminPanel, type AdminTab } from './components/AdminPanel';
import { AuthGateScreen } from './components/AuthGateScreen';
import { ClosingInventoryView } from './components/ClosingInventoryView';
import { ExportPanel } from './components/ExportPanel';
import { GastronomiaView } from './components/GastronomiaView';
import { PaneView } from './components/PaneView';
import { OfflineIndicator, PWAInstallModal } from './components/PWAInstallModal';
import { ReadmeModal } from './components/ReadmeModal';
import { SupplierOrderView, type DepartmentOrdersSubTab } from './components/SupplierOrderView';
import { TeamRoomModal } from './components/TeamRoomModal';
import { UpdatePromptBanner } from './components/UpdatePromptBanner';
import { ReleaseNewsStrip } from './components/ReleaseNewsStrip';
import { useAppUpdate } from './hooks/useAppUpdate';
import { useOrderNotifications } from './hooks/useOrderNotifications';
import { usePWAInstall } from './hooks/usePWAInstall';
import { useRealtimeOrders } from './hooks/useRealtimeOrders';
import { useTheme } from './hooks/useTheme';
import type {
  AppSection,
  CatalogDraftEvent,
  DepartmentListKey,
  ManagementLockTab,
  OrderItem,
  UserAssignableSection,
  WeekdayKey,
} from './types/orders';
import { DEPARTMENT_LISTS, USER_SECTIONS, WEEKDAYS } from './types/orders';
import {
  applyLocalAddExtraSupplier,
  applyLocalOrderClearSupplier,
  applyLocalOrderSetQty,
  applyLocalOrderToggleOrdered,
  applyLocalRemoveExtraSupplier,
  buildAccessRequest,
  buildLabProductionItem,
  canAccessGastronomiaSection,
  canBypassManagementLock,
  CLOSING_BAGUETTE_ID,
  getDepartmentLabel,
  getForeignManagementLock,
  getLocalSuppliersForDay,
  getManagementTabForDraftEvent,
  getManagementTabsForDraftEvents,
  getRoleLabel,
  getSupplierCompiledCount,
  getWeekdayLabel,
  hasAnyManagementPrivilege,
  hasRoleAccess,
  hasSpecialPrivilege,
  isLabProductionAvailable,
  isOwnManagementLock,
  type LocalExtraSupplierOverrides,
  MANAGEMENT_LOCK_TABS,
  pruneExpiredAdminMessages,
} from './utils/orderLogic';

type ActiveSection = AppSection | 'team';

export default function App() {
  const {
    updateAvailable,
    hasPendingChange,
    isUpdating,
    isChecking: isCheckingUpdate,
    checkMessage: updateCheckMessage,
    currentVersion,
    releaseInfo,
    applyUpdate,
    checkForUpdates,
  } = useAppUpdate();

  const {
    clientId,
    currentUid,
    roomCode,
    role,
    accountRole,
    activeDepartment,
    allowedLists,
    effectivePrivileges,
    isRootAdminUser,
    isEffectiveAdmin,
    userName,
    userEmail,
    signedInEmail,
    currentMember,
    members,
    authInitializing,
    isAuthenticatedApproved,
    adminClaimed,
    adminEmail,
    authSubmitting,
    authError,
    suggestExternalBrowser,
    roomState,
    activeUsers,
    syncStatus,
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
  } = useRealtimeOrders({ syncPaused: updateAvailable });

  const {
    effectiveNow,
    systemTodayKey,
    isClosingMode,
    nextNotificationLabel,
    notificationPermission,
    activeReminder,
    requestPermission,
    dismissReminder,
  } = useOrderNotifications();

  const { isInstalled, isInstallable, install } = usePWAInstall();
  const { isDark, toggleTheme } = useTheme();

  const [selectedDay, setSelectedDay] = useState<WeekdayKey>(systemTodayKey);
  const [selectedSupplierId, setSelectedSupplierId] = useState<string>('');
  const [activeSection, setActiveSection] = useState<ActiveSection>(() =>
    isClosingMode ? 'closing_inventory' : 'orders'
  );
  const [ordersSubTab, setOrdersSubTab] = useState<DepartmentOrdersSubTab>('orders');
  const [showAddExtraPicker, setShowAddExtraPicker] = useState<boolean>(false);
  const [showMobileOptions, setShowMobileOptions] = useState<boolean>(false);
  const [showMobileSupplierPicker, setShowMobileSupplierPicker] = useState<boolean>(false);
  const [showTeamModal, setShowTeamModal] = useState<boolean>(false);
  const [showInstallModal, setShowInstallModal] = useState<boolean>(false);
  const [showReadmeModal, setShowReadmeModal] = useState<boolean>(false);
  const [stickyHeaderTitle, setStickyHeaderTitle] = useState<string>('');
  const [adminInitialTab, setAdminInitialTab] = useState<AdminTab | undefined>(undefined);
  const [adminInitialTabKey, setAdminInitialTabKey] = useState<number>(0);
  const [catalogDraftEvents, setCatalogDraftEvents] = useState<CatalogDraftEvent[]>([]);
  const [localOrdersByDepartment, setLocalOrdersByDepartment] = useState<
    Record<DepartmentListKey, Record<string, OrderItem[]>>
  >(() => ({ negozio: {}, laboratorio: {}, cucina: {} }));
  const [localExtraSupplierOverrides, setLocalExtraSupplierOverrides] =
    useState<LocalExtraSupplierOverrides>({});

  const exportSectionRef = useRef<HTMLDivElement | null>(null);
  const ordersSectionRef = useRef<HTMLDivElement | null>(null);
  const prevClosingModeRef = useRef<boolean>(isClosingMode);

  useEffect(() => {
    setCatalogDraftEvents([]);
    setLocalOrdersByDepartment({ negozio: {}, laboratorio: {}, cucina: {} });
    setLocalExtraSupplierOverrides({});
  }, [roomCode]);

  useEffect(() => {
    if (catalogDraftEvents.length === 0) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [catalogDraftEvents.length]);

  useEffect(() => {
    if (activeSection === 'admin' || !currentUid) return;
    const draftTabSet = new Set(getManagementTabsForDraftEvents(catalogDraftEvents));
    const heldTabsToRelease = MANAGEMENT_LOCK_TABS.filter((tabKey) => {
      const entry = roomState.managementLocks?.[tabKey];
      return isOwnManagementLock(entry, currentUid, clientId) && !draftTabSet.has(tabKey);
    });
    if (heldTabsToRelease.length > 0) {
      void releaseManagementLock(heldTabsToRelease);
    }
  }, [
    activeSection,
    currentUid,
    clientId,
    roomState.managementLocks,
    catalogDraftEvents,
    releaseManagementLock,
  ]);

  const handleLogout = () => {
    setCatalogDraftEvents([]);
    setLocalOrdersByDepartment({ negozio: {}, laboratorio: {}, cucina: {} });
    setLocalExtraSupplierOverrides({});
    logout();
  };

  const handleQueueCatalogDraft = (event: CatalogDraftEvent) => {
    const targetTab = getManagementTabForDraftEvent(event);
    if (
      !canBypassManagementLock(accountRole) &&
      getForeignManagementLock(roomState, targetTab, currentUid, clientId)
    ) {
      return;
    }
    setCatalogDraftEvents((prev) => [...prev, event]);
  };

  const handleCommitCatalogDraft = async (): Promise<boolean> => {
    if (catalogDraftEvents.length === 0) return true;
    const approvedUids = new Set<string>();
    for (const ev of catalogDraftEvents) {
      if (ev.type === 'admin:access_resolve' && ev.decision === 'approved') {
        const req = roomState.accessRequests.find((r) => r.id === ev.requestId);
        if (req?.uid) approvedUids.add(req.uid);
      }
    }
    const ok = await dispatchOrderEvent({
      type: 'admin:catalog_commit',
      events: catalogDraftEvents,
    });
    if (!ok) return false;
    for (const uid of approvedUids) {
      const targetMember = members.find((m) => m.id === uid);
      const canActorUpdateMember =
        isEffectiveAdmin ||
        ((canManageMembers || canManageAccess) && targetMember?.role === 'base');
      if (targetMember && targetMember.canAccessOrders === false && canActorUpdateMember) {
        void resolveMemberRequest(uid, 'permissions_update', { canAccessOrders: true });
      }
    }
    setCatalogDraftEvents([]);
    return true;
  };

  const handleDiscardCatalogDraft = () => {
    setCatalogDraftEvents([]);
  };

  const selectableDepartments = useMemo(
    () =>
      DEPARTMENT_LISTS.filter(
        (d) => isEffectiveAdmin || allowedLists.includes(d.id)
      ),
    [isEffectiveAdmin, allowedLists]
  );

  const activeDepartmentOrders = useMemo(
    () => localOrdersByDepartment[activeDepartment] || {},
    [localOrdersByDepartment, activeDepartment]
  );

  // Per-user permissions for orders, Pane (always on), Gastronomia (Negozio/Cucina/Admin/Intermedio), WhatsApp, Closing Inventory, and management tools
  const canOrders = hasRoleAccess(
    roomState.permissionsByRole,
    accountRole,
    'orders',
    effectivePrivileges,
    currentMember
  );
  const canPane = true;
  const canGastronomia = canAccessGastronomiaSection(accountRole, allowedLists);
  const canWhatsapp = true;
  const canClosing = true;
  const hasFullSpecialManagement =
    accountRole === 'intermedio' &&
    hasAnyManagementPrivilege(roomState, 'intermedio', currentMember?.customPrivileges);
  // All Utente Intermedio users can access Gestione to view the live Storico Prelievi dal Laboratorio
  const hasManagementAccess = isEffectiveAdmin || accountRole === 'intermedio';
  const canManageMembers =
    isEffectiveAdmin ||
    (accountRole === 'intermedio' &&
      hasSpecialPrivilege(
        roomState,
        'intermedio',
        'manage_members',
        currentMember?.customPrivileges
      ));
  const canManageAccess =
    isEffectiveAdmin ||
    (accountRole === 'intermedio' &&
      hasSpecialPrivilege(
        roomState,
        'intermedio',
        'manage_access',
        currentMember?.customPrivileges
      ));

  const lockedSectionsCount = useMemo(
    () =>
      isEffectiveAdmin
        ? 0
        : USER_SECTIONS.filter(
            (sec) =>
              !hasRoleAccess(
                roomState.permissionsByRole,
                accountRole,
                sec.id,
                effectivePrivileges,
                currentMember
              )
          ).length,
    [isEffectiveAdmin, roomState.permissionsByRole, accountRole, effectivePrivileges, currentMember]
  );

  const pendingMemberCount = useMemo(
    () => (canManageMembers ? members.filter((m) => m.status === 'pending').length : 0),
    [members, canManageMembers]
  );

  const pendingRequestsCount = useMemo(
    () =>
      canManageAccess
        ? roomState.accessRequests.filter(
            (r) => r.status === 'pending' && r.section === 'orders'
          ).length
        : 0,
    [roomState.accessRequests, canManageAccess]
  );

  const activeAdminMessages = useMemo(
    () => pruneExpiredAdminMessages(roomState.adminMessages),
    [roomState.adminMessages]
  );

  const unreadMessagesCount = useMemo(
    () => (isEffectiveAdmin ? activeAdminMessages.filter((m) => !m.readByAdmin).length : 0),
    [isEffectiveAdmin, activeAdminMessages]
  );

  const totalAdminAlerts = pendingMemberCount + pendingRequestsCount + unreadMessagesCount;

  const draftLockTabsKey = useMemo(
    () => getManagementTabsForDraftEvents(catalogDraftEvents).sort().join(','),
    [catalogDraftEvents]
  );

  // Sync Gestione locks down to active draft tabs only when leaving Gestione
  useEffect(() => {
    if (!isAuthenticatedApproved || kickedReason) return;
    if (hasManagementAccess && activeSection === 'admin') return;
    const draftTabs = draftLockTabsKey
      ? (draftLockTabsKey.split(',') as ManagementLockTab[])
      : [];
    void syncManagementLocks(draftTabs);
  }, [
    isAuthenticatedApproved,
    kickedReason,
    hasManagementAccess,
    activeSection,
    draftLockTabsKey,
    syncManagementLocks,
  ]);

  const openAdminTab = (targetTab?: AdminTab) => {
    setAdminInitialTab(targetTab);
    setAdminInitialTabKey((k) => k + 1);
    setActiveSection('admin');
  };

  useEffect(() => {
    setSelectedDay(systemTodayKey);
  }, [systemTodayKey]);

  useEffect(() => {
    if (isClosingMode && !prevClosingModeRef.current) {
      setActiveSection('closing_inventory');
    }
    prevClosingModeRef.current = isClosingMode;
  }, [isClosingMode]);

  useEffect(() => {
    if (activeSection === 'team' || activeSection === 'closing_inventory' || activeSection === 'pane') {
      return;
    }
    if (activeSection === 'gastronomia' && canGastronomia) return;
    if (activeSection === 'admin' && hasManagementAccess) return;
    if (
      activeSection !== 'admin' &&
      activeSection !== 'gastronomia' &&
      hasRoleAccess(
        roomState.permissionsByRole,
        accountRole,
        activeSection,
        effectivePrivileges,
        currentMember
      )
    ) {
      return;
    }

    if (isClosingMode) {
      setActiveSection('closing_inventory');
    } else if (canOrders) {
      setActiveSection('orders');
    } else if (canGastronomia) {
      setActiveSection('gastronomia');
    } else if (hasManagementAccess) {
      setActiveSection('admin');
    } else if (canWhatsapp) {
      setActiveSection('whatsapp');
    } else {
      setActiveSection('closing_inventory');
    }
  }, [
    activeSection,
    roomState.permissionsByRole,
    accountRole,
    effectivePrivileges,
    currentMember,
    hasManagementAccess,
    isClosingMode,
    canOrders,
    canGastronomia,
    canWhatsapp,
  ]);

  const isViewingDifferentDay = selectedDay !== systemTodayKey;

  const dayData = useMemo(
    () => getLocalSuppliersForDay(roomState, selectedDay, localExtraSupplierOverrides),
    [roomState, selectedDay, localExtraSupplierOverrides]
  );

  const activeSupplier = useMemo(() => {
    const pool = dayData.activeForDay.length > 0 ? dayData.activeForDay : roomState.suppliers;
    if (pool.length === 0) return undefined;
    return pool.find((s) => s.id === selectedSupplierId) || pool[0];
  }, [dayData.activeForDay, roomState.suppliers, selectedSupplierId]);

  const isSelectedScheduled = useMemo(() => {
    if (!activeSupplier) return false;
    return dayData.proposed.some((s) => s.id === activeSupplier.id);
  }, [activeSupplier, dayData.proposed]);

  useEffect(() => {
    if (!isAuthenticatedApproved || kickedReason) {
      setStickyHeaderTitle('');
      return;
    }

    const updateStickyTitle = () => {
      if (activeSection !== 'orders' && activeSection !== 'closing_inventory') {
        setStickyHeaderTitle('');
        return;
      }
      const heading = document.querySelector<HTMLElement>('[data-sticky-heading]');
      if (!heading) {
        setStickyHeaderTitle('');
        return;
      }
      const headerHeight = window.innerWidth >= 1024 ? 64 : 52;
      const rect = heading.getBoundingClientRect();
      if (rect.bottom <= headerHeight) {
        setStickyHeaderTitle(heading.getAttribute('data-sticky-heading') || '');
      } else {
        setStickyHeaderTitle('');
      }
    };

    updateStickyTitle();
    window.addEventListener('scroll', updateStickyTitle, { passive: true });
    window.addEventListener('resize', updateStickyTitle, { passive: true });
    return () => {
      window.removeEventListener('scroll', updateStickyTitle);
      window.removeEventListener('resize', updateStickyTitle);
    };
  }, [
    isAuthenticatedApproved,
    kickedReason,
    activeSection,
    activeSupplier?.id,
    activeSupplier?.name,
    activeDepartment,
  ]);

  const handleSetQuantity = (
    productId: string,
    name: string,
    unit: string,
    quantity: number,
    quantityText?: 'ok'
  ) => {
    if (!activeSupplier) return;
    setLocalOrdersByDepartment((prev) =>
      applyLocalOrderSetQty(prev, {
        department: activeDepartment,
        supplierId: activeSupplier.id,
        productId,
        name,
        unit,
        quantity,
        ...(quantityText === 'ok' ? { quantityText: 'ok' as const } : {}),
        requestedBy: accountRole,
        requestedByName: userName,
        updatedAt: new Date().toISOString(),
      })
    );
  };

  const handleToggleOrdered = (productId: string, ordered: boolean) => {
    if (!activeSupplier) return;
    setLocalOrdersByDepartment((prev) =>
      applyLocalOrderToggleOrdered(prev, {
        department: activeDepartment,
        supplierId: activeSupplier.id,
        productId,
        ordered,
        updatedAt: new Date().toISOString(),
      })
    );
  };

  const handleClearSupplier = (onlyOrdered: boolean) => {
    if (!activeSupplier) return;
    setLocalOrdersByDepartment((prev) =>
      applyLocalOrderClearSupplier(prev, {
        department: activeDepartment,
        supplierId: activeSupplier.id,
        onlyOrdered,
      })
    );
  };

  const handleAddExtraSupplier = (supplierId: string) => {
    setLocalExtraSupplierOverrides((prev) =>
      applyLocalAddExtraSupplier(prev, selectedDay, supplierId)
    );
    setSelectedSupplierId(supplierId);
    setShowAddExtraPicker(false);
    setShowMobileSupplierPicker(false);
  };

  const handleRemoveExtraSupplier = (supplierId: string) => {
    setLocalExtraSupplierOverrides((prev) =>
      applyLocalRemoveExtraSupplier(prev, selectedDay, supplierId)
    );
    if (selectedSupplierId === supplierId) {
      setSelectedSupplierId('');
    }
  };

  const handleRequestAccess = (section: UserAssignableSection) => {
    const req = buildAccessRequest(
      accountRole,
      userName,
      section,
      activeDepartment,
      currentMember?.id
    );
    void dispatchOrderEvent({
      type: 'access:request',
      request: req,
    });
  };

  const handleSetClosingCount = (itemId: string, quantity: number) => {
    void dispatchOrderEvent({
      type: 'closing:set_count',
      itemId,
      quantity,
      updatedBy: accountRole,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleToggleClosingChecked = (itemId: string, checked: boolean) => {
    void dispatchOrderEvent({
      type: 'closing:toggle_checked',
      itemId,
      checked,
      updatedBy: accountRole,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleAddBaguetteFromChiusura = (itemId: string, quantity: number) => {
    void dispatchOrderEvent({
      type: 'pane:add_baguette_from_chiusura',
      itemId: itemId || CLOSING_BAGUETTE_ID,
      quantity,
      updatedBy: accountRole,
      actorName: userName,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleAddBaguetteFromLab = (quantity: number) => {
    void dispatchOrderEvent({
      type: 'pane:add_baguette_from_lab',
      quantity,
      actorName: userName,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleCookBaguetteFromNegozio = (quantity: number) => {
    void dispatchOrderEvent({
      type: 'pane:cook_baguette_from_negozio',
      quantity,
      actorName: userName,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleAddLabProduction = (params: {
    productName: string;
    quantity: number;
    unit: string;
    portions: number;
  }) => {
    const item = buildLabProductionItem({
      ...params,
      createdByUid: currentUid,
      createdByName: userName,
    });
    void dispatchOrderEvent({
      type: 'lab:production_add',
      item,
    });
  };

  const handleDeleteLabProduction = (itemId: string) => {
    void dispatchOrderEvent({
      type: 'lab:production_delete',
      itemId,
    });
  };

  const handleSetDepartmentStockAvailable = (
    department: 'negozio' | 'cucina',
    stockItemId: string,
    nextAvailable: number
  ) => {
    void dispatchOrderEvent({
      type: 'dept_stock:set_available',
      department,
      stockItemId,
      nextAvailable,
      actorName: userName,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleOpenInstall = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (accepted) return;
    }
    setShowInstallModal(true);
  };

  if (authInitializing) {
    return (
      <>
        <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex items-center justify-center p-4">
          <div
            role="status"
            data-testid="session-loading"
            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-6 py-5 shadow-sm flex items-center gap-3"
          >
            <span className="h-3 w-3 rounded-full bg-teal-600 animate-pulse" aria-hidden="true" />
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
              Verifica sessione in corso...
            </p>
          </div>
        </div>
        <UpdatePromptBanner
          visible={updateAvailable}
          isUpdating={isUpdating}
          currentVersion={currentVersion}
          releaseInfo={releaseInfo}
          onApplyUpdate={applyUpdate}
        />
      </>
    );
  }

  if (!isAuthenticatedApproved || kickedReason) {
    return (
      <>
        <AuthGateScreen
          roomCode={roomCode}
          currentMember={currentMember}
          signedInEmail={signedInEmail}
          adminEmail={adminEmail}
          adminClaimed={adminClaimed}
          authSubmitting={authSubmitting}
          authError={authError}
          suggestExternalBrowser={suggestExternalBrowser}
          kickedReason={kickedReason}
          isDark={isDark}
          isInstalled={isInstalled}
          onToggleDark={toggleTheme}
          onOpenReadme={() => setShowReadmeModal(true)}
          onOpenInstall={handleOpenInstall}
          onSubmitAuth={submitAuthGate}
          onCancelAuth={cancelAuthAttempt}
          onResetCache={applyUpdate}
          onRefreshStatus={refreshAuthStatus}
          onLogout={logout}
          onChangeRoom={changeRoomCode}
        />
        <ReadmeModal
          open={showReadmeModal}
          onClose={() => setShowReadmeModal(false)}
          currentVersion={currentVersion}
          hasPendingChange={hasPendingChange}
          isCheckingUpdate={isCheckingUpdate}
          isUpdating={isUpdating}
          updateCheckMessage={updateCheckMessage}
          onCheckForUpdates={() => checkForUpdates(true)}
          onApplyUpdate={applyUpdate}
        />
        <PWAInstallModal open={showInstallModal} onClose={() => setShowInstallModal(false)} />
        <UpdatePromptBanner
          visible={updateAvailable}
          isUpdating={isUpdating}
          currentVersion={currentVersion}
          releaseInfo={releaseInfo}
          onApplyUpdate={applyUpdate}
        />
      </>
    );
  }

  const mobileNavTabs: Array<{ id: ActiveSection; label: string }> = [
    ...(canOrders ? [{ id: 'orders' as const, label: 'Ordini' }] : []),
    ...(canPane ? [{ id: 'pane' as const, label: 'Pane' }] : []),
    ...(canGastronomia ? [{ id: 'gastronomia' as const, label: 'Gastro' }] : []),
    ...(canClosing ? [{ id: 'closing_inventory' as const, label: 'Chiusura' }] : []),
    ...(hasManagementAccess
      ? [{ id: 'admin' as const, label: 'Gestione' }]
      : !canGastronomia && canWhatsapp
        ? [{ id: 'whatsapp' as const, label: 'WhatsApp' }]
        : [{ id: 'team' as const, label: 'Team' }]),
  ];

  const mobileGridColsClass =
    mobileNavTabs.length >= 5
      ? 'grid-cols-5'
      : mobileNavTabs.length === 4
        ? 'grid-cols-4'
        : mobileNavTabs.length === 3
          ? 'grid-cols-3'
          : 'grid-cols-2';

  const headerTitleText = stickyHeaderTitle || 'Ordini IPC';
  const activeSupplierPendingCount = activeSupplier
    ? (activeDepartmentOrders[activeSupplier.id] || []).filter(
        (i) => i.quantity > 0 && !i.ordered
      ).length
    : 0;
  const isOrdersWorkspace = activeSection === 'orders' || activeSection === 'whatsapp' || activeSection === 'team';

  const availableGastronomiaCount = roomState.labProduction.filter(isLabProductionAvailable).length;

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Desktop Top Navigation Bar (3 clean zones: Brand | 5 single-line links | Theme + Profile CTA) */}
      <header className="hidden lg:flex sticky top-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-5 xl:px-6 h-16 items-center justify-between gap-4">
        <a
          href="/"
          data-testid="desktop-header-title"
          onClick={(e) => {
            e.preventDefault();
            if (isClosingMode) {
              setActiveSection('closing_inventory');
            } else if (canOrders) {
              setActiveSection('orders');
            }
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className="text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0 max-w-[220px] truncate"
        >
          {headerTitleText}
        </a>

        <nav aria-label="Navigazione principale" className="flex items-center justify-center gap-x-1 xl:gap-x-2 text-sm font-medium text-slate-600 dark:text-slate-300">
          {canOrders && (
            <button
              type="button"
              onClick={() => {
                setActiveSection('orders');
                ordersSectionRef.current?.scrollIntoView({ behavior: 'smooth' });
              }}
              className={`min-h-[38px] px-3 rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                activeSection === 'orders'
                  ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white font-semibold'
                  : 'hover:bg-slate-50 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Ordini
            </button>
          )}
          <button
            type="button"
            onClick={() => setActiveSection('pane')}
            className={`min-h-[38px] px-3 rounded-lg transition-colors whitespace-nowrap shrink-0 tabular-nums ${
              activeSection === 'pane'
                ? 'bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300 font-semibold'
                : 'hover:bg-slate-50 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Pane ({roomState.paneState.baguetteCongelate})
          </button>
          {canGastronomia && (
            <button
              type="button"
              onClick={() => setActiveSection('gastronomia')}
              className={`min-h-[38px] px-3 rounded-lg transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                activeSection === 'gastronomia'
                  ? 'bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300 font-semibold'
                  : 'hover:bg-slate-50 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Gastronomia
              {availableGastronomiaCount > 0 ? ` (${availableGastronomiaCount})` : ''}
            </button>
          )}
          <button
            type="button"
            onClick={() => setActiveSection('closing_inventory')}
            className={`min-h-[38px] px-3 rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              activeSection === 'closing_inventory'
                ? 'bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300 font-semibold'
                : 'hover:bg-slate-50 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Chiusura
          </button>
          {hasManagementAccess && (
            <button
              type="button"
              data-testid="desktop-nav-gestione"
              onClick={() => {
                if (activeSection === 'admin') {
                  setActiveSection(canOrders ? 'orders' : 'closing_inventory');
                } else {
                  openAdminTab(undefined);
                }
              }}
              className={`min-h-[38px] px-3 rounded-lg transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                activeSection === 'admin'
                  ? 'bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300 font-semibold'
                  : 'hover:bg-slate-50 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Gestione{totalAdminAlerts > 0 ? ` (${totalAdminAlerts})` : ''}
            </button>
          )}
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={toggleTheme}
            data-testid="theme-toggle-btn"
            aria-label={isDark ? 'Attiva modalità giorno' : 'Attiva modalità notte'}
            title={isDark ? 'Modalità giorno' : 'Modalità notte'}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors shrink-0"
          >
            {isDark ? (
              <Sun className="h-4 w-4 text-amber-400" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setShowTeamModal(true)}
            aria-label={`Profilo ${userName}, livello ${getRoleLabel(accountRole)}, lista ${getDepartmentLabel(activeDepartment)}`}
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-teal-700 text-xs font-semibold text-white hover:bg-slate-800 dark:hover:bg-teal-600 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 max-w-[230px]"
          >
            <Users className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="truncate">
              {userName} · {getDepartmentLabel(activeDepartment)}
            </span>
          </button>
        </div>
      </header>

      {/* Mobile Compact Top App Bar (52px) */}
      <header className="lg:hidden sticky top-0 z-30 h-[52px] bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-3 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setShowTeamModal(true)}
          aria-label={`Profilo ${userName}, stanza ${roomCode}`}
          className="min-h-[44px] px-2 flex items-center gap-1.5 rounded-xl text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0 max-w-[120px]"
        >
          {syncStatus === 'offline' ? (
            <WifiOff className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
          ) : (
            <Wifi className="h-4 w-4 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
          )}
          <span className="text-xs font-bold whitespace-nowrap truncate">{userName}</span>
        </button>

        <span
          data-testid="mobile-header-title"
          className="text-sm font-bold text-slate-900 dark:text-white truncate text-center flex-1"
        >
          {headerTitleText}
        </span>

        {canWhatsapp && activeSection === 'orders' ? (
          <button
            type="button"
            onClick={() => setActiveSection('whatsapp')}
            aria-label="Esporta messaggio WhatsApp"
            className="min-h-[40px] px-3 flex items-center gap-1.5 rounded-xl bg-teal-700 text-xs font-semibold text-white hover:bg-teal-800 shrink-0 whitespace-nowrap"
          >
            <MessageCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>WhatsApp</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setShowReadmeModal(true)}
            aria-label="Apri Novità e Guida"
            className="min-h-[40px] px-3 flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 shrink-0 whitespace-nowrap"
          >
            <BookOpen className="h-3.5 w-3.5 shrink-0 text-teal-700 dark:text-teal-400" aria-hidden="true" />
            <span>Guida</span>
          </button>
        )}
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-3 sm:px-6 py-3 sm:py-5 pb-24 lg:pb-10 space-y-3 sm:space-y-4">
        {/* Contextual Department Switcher + Weekday Strip (Visible ONLY inside Ordini) */}
        {activeSection === 'orders' && canOrders && (
          <section
            aria-label="Controlli lista reparto e giorno ordini"
            data-testid="connected-users-strip"
            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5 sm:px-4 sm:py-3 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2 flex-wrap">
              {/* Department List Switcher: Negozio / Laboratorio / Cucina */}
              <div className="flex items-center gap-2 min-w-0 flex-1 sm:flex-initial">
                {selectableDepartments.length > 1 ? (
                  <div
                    className="grid grid-flow-col auto-cols-fr gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl w-full sm:w-auto"
                    role="group"
                    aria-label="Seleziona lista reparto"
                  >
                    {selectableDepartments.map((dept) => {
                      const active = activeDepartment === dept.id;
                      return (
                        <button
                          key={dept.id}
                          type="button"
                          data-testid={`dept-switch-${dept.id}`}
                          onClick={() => changeDepartment(dept.id)}
                          aria-pressed={active}
                          className={`min-h-[38px] px-2.5 sm:px-3.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                            active
                              ? 'bg-teal-700 text-white shadow-xs'
                              : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          <span className="sm:hidden">{dept.shortLabel}</span>
                          <span className="hidden sm:inline">{dept.label}</span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="min-h-[38px] px-3 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center text-xs text-slate-700 dark:text-slate-200 whitespace-nowrap">
                    <span>
                      Lista: <strong className="text-teal-700 dark:text-teal-400">{getDepartmentLabel(activeDepartment)}</strong>
                    </span>
                  </div>
                )}
              </div>

              {/* Mobile Day Picker Toggle + Desktop Inline Weekday Selector */}
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowMobileOptions((v) => !v)}
                  aria-expanded={showMobileOptions}
                  data-testid="mobile-options-toggle"
                  className={`lg:hidden min-h-[38px] px-2.5 rounded-xl border text-xs font-semibold transition-colors flex items-center gap-1 whitespace-nowrap shrink-0 ${
                    showMobileOptions
                      ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/60 text-teal-900 dark:text-teal-200'
                      : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{getWeekdayLabel(selectedDay).slice(0, 3)}</span>
                  {showMobileOptions ? (
                    <ChevronUp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  )}
                </button>

                {/* Desktop Inline Weekday Selector */}
                <div className="hidden lg:flex items-center gap-2">
                  <Calendar className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
                  <div className="grid grid-cols-7 gap-1" role="group" aria-label="Giorno della settimana">
                    {WEEKDAYS.map((d) => {
                      const active = selectedDay === d.key;
                      return (
                        <button
                          key={d.key}
                          type="button"
                          onClick={() => setSelectedDay(d.key)}
                          aria-pressed={active}
                          aria-label={d.label}
                          className={`min-h-[36px] min-w-[40px] px-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                            active
                              ? 'bg-slate-900 dark:bg-teal-700 text-white'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                          }`}
                        >
                          {d.short}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            {/* Mobile Expandable Day Picker */}
            {showMobileOptions && (
              <div className="lg:hidden pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
                <div className="grid grid-cols-7 gap-1" role="group" aria-label="Giorno della settimana">
                  {WEEKDAYS.map((d) => {
                    const active = selectedDay === d.key;
                    return (
                      <button
                        key={d.key}
                        type="button"
                        onClick={() => setSelectedDay(d.key)}
                        aria-pressed={active}
                        aria-label={d.label}
                        className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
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
                <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 px-0.5">
                  <span data-testid="current-user-name">
                    Stanza <strong className="font-mono text-slate-700 dark:text-slate-200">{roomCode}</strong> ·{' '}
                    <span className="tabular-nums">{activeUsers.length} collegati</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowTeamModal(true)}
                    className="font-semibold text-teal-700 dark:text-teal-400 hover:underline"
                  >
                    Opzioni &amp; Tema
                  </button>
                </div>
              </div>
            )}
          </section>
        )}

        {/* Different-Day Warning Banner */}
        {isViewingDifferentDay && (
          <div
            role="status"
            data-testid="different-day-warning"
            className="rounded-2xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
          >
            <div className="flex items-start sm:items-center gap-2.5">
              <AlertTriangle className="h-4 w-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5 sm:mt-0" aria-hidden="true" />
              <p className="text-xs sm:text-sm font-semibold text-amber-950 dark:text-amber-200">
                Stai guardando la lista di {getWeekdayLabel(selectedDay)} (oggi è {getWeekdayLabel(systemTodayKey)}).
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedDay(systemTodayKey)}
              className="min-h-[38px] px-3.5 rounded-xl bg-amber-900 dark:bg-amber-700 text-xs font-semibold text-white hover:bg-amber-950 dark:hover:bg-amber-600 whitespace-nowrap shrink-0 self-start sm:self-auto"
            >
              Torna a oggi
            </button>
          </div>
        )}

        {/* 15:00 Daily Order Notification Reminder Banner */}
        {activeReminder && (
          <div
            role="status"
            data-testid="order-notification-banner"
            className="rounded-2xl border border-teal-200 dark:border-teal-800 bg-teal-50/80 dark:bg-teal-950/50 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
          >
            <div className="flex items-start sm:items-center gap-2.5">
              <Bell className="h-4 w-4 text-teal-700 dark:text-teal-400 shrink-0 mt-0.5 sm:mt-0" aria-hidden="true" />
              <p className="text-xs sm:text-sm font-semibold text-teal-950 dark:text-teal-200">
                Promemoria ordini delle 15:00 · Controlla e invia le liste di oggi (Sabato escluso).
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {notificationPermission === 'default' && (
                <button
                  type="button"
                  onClick={() => void requestPermission()}
                  className="min-h-[38px] px-3 rounded-xl bg-teal-700 text-xs font-semibold text-white hover:bg-teal-800 whitespace-nowrap"
                >
                  Attiva avvisi
                </button>
              )}
              <button
                type="button"
                onClick={dismissReminder}
                className="min-h-[38px] px-3 rounded-xl border border-teal-200 dark:border-teal-700 bg-white dark:bg-slate-800 text-xs font-semibold text-teal-900 dark:text-teal-200 hover:bg-teal-100/60 dark:hover:bg-slate-700 whitespace-nowrap"
              >
                Chiudi
              </button>
            </div>
          </div>
        )}

        {/* Post-20:00 Evening Mode Shift Banner */}
        {isClosingMode && (
          <div
            role="status"
            data-testid="closing-mode-banner"
            className="rounded-2xl border border-slate-800 dark:border-teal-900 bg-slate-900 dark:bg-slate-900 text-white px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
          >
            <div className="flex items-start sm:items-center gap-2.5">
              <MoonStar className="h-4 w-4 text-teal-300 shrink-0 mt-0.5 sm:mt-0" aria-hidden="true" />
              <div>
                <p className="text-xs sm:text-sm font-bold">
                  Dopo le 20:00 · Chiusura Serale attiva
                </p>
                <p className="text-xs text-slate-300">
                  Inventario Chiusura aperto a tutto il team senza autorizzazioni aggiuntive.
                </p>
              </div>
            </div>

            {canOrders && (
              <button
                type="button"
                onClick={() =>
                  setActiveSection((prev) =>
                    prev === 'closing_inventory' ? 'orders' : 'closing_inventory'
                  )
                }
                className="min-h-[38px] px-3.5 rounded-xl bg-teal-600 text-xs font-semibold text-white hover:bg-teal-500 whitespace-nowrap shrink-0 self-start sm:self-auto"
              >
                {activeSection === 'closing_inventory'
                  ? 'Torna agli ordini'
                  : 'Apri Chiusura'}
              </button>
            )}
          </div>
        )}

        {/* Live Admin Cross-User Override Notification Banner */}
        {isEffectiveAdmin && latestAdminAlert && (
          <div
            role="alert"
            data-testid="admin-override-alert-banner"
            className="rounded-2xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/60 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
          >
            <div className="flex items-start sm:items-center gap-2.5 min-w-0">
              <ShieldAlert className="h-4 w-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5 sm:mt-0" aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-xs sm:text-sm font-bold text-amber-950 dark:text-amber-100">
                  Notifica modifica lista · {latestAdminAlert.supplierName} ({getDepartmentLabel(latestAdminAlert.department)})
                </p>
                <p className="text-xs text-amber-900 dark:text-amber-200">
                  {latestAdminAlert.senderName} ha modificato la lista di {latestAdminAlert.previousEditorName}: {latestAdminAlert.actionSummary}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  dismissLatestAdminAlert();
                  openAdminTab('messages');
                }}
                className="min-h-[38px] px-3 rounded-xl bg-amber-900 dark:bg-amber-700 text-xs font-semibold text-white hover:bg-amber-950 dark:hover:bg-amber-600 flex items-center gap-1.5 whitespace-nowrap"
              >
                <Mail className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Apri Messaggi</span>
              </button>
              <button
                type="button"
                onClick={dismissLatestAdminAlert}
                className="min-h-[38px] px-3 rounded-xl border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 text-xs font-semibold text-amber-950 dark:text-amber-200 whitespace-nowrap"
              >
                Chiudi
              </button>
            </div>
          </div>
        )}

        {actionError && !(hasManagementAccess && activeSection === 'admin') && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/60 px-4 py-3 text-xs font-semibold text-rose-800 dark:text-rose-300 flex items-center justify-between gap-2"
          >
            <span>{actionError}</span>
            <button
              type="button"
              onClick={clearActionError}
              aria-label="Chiudi avviso errore"
              className="min-h-[28px] px-2 rounded-lg border border-rose-200 dark:border-rose-800 bg-white/70 dark:bg-slate-900/60 text-[11px] font-semibold shrink-0 hover:bg-white"
            >
              Chiudi
            </button>
          </div>
        )}

        {hasManagementAccess && catalogDraftEvents.length > 0 && activeSection !== 'admin' && (
          <div
            role="status"
            data-testid="unsaved-catalog-draft-reminder"
            className="rounded-2xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/60 px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
          >
            <p className="text-xs font-semibold text-amber-950 dark:text-amber-100">
              Hai {catalogDraftEvents.length}{' '}
              {catalogDraftEvents.length === 1 ? 'modifica in bozza' : 'modifiche in bozza'} in
              Gestione non ancora salvate.
            </p>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void handleCommitCatalogDraft()}
                className="min-h-[34px] px-3 rounded-lg bg-teal-700 hover:bg-teal-800 text-xs font-semibold text-white whitespace-nowrap"
              >
                Salva modifiche ({catalogDraftEvents.length})
              </button>
              <button
                type="button"
                onClick={() => openAdminTab(undefined)}
                className="min-h-[34px] px-3 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 text-xs font-semibold text-amber-950 dark:text-amber-200 whitespace-nowrap"
              >
                Torna in Gestione
              </button>
            </div>
          </div>
        )}

        <div className={isOrdersWorkspace ? 'grid grid-cols-1 lg:grid-cols-12 gap-5 items-start' : 'w-full max-w-5xl mx-auto'}>
          {/* LEFT COLUMN: Proposed Suppliers (Ordini Desktop only) + Mobile Team fallback */}
          {isOrdersWorkspace && (
          <aside
            className={`lg:col-span-3 space-y-4 ${
              activeSection === 'team' ? 'block' : 'hidden lg:block'
            }`}
            aria-label="Fornitori del giorno"
          >
            {canOrders && (
              <section className="hidden lg:block rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    Proposti {getWeekdayLabel(selectedDay)}
                  </h2>
                  <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {dayData.activeForDay.length} fornitori
                  </span>
                </div>

                {dayData.activeForDay.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                    Nessun fornitore programmato per {getWeekdayLabel(selectedDay)}. Aggiungine uno qui sotto.
                  </p>
                ) : (
                  <div className="space-y-1.5" role="list">
                    {dayData.activeForDay.map((sup) => {
                      const isActive =
                        activeSupplier?.id === sup.id && activeSection === 'orders';
                      const isExtra = !dayData.proposed.some((p) => p.id === sup.id);
                      const pendingCount = (activeDepartmentOrders[sup.id] || []).filter(
                        (i) => i.quantity > 0 && !i.ordered
                      ).length;
                      const compiledCount = getSupplierCompiledCount(
                        activeDepartmentOrders,
                        sup.id
                      );

                      return (
                        <div
                          key={sup.id}
                          role="listitem"
                          className={`rounded-xl border flex items-center transition-colors ${
                            isActive
                              ? 'border-teal-600 bg-teal-50/70 dark:bg-teal-950/50'
                              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedSupplierId(sup.id);
                              setActiveSection('orders');
                              setOrdersSubTab('orders');
                            }}
                            className="flex-1 min-h-[48px] px-3 py-2 text-left min-w-0"
                          >
                            <p
                              className={`text-sm font-semibold truncate ${
                                isActive
                                  ? 'text-teal-950 dark:text-teal-200'
                                  : 'text-slate-900 dark:text-white'
                              }`}
                            >
                              {sup.name}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                              {pendingCount > 0 ? (
                                <span className="text-teal-700 dark:text-teal-400 font-medium">
                                  {pendingCount} da ordinare
                                </span>
                              ) : compiledCount > 0 ? (
                                <span className="text-slate-500 dark:text-slate-400">
                                  {compiledCount} già ordinati
                                </span>
                              ) : (
                                <span className="text-amber-700 dark:text-amber-400">Da compilare</span>
                              )}
                              {isExtra ? ' · Extra' : ''}
                            </p>
                          </button>

                          {isExtra && (
                            <button
                              type="button"
                              onClick={() => handleRemoveExtraSupplier(sup.id)}
                              aria-label={`Rimuovi fornitore extra ${sup.name}`}
                              className="min-h-[44px] min-w-[40px] flex items-center justify-center text-slate-400 hover:text-rose-700 dark:hover:text-rose-400"
                            >
                              <X className="h-4 w-4" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {dayData.availableToAdd.length > 0 && (
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                    {showAddExtraPicker ? (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                            Aggiungi altro fornitore
                          </span>
                          <button
                            type="button"
                            onClick={() => setShowAddExtraPicker(false)}
                            className="text-xs text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                          >
                            Chiudi
                          </button>
                        </div>
                        {dayData.availableToAdd.map((sup) => (
                          <button
                            key={sup.id}
                            type="button"
                            onClick={() => handleAddExtraSupplier(sup.id)}
                            className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-left text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-teal-50 dark:hover:bg-teal-950/50 hover:border-teal-300 flex items-center justify-between"
                          >
                            <span className="truncate">{sup.name}</span>
                            <Plus className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
                          </button>
                        ))}
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setShowAddExtraPicker(true)}
                        className="w-full min-h-[42px] rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-xs font-semibold text-teal-700 dark:text-teal-400 hover:bg-teal-50/60 dark:hover:bg-teal-950/40 flex items-center justify-center gap-1.5"
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Aggiungi altro fornitore</span>
                      </button>
                    )}
                  </div>
                )}
              </section>
            )}

            {/* Mobile-only Team & Room summary when viewing dedicated Team tab */}
            <section className="lg:hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  {syncStatus === 'offline' ? (
                    <WifiOff className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
                  ) : (
                    <Wifi className="h-4 w-4 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
                  )}
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white truncate">Stanza {roomCode}</h2>
                </div>
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                  {syncStatus === 'connected' ? `${activeUsers.length || 1} online` : 'Offline'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowTeamModal(true)}
                className="w-full min-h-[42px] rounded-xl bg-teal-700 hover:bg-teal-800 px-3 text-xs font-semibold text-white flex items-center justify-center gap-2"
              >
                <Users className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Apri Profilo, Stanza &amp; Opzioni</span>
              </button>
            </section>
          </aside>
          )}

          {/* CENTER COLUMN: Orders / Pane / Gastronomia / Closing Inventory / Gestione */}
          <section
            ref={ordersSectionRef}
            className={`${isOrdersWorkspace ? 'lg:col-span-5' : ''} min-w-0 space-y-2.5 sm:space-y-3 ${
              activeSection === 'orders' ||
              activeSection === 'pane' ||
              activeSection === 'gastronomia' ||
              activeSection === 'closing_inventory' ||
              activeSection === 'admin'
                ? 'block'
                : 'hidden lg:block'
            }`}
            aria-label="Area operativa principale"
          >
            {/* Mobile Collapsible Essential Supplier Picker */}
            {canOrders && activeSection === 'orders' && ordersSubTab === 'orders' && (
              <div className="lg:hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowMobileSupplierPicker((v) => !v)}
                  aria-expanded={showMobileSupplierPicker}
                  data-testid="mobile-supplier-picker-toggle"
                  className="w-full min-h-[44px] px-3.5 py-2.5 flex items-center justify-between gap-2 text-left"
                >
                  <div className="min-w-0">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500 block leading-none">
                      Fornitore {getWeekdayLabel(selectedDay)} ({dayData.activeForDay.length})
                    </span>
                    <span className="text-sm font-bold text-slate-900 dark:text-white truncate block mt-0.5">
                      {activeSupplier ? activeSupplier.name : 'Seleziona fornitore'}
                      {activeSupplierPendingCount > 0 ? ` (${activeSupplierPendingCount})` : ''}
                    </span>
                  </div>
                  <span className="text-xs font-semibold text-teal-700 dark:text-teal-400 flex items-center gap-1 shrink-0 whitespace-nowrap">
                    <span>Cambia</span>
                    {showMobileSupplierPicker ? (
                      <ChevronUp className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="h-4 w-4" aria-hidden="true" />
                    )}
                  </span>
                </button>

                {showMobileSupplierPicker && (
                  <div className="px-3 pb-3 pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
                    <div className="grid grid-cols-1 gap-1.5">
                      {dayData.activeForDay.map((sup) => {
                        const isActive = activeSupplier?.id === sup.id;
                        const pendingCount = (activeDepartmentOrders[sup.id] || []).filter(
                          (i) => i.quantity > 0 && !i.ordered
                        ).length;
                        return (
                          <button
                            key={sup.id}
                            type="button"
                            onClick={() => {
                              setSelectedSupplierId(sup.id);
                              setShowMobileSupplierPicker(false);
                            }}
                            className={`min-h-[42px] px-3 rounded-xl border text-left text-xs font-semibold flex items-center justify-between gap-2 transition-colors ${
                              isActive
                                ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/60 text-teal-950 dark:text-teal-200'
                                : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950 text-slate-700 dark:text-slate-200'
                            }`}
                          >
                            <span className="truncate">{sup.name}</span>
                            {pendingCount > 0 && (
                              <span className="font-mono text-teal-700 dark:text-teal-400 tabular-nums shrink-0">
                                {pendingCount} da ord.
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {dayData.availableToAdd.length > 0 && (
                      <div className="pt-1.5 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
                        <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                          Aggiungi fornitore extra oggi
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {dayData.availableToAdd.map((sup) => (
                            <button
                              key={sup.id}
                              type="button"
                              onClick={() => handleAddExtraSupplier(sup.id)}
                              className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1"
                            >
                              <Plus className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" aria-hidden="true" />
                              <span>{sup.name}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Admin / Utente Intermedio Management View */}
            {hasManagementAccess && activeSection === 'admin' ? (
              <AdminPanel
                suppliers={roomState.suppliers}
                activeDepartment={activeDepartment}
                allowedLists={allowedLists}
                onChangeDepartment={changeDepartment}
                closingCatalog={roomState.closingCatalog}
                closingCounts={roomState.closingCounts}
                permissionsByRole={roomState.permissionsByRole}
                intermediatePrivileges={roomState.intermediatePrivileges}
                accessRequests={roomState.accessRequests}
                adminMessages={roomState.adminMessages}
                labProduction={roomState.labProduction}
                gastronomiaPickLogs={roomState.gastronomiaPickLogs}
                departmentStock={roomState.departmentStock}
                soldLogs={roomState.soldLogs}
                members={members}
                activeUsers={activeUsers}
                currentUid={currentUid}
                myClientId={clientId}
                adminEmail={adminEmail}
                isRootAdmin={isRootAdminUser}
                isFullAdmin={isEffectiveAdmin}
                canViewPickHistory={hasManagementAccess}
                grantedPrivileges={effectivePrivileges}
                managementLocks={roomState.managementLocks || {}}
                initialTab={adminInitialTab}
                initialTabRequestKey={adminInitialTabKey}
                catalogDraftEvents={catalogDraftEvents}
                actionError={actionError}
                onDismissActionError={clearActionError}
                onAcquireManagementLock={acquireManagementLock}
                onReleaseManagementLock={releaseManagementLock}
                onSyncManagementLocks={syncManagementLocks}
                onQueueCatalogDraft={handleQueueCatalogDraft}
                onCommitCatalogDraft={handleCommitCatalogDraft}
                onDiscardCatalogDraft={handleDiscardCatalogDraft}
                onDispatch={dispatchOrderEvent}
                onResolveMember={resolveMemberRequest}
                onKickUser={kickUser}
              />
            ) : activeSection === 'pane' ? (
              <PaneView
                paneState={roomState.paneState}
                userName={userName}
                onDispatch={dispatchOrderEvent}
              />
            ) : activeSection === 'gastronomia' && canGastronomia ? (
              <GastronomiaView
                labProduction={roomState.labProduction}
                pickLogs={roomState.gastronomiaPickLogs}
                role={accountRole}
                allowedLists={allowedLists}
                activeDepartment={activeDepartment}
                currentUid={currentUid}
                userName={userName}
                onDispatch={dispatchOrderEvent}
              />
            ) : activeSection === 'closing_inventory' ? (
              <ClosingInventoryView
                catalog={roomState.closingCatalog}
                counts={roomState.closingCounts}
                baguetteCongelateTotal={roomState.paneState.baguetteCongelate}
                closingBaguetteAddedToday={roomState.paneState.baguetteChiusuraAggiunteOggi}
                isEveningMode={isClosingMode}
                effectiveDate={effectiveNow}
                onSetCount={handleSetClosingCount}
                onAddBaguetteFromChiusura={handleAddBaguetteFromChiusura}
                onToggleChecked={handleToggleClosingChecked}
              />
            ) : canOrders ? (
              activeSupplier ? (
                <SupplierOrderView
                  supplier={activeSupplier}
                  department={activeDepartment}
                  items={activeDepartmentOrders[activeSupplier.id] || []}
                  role={accountRole}
                  isScheduledToday={isSelectedScheduled}
                  canClear={true}
                  foreignLock={null}
                  paneState={roomState.paneState}
                  labProduction={roomState.labProduction}
                  departmentStock={roomState.departmentStock}
                  subTab={ordersSubTab}
                  onSubTabChange={setOrdersSubTab}
                  onSetQuantity={handleSetQuantity}
                  onToggleOrdered={handleToggleOrdered}
                  onClearSupplier={handleClearSupplier}
                  onAddBaguetteFromLab={handleAddBaguetteFromLab}
                  onCookBaguetteFromNegozio={handleCookBaguetteFromNegozio}
                  onAddLabProduction={handleAddLabProduction}
                  onDeleteLabProduction={handleDeleteLabProduction}
                  onSetDepartmentStockAvailable={handleSetDepartmentStockAvailable}
                />
              ) : (
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-2">
                  <p className="text-sm font-bold text-slate-900 dark:text-white">Nessun fornitore selezionato</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Aggiungi un fornitore per {getWeekdayLabel(selectedDay)} o chiedi all’Admin di configurare il calendario.
                  </p>
                </div>
              )
            ) : (
              <AccessRequestPanel
                role={accountRole}
                department={activeDepartment}
                userName={userName}
                currentMember={currentMember}
                permissionsByRole={roomState.permissionsByRole}
                intermediatePrivileges={effectivePrivileges}
                accessRequests={roomState.accessRequests}
                onRequestAccess={handleRequestAccess}
              />
            )}
          </section>

          {/* RIGHT COLUMN: WhatsApp Export + Locked Section Request Panel (Ordini workspace only) */}
          {isOrdersWorkspace && (
          <div
            ref={exportSectionRef}
            className="lg:col-span-4 min-w-0 space-y-4"
          >
            {canWhatsapp && (
              <div className={activeSection === 'whatsapp' ? 'block lg:sticky lg:top-20' : 'hidden lg:block lg:sticky lg:top-20'}>
                <ExportPanel
                  department={activeDepartment}
                  selectedSupplier={activeSupplier}
                  proposedSuppliers={dayData.proposed}
                  activeSuppliersForDay={dayData.activeForDay}
                  ordersBySupplier={activeDepartmentOrders}
                  selectedDay={selectedDay}
                  compact={activeSection === 'whatsapp'}
                  onSelectSupplier={(supplierId) => {
                    setSelectedSupplierId(supplierId);
                    setActiveSection('orders');
                    setOrdersSubTab('orders');
                  }}
                />
              </div>
            )}

            {lockedSectionsCount > 0 && !(!canOrders && activeSection === 'orders') && (
              <div
                className={
                  activeSection === 'team' || activeSection === 'orders'
                    ? 'block'
                    : 'hidden lg:block'
                }
              >
                <AccessRequestPanel
                  role={accountRole}
                  department={activeDepartment}
                  userName={userName}
                  currentMember={currentMember}
                  permissionsByRole={roomState.permissionsByRole}
                  intermediatePrivileges={effectivePrivileges}
                  accessRequests={roomState.accessRequests}
                  onRequestAccess={handleRequestAccess}
                />
              </div>
            )}
          </div>
          )}
        </div>

        {/* Release News Always Anchored at Bottom of Main Content */}
        <ReleaseNewsStrip
          releaseInfo={releaseInfo}
          hasPendingChange={hasPendingChange}
          isUpdating={isUpdating}
          onApplyUpdate={applyUpdate}
          onOpenChangelog={() => setShowReadmeModal(true)}
        />
      </main>

      {/* Mobile Fixed Bottom Tab Bar (60px + safe area) */}
      <nav
        aria-label="Menu rapido mobile"
        className={`lg:hidden fixed bottom-0 left-0 right-0 z-40 h-[60px] pb-safe bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 grid ${mobileGridColsClass} items-center`}
      >
        {mobileNavTabs.map((tabItem) => {
          const isCurrent = activeSection === tabItem.id;
          const IconComponent =
            tabItem.id === 'orders'
              ? ClipboardList
              : tabItem.id === 'pane'
                ? Croissant
                : tabItem.id === 'gastronomia'
                  ? ChefHat
                  : tabItem.id === 'closing_inventory'
                    ? MoonStar
                    : tabItem.id === 'whatsapp'
                      ? MessageCircle
                      : tabItem.id === 'admin'
                        ? ShieldCheck
                        : Users;

          return (
            <button
              key={tabItem.id}
              type="button"
              onClick={() => {
                if (tabItem.id === 'admin') {
                  openAdminTab(undefined);
                } else {
                  setActiveSection(tabItem.id);
                }
              }}
              aria-current={isCurrent ? 'page' : undefined}
              className={`min-h-[48px] h-full px-0.5 flex flex-col items-center justify-center gap-0.5 transition-colors ${
                isCurrent
                  ? tabItem.id === 'admin'
                    ? 'text-slate-900 dark:text-white font-semibold'
                    : 'text-teal-700 dark:text-teal-400 font-semibold'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <IconComponent className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span className="text-[10px] sm:text-[11px] leading-none whitespace-nowrap truncate max-w-full">
                {tabItem.label}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Modals */}
      <TeamRoomModal
        key={`${roomCode}-${role}-${activeDepartment}-${userName}-${userEmail}-${showTeamModal}`}
        open={showTeamModal}
        onClose={() => setShowTeamModal(false)}
        myClientId={clientId}
        roomCode={roomCode}
        accountRole={accountRole}
        activeDepartment={activeDepartment}
        allowedLists={allowedLists}
        isAdmin={isEffectiveAdmin}
        userName={userName}
        userEmail={userEmail}
        activeUsers={activeUsers}
        isDark={isDark}
        onToggleDark={toggleTheme}
        isInstalled={isInstalled}
        onOpenInstall={handleOpenInstall}
        onOpenReadme={() => setShowReadmeModal(true)}
        nextNotificationLabel={nextNotificationLabel}
        notificationPermission={notificationPermission}
        onRequestNotificationPermission={() => void requestPermission()}
        onChangeRoom={changeRoomCode}
        onChangeDepartment={changeDepartment}
        onChangeName={changeUserName}
        onKickUser={kickUser}
        onLogout={handleLogout}
      />

      <ReadmeModal
        open={showReadmeModal}
        onClose={() => setShowReadmeModal(false)}
        currentVersion={currentVersion}
        hasPendingChange={hasPendingChange}
        isCheckingUpdate={isCheckingUpdate}
        isUpdating={isUpdating}
        updateCheckMessage={updateCheckMessage}
        onCheckForUpdates={() => checkForUpdates(true)}
        onApplyUpdate={applyUpdate}
      />

      <PWAInstallModal open={showInstallModal} onClose={() => setShowInstallModal(false)} />

      <UpdatePromptBanner
        visible={updateAvailable}
        isUpdating={isUpdating}
        currentVersion={currentVersion}
        releaseInfo={releaseInfo}
        onApplyUpdate={applyUpdate}
      />

      <OfflineIndicator />
    </div>
  );
}
