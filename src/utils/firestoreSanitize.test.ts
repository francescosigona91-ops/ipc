import test from 'node:test';
import assert from 'node:assert/strict';
import {
  hasValidRoomShapeForFirestore,
  sanitizeFirestorePayload,
} from './firestoreSanitize';

test('sanitizeFirestorePayload strips nested undefined properties while preserving sentinels', () => {
  class FakeFieldValueSentinel {
    readonly _methodName = 'serverTimestamp';
  }
  const ts = new FakeFieldValueSentinel();

  const dirty = {
    roomCode: 'GENERALE',
    optionalUndefined: undefined,
    updatedAt: ts,
    ordersByDepartment: {
      negozio: {
        'sup-latteria': [
          {
            id: 'ord-1',
            productId: 'p-1',
            name: 'Latte',
            quantity: 2,
            unit: 'L',
            ordered: false,
            requestedBy: 'admin',
            requestedByName: undefined,
          },
          undefined,
        ],
      },
    },
  };

  const cleaned = sanitizeFirestorePayload(dirty);
  assert.equal('optionalUndefined' in cleaned, false);
  assert.equal(cleaned.updatedAt, ts);
  const supItems = cleaned.ordersByDepartment.negozio['sup-latteria'].filter(
    (entry): entry is NonNullable<typeof entry> => entry !== undefined
  );
  assert.equal(supItems.length, 1);
  assert.equal('requestedByName' in supItems[0], false);
});

test('hasValidRoomShapeForFirestore detects extra legacy keys and missing fields', () => {
  const validRoom = {
    roomCode: 'GENERALE',
    adminEmail: 'francescosigona91@gmail.com',
    suppliers: [{ id: 's1', name: 'Fornitore' }],
    ordersByDepartment: { negozio: {}, laboratorio: {}, cucina: {} },
    extraSuppliersByDay: {
      mon: [],
      tue: [],
      wed: [],
      thu: [],
      fri: [],
      sat: [],
      sun: [],
    },
    permissionsByRole: { base: ['orders'], intermedio: ['orders'], admin: ['orders'] },
    intermediatePrivileges: ['orders_edit'],
    accessRequests: [],
    closingCatalog: [],
    closingCounts: {},
    memberSummaries: {},
    updatedAt: { seconds: 1 },
  };

  assert.equal(
    hasValidRoomShapeForFirestore(validRoom, 'GENERALE', 'francescosigona91@gmail.com'),
    true
  );

  // Legacy extra key such as adminPin must be detected so Root Admin repairs doc via setDoc
  assert.equal(
    hasValidRoomShapeForFirestore(
      { ...validRoom, adminPin: '' },
      'GENERALE',
      'francescosigona91@gmail.com'
    ),
    false
  );

  // Missing subkey inside ordersByDepartment must be detected
  assert.equal(
    hasValidRoomShapeForFirestore(
      { ...validRoom, ordersByDepartment: { negozio: {}, laboratorio: {} } },
      'GENERALE',
      'francescosigona91@gmail.com'
    ),
    false
  );

  // Wrong casing of adminEmail must be detected
  assert.equal(
    hasValidRoomShapeForFirestore(
      { ...validRoom, adminEmail: 'FrancescoSigona91@gmail.com' },
      'GENERALE',
      'francescosigona91@gmail.com'
    ),
    false
  );

  // v1.9.0 - v1.9.5 optional fields (including departmentStock, soldLogs & managementLocks) must pass validation cleanly
  assert.equal(
    hasValidRoomShapeForFirestore(
      {
        ...validRoom,
        schemaVersion: 2,
        paneState: { baguetteCongelate: 20, panePappaPomodoro: 4 },
        orderLocks: { negozio__sup1: { editorUid: 'u1' } },
        managementLocks: {
          products: {
            tab: 'products',
            holderUid: 'u1',
            holderClientId: 'cli-1',
            holderName: 'Simone',
            holderRole: 'intermedio',
            acquiredAtMs: 1_800_000_000_000,
            expiresAtMs: 1_800_000_150_000,
            updatedAt: '2026-11-25T10:00:00.000Z',
          },
        },
        adminMessages: [{ id: 'm1' }],
        labProduction: [{ id: 'l1' }],
        gastronomiaPickLogs: [{ id: 'p1' }],
        departmentStock: {
          negozio: [{ id: 'st-1', available: 10 }],
          cucina: [],
        },
        soldLogs: [{ id: 'sold-1', department: 'negozio', soldQty: 2 }],
      },
      'GENERALE',
      'francescosigona91@gmail.com'
    ),
    true
  );

  // Malformed optional fields must fail
  assert.equal(
    hasValidRoomShapeForFirestore(
      {
        ...validRoom,
        adminMessages: 'invalid',
      },
      'GENERALE',
      'francescosigona91@gmail.com'
    ),
    false
  );
  assert.equal(
    hasValidRoomShapeForFirestore(
      {
        ...validRoom,
        departmentStock: { negozio: [] },
      },
      'GENERALE',
      'francescosigona91@gmail.com'
    ),
    false
  );
  assert.equal(
    hasValidRoomShapeForFirestore(
      {
        ...validRoom,
        soldLogs: 'invalid',
      },
      'GENERALE',
      'francescosigona91@gmail.com'
    ),
    false
  );
  assert.equal(
    hasValidRoomShapeForFirestore(
      {
        ...validRoom,
        managementLocks: { report: { tab: 'report' } },
      },
      'GENERALE',
      'francescosigona91@gmail.com'
    ),
    false
  );
  assert.equal(
    hasValidRoomShapeForFirestore(
      {
        ...validRoom,
        managementLocks: { products: 'not-an-object' },
      },
      'GENERALE',
      'francescosigona91@gmail.com'
    ),
    false
  );
  assert.equal(
    hasValidRoomShapeForFirestore(
      {
        ...validRoom,
        updatedAt: '2026-11-25T10:00:00Z',
      },
      'GENERALE',
      'francescosigona91@gmail.com'
    ),
    false
  );
  assert.equal(
    hasValidRoomShapeForFirestore(
      {
        ...validRoom,
        schemaVersion: 2.5,
      },
      'GENERALE',
      'francescosigona91@gmail.com'
    ),
    false
  );
  assert.equal(
    hasValidRoomShapeForFirestore(
      {
        ...validRoom,
        managementLocks: {
          products: {
            tab: 'products',
            holderUid: 'u1',
            holderClientId: 'cli-1',
            holderName: 'Simone',
            expiresAtMs: 1_800_000_150_000,
          },
        },
      },
      'GENERALE',
      'francescosigona91@gmail.com'
    ),
    false
  );

  // Large item counts beyond former caps must pass without triggering false room repairs
  assert.equal(
    hasValidRoomShapeForFirestore(
      {
        ...validRoom,
        suppliers: Array.from({ length: 120 }, (_, i) => ({ id: `sup-${i}`, name: `F ${i}` })),
        closingCatalog: Array.from({ length: 140 }, (_, i) => ({ id: `cl-${i}`, name: `C ${i}` })),
        closingCounts: Object.fromEntries(
          Array.from({ length: 140 }, (_, i) => [`cl-${i}`, { itemId: `cl-${i}`, quantity: 1 }])
        ),
        labProduction: Array.from({ length: 260 }, (_, i) => ({ id: `lab-${i}` })),
        gastronomiaPickLogs: Array.from({ length: 310 }, (_, i) => ({ id: `pick-${i}` })),
        departmentStock: {
          negozio: Array.from({ length: 200 }, (_, i) => ({ id: `neg-${i}` })),
          cucina: Array.from({ length: 200 }, (_, i) => ({ id: `cuc-${i}` })),
        },
        soldLogs: Array.from({ length: 360 }, (_, i) => ({ id: `sold-${i}` })),
      },
      'GENERALE',
      'francescosigona91@gmail.com'
    ),
    true
  );
});
