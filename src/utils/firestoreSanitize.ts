const REQUIRED_ROOM_KEYS = [
  'roomCode',
  'adminEmail',
  'suppliers',
  'ordersByDepartment',
  'extraSuppliersByDay',
  'permissionsByRole',
  'intermediatePrivileges',
  'accessRequests',
  'closingCatalog',
  'closingCounts',
  'memberSummaries',
  'updatedAt',
] as const;

const ALLOWED_ROOM_KEYS = new Set<string>([
  ...REQUIRED_ROOM_KEYS,
  'ordersBySupplier',
  'schemaVersion',
  'paneState',
  'orderLocks',
  'managementLocks',
  'adminMessages',
  'labProduction',
  'gastronomiaPickLogs',
  'departmentStock',
  'soldLogs',
]);

const MANAGEMENT_LOCK_KEYS = new Set<string>([
  'products',
  'suppliers',
  'closing',
  'permissions',
]);

const DEPARTMENT_KEYS = ['negozio', 'laboratorio', 'cucina'] as const;
const WEEKDAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
const ALLOWED_ROLE_PERMISSION_KEYS = new Set<string>([
  'base',
  'intermedio',
  'admin',
  'laboratorio',
  'negozio',
  'cucina',
]);

const MANAGEMENT_LOCK_ENTRY_KEYS = [
  'tab',
  'holderUid',
  'holderClientId',
  'holderName',
  'holderRole',
  'acquiredAtMs',
  'expiresAtMs',
  'updatedAt',
] as const;

const ROOM_CODE_REGEX = /^[A-Z0-9-]+$/;
const FIRESTORE_ID_REGEX = /^[a-zA-Z0-9_-]+$/;
const ALLOWED_LOCK_ROLES = new Set<string>(['base', 'intermedio', 'admin']);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function isTimestampLike(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  if (value instanceof Date) return Number.isFinite(value.getTime());
  const obj = value as { toDate?: unknown; seconds?: unknown };
  if (typeof obj.toDate === 'function') return true;
  if (typeof obj.seconds === 'number' && Number.isFinite(obj.seconds)) return true;
  return false;
}

/**
 * Recursively strips `undefined` object keys and array entries while preserving
 * non-plain objects such as Firestore FieldValue sentinels (serverTimestamp, deleteField),
 * Timestamps, and Dates.
 */
export function sanitizeFirestoreValue<T>(value: T): T {
  if (Array.isArray(value)) {
    const cleaned = value
      .filter((item) => item !== undefined)
      .map((item) => sanitizeFirestoreValue(item));
    return cleaned as unknown as T;
  }

  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    for (const [key, entryVal] of Object.entries(value)) {
      if (entryVal === undefined) continue;
      out[key] = sanitizeFirestoreValue(entryVal);
    }
    return out as T;
  }

  return value;
}

export function sanitizeFirestorePayload<T extends Record<string, unknown>>(payload: T): T {
  return sanitizeFirestoreValue(payload);
}

/**
 * Mirrors every structural constraint of `isValidRoomData` in `firestore.rules`
 * so the Root Admin can detect legacy/malformed room docs (including forbidden
 * extra keys such as `adminPin`, missing subkeys, non-timestamp updatedAt, or
 * incomplete managementLocks entries) and repair them cleanly with `setDoc`.
 */
export function hasValidRoomShapeForFirestore(
  raw: Record<string, unknown> | null | undefined,
  expectedRoomCode: string,
  expectedAdminEmail: string
): boolean {
  if (!raw || typeof raw !== 'object') return false;

  const keys = Object.keys(raw);
  for (const reqKey of REQUIRED_ROOM_KEYS) {
    if (!(reqKey in raw)) return false;
  }
  for (const key of keys) {
    if (!ALLOWED_ROOM_KEYS.has(key)) return false;
  }

  if (
    typeof raw.roomCode !== 'string' ||
    raw.roomCode !== expectedRoomCode ||
    raw.roomCode.length < 2 ||
    raw.roomCode.length > 24 ||
    !ROOM_CODE_REGEX.test(raw.roomCode)
  ) {
    return false;
  }
  if (raw.adminEmail !== expectedAdminEmail) return false;
  if (!isTimestampLike(raw.updatedAt)) return false;

  if (!Array.isArray(raw.suppliers)) return false;
  if (raw.suppliers.length > 0 && !isPlainObject(raw.suppliers[0])) return false;

  if (!isPlainObject(raw.ordersByDepartment)) return false;
  const deptKeys = Object.keys(raw.ordersByDepartment);
  if (deptKeys.length !== DEPARTMENT_KEYS.length) return false;
  for (const dept of DEPARTMENT_KEYS) {
    if (!(dept in raw.ordersByDepartment) || !isPlainObject(raw.ordersByDepartment[dept])) {
      return false;
    }
  }

  if (
    'ordersBySupplier' in raw &&
    raw.ordersBySupplier !== undefined &&
    !isPlainObject(raw.ordersBySupplier)
  ) {
    return false;
  }

  if (!isPlainObject(raw.extraSuppliersByDay)) return false;
  const extraKeys = Object.keys(raw.extraSuppliersByDay);
  if (extraKeys.length !== WEEKDAY_KEYS.length) return false;
  for (const day of WEEKDAY_KEYS) {
    if (!(day in raw.extraSuppliersByDay) || !Array.isArray(raw.extraSuppliersByDay[day])) {
      return false;
    }
  }

  if (!isPlainObject(raw.permissionsByRole)) return false;
  for (const roleKey of Object.keys(raw.permissionsByRole)) {
    if (!ALLOWED_ROLE_PERMISSION_KEYS.has(roleKey)) return false;
    if (!Array.isArray(raw.permissionsByRole[roleKey])) return false;
  }

  if (!Array.isArray(raw.intermediatePrivileges)) {
    return false;
  }
  if (
    raw.intermediatePrivileges.length > 0 &&
    typeof raw.intermediatePrivileges[0] !== 'string'
  ) {
    return false;
  }

  if (!Array.isArray(raw.accessRequests)) {
    return false;
  }
  if (raw.accessRequests.length > 0 && !isPlainObject(raw.accessRequests[0])) {
    return false;
  }

  if (!Array.isArray(raw.closingCatalog)) {
    return false;
  }
  if (raw.closingCatalog.length > 0 && !isPlainObject(raw.closingCatalog[0])) {
    return false;
  }

  if (!isPlainObject(raw.closingCounts)) {
    return false;
  }
  if (!isPlainObject(raw.memberSummaries)) {
    return false;
  }

  if (
    'schemaVersion' in raw &&
    raw.schemaVersion !== undefined &&
    (typeof raw.schemaVersion !== 'number' || !Number.isInteger(raw.schemaVersion))
  ) {
    return false;
  }
  if ('paneState' in raw && raw.paneState !== undefined && !isPlainObject(raw.paneState)) {
    return false;
  }
  if (
    'orderLocks' in raw &&
    raw.orderLocks !== undefined &&
    !isPlainObject(raw.orderLocks)
  ) {
    return false;
  }
  if ('managementLocks' in raw && raw.managementLocks !== undefined) {
    if (!isPlainObject(raw.managementLocks)) return false;
    for (const [lockTab, lockVal] of Object.entries(raw.managementLocks)) {
      if (!MANAGEMENT_LOCK_KEYS.has(lockTab)) return false;
      if (!isPlainObject(lockVal)) return false;
      const lockKeys = Object.keys(lockVal);
      if (lockKeys.length !== MANAGEMENT_LOCK_ENTRY_KEYS.length) return false;
      for (const reqLockKey of MANAGEMENT_LOCK_ENTRY_KEYS) {
        if (!(reqLockKey in lockVal)) return false;
      }
      if (lockVal.tab !== lockTab) return false;
      if (
        typeof lockVal.holderUid !== 'string' ||
        lockVal.holderUid.length < 1 ||
        lockVal.holderUid.length > 128 ||
        !FIRESTORE_ID_REGEX.test(lockVal.holderUid)
      ) {
        return false;
      }
      if (
        typeof lockVal.holderClientId !== 'string' ||
        lockVal.holderClientId.length < 3 ||
        lockVal.holderClientId.length > 80
      ) {
        return false;
      }
      if (
        typeof lockVal.holderName !== 'string' ||
        lockVal.holderName.length < 1 ||
        lockVal.holderName.length > 40
      ) {
        return false;
      }
      if (typeof lockVal.holderRole !== 'string' || !ALLOWED_LOCK_ROLES.has(lockVal.holderRole)) {
        return false;
      }
      if (typeof lockVal.acquiredAtMs !== 'number' || !Number.isFinite(lockVal.acquiredAtMs)) {
        return false;
      }
      if (typeof lockVal.expiresAtMs !== 'number' || !Number.isFinite(lockVal.expiresAtMs)) {
        return false;
      }
      if (
        typeof lockVal.updatedAt !== 'string' ||
        lockVal.updatedAt.length < 8 ||
        lockVal.updatedAt.length > 40
      ) {
        return false;
      }
    }
  }
  if (
    'adminMessages' in raw &&
    raw.adminMessages !== undefined &&
    (!Array.isArray(raw.adminMessages) ||
      (raw.adminMessages.length > 0 && !isPlainObject(raw.adminMessages[0])))
  ) {
    return false;
  }
  if (
    'labProduction' in raw &&
    raw.labProduction !== undefined &&
    (!Array.isArray(raw.labProduction) ||
      (raw.labProduction.length > 0 && !isPlainObject(raw.labProduction[0])))
  ) {
    return false;
  }
  if (
    'gastronomiaPickLogs' in raw &&
    raw.gastronomiaPickLogs !== undefined &&
    (!Array.isArray(raw.gastronomiaPickLogs) ||
      (raw.gastronomiaPickLogs.length > 0 && !isPlainObject(raw.gastronomiaPickLogs[0])))
  ) {
    return false;
  }
  if ('departmentStock' in raw && raw.departmentStock !== undefined) {
    if (!isPlainObject(raw.departmentStock)) return false;
    const stockKeys = Object.keys(raw.departmentStock);
    if (
      stockKeys.length !== 2 ||
      !('negozio' in raw.departmentStock) ||
      !('cucina' in raw.departmentStock)
    ) {
      return false;
    }
    const negStock = raw.departmentStock.negozio;
    const cucStock = raw.departmentStock.cucina;
    if (
      !Array.isArray(negStock) ||
      (negStock.length > 0 && !isPlainObject(negStock[0]))
    ) {
      return false;
    }
    if (
      !Array.isArray(cucStock) ||
      (cucStock.length > 0 && !isPlainObject(cucStock[0]))
    ) {
      return false;
    }
  }
  if (
    'soldLogs' in raw &&
    raw.soldLogs !== undefined &&
    (!Array.isArray(raw.soldLogs) ||
      (raw.soldLogs.length > 0 && !isPlainObject(raw.soldLogs[0])))
  ) {
    return false;
  }

  return true;
}
