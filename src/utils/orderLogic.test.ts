import test from 'node:test';
import assert from 'node:assert/strict';
import type { CatalogDraftEvent } from '../types/orders';
import {
  ALL_SPECIAL_PRIVILEGES,
  applyLocalAddExtraSupplier,
  applyLocalOrderClearSupplier,
  applyLocalOrderSetQty,
  applyLocalOrderToggleOrdered,
  applyLocalRemoveExtraSupplier,
  applyOrderEvent,
  buildAccessRequest,
  buildAltroPaneItem,
  buildCatalogProduct,
  buildClosingItem,
  buildGastronomiaPickLog,
  buildLabProductionItem,
  buildManagementTabLock,
  buildOrderOverrideMessage,
  buildSupplier,
  canAccessGastronomiaSection,
  canBypassManagementLock,
  canRolePerformOrderEvent,
  CLOSING_BAGUETTE_ID,
  createDefaultRoomState,
  DEFAULT_ADMIN_EMAIL,
  DEFAULT_INTERMEDIATE_PRIVILEGES,
  ensureClosingCatalogHasBaguette,
  findMissingSuggestedSuppliers,
  formatClosingInventoryText,
  formatDayWhatsAppText,
  formatForeignManagementLockError,
  formatOrderItemQuantity,
  formatSupplierWhatsAppText,
  getDayOrderChecklistProgress,
  getEffectiveMemberAllowedLists,
  getEffectiveMemberPrivileges,
  getForeignManagementLock,
  getForeignOrderListLock,
  getLocalSuppliersForDay,
  getManagementTabForDraftEvent,
  getManagementTabForOrderEvent,
  getManagementTabsForDraftEvents,
  getOrdersForDepartment,
  getSupplierCompiledCount,
  getSupplierProducts,
  getSuppliersForDay,
  getWeekdayKeyFromDate,
  hasAnyManagementPrivilege,
  hasRoleAccess,
  hasSpecialPrivilege,
  inferDefaultAllowedListsFromLegacyRole,
  isAdminEvent,
  isAuthorizedAdminEmail,
  isClosingBaguetteItem,
  isClosingInventoryTime,
  isLabProductionAvailable,
  isManagementLockActive,
  isManagementTabBlockedForRole,
  isOwnManagementLock,
  MANAGEMENT_LOCK_CLOCK_SKEW_BUFFER_MS,
  MANAGEMENT_LOCK_TTL_MS,
  normalizeAccessLevel,
  normalizeDepartmentLists,
  normalizeRoomCode,
  normalizeSpecialPrivileges,
  parseOrderQuantityInput,
  parseQuantityInput,
  pruneExpiredAdminMessages,
  pruneExpiredGastronomiaLogs,
  pruneExpiredLabProduction,
  pruneExpiredManagementLocks,
  SEVEN_DAYS_MS,
  shouldTriggerOrderNotification,
  splitCatalogDraftByFirestoreDomain,
  THIRTY_DAYS_MS,
  validateProductName,
} from './orderLogic.ts';
import { hasAppChanged } from './appVersion.ts';

test('normalizeRoomCode sanitizes and uppercases room codes', () => {
  assert.equal(normalizeRoomCode(' cucina 01 '), 'CUCINA-01');
  assert.equal(normalizeRoomCode('a'), 'GENERALE');
});

test('getWeekdayKeyFromDate maps JS dates accurately', () => {
  const friday = new Date('2026-11-20T12:00:00Z');
  assert.equal(getWeekdayKeyFromDate(friday), 'fri');
  const monday = new Date('2026-11-23T12:00:00Z');
  assert.equal(getWeekdayKeyFromDate(monday), 'mon');
});

test('shouldTriggerOrderNotification fires at/after 15:00 every day EXCEPT Saturday', () => {
  const friday1459 = new Date(2026, 10, 20, 14, 59, 0);
  const friday1500 = new Date(2026, 10, 20, 15, 0, 0);
  const saturday1500 = new Date(2026, 10, 21, 15, 0, 0);
  const sunday1500 = new Date(2026, 10, 22, 15, 0, 0);

  assert.equal(shouldTriggerOrderNotification(friday1459, null), false);
  assert.equal(shouldTriggerOrderNotification(friday1500, null), true);
  assert.equal(shouldTriggerOrderNotification(friday1500, '2026-11-20'), false);
  assert.equal(shouldTriggerOrderNotification(saturday1500, null), false);
  assert.equal(shouldTriggerOrderNotification(sunday1500, null), true);
});

test('isClosingInventoryTime activates strictly at or after 20:00', () => {
  assert.equal(isClosingInventoryTime(new Date(2026, 10, 20, 19, 59, 0)), false);
  assert.equal(isClosingInventoryTime(new Date(2026, 10, 20, 20, 0, 0)), true);
  assert.equal(isClosingInventoryTime(new Date(2026, 10, 20, 22, 30, 0)), true);
});

test('access levels (base, intermedio, admin), universal Pane/WhatsApp/Closing, and Gastronomia boundaries', () => {
  const state = createDefaultRoomState('GENERALE');
  assert.equal(hasRoleAccess(state.permissionsByRole, 'base', 'orders'), true);
  assert.equal(hasRoleAccess(state.permissionsByRole, 'base', 'pane'), true);
  assert.equal(hasRoleAccess(state.permissionsByRole, 'base', 'whatsapp'), true);
  assert.equal(hasRoleAccess(state.permissionsByRole, 'intermedio', 'whatsapp'), true);
  assert.equal(hasRoleAccess(state.permissionsByRole, 'intermedio', 'pane'), true);
  assert.equal(hasRoleAccess(state.permissionsByRole, 'intermedio', 'gastronomia'), true);
  assert.equal(hasRoleAccess(state.permissionsByRole, 'base', 'closing_inventory'), true);
  assert.equal(hasRoleAccess(state.permissionsByRole, 'base', 'admin'), false);
  assert.equal(hasRoleAccess(state.permissionsByRole, 'intermedio', 'admin'), false);
  assert.equal(hasRoleAccess(state.permissionsByRole, 'admin', 'admin'), true);

  // Gastronomia accessible for negozio/cucina Base, Intermedio, and Admin; not lab-only Base
  assert.equal(canAccessGastronomiaSection('base', ['negozio']), true);
  assert.equal(canAccessGastronomiaSection('base', ['cucina']), true);
  assert.equal(canAccessGastronomiaSection('base', ['laboratorio']), false);
  assert.equal(canAccessGastronomiaSection('intermedio', ['laboratorio']), true);
  assert.equal(canAccessGastronomiaSection('admin', ['laboratorio']), true);

  // Even if tampered with, base NEVER accesses admin interface
  const tampered = applyOrderEvent(state, {
    type: 'admin:permission_toggle',
    targetRole: 'base',
    section: 'admin',
    enabled: true,
  });
  assert.equal(hasRoleAccess(tampered.permissionsByRole, 'base', 'admin'), false);

  // Requests for admin interface are ignored
  const badReq = buildAccessRequest('base', 'Marco', 'admin');
  const afterBadReq = applyOrderEvent(state, { type: 'access:request', request: badReq });
  assert.equal(afterBadReq.accessRequests.length, 0);

  // Per-user canAccessOrders=false blocks orders even if base role allows it
  assert.equal(
    hasRoleAccess(state.permissionsByRole, 'base', 'orders', state.intermediatePrivileges, {
      role: 'base',
      canAccessOrders: false,
    }),
    false
  );
  assert.equal(
    hasRoleAccess(state.permissionsByRole, 'base', 'whatsapp', state.intermediatePrivileges, {
      role: 'base',
      canAccessOrders: false,
    }),
    true
  );

  // Legacy role aliases migrate smoothly
  assert.equal(normalizeAccessLevel('laboratorio'), 'base');
  assert.equal(normalizeAccessLevel('intermedio'), 'intermedio');
  assert.equal(normalizeAccessLevel('admin'), 'admin');
  assert.deepEqual(inferDefaultAllowedListsFromLegacyRole('cucina'), ['cucina']);
  assert.deepEqual(inferDefaultAllowedListsFromLegacyRole('admin'), ['negozio', 'laboratorio', 'cucina']);
});

test('Negozio, Laboratorio and Cucina share suppliers but maintain strictly separate product catalogs and orders', () => {
  const initial = createDefaultRoomState('GENERALE');
  const latteria = initial.suppliers.find((s) => s.id === 'sup-latteria')!;

  const negProds = getSupplierProducts(latteria, 'negozio');
  const labProds = getSupplierProducts(latteria, 'laboratorio');
  const cucProds = getSupplierProducts(latteria, 'cucina');
  assert.notDeepEqual(negProds.map((p) => p.name), labProds.map((p) => p.name));
  assert.notDeepEqual(labProds.map((p) => p.name), cucProds.map((p) => p.name));

  // Add product exclusively to Cucina on sup-latteria
  const cucinaOnlyProd = buildCatalogProduct('Pecorino romano', 'kg');
  const withProd = applyOrderEvent(initial, {
    type: 'admin:product_add',
    department: 'cucina',
    supplierId: 'sup-latteria',
    product: cucinaOnlyProd,
  });
  const updatedLatteria = withProd.suppliers.find((s) => s.id === 'sup-latteria')!;
  assert.equal(getSupplierProducts(updatedLatteria, 'cucina').some((p) => p.id === cucinaOnlyProd.id), true);
  assert.equal(getSupplierProducts(updatedLatteria, 'negozio').some((p) => p.id === cucinaOnlyProd.id), false);
  assert.equal(getSupplierProducts(updatedLatteria, 'laboratorio').some((p) => p.id === cucinaOnlyProd.id), false);

  // Edit quantity in Laboratorio -> Negozio and Cucina remain untouched
  const afterLabQty = applyOrderEvent(withProd, {
    type: 'order:set_qty',
    department: 'laboratorio',
    supplierId: 'sup-latteria',
    productId: 'p-lab-panna',
    name: 'Panna fresca pasticceria',
    unit: 'L',
    quantity: 12,
    requestedBy: 'base',
    updatedAt: '2026-11-22T09:00:00Z',
  });
  assert.equal(
    getOrdersForDepartment(afterLabQty, 'laboratorio')['sup-latteria'].some(
      (i) => i.productId === 'p-lab-panna' && i.quantity === 12
    ),
    true
  );
  assert.equal(
    getOrdersForDepartment(afterLabQty, 'negozio')['sup-latteria'].some((i) => i.productId === 'p-lab-panna'),
    false
  );
});

test('per-user multi-list permissions and Utente Intermedio special privileges (global & custom) are strictly enforced', () => {
  const initial = createDefaultRoomState('GENERALE');
  const multiListBaseMember = {
    role: 'base' as const,
    allowedLists: normalizeDepartmentLists(['negozio', 'cucina']),
    canAccessOrders: true,
  };

  assert.deepEqual(getEffectiveMemberAllowedLists(multiListBaseMember), ['negozio', 'cucina']);

  const setNegozioEvent = {
    type: 'order:set_qty' as const,
    department: 'negozio' as const,
    supplierId: 'sup-latteria',
    productId: 'p-neg-latte',
    name: 'Latte fresco banco bar',
    unit: 'L',
    quantity: 10,
    requestedBy: 'base' as const,
    updatedAt: '2026-11-22T09:00:00Z',
  };
  const setLabEvent = {
    ...setNegozioEvent,
    department: 'laboratorio' as const,
    productId: 'p-lab-burro',
  };

  assert.equal(canRolePerformOrderEvent(initial, 'base', false, setNegozioEvent, multiListBaseMember), true);
  assert.equal(canRolePerformOrderEvent(initial, 'base', false, setLabEvent, multiListBaseMember), false);

  // Utente Intermedio defaults include product, calendar/supplier, closing catalog, order clear & edit privileges
  assert.deepEqual(initial.intermediatePrivileges, DEFAULT_INTERMEDIATE_PRIVILEGES);
  assert.equal(hasAnyManagementPrivilege(initial, 'intermedio'), true);

  const productEvent = {
    type: 'admin:product_add' as const,
    department: 'negozio' as const,
    supplierId: 'sup-latteria',
    product: buildCatalogProduct('Panna fresca', 'L'),
  };
  const productUpdateEvent = {
    type: 'admin:product_update' as const,
    department: 'negozio' as const,
    supplierId: 'sup-latteria',
    productId: 'p-neg-latte',
    name: 'Latte intero',
    unit: 'L',
  };
  const supplierCalendarEvent = {
    type: 'admin:supplier_update' as const,
    supplierId: 'sup-latteria',
    name: 'Latteria Centrale',
    days: ['mon', 'thu'] as const,
  };
  const clearNegozioEvent = {
    type: 'order:clear_supplier' as const,
    department: 'negozio' as const,
    supplierId: 'sup-latteria',
    onlyOrdered: false,
    updatedAt: '2026-11-21T10:00:00Z',
  };

  assert.equal(canRolePerformOrderEvent(initial, 'intermedio', false, productEvent), true);
  assert.equal(canRolePerformOrderEvent(initial, 'intermedio', false, productUpdateEvent), true);
  assert.equal(canRolePerformOrderEvent(initial, 'intermedio', false, { ...supplierCalendarEvent, days: [...supplierCalendarEvent.days] }), true);
  assert.equal(canRolePerformOrderEvent(initial, 'intermedio', false, clearNegozioEvent), true);

  // Admin can restrict global Intermedio template down to ['orders_edit']
  const restricted = applyOrderEvent(initial, {
    type: 'admin:intermediate_privileges_set',
    privileges: ['orders_edit'],
  });
  assert.equal(hasAnyManagementPrivilege(restricted, 'intermedio'), false);
  assert.equal(canRolePerformOrderEvent(restricted, 'intermedio', false, productEvent), false);
  assert.equal(canRolePerformOrderEvent(restricted, 'intermedio', false, clearNegozioEvent), false);

  // Per-user customPrivileges still grant Catalogo + orders_clear to a specific Intermedio user
  const customIntermedio = {
    role: 'intermedio' as const,
    allowedLists: normalizeDepartmentLists(['negozio', 'laboratorio']),
    canAccessOrders: true,
    customPrivileges: normalizeSpecialPrivileges(['orders_edit', 'orders_clear', 'manage_products', 'unknown_priv']),
  };
  assert.deepEqual(getEffectiveMemberPrivileges(restricted, customIntermedio), [
    'orders_edit',
    'orders_clear',
    'manage_products',
  ]);
  assert.equal(canRolePerformOrderEvent(restricted, 'intermedio', false, productEvent, customIntermedio), true);
  assert.equal(canRolePerformOrderEvent(restricted, 'intermedio', false, clearNegozioEvent, customIntermedio), true);
  assert.equal(
    hasRoleAccess(restricted.permissionsByRole, 'intermedio', 'admin', restricted.intermediatePrivileges, customIntermedio),
    false
  );

  // Global template restoration with ALL_SPECIAL_PRIVILEGES works
  const grantedCatalog = applyOrderEvent(restricted, {
    type: 'admin:intermediate_privileges_set',
    privileges: ALL_SPECIAL_PRIVILEGES,
  });
  assert.equal(hasSpecialPrivilege(grantedCatalog, 'intermedio', 'manage_closing_catalog'), true);
});

test('Pane section links Laboratorio (+), Chiusura (+), and Negozio (-) solely on Baguette congelate while keeping Pappa al pomodoro and Altro pane standalone', () => {
  let state = createDefaultRoomState('GENERALE');
  assert.equal(state.closingCatalog.some((i) => isClosingBaguetteItem(i)), true);

  // Laboratorio adds 20 frozen baguettes -> Pane.baguetteCongelate = 20
  state = applyOrderEvent(state, {
    type: 'pane:add_baguette_from_lab',
    quantity: 20,
    actorName: 'Giulia',
    dateKey: '2026-11-23',
    updatedAt: '2026-11-23T08:00:00Z',
  });
  assert.equal(state.paneState.baguetteCongelate, 20);
  assert.equal(state.paneState.baguetteLabAggiunteOggi, 20);

  // Chiusura adds 10 frozen baguettes -> Pane.baguetteCongelate = 30 AND closingCounts[CLOSING_BAGUETTE_ID] = 10
  state = applyOrderEvent(state, {
    type: 'pane:add_baguette_from_chiusura',
    itemId: CLOSING_BAGUETTE_ID,
    quantity: 10,
    updatedBy: 'base',
    actorName: 'Luca',
    dateKey: '2026-11-23',
    updatedAt: '2026-11-23T21:00:00Z',
  });
  assert.equal(state.paneState.baguetteCongelate, 30);
  assert.equal(state.paneState.baguetteChiusuraAggiunteOggi, 10);
  assert.equal(state.closingCounts[CLOSING_BAGUETTE_ID].quantity, 10);

  // Negozio cooks 14 baguettes -> Pane.baguetteCongelate = 16
  state = applyOrderEvent(state, {
    type: 'pane:cook_baguette_from_negozio',
    quantity: 14,
    actorName: 'Sara',
    dateKey: '2026-11-23',
    updatedAt: '2026-11-23T11:30:00Z',
  });
  assert.equal(state.paneState.baguetteCongelate, 16);
  assert.equal(state.paneState.baguetteCotteNegozioOggi, 14);

  // Cooking more than stock clamps gracefully at 0
  state = applyOrderEvent(state, {
    type: 'pane:cook_baguette_from_negozio',
    quantity: 50,
    actorName: 'Sara',
    dateKey: '2026-11-23',
    updatedAt: '2026-11-23T12:00:00Z',
  });
  assert.equal(state.paneState.baguetteCongelate, 0);

  // Manual edit on Pane sets baguetteCongelate directly without touching standalone breads
  state = applyOrderEvent(state, {
    type: 'pane:set_baguette_manual',
    quantity: 45,
    actorName: 'Admin',
    updatedAt: '2026-11-23T13:00:00Z',
  });
  assert.equal(state.paneState.baguetteCongelate, 45);

  // Standalone Pane pappa al pomodoro and Altro pane remain decoupled
  state = applyOrderEvent(state, {
    type: 'pane:set_pappa_pomodoro',
    quantity: 8,
    updatedAt: '2026-11-23T13:05:00Z',
  });
  state = applyOrderEvent(state, {
    type: 'pane:set_altro_pane',
    name: 'Pane integrale ai semi',
    quantity: 12,
    updatedAt: '2026-11-23T13:06:00Z',
  });
  const extraPane = buildAltroPaneItem('Focaccia rosmarino', 6, 'teglie');
  state = applyOrderEvent(state, {
    type: 'pane:altro_item_add',
    item: extraPane,
    updatedAt: '2026-11-23T13:07:00Z',
  });
  assert.equal(state.paneState.panePappaPomodoro, 8);
  assert.equal(state.paneState.altroPaneName, 'Pane integrale ai semi');
  assert.equal(state.paneState.altroPaneQty, 12);
  assert.equal(state.paneState.altroPaneItems.length, 1);
  assert.equal(state.paneState.baguetteCongelate, 45);

  // Protected Baguette congelate item cannot be deleted from closing catalog, and ensureClosingCatalogHasBaguette restores missing
  const attemptedDelete = applyOrderEvent(state, {
    type: 'admin:closing_item_delete',
    itemId: CLOSING_BAGUETTE_ID,
  });
  assert.equal(attemptedDelete.closingCatalog.some((i) => i.id === CLOSING_BAGUETTE_ID), true);
  assert.equal(ensureClosingCatalogHasBaguette([]).some((i) => i.id === CLOSING_BAGUETTE_ID), true);
});

test('cross-user order list lock requires confirmation, logs Admin messages, and auto-expires messages after 7 days', () => {
  const baseNow = 1_800_000_000_000;
  let state = createDefaultRoomState('GENERALE');

  // Clear initial seeded orders on sup-latteria first
  state = applyOrderEvent(state, {
    type: 'order:clear_supplier',
    department: 'negozio',
    supplierId: 'sup-latteria',
    onlyOrdered: false,
    updatedAt: new Date(baseNow).toISOString(),
  });

  // User A compiles Latteria Locale in Negozio -> acquires lock
  state = applyOrderEvent(state, {
    type: 'order:set_qty',
    department: 'negozio',
    supplierId: 'sup-latteria',
    productId: 'p-neg-latte',
    name: 'Latte fresco banco bar',
    unit: 'L',
    quantity: 10,
    requestedBy: 'base',
    requestedByName: 'Marco',
    actorUid: 'uid-marco',
    updatedAt: new Date(baseNow).toISOString(),
  });

  assert.equal(getForeignOrderListLock(state, 'negozio', 'sup-latteria', 'uid-marco', 'Marco'), null);
  const lockForElena = getForeignOrderListLock(state, 'negozio', 'sup-latteria', 'uid-elena', 'Elena');
  assert.ok(lockForElena);
  assert.equal(lockForElena?.editorUid, 'uid-marco');

  // Elena confirms override -> sends Admin notification & transfers lock to Elena
  const msg = buildOrderOverrideMessage({
    senderUid: 'uid-elena',
    senderName: 'Elena',
    senderRole: 'intermedio',
    lock: lockForElena!,
    department: 'negozio',
    supplierId: 'sup-latteria',
    supplierName: 'Latteria Locale',
    actionSummary: 'Modificato Latte fresco banco bar da 10 a 15 L',
    note: 'Servono più litri per il weekend',
    nowMs: baseNow + 1000,
  });

  state = applyOrderEvent(state, {
    type: 'order:set_qty',
    department: 'negozio',
    supplierId: 'sup-latteria',
    productId: 'p-neg-latte',
    name: 'Latte fresco banco bar',
    unit: 'L',
    quantity: 15,
    requestedBy: 'intermedio',
    requestedByName: 'Elena',
    actorUid: 'uid-elena',
    overrideMessage: msg,
    updatedAt: new Date(baseNow + 1000).toISOString(),
  });

  assert.equal(state.adminMessages.length, 1);
  assert.equal(state.adminMessages[0].readByAdmin, false);
  assert.equal(state.adminMessages[0].previousEditorName, 'Marco');
  assert.equal(
    getForeignOrderListLock(state, 'negozio', 'sup-latteria', 'uid-admin', 'Admin')?.editorUid,
    'uid-elena'
  );

  // Admin marks message read
  state = applyOrderEvent(state, { type: 'messages:mark_read', messageId: msg.id });
  assert.equal(state.adminMessages[0].readByAdmin, true);

  // At 6 days, message stays; at 7 days + 1ms, auto-deleted!
  assert.equal(pruneExpiredAdminMessages(state.adminMessages, baseNow + SEVEN_DAYS_MS - 1000).length, 1);
  assert.equal(pruneExpiredAdminMessages(state.adminMessages, baseNow + SEVEN_DAYS_MS + 2000).length, 0);

  // Clearing list to 0 releases lock
  state = applyOrderEvent(state, {
    type: 'order:clear_supplier',
    department: 'negozio',
    supplierId: 'sup-latteria',
    onlyOrdered: false,
    updatedAt: new Date(baseNow + 5000).toISOString(),
  });
  assert.equal(getForeignOrderListLock(state, 'negozio', 'sup-latteria', 'uid-marco', 'Marco'), null);
});

test('Laboratorio daily production ("Prodotto oggi") and Gastronomia withdrawals update stock and live history', () => {
  let state = createDefaultRoomState('GENERALE');
  const prod = buildLabProductionItem({
    productName: 'Pappa al pomodoro',
    quantity: 12,
    unit: 'kg',
    portions: 24,
    dateKey: '2026-11-23',
    createdByUid: 'uid-lab',
    createdByName: 'Chef Lab',
    nowMs: 1_800_000_000_000,
  });

  state = applyOrderEvent(state, {
    type: 'lab:production_add',
    item: prod,
  });
  assert.equal(state.labProduction.length, 1);
  assert.equal(state.labProduction[0].productName, 'Pappa al pomodoro');

  // Negozio picks 4 kg / 8 porzioni
  const pickLog = buildGastronomiaPickLog({
    productionItem: prod,
    quantityPicked: 4,
    portionsPicked: 8,
    targetDepartment: 'negozio',
    pickedByUid: 'uid-neg',
    pickedByName: 'Chiara',
    pickedByRole: 'base',
    nowMs: 1_800_000_060_000,
  });
  state = applyOrderEvent(state, { type: 'gastronomia:pick', log: pickLog });

  assert.equal(state.labProduction[0].quantity, 8);
  assert.equal(state.labProduction[0].portions, 16);
  assert.equal(state.gastronomiaPickLogs.length, 1);
  assert.equal(state.gastronomiaPickLogs[0].targetDepartment, 'negozio');
  assert.equal(state.gastronomiaPickLogs[0].pickedByName, 'Chiara');

  // Delete production entry cleans inventory list while preserving historical pick log
  state = applyOrderEvent(state, { type: 'lab:production_delete', itemId: prod.id });
  assert.equal(state.labProduction.length, 0);
  assert.equal(state.gastronomiaPickLogs.length, 1);
});

test('closing inventory items and counts update and export cleanly', () => {
  const state = createDefaultRoomState('GENERALE');
  const newClosing = buildClosingItem('Torte in vetrina', 'pz');
  const withItem = applyOrderEvent(state, { type: 'admin:closing_item_add', item: newClosing });
  assert.equal(withItem.closingCatalog.some((i) => i.name === 'Torte in vetrina'), true);

  const withCount = applyOrderEvent(withItem, {
    type: 'closing:set_count',
    itemId: newClosing.id,
    quantity: 3,
    updatedBy: 'base',
    updatedAt: '2026-11-20T20:15:00.000Z',
  });
  const text = formatClosingInventoryText(
    withCount.closingCatalog,
    withCount.closingCounts,
    new Date(2026, 10, 20, 20, 15, 0)
  );
  assert.match(text, /\*INVENTARIO CHIUSURA\*/);
  assert.match(text, /Torte in vetrina: 3 pz/);
});

test('getSuppliersForDay proposes scheduled suppliers and supports adding extra suppliers', () => {
  const initial = createDefaultRoomState('GENERALE');
  const friBefore = getSuppliersForDay(initial, 'fri');

  assert.equal(friBefore.proposed.some((s) => s.id === 'sup-latteria'), true);
  assert.equal(friBefore.proposed.some((s) => s.id === 'sup-ortofrutta'), false);

  const withExtra = applyOrderEvent(initial, {
    type: 'day:add_extra_supplier',
    day: 'fri',
    supplierId: 'sup-ortofrutta',
  });
  const friAfter = getSuppliersForDay(withExtra, 'fri');
  assert.equal(friAfter.extras.some((s) => s.id === 'sup-ortofrutta'), true);
});

test('formatSupplierWhatsAppText and formatDayWhatsAppText render department-specific WhatsApp messages', () => {
  const state = createDefaultRoomState('GENERALE');
  const latteria = state.suppliers.find((s) => s.id === 'sup-latteria')!;
  const negozioOrders = getOrdersForDepartment(state, 'negozio');
  const items = negozioOrders['sup-latteria'];

  const text = formatSupplierWhatsAppText(latteria, items, {
    onlyPending: true,
    date: new Date('2026-11-20T12:00:00Z'),
    department: 'negozio',
  });
  assert.equal(text.split('\n')[0], '*ORDINE LATTERIA LOCALE (NEGOZIO)*');
  assert.equal(text.includes('Latte fresco banco bar: 24 L'), true);

  const { activeForDay } = getSuppliersForDay(state, 'fri');
  const dayText = formatDayWhatsAppText(activeForDay, negozioOrders, 'fri', {
    onlyPending: true,
    date: new Date('2026-11-20T12:00:00Z'),
    department: 'negozio',
  });
  assert.match(dayText, /\*RIEPILOGO ORDINI NEGOZIO/);
  assert.match(dayText, /\*Latteria Locale\*/);
  assert.match(dayText, /\*Torrefazione Milano\*/);
});

test('admin events and product validation behave deterministically across departments', () => {
  assert.equal(isAdminEvent({ type: 'admin:closing_reset', updatedAt: '2026-11-20T00:00:00Z' }), true);
  assert.equal(isAdminEvent({ type: 'access:request', request: buildAccessRequest('base', 'A', 'orders', 'cucina') }), false);

  const initial = createDefaultRoomState('GENERALE');
  const newSup = buildSupplier('Panificio Centrale', ['mon', 'fri']);
  const withSup = applyOrderEvent(initial, { type: 'admin:supplier_create', supplier: newSup });
  const prod = buildCatalogProduct('Pane casereccio', 'kg');
  const withProd = applyOrderEvent(withSup, {
    type: 'admin:product_add',
    department: 'cucina',
    supplierId: newSup.id,
    product: prod,
  });
  const createdSup = withProd.suppliers.find((s) => s.id === newSup.id)!;
  assert.equal(getSupplierProducts(createdSup, 'cucina').length, 1);
  assert.equal(getSupplierProducts(createdSup, 'negozio').length, 0);
  assert.equal(validateProductName('   ').valid, false);
});

test('parseQuantityInput handles integer, dot/comma decimals, fractions (1/2), and invalid input', () => {
  assert.equal(parseQuantityInput('12'), 12);
  assert.equal(parseQuantityInput('2,5'), 2.5);
  assert.equal(parseQuantityInput('3.756'), 3.76);
  assert.equal(parseQuantityInput('1/2'), 0.5);
  assert.equal(parseQuantityInput('1/4'), 0.25);
  assert.equal(parseQuantityInput('3/4'), 0.75);
  assert.equal(parseQuantityInput('1 1/2'), 1.5);
  assert.equal(parseQuantityInput('1/'), 0);
  assert.equal(parseQuantityInput('/2'), 0);
  assert.equal(parseQuantityInput('1/0'), 0);
  assert.equal(parseQuantityInput(''), 0);
  assert.equal(parseQuantityInput('-4'), 0);
  assert.equal(parseQuantityInput('abc'), 0);
});

test('hasAppChanged detects buildId changes, cold-start serverVersion mismatches, and waiting Service Worker updates', () => {
  assert.equal(hasAppChanged(null, '1.5.0-1', false), false);
  assert.equal(hasAppChanged(null, '1.9.5-1', false, '1.9.4', '1.9.5'), true);
  assert.equal(hasAppChanged(null, '1.9.5-1', false, '1.9.5', '1.9.5'), false);
  assert.equal(hasAppChanged('1.5.0-1', '1.5.0-1', false, '1.5.0', '1.5.0'), false);
  assert.equal(hasAppChanged('1.5.0-1', '1.5.0-2', false, '1.5.0', '1.5.0'), true);
  assert.equal(hasAppChanged('1.5.0-1', '1.5.0-1', true), true);
});

test('isAuthorizedAdminEmail restricts admin strictly to francescosigona91@gmail.com', () => {
  const state = createDefaultRoomState('GENERALE');
  assert.equal(state.adminEmail, 'francescosigona91@gmail.com');
  assert.equal(isAuthorizedAdminEmail('francescosigona91@gmail.com', state.adminEmail), true);
  assert.equal(isAuthorizedAdminEmail('  FrancescoSigona91@gmail.com ', state.adminEmail), true);
  assert.equal(isAuthorizedAdminEmail('altro@gmail.com', state.adminEmail), false);
  assert.equal(isAuthorizedAdminEmail('', DEFAULT_ADMIN_EMAIL), false);
});

test('background checklist detects missing or skipped suggested suppliers per department before export', () => {
  const state = createDefaultRoomState('GENERALE');
  const fri = getSuppliersForDay(state, 'fri');
  const negozioOrders = getOrdersForDepartment(state, 'negozio');

  assert.equal(getSupplierCompiledCount(negozioOrders, 'sup-latteria'), 1);
  assert.equal(getSupplierCompiledCount(negozioOrders, 'sup-ortofrutta'), 0);

  // In Negozio on Friday, sup-pulizia is uncompiled (has 2 Negozio products, 0 orders)
  const progressNegozio = getDayOrderChecklistProgress(fri.activeForDay, negozioOrders, 'negozio');
  assert.deepEqual(
    progressNegozio.missing.map((s) => s.id),
    ['sup-pulizia']
  );

  // Compile sup-pulizia in Negozio -> all suggested compiled in Negozio!
  const withPulizia = applyOrderEvent(state, {
    type: 'order:set_qty',
    department: 'negozio',
    supplierId: 'sup-pulizia',
    productId: 'p-neg-tovaglioli',
    name: 'Tovaglioli banco bar',
    unit: 'conf',
    quantity: 5,
    requestedBy: 'base',
    updatedAt: '2026-11-22T10:00:00Z',
  });
  const updatedNegOrders = getOrdersForDepartment(withPulizia, 'negozio');
  assert.deepEqual(
    findMissingSuggestedSuppliers({
      proposedSuppliers: fri.proposed,
      activeSuppliersForDay: fri.activeForDay,
      ordersBySupplier: updatedNegOrders,
      selectedSupplier: fri.activeForDay[0],
      scope: 'day_all',
      department: 'negozio',
    }),
    []
  );

  // Meanwhile Laboratorio STILL flags Torrefazione Milano & Latteria/Pulizia independently
  const clearedState = applyOrderEvent(withPulizia, {
    type: 'order:clear_supplier',
    department: 'negozio',
    supplierId: 'sup-torrefazione',
    onlyOrdered: false,
    updatedAt: '2026-11-21T12:00:00Z',
  });
  const friMissing = findMissingSuggestedSuppliers({
    proposedSuppliers: fri.proposed,
    activeSuppliersForDay: fri.activeForDay,
    ordersBySupplier: getOrdersForDepartment(clearedState, 'negozio'),
    selectedSupplier: fri.activeForDay[0],
    scope: 'supplier',
    department: 'negozio',
  });
  assert.deepEqual(
    friMissing.map((s) => s.id),
    ['sup-torrefazione']
  );
});

test('Gastronomia labProduction and pick logs persist for at least 30 days even when quantity hits 0', () => {
  const baseNow = 1_800_000_000_000;
  let state = createDefaultRoomState('GENERALE');
  const prod = buildLabProductionItem({
    productName: 'Salsa al pomodoro',
    quantity: 5,
    unit: 'kg',
    portions: 10,
    dateKey: '2026-11-23',
    createdByUid: 'uid-lab',
    createdByName: 'Chef Lab',
    nowMs: baseNow,
  });

  state = applyOrderEvent(state, { type: 'lab:production_add', item: prod });
  assert.equal(prod.expiresAtMs, baseNow + THIRTY_DAYS_MS);

  // Pick entire stock (quantity & portions become 0)
  const fullPick = buildGastronomiaPickLog({
    productionItem: prod,
    quantityPicked: 5,
    portionsPicked: 10,
    targetDepartment: 'cucina',
    pickedByUid: 'uid-cucina',
    pickedByName: 'Luca',
    pickedByRole: 'base',
    nowMs: baseNow + 60_000,
  });
  state = applyOrderEvent(state, { type: 'gastronomia:pick', log: fullPick });
  assert.equal(state.labProduction[0].quantity, 0);
  assert.equal(state.labProduction[0].portions, 0);

  // At 29 days, exhausted production item and pick log MUST still remain visible!
  const day29 = baseNow + 29 * 24 * 60 * 60 * 1000;
  assert.equal(pruneExpiredLabProduction(state.labProduction, day29).length, 1);
  assert.equal(pruneExpiredGastronomiaLogs(state.gastronomiaPickLogs, day29).length, 1);

  // At 30 days + 1 minute, expired items are pruned
  const after30Days = baseNow + THIRTY_DAYS_MS + 60_000;
  assert.equal(pruneExpiredLabProduction(state.labProduction, after30Days).length, 0);
  assert.equal(pruneExpiredGastronomiaLogs(state.gastronomiaPickLogs, after30Days).length, 0);
});

test('admin:product_move and admin:product_reorder preserve catalog order, migrate active orders, and enforce manage_products', () => {
  let state = createDefaultRoomState('GENERALE');

  // Verify Utente Intermedio with manage_products (or custom privilege) can move & reorder products
  const moveEvent = {
    type: 'admin:product_move' as const,
    fromDepartment: 'negozio' as const,
    fromSupplierId: 'sup-latteria',
    toDepartment: 'cucina' as const,
    toSupplierId: 'sup-ortofrutta',
    productId: 'p-neg-latte',
  };
  assert.equal(canRolePerformOrderEvent(state, 'base', false, moveEvent), false);
  assert.equal(canRolePerformOrderEvent(state, 'intermedio', false, moveEvent), true);

  // Move Latte fresco banco bar (qty 24 in Negozio Latteria) -> Cucina Ortofrutta
  state = applyOrderEvent(state, moveEvent);
  const latteria = state.suppliers.find((s) => s.id === 'sup-latteria')!;
  const ortofrutta = state.suppliers.find((s) => s.id === 'sup-ortofrutta')!;
  assert.equal(getSupplierProducts(latteria, 'negozio').some((p) => p.id === 'p-neg-latte'), false);
  assert.equal(getSupplierProducts(ortofrutta, 'cucina').some((p) => p.id === 'p-neg-latte'), true);
  // Active order quantity migrated with the product
  assert.equal(
    getOrdersForDepartment(state, 'cucina')['sup-ortofrutta'].some(
      (i) => i.productId === 'p-neg-latte' && i.quantity === 24
    ),
    true
  );

  // Reorder Cucina products on Ortofrutta putting moved Latte first
  const cucIds = getSupplierProducts(ortofrutta, 'cucina').map((p) => p.id);
  const reversedIds = [...cucIds].reverse();
  const reorderEvent = {
    type: 'admin:product_reorder' as const,
    department: 'cucina' as const,
    supplierId: 'sup-ortofrutta',
    orderedProductIds: reversedIds,
  };
  assert.equal(canRolePerformOrderEvent(state, 'intermedio', false, reorderEvent), true);
  state = applyOrderEvent(state, reorderEvent);
  const reorderedIds = getSupplierProducts(
    state.suppliers.find((s) => s.id === 'sup-ortofrutta')!,
    'cucina'
  ).map((p) => p.id);
  assert.deepEqual(reorderedIds, reversedIds);
});

test('OK quantity input works in Ordini, exports as OK without unit, and resets cleanly to numeric or zero', () => {
  assert.deepEqual(parseOrderQuantityInput('ok'), { quantity: 1, quantityText: 'ok' });
  assert.deepEqual(parseOrderQuantityInput('  OK '), { quantity: 1, quantityText: 'ok' });
  assert.deepEqual(parseOrderQuantityInput('2,5'), { quantity: 2.5 });
  assert.deepEqual(parseOrderQuantityInput(''), { quantity: 0 });
  assert.equal(formatOrderItemQuantity({ quantity: 1, quantityText: 'ok', unit: 'L' }), 'OK');
  assert.equal(formatOrderItemQuantity({ quantity: 6, unit: 'L' }), '6 L');

  let state = createDefaultRoomState('GENERALE');
  // Set OK on a product
  state = applyOrderEvent(state, {
    type: 'order:set_qty',
    department: 'negozio',
    supplierId: 'sup-latteria',
    productId: 'p-neg-panna',
    name: 'Panna spray caffetteria',
    unit: 'pz',
    quantity: 1,
    quantityText: 'ok',
    requestedBy: 'base',
    requestedByName: 'Sara',
    actorUid: 'uid-sara',
    updatedAt: '2026-11-23T09:00:00.000Z',
  });

  const latteria = state.suppliers.find((s) => s.id === 'sup-latteria')!;
  const items = getOrdersForDepartment(state, 'negozio')['sup-latteria'];
  const pannaItem = items.find((i) => i.productId === 'p-neg-panna')!;
  assert.equal(pannaItem.quantity, 1);
  assert.equal(pannaItem.quantityText, 'ok');
  assert.equal(getSupplierCompiledCount(getOrdersForDepartment(state, 'negozio'), 'sup-latteria'), 2);

  // Exports as "Panna spray caffetteria: OK" without appending "pz"
  const waSupplier = formatSupplierWhatsAppText(latteria, items, {
    onlyPending: true,
    date: new Date('2026-11-23T12:00:00Z'),
    department: 'negozio',
  });
  assert.match(waSupplier, /^Panna spray caffetteria: OK$/m);
  assert.doesNotMatch(waSupplier, /Panna spray caffetteria: OK pz/);

  const { activeForDay } = getSuppliersForDay(state, 'mon');
  const waDay = formatDayWhatsAppText(activeForDay, getOrdersForDepartment(state, 'negozio'), 'mon', {
    onlyPending: true,
    date: new Date('2026-11-23T12:00:00Z'),
    department: 'negozio',
  });
  assert.match(waDay, /^Panna spray caffetteria: OK$/m);

  // Overwriting with a numeric quantity clears quantityText
  state = applyOrderEvent(state, {
    type: 'order:set_qty',
    department: 'negozio',
    supplierId: 'sup-latteria',
    productId: 'p-neg-panna',
    name: 'Panna spray caffetteria',
    unit: 'pz',
    quantity: 3,
    requestedBy: 'base',
    updatedAt: '2026-11-23T09:05:00.000Z',
  });
  const numericPanna = getOrdersForDepartment(state, 'negozio')['sup-latteria'].find(
    (i) => i.productId === 'p-neg-panna'
  )!;
  assert.equal(numericPanna.quantity, 3);
  assert.equal(numericPanna.quantityText, undefined);

  // Clearing to 0 removes the item completely
  state = applyOrderEvent(state, {
    type: 'order:set_qty',
    department: 'negozio',
    supplierId: 'sup-latteria',
    productId: 'p-neg-panna',
    name: 'Panna spray caffetteria',
    unit: 'pz',
    quantity: 0,
    requestedBy: 'base',
    updatedAt: '2026-11-23T09:06:00.000Z',
  });
  assert.equal(
    getOrdersForDepartment(state, 'negozio')['sup-latteria'].some(
      (i) => i.productId === 'p-neg-panna'
    ),
    false
  );
});

test('strict department isolation restricts intermedio and base users exclusively to their assigned allowedLists across all workflows', () => {
  const state = createDefaultRoomState('GENERALE');
  const negozioIntermedio = {
    role: 'intermedio' as const,
    allowedLists: ['negozio' as const],
    canAccessOrders: true,
    customPrivileges: ['manage_products' as const, 'orders_edit' as const],
  };
  const labIntermedio = {
    role: 'intermedio' as const,
    allowedLists: ['laboratorio' as const],
    canAccessOrders: true,
    customPrivileges: ['manage_products' as const, 'orders_edit' as const],
  };

  // Catalog add/move: intermedio with manage_products manages catalog across all 3 departments like Admin
  const addNegProduct = {
    type: 'admin:product_add' as const,
    department: 'negozio' as const,
    supplierId: 'sup-latteria',
    product: buildCatalogProduct('Zucchero di canna', 'conf'),
  };
  const addLabProduct = {
    type: 'admin:product_add' as const,
    department: 'laboratorio' as const,
    supplierId: 'sup-latteria',
    product: buildCatalogProduct('Lievito madre', 'kg'),
  };
  assert.equal(canRolePerformOrderEvent(state, 'intermedio', false, addNegProduct, negozioIntermedio), true);
  assert.equal(canRolePerformOrderEvent(state, 'intermedio', false, addLabProduct, negozioIntermedio), true);

  const crossMove = {
    type: 'admin:product_move' as const,
    fromDepartment: 'negozio' as const,
    fromSupplierId: 'sup-latteria',
    toDepartment: 'cucina' as const,
    toSupplierId: 'sup-ortofrutta',
    productId: 'p-neg-latte',
  };
  assert.equal(canRolePerformOrderEvent(state, 'intermedio', false, crossMove, negozioIntermedio), true);

  // Operational order editing remains strictly isolated to member allowedLists
  assert.equal(
    canRolePerformOrderEvent(
      state,
      'intermedio',
      false,
      {
        type: 'order:set_qty',
        department: 'laboratorio',
        supplierId: 'sup-latteria',
        productId: 'p-lab-burro',
        name: 'Burro',
        unit: 'kg',
        quantity: 2,
        requestedBy: 'intermedio',
        updatedAt: '2026-11-24T10:00:00Z',
      },
      negozioIntermedio
    ),
    false
  );

  // Laboratorio production: allowed only if member has 'laboratorio'
  const labProdItem = buildLabProductionItem({
    productName: 'Sugo fresco',
    quantity: 4,
    unit: 'kg',
    portions: 8,
    createdByUid: 'uid-lab',
    createdByName: 'Chef Lab',
  });
  const labAddEvent = { type: 'lab:production_add' as const, item: labProdItem };
  assert.equal(canRolePerformOrderEvent(state, 'intermedio', false, labAddEvent, labIntermedio), true);
  assert.equal(canRolePerformOrderEvent(state, 'intermedio', false, labAddEvent, negozioIntermedio), false);

  // Gastronomia pick: allowed only into user's assigned department ('negozio' or 'cucina')
  const pickToNeg = {
    type: 'gastronomia:pick' as const,
    log: buildGastronomiaPickLog({
      productionItem: labProdItem,
      quantityPicked: 2,
      portionsPicked: 4,
      targetDepartment: 'negozio',
      pickedByUid: 'uid-1',
      pickedByName: 'Giulia',
      pickedByRole: 'intermedio',
    }),
  };
  const pickToCuc = {
    type: 'gastronomia:pick' as const,
    log: buildGastronomiaPickLog({
      productionItem: labProdItem,
      quantityPicked: 2,
      portionsPicked: 4,
      targetDepartment: 'cucina',
      pickedByUid: 'uid-1',
      pickedByName: 'Giulia',
      pickedByRole: 'intermedio',
    }),
  };
  assert.equal(canRolePerformOrderEvent(state, 'intermedio', false, pickToNeg, negozioIntermedio), true);
  assert.equal(canRolePerformOrderEvent(state, 'intermedio', false, pickToCuc, negozioIntermedio), false);
  assert.equal(canRolePerformOrderEvent(state, 'intermedio', false, pickToNeg, labIntermedio), false);
});

test('exhausted Lab products are hidden from Gastronomia, pieces-only picks populate Magazzino/Dispensa, and drops count in Venduto', () => {
  const baseNow = 1_800_000_000_000;
  let state = createDefaultRoomState('GENERALE');
  const prod = buildLabProductionItem({
    productName: 'Lasagna classica',
    quantity: 12,
    unit: 'kg',
    portions: 10,
    dateKey: '2026-11-23',
    createdByUid: 'uid-lab',
    createdByName: 'Chef Lab',
    nowMs: baseNow,
  });

  state = applyOrderEvent(state, { type: 'lab:production_add', item: prod });
  assert.equal(isLabProductionAvailable(state.labProduction[0]), true);

  // Negozio picks 6 pieces ONLY (quantityPicked = 0)
  state = applyOrderEvent(state, {
    type: 'gastronomia:pick',
    log: buildGastronomiaPickLog({
      productionItem: prod,
      quantityPicked: 0,
      portionsPicked: 6,
      targetDepartment: 'negozio',
      pickedByUid: 'uid-neg',
      pickedByName: 'Chiara',
      pickedByRole: 'base',
      nowMs: baseNow + 10_000,
    }),
  });
  assert.equal(state.labProduction[0].portions, 4);
  assert.equal(isLabProductionAvailable(state.labProduction[0]), true);
  assert.equal(state.departmentStock.negozio.length, 1);
  assert.equal(state.departmentStock.negozio[0].totalPicked, 6);
  assert.equal(state.departmentStock.negozio[0].available, 6);
  assert.equal(state.departmentStock.negozio[0].sold, 0);

  // Cucina picks the remaining 4 pieces -> Lab item now exhausted & hidden from Gastronomia
  state = applyOrderEvent(state, {
    type: 'gastronomia:pick',
    log: buildGastronomiaPickLog({
      productionItem: state.labProduction[0],
      quantityPicked: 0,
      portionsPicked: 4,
      targetDepartment: 'cucina',
      pickedByUid: 'uid-cuc',
      pickedByName: 'Luca',
      pickedByRole: 'base',
      nowMs: baseNow + 20_000,
    }),
  });
  assert.equal(state.labProduction[0].portions, 0);
  // Crucially: even though initial weight was 12 kg, portions hit 0 so Gastronomia hides & excludes it from count!
  assert.equal(isLabProductionAvailable(state.labProduction[0]), false);
  // While 30-day Lab production history keeps it intact
  assert.equal(state.labProduction.length, 1);
  assert.equal(state.departmentStock.cucina[0].available, 4);

  // Lowering Negozio Magazzino availability from 6 -> 2 counts 4 pieces in Venduto + logs entry
  const negStockId = state.departmentStock.negozio[0].id;
  state = applyOrderEvent(state, {
    type: 'dept_stock:set_available',
    department: 'negozio',
    stockItemId: negStockId,
    nextAvailable: 2,
    actorName: 'Chiara',
    nowMs: baseNow + 30_000,
    updatedAt: new Date(baseNow + 30_000).toISOString(),
  });
  assert.equal(state.departmentStock.negozio[0].available, 2);
  assert.equal(state.departmentStock.negozio[0].sold, 4);
  assert.equal(state.soldLogs.length, 1);
  assert.equal(state.soldLogs[0].quantitySold, 4);
  assert.equal(state.soldLogs[0].department, 'negozio');
  assert.equal(state.soldLogs[0].remainingAvailable, 2);

  // Increasing availability (e.g. +1 recount) updates available without inflating Venduto
  state = applyOrderEvent(state, {
    type: 'dept_stock:set_available',
    department: 'negozio',
    stockItemId: negStockId,
    nextAvailable: 3,
    actorName: 'Chiara',
    nowMs: baseNow + 40_000,
    updatedAt: new Date(baseNow + 40_000).toISOString(),
  });
  assert.equal(state.departmentStock.negozio[0].available, 3);
  assert.equal(state.departmentStock.negozio[0].sold, 4);
  assert.equal(state.soldLogs.length, 1);

  // Strict department isolation on dept_stock:set_available
  const negozioMember = {
    role: 'base' as const,
    allowedLists: ['negozio' as const],
    canAccessOrders: true,
  };
  assert.equal(
    canRolePerformOrderEvent(
      state,
      'base',
      false,
      {
        type: 'dept_stock:set_available',
        department: 'negozio',
        stockItemId: negStockId,
        nextAvailable: 1,
        updatedAt: '2026-11-23T12:00:00Z',
      },
      negozioMember
    ),
    true
  );
  assert.equal(
    canRolePerformOrderEvent(
      state,
      'base',
      false,
      {
        type: 'dept_stock:set_available',
        department: 'cucina',
        stockItemId: state.departmentStock.cucina[0].id,
        nextAvailable: 2,
        updatedAt: '2026-11-23T12:00:00Z',
      },
      negozioMember
    ),
    false
  );
});

test('gastronomia:pick and dept_stock:set_available never mutate the untouched departmentStock array', () => {
  const now = Date.now();
  const expiredCucinaEntry = {
    id: 'stock-cucina-old',
    department: 'cucina' as const,
    productionItemId: 'lab-old',
    productName: 'Vecchio sugo',
    unit: 'pz',
    totalPicked: 2,
    available: 1,
    sold: 1,
    updatedAtMs: now - THIRTY_DAYS_MS - 10_000,
    expiresAtMs: now - 5_000,
    updatedAt: new Date(now - THIRTY_DAYS_MS - 10_000).toISOString(),
  };

  let state = createDefaultRoomState('GENERALE');
  const prod = buildLabProductionItem({
    productName: 'Tiramisù',
    quantity: 4,
    unit: 'kg',
    portions: 8,
    createdByUid: 'uid-lab',
    createdByName: 'Chef Lab',
    nowMs: now,
  });
  state = applyOrderEvent(state, { type: 'lab:production_add', item: prod });
  state = {
    ...state,
    departmentStock: {
      negozio: [],
      cucina: [expiredCucinaEntry],
    },
  };

  state = applyOrderEvent(state, {
    type: 'gastronomia:pick',
    log: buildGastronomiaPickLog({
      productionItem: prod,
      quantityPicked: 0,
      portionsPicked: 3,
      targetDepartment: 'negozio',
      pickedByUid: 'uid-neg',
      pickedByName: 'Sara',
      pickedByRole: 'base',
      nowMs: now + 1000,
    }),
  });
  assert.equal(state.departmentStock.negozio.length, 1);
  assert.equal(state.departmentStock.cucina.length, 1);
  assert.equal(state.departmentStock.cucina[0].id, 'stock-cucina-old');

  state = applyOrderEvent(state, {
    type: 'dept_stock:set_available',
    department: 'negozio',
    stockItemId: state.departmentStock.negozio[0].id,
    nextAvailable: 1,
    actorName: 'Sara',
    nowMs: now + 2000,
    updatedAt: new Date(now + 2000).toISOString(),
  });
  assert.equal(state.departmentStock.negozio[0].sold, 2);
  assert.equal(state.departmentStock.cucina.length, 1);
  assert.equal(state.departmentStock.cucina[0].id, 'stock-cucina-old');
});

test('admin:catalog_commit applies batched supplier, calendar, product, and reorder mutations atomically and enforces per-privilege isolation', () => {
  const initial = createDefaultRoomState('GENERALE');
  const newSup = buildSupplier('Caseificio Nord', ['mon', 'thu']);
  const prodA = buildCatalogProduct('Burrata 125g', 'pz');
  const prodB = buildCatalogProduct('Stracciatella', 'kg');

  const mixedBatch = {
    type: 'admin:catalog_commit' as const,
    events: [
      { type: 'admin:supplier_create' as const, supplier: newSup },
      {
        type: 'admin:supplier_update' as const,
        supplierId: newSup.id,
        name: 'Caseificio Nord Bio',
        days: ['mon', 'thu', 'sat'] as ('mon' | 'thu' | 'sat')[],
      },
      {
        type: 'admin:product_add' as const,
        department: 'cucina' as const,
        supplierId: newSup.id,
        product: prodA,
      },
      {
        type: 'admin:product_add' as const,
        department: 'cucina' as const,
        supplierId: newSup.id,
        product: prodB,
      },
      {
        type: 'admin:product_reorder' as const,
        department: 'cucina' as const,
        supplierId: newSup.id,
        orderedProductIds: [prodB.id, prodA.id],
      },
    ],
  };

  // Intermedio with manage_products only (cucina) MUST be rejected on mixed batch including supplier events
  const cucinaProductsOnlyMember = {
    role: 'intermedio' as const,
    allowedLists: ['cucina' as const],
    canAccessOrders: true,
    customPrivileges: ['manage_products' as const],
  };
  assert.equal(
    canRolePerformOrderEvent(initial, 'intermedio', false, mixedBatch, cucinaProductsOnlyMember),
    false
  );

  // Intermedio with manage_products + manage_suppliers_calendar (cucina) or Admin succeeds
  const fullCatalogIntermedio = {
    role: 'intermedio' as const,
    allowedLists: ['cucina' as const],
    canAccessOrders: true,
    customPrivileges: ['manage_products' as const, 'manage_suppliers_calendar' as const],
  };
  assert.equal(
    canRolePerformOrderEvent(initial, 'intermedio', false, mixedBatch, fullCatalogIntermedio),
    true
  );
  assert.equal(canRolePerformOrderEvent(initial, 'admin', true, mixedBatch), true);

  // Product-only batch for cucina succeeds even without manage_suppliers_calendar
  const cucinaProductsBatch = {
    type: 'admin:catalog_commit' as const,
    events: [
      {
        type: 'admin:product_add' as const,
        department: 'cucina' as const,
        supplierId: 'sup-latteria',
        product: prodA,
      },
      {
        type: 'admin:product_add' as const,
        department: 'cucina' as const,
        supplierId: 'sup-latteria',
        product: prodB,
      },
    ],
  };
  assert.equal(
    canRolePerformOrderEvent(initial, 'intermedio', false, cucinaProductsBatch, cucinaProductsOnlyMember),
    true
  );

  const committed = applyOrderEvent(initial, mixedBatch);
  const createdSup = committed.suppliers.find((s) => s.id === newSup.id)!;
  assert.equal(createdSup.name, 'Caseificio Nord Bio');
  assert.deepEqual(createdSup.days, ['mon', 'thu', 'sat']);
  assert.deepEqual(
    getSupplierProducts(createdSup, 'cucina').map((p) => p.id),
    [prodB.id, prodA.id]
  );

  // Empty commit is a strict no-op
  const emptyCommit = { type: 'admin:catalog_commit' as const, events: [] };
  assert.equal(canRolePerformOrderEvent(initial, 'intermedio', false, emptyCommit, fullCatalogIntermedio), false);
  assert.equal(applyOrderEvent(initial, emptyCommit), initial);
});

test('applyOrderEvent returns exact same state reference on redundant no-op mutations', () => {
  const nowMs = 1_800_000_000_000;
  let state = createDefaultRoomState('GENERALE');

  // 1. Setting 0 on an uncompiled product is a no-op
  const afterZeroMissing = applyOrderEvent(state, {
    type: 'order:set_qty',
    department: 'negozio',
    supplierId: 'sup-ortofrutta',
    productId: 'p-neg-limoni',
    name: 'Limoni spremuta',
    unit: 'kg',
    quantity: 0,
    requestedBy: 'base',
    updatedAt: '2026-11-24T09:00:00Z',
  });
  assert.equal(afterZeroMissing, state);

  // 2. Setting identical quantity + metadata + matching lock is a no-op
  state = applyOrderEvent(state, {
    type: 'order:set_qty',
    department: 'negozio',
    supplierId: 'sup-ortofrutta',
    productId: 'p-neg-limoni',
    name: 'Limoni spremuta',
    unit: 'kg',
    quantity: 5,
    requestedBy: 'base',
    requestedByName: 'Marco',
    actorUid: 'uid-marco',
    updatedAt: '2026-11-24T09:00:00Z',
  });
  const afterSameQty = applyOrderEvent(state, {
    type: 'order:set_qty',
    department: 'negozio',
    supplierId: 'sup-ortofrutta',
    productId: 'p-neg-limoni',
    name: 'Limoni spremuta',
    unit: 'kg',
    quantity: 5,
    requestedBy: 'base',
    requestedByName: 'Marco',
    actorUid: 'uid-marco',
    updatedAt: '2026-11-24T09:01:00Z',
  });
  assert.equal(afterSameQty, state);

  // 3. Clearing an empty supplier is a no-op
  const afterEmptyClear = applyOrderEvent(state, {
    type: 'order:clear_supplier',
    department: 'negozio',
    supplierId: 'sup-bevande',
    onlyOrdered: false,
    updatedAt: '2026-11-24T09:02:00Z',
  });
  assert.equal(afterEmptyClear, state);

  // 4. Closing reset on empty counts & redundant closing count/check are no-ops
  assert.equal(
    applyOrderEvent(state, { type: 'admin:closing_reset', updatedAt: '2026-11-24T09:03:00Z' }),
    state
  );
  assert.equal(
    applyOrderEvent(state, {
      type: 'closing:set_count',
      itemId: CLOSING_BAGUETTE_ID,
      quantity: 0,
      updatedBy: 'base',
      updatedAt: '2026-11-24T09:03:00Z',
    }),
    state
  );
  state = applyOrderEvent(state, {
    type: 'closing:set_count',
    itemId: CLOSING_BAGUETTE_ID,
    quantity: 7,
    updatedBy: 'base',
    updatedAt: '2026-11-24T09:04:00Z',
  });
  assert.equal(
    applyOrderEvent(state, {
      type: 'closing:set_count',
      itemId: CLOSING_BAGUETTE_ID,
      quantity: 7,
      updatedBy: 'base',
      updatedAt: '2026-11-24T09:05:00Z',
    }),
    state
  );
  assert.equal(
    applyOrderEvent(state, {
      type: 'closing:toggle_checked',
      itemId: CLOSING_BAGUETTE_ID,
      checked: false,
      updatedBy: 'base',
      updatedAt: '2026-11-24T09:05:00Z',
    }),
    state
  );

  // 5. Messages mark_read / mark_all_read when already read return exact same state
  const msg = buildOrderOverrideMessage({
    senderUid: 'uid-elena',
    senderName: 'Elena',
    senderRole: 'base',
    lock: {
      editorUid: 'uid-marco',
      editorName: 'Marco',
      editorRole: 'base',
      updatedAtMs: nowMs,
      updatedAt: new Date(nowMs).toISOString(),
    },
    department: 'negozio',
    supplierId: 'sup-ortofrutta',
    supplierName: 'Ortofrutta Fresca',
    actionSummary: 'Modifica test',
    nowMs,
  });
  state = applyOrderEvent(state, { type: 'messages:log_override', message: msg, nowMs });
  state = applyOrderEvent(state, { type: 'messages:mark_read', messageId: msg.id });
  assert.equal(
    applyOrderEvent(state, { type: 'messages:mark_read', messageId: msg.id }),
    state
  );
  assert.equal(applyOrderEvent(state, { type: 'messages:mark_all_read' }), state);
});

test('admin:gastronomia_reset clears Gastronomia test products & histories atomically, enforces Admin-only auth, and short-circuits no-ops', () => {
  const nowMs = 1_800_000_000_000;
  let state = createDefaultRoomState('GENERALE');
  const prod = buildLabProductionItem({
    productName: 'Pappa al pomodoro',
    quantity: 5,
    unit: 'kg',
    portions: 10,
    dateKey: '2026-11-24',
    createdByUid: 'uid-lab',
    createdByName: 'Chef Lab',
    nowMs,
  });

  state = applyOrderEvent(state, { type: 'lab:production_add', item: prod });
  state = applyOrderEvent(state, {
    type: 'gastronomia:pick',
    log: buildGastronomiaPickLog({
      productionItem: prod,
      quantityPicked: 0,
      portionsPicked: 4,
      targetDepartment: 'negozio',
      pickedByUid: 'uid-neg',
      pickedByName: 'Chiara',
      pickedByRole: 'base',
      nowMs: nowMs + 5_000,
    }),
  });
  state = applyOrderEvent(state, {
    type: 'dept_stock:set_available',
    department: 'negozio',
    stockItemId: state.departmentStock.negozio[0].id,
    nextAvailable: 1,
    actorName: 'Chiara',
    nowMs: nowMs + 10_000,
    updatedAt: new Date(nowMs + 10_000).toISOString(),
  });

  assert.equal(isAdminEvent({ type: 'admin:gastronomia_reset', scope: 'all' }), true);

  // Role isolation: base & intermedio are strictly rejected
  const intermedioAllPrivs = {
    role: 'intermedio' as const,
    allowedLists: ['negozio' as const, 'laboratorio' as const, 'cucina' as const],
    canAccessOrders: true,
    customPrivileges: ['manage_products' as const, 'manage_members' as const],
  };
  assert.equal(
    canRolePerformOrderEvent(state, 'base', false, { type: 'admin:gastronomia_reset', scope: 'all' }),
    false
  );
  assert.equal(
    canRolePerformOrderEvent(
      state,
      'intermedio',
      false,
      { type: 'admin:gastronomia_reset', scope: 'all' },
      intermedioAllPrivs
    ),
    false
  );
  assert.equal(
    canRolePerformOrderEvent(state, 'admin', true, { type: 'admin:gastronomia_reset', scope: 'all' }),
    true
  );

  // Scope 'venduto': clears sold counters & soldLogs while keeping active lab & stock availability
  const afterVendutoReset = applyOrderEvent(state, {
    type: 'admin:gastronomia_reset',
    scope: 'venduto',
  });
  assert.equal(afterVendutoReset.soldLogs.length, 0);
  assert.equal(afterVendutoReset.departmentStock.negozio[0].sold, 0);
  assert.equal(afterVendutoReset.departmentStock.negozio[0].available, 1);
  assert.equal(afterVendutoReset.labProduction.length, 1);
  assert.equal(afterVendutoReset.gastronomiaPickLogs.length, 1);
  // Repeating scope 'venduto' is a strict no-op
  assert.equal(
    applyOrderEvent(afterVendutoReset, { type: 'admin:gastronomia_reset', scope: 'venduto' }),
    afterVendutoReset
  );

  // Scope 'all': wipes labProduction, gastronomiaPickLogs, departmentStock, and soldLogs while keeping catalog & orders intact
  const prevSuppliersCount = state.suppliers.length;
  const afterAllReset = applyOrderEvent(state, {
    type: 'admin:gastronomia_reset',
    scope: 'all',
  });
  assert.deepEqual(afterAllReset.labProduction, []);
  assert.deepEqual(afterAllReset.gastronomiaPickLogs, []);
  assert.deepEqual(afterAllReset.departmentStock, { negozio: [], cucina: [] });
  assert.deepEqual(afterAllReset.soldLogs, []);
  assert.equal(afterAllReset.suppliers.length, prevSuppliersCount);
  assert.ok(Object.keys(afterAllReset.ordersByDepartment.negozio).length > 0);
  // Repeating scope 'all' on clean state is a strict no-op
  assert.equal(
    applyOrderEvent(afterAllReset, { type: 'admin:gastronomia_reset', scope: 'all' }),
    afterAllReset
  );
});

test('unified admin:catalog_commit handles closing items, permissions, privileges and splits Intermedio rule domains cleanly', () => {
  const initial = createDefaultRoomState('GENERALE');
  const req = buildAccessRequest('base', 'Marco', 'orders', 'negozio', 'uid-marco');
  let state = applyOrderEvent(initial, { type: 'access:request', request: req });
  state = applyOrderEvent(state, {
    type: 'closing:set_count',
    itemId: 'cl-latte',
    quantity: 4,
    updatedBy: 'base',
    updatedAt: '2026-11-24T21:00:00Z',
  });

  const closingA = buildClosingItem('Ghiaccio bar', 'kg');
  const prod = buildCatalogProduct('Cornetti vuoti', 'pz');

  const unifiedBatch = {
    type: 'admin:catalog_commit' as const,
    events: [
      {
        type: 'admin:product_add' as const,
        department: 'negozio' as const,
        supplierId: 'sup-latteria',
        product: prod,
      },
      { type: 'admin:closing_item_add' as const, item: closingA },
      { type: 'admin:closing_reset' as const, updatedAt: '2026-11-24T21:10:00Z' },
      { type: 'admin:access_resolve' as const, requestId: req.id, decision: 'approved' as const },
      {
        type: 'admin:permission_toggle' as const,
        targetRole: 'base' as const,
        section: 'orders' as const,
        enabled: false,
      },
      {
        type: 'admin:intermediate_privileges_set' as const,
        privileges: [...ALL_SPECIAL_PRIVILEGES],
      },
    ],
  };

  assert.equal(canRolePerformOrderEvent(state, 'admin', true, unifiedBatch), true);

  // Intermedio without manage_closing_catalog or intermediate_privileges_set fails unified batch
  const intermedioClosingOnly = {
    role: 'intermedio' as const,
    allowedLists: ['negozio' as const],
    canAccessOrders: true,
    customPrivileges: ['manage_closing_catalog' as const],
  };
  assert.equal(
    canRolePerformOrderEvent(state, 'intermedio', false, unifiedBatch, intermedioClosingOnly),
    false
  );

  // Closing-only batch for manage_closing_catalog Intermedio succeeds
  const closingOnlyBatch = {
    type: 'admin:catalog_commit' as const,
    events: [
      { type: 'admin:closing_item_add' as const, item: closingA },
      { type: 'admin:closing_reset' as const, updatedAt: '2026-11-24T21:10:00Z' },
    ],
  };
  assert.equal(
    canRolePerformOrderEvent(state, 'intermedio', false, closingOnlyBatch, intermedioClosingOnly),
    true
  );

  // Admin applies all 6 mixed changes atomically
  const committed = applyOrderEvent(state, unifiedBatch);
  assert.ok(committed.closingCatalog.some((c) => c.id === closingA.id));
  assert.deepEqual(committed.closingCounts, {});
  assert.equal(committed.accessRequests.find((r) => r.id === req.id)?.status, 'approved');
  assert.equal(committed.permissionsByRole.base.includes('orders'), false);
  assert.equal(committed.intermediatePrivileges.length, ALL_SPECIAL_PRIVILEGES.length);
  assert.ok(
    getSupplierProducts(
      committed.suppliers.find((s) => s.id === 'sup-latteria'),
      'negozio'
    ).some((p) => p.id === prod.id)
  );

  // Domain splitter separates suppliers / products / closing / access cleanly
  const mixedProdSupBatch: CatalogDraftEvent[] = [
    ...unifiedBatch.events,
    {
      type: 'admin:supplier_create',
      supplier: {
        id: 'sup-split-test',
        name: 'Fornitore Split',
        days: ['mon'],
        productsByDepartment: { negozio: [], laboratorio: [], cucina: [] },
      },
    },
  ];
  const split = splitCatalogDraftByFirestoreDomain(mixedProdSupBatch);
  assert.equal(split.length, 4);
  assert.deepEqual(split[0].map((e) => e.type), ['admin:supplier_create']);
  assert.deepEqual(split[1].map((e) => e.type), ['admin:product_add']);
  assert.deepEqual(split[2].map((e) => e.type), ['admin:closing_item_add', 'admin:closing_reset']);
  assert.deepEqual(split[3].map((e) => e.type), [
    'admin:access_resolve',
    'admin:permission_toggle',
    'admin:intermediate_privileges_set',
  ]);

  // Redundant permission / privilege setters are strict reference no-ops
  const samePerms = applyOrderEvent(committed, {
    type: 'admin:permission_toggle',
    targetRole: 'base',
    section: 'orders',
    enabled: false,
  });
  assert.equal(samePerms, committed);

  const samePrivs = applyOrderEvent(committed, {
    type: 'admin:intermediate_privileges_set',
    privileges: [...ALL_SPECIAL_PRIVILEGES],
  });
  assert.equal(samePrivs, committed);
});

test('supplier creation and catalog product edits keep ordersByDepartment untouched when no active order item matches', () => {
  const initial = createDefaultRoomState('GENERALE');
  const newSup = {
    id: 'sup-nuovo-test',
    name: 'Fornitore Test',
    days: ['mon' as const],
    productsByDepartment: { negozio: [], laboratorio: [], cucina: [] },
  };
  const afterCreate = applyOrderEvent(initial, {
    type: 'admin:supplier_create',
    supplier: newSup,
  });
  assert.equal(afterCreate.ordersByDepartment, initial.ordersByDepartment);

  const prod = buildCatalogProduct('Farina 00', 'kg');
  const afterAdd = applyOrderEvent(afterCreate, {
    type: 'admin:product_add',
    department: 'cucina',
    supplierId: newSup.id,
    product: prod,
  });
  assert.equal(afterAdd.ordersByDepartment, afterCreate.ordersByDepartment);

  const afterRename = applyOrderEvent(afterAdd, {
    type: 'admin:product_update',
    department: 'cucina',
    supplierId: newSup.id,
    productId: prod.id,
    name: 'Farina 0',
    unit: 'kg',
  });
  assert.equal(afterRename.ordersByDepartment, afterAdd.ordersByDepartment);

  const afterMove = applyOrderEvent(afterRename, {
    type: 'admin:product_move',
    fromDepartment: 'cucina',
    fromSupplierId: newSup.id,
    toDepartment: 'laboratorio',
    toSupplierId: newSup.id,
    productId: prod.id,
  });
  assert.equal(afterMove.ordersByDepartment, afterRename.ordersByDepartment);
  assert.equal(afterMove.orderLocks, afterRename.orderLocks);

  const afterDelete = applyOrderEvent(afterMove, {
    type: 'admin:product_delete',
    department: 'laboratorio',
    supplierId: newSup.id,
    productId: prod.id,
  });
  assert.equal(afterDelete.ordersByDepartment, afterMove.ordersByDepartment);
});

test('per-tab managementLocks enforce symmetric mutual exclusion, multi-tab blocking, TTL expiry, and draft mapping', () => {
  const baseNow = 1_800_000_000_000;
  const state = createDefaultRoomState('GENERALE');
  assert.deepEqual(state.managementLocks, {});

  // Utente Intermedio acquires 'products' lock in tab cli-1
  const intermedioProductsLock = buildManagementTabLock({
    tab: 'products',
    holderUid: 'uid-simone',
    holderClientId: 'cli-1',
    holderName: 'Simone',
    holderRole: 'intermedio',
    nowMs: baseNow,
  });
  assert.equal(intermedioProductsLock.expiresAtMs, baseNow + MANAGEMENT_LOCK_TTL_MS);
  assert.equal(isManagementLockActive(intermedioProductsLock, baseNow + 1000), true);
  assert.equal(isOwnManagementLock(intermedioProductsLock, 'uid-simone', 'cli-1'), true);

  // Same user in a DIFFERENT browser tab (cli-2) is blocked from modifying 'products'
  assert.equal(isOwnManagementLock(intermedioProductsLock, 'uid-simone', 'cli-2'), false);

  const lockedState = {
    ...state,
    managementLocks: {
      products: intermedioProductsLock,
    },
  };

  // Same session owns lock -> null foreign lock
  assert.equal(getForeignManagementLock(lockedState, 'products', 'uid-simone', 'cli-1', baseNow + 1000), null);

  // Same UID in another tab sees foreign lock
  assert.equal(
    getForeignManagementLock(lockedState, 'products', 'uid-simone', 'cli-2', baseNow + 1000)?.holderClientId,
    'cli-1'
  );

  // Admin sees foreign lock on 'products' with Italian readable message, but can freely open 'suppliers' or 'permissions'
  const adminForeignProducts = getForeignManagementLock(
    lockedState,
    'products',
    'uid-admin',
    'cli-admin',
    baseNow + 1000
  );
  assert.ok(adminForeignProducts);
  assert.match(
    formatForeignManagementLockError(adminForeignProducts!),
    /Scheda Prodotti bloccata: Simone \(Utente Intermedio\)/
  );
  assert.equal(
    getForeignManagementLock(lockedState, 'suppliers', 'uid-admin', 'cli-admin', baseNow + 1000),
    null
  );
  assert.equal(
    getForeignManagementLock(lockedState, 'permissions', 'uid-admin', 'cli-admin', baseNow + 1000),
    null
  );

  // Heartbeat refresh preserves acquiredAtMs and extends expiresAtMs
  const refreshed = buildManagementTabLock({
    tab: 'products',
    holderUid: 'uid-simone',
    holderClientId: 'cli-1',
    holderName: 'Simone',
    holderRole: 'intermedio',
    nowMs: baseNow + 75_000,
    previousLock: intermedioProductsLock,
  });
  assert.equal(refreshed.acquiredAtMs, baseNow);
  assert.equal(refreshed.expiresAtMs, baseNow + 75_000 + MANAGEMENT_LOCK_TTL_MS);

  // Active lock entries are preserved verbatim by reference while expired/malformed entries are pruned
  const adminClosingLock = buildManagementTabLock({
    tab: 'closing',
    holderUid: 'uid-admin',
    holderClientId: 'cli-admin',
    holderName: 'Admin',
    holderRole: 'admin',
    nowMs: baseNow + 50_000,
  });
  const expiredSuppliersLock = buildManagementTabLock({
    tab: 'suppliers',
    holderUid: 'uid-admin',
    holderClientId: 'cli-admin',
    holderName: 'Admin',
    holderRole: 'admin',
    nowMs: baseNow - MANAGEMENT_LOCK_TTL_MS - 1000,
  });
  const prunedMixed = pruneExpiredManagementLocks(
    {
      closing: adminClosingLock,
      suppliers: expiredSuppliersLock,
    },
    baseNow + 60_000
  );
  assert.equal(prunedMixed.closing, adminClosingLock);
  assert.equal('suppliers' in prunedMixed, false);

  // Once TTL expires (nowMs >= expiresAtMs), lock becomes inactive & pruned
  assert.equal(
    getForeignManagementLock(lockedState, 'products', 'uid-admin', 'cli-admin', baseNow + MANAGEMENT_LOCK_TTL_MS),
    null
  );
  assert.deepEqual(
    pruneExpiredManagementLocks(lockedState.managementLocks, baseNow + MANAGEMENT_LOCK_TTL_MS),
    {}
  );

  // Event-to-tab mappings cover all 4 editable tabs and return null for operational non-management events
  const draftTabs = getManagementTabsForDraftEvents([
    {
      type: 'admin:product_add',
      department: 'negozio',
      supplierId: 'sup-latteria',
      product: buildCatalogProduct('Yoghurt', 'pz'),
    },
    {
      type: 'admin:supplier_update',
      supplierId: 'sup-latteria',
      name: 'Latteria',
      days: ['mon'],
    },
    { type: 'admin:closing_reset', updatedAt: '2026-11-25T10:00:00Z' },
    { type: 'admin:intermediate_privileges_set', privileges: ['orders_edit'] },
  ]);
  assert.deepEqual(draftTabs, ['products', 'suppliers', 'closing', 'permissions']);
  assert.equal(
    getManagementTabForDraftEvent({ type: 'admin:closing_item_delete', itemId: 'cl-1' }),
    'closing'
  );
  assert.equal(
    getManagementTabForOrderEvent({
      type: 'order:set_qty',
      department: 'negozio',
      supplierId: 'sup-latteria',
      productId: 'p-1',
      name: 'Latte',
      unit: 'L',
      quantity: 2,
      requestedBy: 'base',
      updatedAt: '2026-11-25T10:00:00Z',
    }),
    null
  );
  assert.equal(
    getManagementTabForOrderEvent({ type: 'admin:gastronomia_reset', scope: 'venduto' }),
    null
  );
});

test('managementLock clock-skew buffer preserves near-expired foreign locks and dept_stock increments keep soldLogs untouched', () => {
  const baseNow = 1_800_000_000_000;
  const adminLock = buildManagementTabLock({
    tab: 'suppliers',
    holderUid: 'uid-admin',
    holderClientId: 'cli-admin',
    holderName: 'Admin',
    holderRole: 'admin',
    nowMs: baseNow,
    ttlMs: 150_000,
  });

  // 5 seconds past client expiresAtMs -> inside 20s clock-skew grace -> preserve foreign lock for writes
  const slightPastMs = baseNow + 155_000;
  const preservedForWrite = pruneExpiredManagementLocks(
    { suppliers: adminLock },
    slightPastMs,
    MANAGEMENT_LOCK_CLOCK_SKEW_BUFFER_MS,
    'uid-simone',
    'cli-simone'
  );
  assert.equal(preservedForWrite.suppliers, adminLock);

  // Own lock expires without foreign grace so user can release cleanly
  const ownExpired = pruneExpiredManagementLocks(
    { suppliers: adminLock },
    slightPastMs,
    MANAGEMENT_LOCK_CLOCK_SKEW_BUFFER_MS,
    'uid-admin',
    'cli-admin'
  );
  assert.equal('suppliers' in ownExpired, false);

  // Well past grace (25s past expiry) -> safely cleaned up
  const cleanedAfterGrace = pruneExpiredManagementLocks(
    { suppliers: adminLock },
    baseNow + 175_000,
    MANAGEMENT_LOCK_CLOCK_SKEW_BUFFER_MS,
    'uid-simone',
    'cli-simone'
  );
  assert.equal('suppliers' in cleanedAfterGrace, false);

  // Increasing Negozio Magazzino availability (+1) must not prune/rewrite unrelated Cucina soldLogs
  const cucinaSoldLog = {
    id: 'sold-cuc-old',
    stockItemId: 'stk-cuc-1',
    productionItemId: 'lab-1',
    productName: 'Ragù',
    department: 'cucina' as const,
    quantitySold: 2,
    remainingAvailable: 3,
    soldByName: 'Chef',
    createdAtMs: baseNow - 40 * 24 * 60 * 60 * 1000,
    expiresAtMs: baseNow - 10 * 24 * 60 * 60 * 1000,
    createdAt: '2026-10-01T10:00:00Z',
  };
  const stockState = {
    ...createDefaultRoomState('GENERALE'),
    departmentStock: {
      negozio: [
        {
          id: 'stk-neg-1',
          department: 'negozio' as const,
          productionItemId: 'lab-2',
          productName: 'Lasagna',
          unit: 'pz' as const,
          totalPicked: 5,
          available: 2,
          sold: 3,
          updatedAtMs: baseNow,
          expiresAtMs: baseNow + 30 * 24 * 60 * 60 * 1000,
          updatedAt: '2026-11-26T10:00:00Z',
        },
      ],
      cucina: [],
    },
    soldLogs: [cucinaSoldLog],
  };

  const incremented = applyOrderEvent(stockState, {
    type: 'dept_stock:set_available',
    department: 'negozio',
    stockItemId: 'stk-neg-1',
    nextAvailable: 3,
    actorName: 'Negozio User',
    nowMs: baseNow + 1000,
    updatedAt: '2026-11-26T10:00:01Z',
  });
  assert.equal(incremented.departmentStock.negozio[0].available, 3);
  assert.equal(incremented.soldLogs, stockState.soldLogs);
});

test('Utente Intermedio bypasses foreign managementLocks and can always edit & save even with other active sessions', () => {
  const nowMs = Date.UTC(2026, 10, 26, 12, 0, 0);
  const adminProductsLock = buildManagementTabLock({
    tab: 'products',
    holderUid: 'uid-admin',
    holderClientId: 'cli-admin',
    holderName: 'Francesco',
    holderRole: 'admin',
    nowMs,
  });
  const ownOtherTabLock = buildManagementTabLock({
    tab: 'suppliers',
    holderUid: 'uid-intermedio',
    holderClientId: 'cli-other-tab',
    holderName: 'Simone',
    holderRole: 'intermedio',
    nowMs,
  });

  const roomWithActiveSessions = {
    ...createDefaultRoomState('GENERALE'),
    managementLocks: {
      products: adminProductsLock,
      suppliers: ownOtherTabLock,
    },
  };

  const detectedForeignProducts = getForeignManagementLock(
    roomWithActiveSessions,
    'products',
    'uid-intermedio',
    'cli-current-tab',
    nowMs + 1000
  );
  const detectedForeignSuppliers = getForeignManagementLock(
    roomWithActiveSessions,
    'suppliers',
    'uid-intermedio',
    'cli-current-tab',
    nowMs + 1000
  );
  assert.ok(detectedForeignProducts);
  assert.ok(detectedForeignSuppliers);

  // Utente Intermedio can always edit & save while Admin or another tab/session is active
  assert.equal(canBypassManagementLock('intermedio'), true);
  assert.equal(canBypassManagementLock('admin'), false);
  assert.equal(canBypassManagementLock('base'), false);

  assert.equal(isManagementTabBlockedForRole('intermedio', detectedForeignProducts), false);
  assert.equal(isManagementTabBlockedForRole('intermedio', detectedForeignSuppliers), false);
  assert.equal(isManagementTabBlockedForRole('admin', detectedForeignSuppliers), true);
  assert.equal(isManagementTabBlockedForRole('admin', null), false);

  // Catalog commit permissions remain allowed for Utente Intermedio when holding privilege
  const intermedioCommitOk = canRolePerformOrderEvent(
    roomWithActiveSessions,
    'intermedio',
    false,
    {
      type: 'admin:catalog_commit',
      events: [
        {
          type: 'admin:supplier_create',
          supplier: buildSupplier('Nuovo Fornitore', ['mon']),
        },
        {
          type: 'admin:product_add',
          supplierId: 'sup-new',
          department: 'negozio',
          product: buildCatalogProduct('Burro', 'kg'),
        },
      ],
    },
    { role: 'intermedio', allowedLists: ['negozio'], canAccessOrders: true }
  );
  assert.equal(intermedioCommitOk, true);
});

test('local export-only Ordini helpers isolate edits in memory without mutating RoomState', () => {
  const initialOrders = { negozio: {}, laboratorio: {}, cucina: {} };
  const noopZero = applyLocalOrderSetQty(initialOrders, {
    department: 'negozio',
    supplierId: 'sup-1',
    productId: 'prod-1',
    name: 'Farina 00',
    unit: 'kg',
    quantity: 0,
    requestedBy: 'base',
  });
  assert.equal(noopZero, initialOrders);

  const afterQty = applyLocalOrderSetQty(initialOrders, {
    department: 'negozio',
    supplierId: 'sup-1',
    productId: 'prod-1',
    name: 'Farina 00',
    unit: 'kg',
    quantity: 5,
    requestedBy: 'intermedio',
    requestedByName: 'Simone',
    updatedAt: '2026-11-27T10:00:00.000Z',
  });
  assert.equal(afterQty.negozio['sup-1']?.length, 1);
  assert.equal(afterQty.negozio['sup-1']?.[0].quantity, 5);
  assert.equal(afterQty.negozio['sup-1']?.[0].ordered, false);

  const afterOk = applyLocalOrderSetQty(afterQty, {
    department: 'negozio',
    supplierId: 'sup-1',
    productId: 'prod-2',
    name: 'Lievito',
    unit: 'pz',
    quantity: 1,
    quantityText: 'ok',
    requestedBy: 'intermedio',
    requestedByName: 'Simone',
  });
  assert.equal(afterOk.negozio['sup-1']?.[1].quantityText, 'ok');
  assert.equal(afterOk.negozio['sup-1']?.[1].quantity, 1);

  const afterToggle = applyLocalOrderToggleOrdered(afterOk, {
    department: 'negozio',
    supplierId: 'sup-1',
    productId: 'prod-1',
    ordered: true,
  });
  assert.equal(afterToggle.negozio['sup-1']?.[0].ordered, true);
  assert.equal(afterToggle.negozio['sup-1']?.[1].ordered, false);

  const afterClearOrdered = applyLocalOrderClearSupplier(afterToggle, {
    department: 'negozio',
    supplierId: 'sup-1',
    onlyOrdered: true,
  });
  assert.equal(afterClearOrdered.negozio['sup-1']?.length, 1);
  assert.equal(afterClearOrdered.negozio['sup-1']?.[0].productId, 'prod-2');

  const afterClearAll = applyLocalOrderClearSupplier(afterClearOrdered, {
    department: 'negozio',
    supplierId: 'sup-1',
    onlyOrdered: false,
  });
  assert.equal(afterClearAll.negozio['sup-1']?.length, 0);
});

test('local extra supplier day overrides add/remove suppliers only in local session', () => {
  const baseRoom = createDefaultRoomState('GENERALE');
  const firstSupplier = baseRoom.suppliers[0];
  const offDay = (['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const).find(
    (d) => !firstSupplier.days.includes(d)
  );
  assert.ok(offDay);

  const withSavedExtra = {
    ...baseRoom,
    extraSuppliersByDay: {
      ...baseRoom.extraSuppliersByDay,
      [offDay]: [firstSupplier.id],
    },
  };

  let overrides = applyLocalRemoveExtraSupplier({}, offDay, firstSupplier.id);
  const afterRemove = getLocalSuppliersForDay(withSavedExtra, offDay, overrides);
  assert.equal(afterRemove.extras.some((s) => s.id === firstSupplier.id), false);
  assert.equal(afterRemove.availableToAdd.some((s) => s.id === firstSupplier.id), true);

  overrides = applyLocalAddExtraSupplier(overrides, offDay, firstSupplier.id);
  const afterAdd = getLocalSuppliersForDay(baseRoom, offDay, overrides);
  assert.equal(afterAdd.extras.some((s) => s.id === firstSupplier.id), true);
  assert.equal(baseRoom.extraSuppliersByDay[offDay].length, 0);
});

test('quantitative saving limits are removed across suppliers, closing, pane, lab, stock, soldLogs while no-op anti-loop guards stay intact', () => {
  const nowMs = 1_800_000_000_000;
  let state = createDefaultRoomState('GENERALE');

  // >80 suppliers
  const initialSupCount = state.suppliers.length;
  for (let i = 0; i < 95; i += 1) {
    state = applyOrderEvent(state, {
      type: 'admin:supplier_create',
      supplier: {
        id: `extra-sup-${i}`,
        name: `Fornitore ${i}`,
        days: ['mon'],
        productsByDepartment: { negozio: [], laboratorio: [], cucina: [] },
      },
    });
  }
  assert.equal(state.suppliers.length, initialSupCount + 95);

  // >100 closing items & >100 closing counts
  const initialClosingCount = state.closingCatalog.length;
  for (let i = 0; i < 115; i += 1) {
    state = applyOrderEvent(state, {
      type: 'admin:closing_item_add',
      item: { id: `extra-cl-${i}`, name: `Chiusura ${i}`, unit: 'pz' },
    });
    state = applyOrderEvent(state, {
      type: 'closing:set_count',
      itemId: `extra-cl-${i}`,
      quantity: 2,
      updatedBy: 'admin',
      updatedAt: new Date(nowMs).toISOString(),
    });
  }
  assert.equal(state.closingCatalog.length, initialClosingCount + 115);
  assert.equal(Object.keys(state.closingCounts).length, 115);

  // No-op anti-loop guard on duplicate closing count returns exact reference
  const sameClosing = applyOrderEvent(state, {
    type: 'closing:set_count',
    itemId: 'extra-cl-0',
    quantity: 2,
    updatedBy: 'admin',
    updatedAt: new Date(nowMs).toISOString(),
  });
  assert.equal(sameClosing, state);

  // >40 altro pane items
  for (let i = 0; i < 55; i += 1) {
    state = applyOrderEvent(state, {
      type: 'pane:altro_item_add',
      item: {
        id: `pane-${i}`,
        name: `Pane ${i}`,
        quantity: 1,
        unit: 'pz',
        updatedAt: new Date(nowMs).toISOString(),
      },
      updatedAt: new Date(nowMs).toISOString(),
    });
  }
  assert.equal(state.paneState.altroPaneItems.length, 55);

  // >200 labProduction, >250 gastronomiaPickLogs, >150 departmentStock, >300 soldLogs
  const longExpiry = Date.now() + 20 * 24 * 60 * 60 * 1000;
  const createdIso = new Date().toISOString();
  const dateKey = createdIso.slice(0, 10);
  for (let i = 0; i < 310; i += 1) {
    state = applyOrderEvent(state, {
      type: 'lab:production_add',
      item: {
        id: `lab-x-${i}`,
        dateKey,
        productName: `Piatto ${i}`,
        quantity: 10,
        initialQuantity: 10,
        portions: 10,
        initialPortions: 10,
        unit: 'pz',
        createdAt: createdIso,
        createdAtMs: Date.now(),
        expiresAtMs: longExpiry,
        createdByUid: 'uid-lab',
        createdByName: 'Lab',
      },
    });
    state = applyOrderEvent(state, {
      type: 'gastronomia:pick',
      log: {
        id: `pick-x-${i}`,
        productionItemId: `lab-x-${i}`,
        productName: `Piatto ${i}`,
        targetDepartment: 'negozio',
        quantityPicked: 5,
        portionsPicked: 5,
        unit: 'pz',
        pickedByUid: 'uid-neg',
        pickedByName: 'Negozio',
        pickedByRole: 'base',
        createdAt: createdIso,
        createdAtMs: Date.now(),
        expiresAtMs: longExpiry,
      },
    });
    state = applyOrderEvent(state, {
      type: 'dept_stock:set_available',
      department: 'negozio',
      stockItemId: `stk-negozio-lab-x-${i}`,
      nextAvailable: 3,
      actorName: 'Negozio',
      updatedAt: createdIso,
    });
  }
  assert.equal(state.labProduction.length, 310);
  assert.equal(state.gastronomiaPickLogs.length, 310);
  assert.equal(state.departmentStock.negozio.length, 310);
  assert.equal(state.soldLogs.length, 310);

  // No-op anti-loop guard on identical stock value returns exact reference
  const sameStock = applyOrderEvent(state, {
    type: 'dept_stock:set_available',
    department: 'negozio',
    stockItemId: 'stk-negozio-lab-x-0',
    nextAvailable: 3,
    actorName: 'Negozio',
    updatedAt: createdIso,
  });
  assert.equal(sameStock, state);
});




