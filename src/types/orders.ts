export type UserRole = 'base' | 'intermedio' | 'admin';

export type DepartmentListKey = 'negozio' | 'laboratorio' | 'cucina';

export const USER_ROLES: Array<{ id: UserRole; label: string; description: string }> = [
  { id: 'base', label: 'Base', description: 'Compila le liste assegnate, Pane, Gastronomia (Negozio/Cucina), WhatsApp e Chiusura' },
  { id: 'intermedio', label: 'Utente Intermedio', description: 'Accesso operativo esteso + privilegi speciali configurabili + storico Gastronomia' },
  { id: 'admin', label: 'Admin', description: 'Controllo completo su liste, utenti, catalogo, messaggi e impostazioni' },
];

export const DEPARTMENT_LISTS: Array<{ id: DepartmentListKey; label: string; shortLabel: string }> = [
  { id: 'negozio', label: 'Negozio', shortLabel: 'Negozio' },
  { id: 'laboratorio', label: 'Laboratorio', shortLabel: 'Lab' },
  { id: 'cucina', label: 'Cucina', shortLabel: 'Cucina' },
];

export type AppSection =
  | 'orders'
  | 'pane'
  | 'gastronomia'
  | 'whatsapp'
  | 'closing_inventory'
  | 'admin';

export type UserAssignableSection = 'orders';

export const USER_SECTIONS: Array<{ id: UserAssignableSection; label: string; description: string }> = [
  { id: 'orders', label: 'Ordini Fornitori', description: 'Compila quantità ordini giornalieri per fornitore' },
];

export const APP_SECTIONS: Array<{ id: AppSection; label: string; description: string }> = [
  ...USER_SECTIONS,
  { id: 'pane', label: 'Pane', description: 'Gestione Baguette congelate, Pane pappa al pomodoro e Altro pane' },
  { id: 'gastronomia', label: 'Gastronomia', description: 'Prelievo prodotti dal Laboratorio verso Negozio e Cucina' },
  { id: 'whatsapp', label: 'Esporta WhatsApp', description: 'Esportazione liste sempre disponibile per tutto il team' },
  { id: 'closing_inventory', label: 'Inventario Chiusura', description: 'Conteggio inventario serale disponibile per tutto il team' },
  { id: 'admin', label: 'Gestione Admin', description: 'Catalogo prodotti, calendario, voci chiusura, utenti, messaggi e storico' },
];

export type SpecialPrivilege =
  | 'orders_edit'
  | 'orders_clear'
  | 'manage_products'
  | 'manage_suppliers_calendar'
  | 'manage_closing_catalog'
  | 'manage_access'
  | 'manage_members';

export interface PrivilegeGroup {
  id: string;
  label: string;
  description: string;
  items: Array<{
    id: SpecialPrivilege;
    label: string;
    description: string;
  }>;
}

export const SPECIAL_PRIVILEGE_GROUPS: PrivilegeGroup[] = [
  {
    id: 'operativita',
    label: 'Operatività e Ordini',
    description: 'Compilazione ordini giornalieri e azzeramento liste fornitori',
    items: [
      {
        id: 'orders_edit',
        label: 'Compila Ordini Fornitori',
        description: 'Inserisce quantità, segna ordinato e aggiunge fornitori extra',
      },
      {
        id: 'orders_clear',
        label: 'Svuota Liste Ordini',
        description: 'Pulisce o azzera le liste ordini dei fornitori',
      },
    ],
  },
  {
    id: 'catalogo',
    label: 'Catalogo e Fornitori',
    description: 'Gestione prodotti, fornitori e calendario settimanale',
    items: [
      {
        id: 'manage_products',
        label: 'Gestisci Prodotti',
        description: 'Aggiunge, modifica ed elimina i prodotti nel catalogo di ogni lista',
      },
      {
        id: 'manage_suppliers_calendar',
        label: 'Gestisci Fornitori e Calendario',
        description: 'Crea, rinomina o elimina fornitori e configura i giorni di proposta',
      },
    ],
  },
  {
    id: 'chiusura_team',
    label: 'Chiusura, Team e Utenti',
    description: 'Configurazione inventario chiusura, permessi sezioni ed espulsioni',
    items: [
      {
        id: 'manage_closing_catalog',
        label: 'Gestisci Voci e Reset Chiusura',
        description: 'Aggiunge o rimuove voci chiusura e azzera i conteggi serali',
      },
      {
        id: 'manage_access',
        label: 'Approva Richieste e Permessi',
        description: 'Approva o rifiuta richieste di accesso e gestisce permessi',
      },
      {
        id: 'manage_members',
        label: 'Gestisci Utenti Registrati ed Espulsioni',
        description: 'Approva, assegna liste ai livelli base o espelle utenti collegati',
      },
    ],
  },
];

export type WeekdayKey = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';

export const WEEKDAYS: Array<{ key: WeekdayKey; short: string; label: string }> = [
  { key: 'mon', short: 'Lun', label: 'Lunedì' },
  { key: 'tue', short: 'Mar', label: 'Martedì' },
  { key: 'wed', short: 'Mer', label: 'Mercoledì' },
  { key: 'thu', short: 'Gio', label: 'Giovedì' },
  { key: 'fri', short: 'Ven', label: 'Venerdì' },
  { key: 'sat', short: 'Sab', label: 'Sabato' },
  { key: 'sun', short: 'Dom', label: 'Domenica' },
];

export const PRODUCT_UNITS = ['pz', 'kg', 'g', 'L', 'conf', 'cartoni', 'scatole'] as const;
export const LAB_PRODUCTION_UNITS = ['kg', 'pz', 'porzioni', 'vaschette', 'teglie', 'g', 'L'] as const;

export interface CatalogProduct {
  id: string;
  name: string;
  unit: string;
}

export interface Supplier {
  id: string;
  name: string;
  days: WeekdayKey[];
  productsByDepartment: Record<DepartmentListKey, CatalogProduct[]>;
  products?: CatalogProduct[];
}

export interface OrderItem {
  id: string;
  productId: string;
  name: string;
  quantity: number;
  quantityText?: 'ok';
  unit: string;
  ordered: boolean;
  requestedBy: UserRole;
  requestedByName?: string;
  updatedAt: string;
}

export interface ClosingInventoryItem {
  id: string;
  name: string;
  unit: string;
}

export interface ClosingCountEntry {
  itemId: string;
  quantity: number;
  checked: boolean;
  updatedBy: UserRole;
  updatedAt: string;
}

export interface AltroPaneItem {
  id: string;
  name: string;
  quantity: number;
  unit: string;
  updatedAt: string;
}

export interface PaneState {
  baguetteCongelate: number;
  panePappaPomodoro: number;
  altroPaneName: string;
  altroPaneQty: number;
  altroPaneItems: AltroPaneItem[];
  baguetteCotteNegozioOggi: number;
  baguetteLabAggiunteOggi: number;
  baguetteChiusuraAggiunteOggi: number;
  dateKey: string;
  updatedAt: string;
  updatedByName?: string;
}

export interface OrderListLock {
  editorUid: string;
  editorName: string;
  editorRole: UserRole;
  updatedAtMs: number;
  updatedAt: string;
}

export type ManagementLockTab = 'products' | 'suppliers' | 'closing' | 'permissions';

export const MANAGEMENT_LOCK_TABS: ManagementLockTab[] = [
  'products',
  'suppliers',
  'closing',
  'permissions',
];

export interface ManagementTabLock {
  tab: ManagementLockTab;
  holderUid: string;
  holderClientId: string;
  holderName: string;
  holderRole: UserRole;
  acquiredAtMs: number;
  expiresAtMs: number;
  updatedAt: string;
}

export interface AdminMessageEntry {
  id: string;
  type: 'order_override';
  senderUid: string;
  senderName: string;
  senderRole: UserRole;
  previousEditorUid: string;
  previousEditorName: string;
  previousEditorRole: UserRole;
  department: DepartmentListKey;
  supplierId: string;
  supplierName: string;
  actionSummary: string;
  note?: string;
  createdAtMs: number;
  expiresAtMs: number;
  readByAdmin: boolean;
}

export interface LabProductionItem {
  id: string;
  productName: string;
  quantity: number;
  initialQuantity: number;
  unit: string;
  portions: number;
  initialPortions: number;
  dateKey: string;
  createdByUid: string;
  createdByName: string;
  createdAtMs: number;
  expiresAtMs?: number;
  createdAt: string;
}

export interface GastronomiaPickLog {
  id: string;
  productionItemId: string;
  productName: string;
  quantityPicked: number;
  portionsPicked: number;
  unit: string;
  targetDepartment: 'negozio' | 'cucina';
  pickedByUid: string;
  pickedByName: string;
  pickedByRole: UserRole;
  createdAtMs: number;
  expiresAtMs?: number;
  createdAt: string;
}

export interface DepartmentStockItem {
  id: string;
  department: 'negozio' | 'cucina';
  productionItemId: string;
  productName: string;
  unit: string;
  totalPicked: number;
  available: number;
  sold: number;
  updatedAtMs: number;
  expiresAtMs?: number;
  updatedAt: string;
  updatedByName?: string;
}

export interface SoldLogEntry {
  id: string;
  stockItemId: string;
  productionItemId: string;
  productName: string;
  department: 'negozio' | 'cucina';
  quantitySold: number;
  remainingAvailable: number;
  soldByName: string;
  createdAtMs: number;
  expiresAtMs?: number;
  createdAt: string;
}

export interface AccessRequest {
  id: string;
  uid?: string;
  role: UserRole;
  department?: DepartmentListKey;
  userName: string;
  section: AppSection;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
}

export type MemberStatus = 'pending' | 'approved' | 'rejected' | 'expelled';

export type MemberManagementDecision =
  | 'approved'
  | 'rejected'
  | 'expelled'
  | 'role_update'
  | 'permissions_update'
  | 'delete';

export interface MemberPermissionsPatch {
  role?: UserRole;
  allowedLists?: DepartmentListKey[];
  canAccessOrders?: boolean;
  customPrivileges?: SpecialPrivilege[] | null;
}

export interface RoomMemberPublic {
  id: string;
  roomCode: string;
  email: string;
  name: string;
  role: UserRole;
  status: MemberStatus;
  allowedLists: DepartmentListKey[];
  canAccessOrders: boolean;
  customPrivileges?: SpecialPrivilege[];
  createdAt: string;
  updatedAt: string;
}

export interface ActiveUser {
  clientId: string;
  name: string;
  role: UserRole;
  department?: DepartmentListKey;
  email?: string;
}

export interface RoomState {
  roomCode: string;
  schemaVersion?: number;
  suppliers: Supplier[];
  ordersByDepartment: Record<DepartmentListKey, Record<string, OrderItem[]>>;
  extraSuppliersByDay: Record<WeekdayKey, string[]>;
  permissionsByRole: Record<UserRole, AppSection[]>;
  intermediatePrivileges: SpecialPrivilege[];
  accessRequests: AccessRequest[];
  closingCatalog: ClosingInventoryItem[];
  closingCounts: Record<string, ClosingCountEntry>;
  paneState: PaneState;
  orderLocks: Record<string, OrderListLock>;
  managementLocks?: Partial<Record<ManagementLockTab, ManagementTabLock>>;
  adminMessages: AdminMessageEntry[];
  labProduction: LabProductionItem[];
  gastronomiaPickLogs: GastronomiaPickLog[];
  departmentStock: Record<'negozio' | 'cucina', DepartmentStockItem[]>;
  soldLogs: SoldLogEntry[];
  adminEmail: string;
  adminPin?: string;
  updatedAt: string;
}

export type ExportScope = 'supplier' | 'day_all';

export type OrderEvent =
  | {
      type: 'order:set_qty';
      department: DepartmentListKey;
      supplierId: string;
      productId: string;
      name: string;
      unit: string;
      quantity: number;
      quantityText?: 'ok';
      requestedBy: UserRole;
      requestedByName?: string;
      actorUid?: string;
      overrideMessage?: AdminMessageEntry;
      updatedAt: string;
    }
  | {
      type: 'order:toggle_ordered';
      department: DepartmentListKey;
      supplierId: string;
      productId: string;
      ordered: boolean;
      requestedBy?: UserRole;
      requestedByName?: string;
      actorUid?: string;
      overrideMessage?: AdminMessageEntry;
      updatedAt: string;
    }
  | {
      type: 'order:clear_supplier';
      department: DepartmentListKey;
      supplierId: string;
      onlyOrdered: boolean;
      requestedBy?: UserRole;
      requestedByName?: string;
      actorUid?: string;
      overrideMessage?: AdminMessageEntry;
      updatedAt: string;
    }
  | {
      type: 'day:add_extra_supplier';
      day: WeekdayKey;
      supplierId: string;
    }
  | {
      type: 'day:remove_extra_supplier';
      day: WeekdayKey;
      supplierId: string;
    }
  | {
      type: 'access:request';
      request: AccessRequest;
    }
  | {
      type: 'admin:access_resolve';
      requestId: string;
      decision: 'approved' | 'rejected';
    }
  | {
      type: 'admin:permission_toggle';
      targetRole: UserRole;
      section: AppSection;
      enabled: boolean;
    }
  | {
      type: 'admin:intermediate_privileges_set';
      privileges: SpecialPrivilege[];
    }
  | {
      type: 'admin:set_pin';
      pin: string;
    }
  | {
      type: 'closing:set_count';
      itemId: string;
      quantity: number;
      updatedBy: UserRole;
      updatedAt: string;
    }
  | {
      type: 'closing:toggle_checked';
      itemId: string;
      checked: boolean;
      updatedBy: UserRole;
      updatedAt: string;
    }
  | {
      type: 'admin:closing_item_add';
      item: ClosingInventoryItem;
    }
  | {
      type: 'admin:closing_item_delete';
      itemId: string;
    }
  | {
      type: 'admin:closing_reset';
      updatedAt: string;
    }
  | {
      type: 'admin:supplier_create';
      supplier: Supplier;
    }
  | {
      type: 'admin:supplier_update';
      supplierId: string;
      name: string;
      days: WeekdayKey[];
    }
  | {
      type: 'admin:supplier_delete';
      supplierId: string;
    }
  | {
      type: 'admin:product_add';
      department: DepartmentListKey;
      supplierId: string;
      product: CatalogProduct;
    }
  | {
      type: 'admin:product_update';
      department: DepartmentListKey;
      supplierId: string;
      productId: string;
      name: string;
      unit: string;
    }
  | {
      type: 'admin:product_delete';
      department: DepartmentListKey;
      supplierId: string;
      productId: string;
    }
  | {
      type: 'admin:product_move';
      fromDepartment: DepartmentListKey;
      fromSupplierId: string;
      toDepartment: DepartmentListKey;
      toSupplierId: string;
      productId: string;
    }
  | {
      type: 'admin:product_reorder';
      department: DepartmentListKey;
      supplierId: string;
      orderedProductIds: string[];
    }
  | {
      type: 'pane:add_baguette_from_lab';
      quantity: number;
      actorName?: string;
      dateKey?: string;
      updatedAt: string;
    }
  | {
      type: 'pane:add_baguette_from_chiusura';
      itemId: string;
      quantity: number;
      updatedBy: UserRole;
      actorName?: string;
      dateKey?: string;
      updatedAt: string;
    }
  | {
      type: 'pane:cook_baguette_from_negozio';
      quantity: number;
      actorName?: string;
      dateKey?: string;
      updatedAt: string;
    }
  | {
      type: 'pane:set_baguette_manual';
      quantity: number;
      actorName?: string;
      updatedAt: string;
    }
  | {
      type: 'pane:set_pappa_pomodoro';
      quantity: number;
      actorName?: string;
      updatedAt: string;
    }
  | {
      type: 'pane:set_altro_pane';
      name: string;
      quantity: number;
      actorName?: string;
      updatedAt: string;
    }
  | {
      type: 'pane:altro_item_add';
      item: AltroPaneItem;
      updatedAt: string;
    }
  | {
      type: 'pane:altro_item_update';
      itemId: string;
      name: string;
      quantity: number;
      updatedAt: string;
    }
  | {
      type: 'pane:altro_item_delete';
      itemId: string;
      updatedAt: string;
    }
  | {
      type: 'messages:log_override';
      message: AdminMessageEntry;
      nowMs?: number;
    }
  | {
      type: 'messages:mark_read';
      messageId: string;
    }
  | {
      type: 'messages:mark_all_read';
    }
  | {
      type: 'messages:delete';
      messageId: string;
    }
  | {
      type: 'messages:prune_expired';
      nowMs?: number;
    }
  | {
      type: 'lab:production_add';
      item: LabProductionItem;
    }
  | {
      type: 'lab:production_delete';
      itemId: string;
    }
  | {
      type: 'gastronomia:pick';
      log: GastronomiaPickLog;
    }
  | {
      type: 'dept_stock:set_available';
      department: 'negozio' | 'cucina';
      stockItemId: string;
      nextAvailable: number;
      actorName?: string;
      nowMs?: number;
      updatedAt: string;
    }
  | {
      type: 'admin:gastronomia_reset';
      scope: 'all' | 'venduto';
    }
  | {
      type: 'admin:catalog_commit';
      events: CatalogDraftEvent[];
    };

export type CatalogDraftEvent =
  | {
      type: 'admin:supplier_create';
      supplier: Supplier;
    }
  | {
      type: 'admin:supplier_update';
      supplierId: string;
      name: string;
      days: WeekdayKey[];
    }
  | {
      type: 'admin:supplier_delete';
      supplierId: string;
    }
  | {
      type: 'admin:product_add';
      department: DepartmentListKey;
      supplierId: string;
      product: CatalogProduct;
    }
  | {
      type: 'admin:product_update';
      department: DepartmentListKey;
      supplierId: string;
      productId: string;
      name: string;
      unit: string;
    }
  | {
      type: 'admin:product_delete';
      department: DepartmentListKey;
      supplierId: string;
      productId: string;
    }
  | {
      type: 'admin:product_move';
      fromDepartment: DepartmentListKey;
      fromSupplierId: string;
      toDepartment: DepartmentListKey;
      toSupplierId: string;
      productId: string;
    }
  | {
      type: 'admin:product_reorder';
      department: DepartmentListKey;
      supplierId: string;
      orderedProductIds: string[];
    }
  | {
      type: 'admin:closing_item_add';
      item: ClosingInventoryItem;
    }
  | {
      type: 'admin:closing_item_delete';
      itemId: string;
    }
  | {
      type: 'admin:closing_reset';
      updatedAt: string;
    }
  | {
      type: 'admin:intermediate_privileges_set';
      privileges: SpecialPrivilege[];
    }
  | {
      type: 'admin:permission_toggle';
      targetRole: UserRole;
      section: AppSection;
      enabled: boolean;
    }
  | {
      type: 'admin:access_resolve';
      requestId: string;
      decision: 'approved' | 'rejected';
    };
