const memoryLocal = new Map<string, string>();
const memorySession = new Map<string, string>();

type StorageKind = 'localStorage' | 'sessionStorage';

function getBackingStore(kind: StorageKind): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window[kind];
  } catch {
    return null;
  }
}

function getFallbackMap(kind: StorageKind): Map<string, string> {
  return kind === 'localStorage' ? memoryLocal : memorySession;
}

export function safeGetStorageItem(
  kind: StorageKind,
  key: string,
  customStore?: Pick<Storage, 'getItem'> | null
): string | null {
  const fallback = getFallbackMap(kind);
  try {
    const store = customStore === undefined ? getBackingStore(kind) : customStore;
    if (!store) {
      return fallback.get(key) ?? null;
    }
    return store.getItem(key);
  } catch {
    return fallback.get(key) ?? null;
  }
}

export function safeSetStorageItem(
  kind: StorageKind,
  key: string,
  value: string,
  customStore?: Pick<Storage, 'setItem'> | null
): void {
  const fallback = getFallbackMap(kind);
  fallback.set(key, value);
  try {
    const store = customStore === undefined ? getBackingStore(kind) : customStore;
    if (store) {
      store.setItem(key, value);
    }
  } catch {
    // Ignore SecurityError (iOS Private/ITP/iframe) or QuotaExceededError
  }
}

export function safeGetLocalStorage(key: string): string | null {
  return safeGetStorageItem('localStorage', key);
}

export function safeSetLocalStorage(key: string, value: string): void {
  safeSetStorageItem('localStorage', key, value);
}

export function safeGetSessionStorage(key: string): string | null {
  return safeGetStorageItem('sessionStorage', key);
}

export function safeSetSessionStorage(key: string, value: string): void {
  safeSetStorageItem('sessionStorage', key, value);
}
