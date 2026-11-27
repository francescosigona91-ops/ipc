import assert from 'node:assert/strict';
import test from 'node:test';
import { safeGetStorageItem, safeSetStorageItem } from './safeStorage.ts';

test('safeStorage falls back to in-memory map when Storage throws SecurityError', () => {
  const blockedStore = {
    getItem() {
      throw new Error('SecurityError: The operation is insecure.');
    },
    setItem() {
      throw new Error('SecurityError: The operation is insecure.');
    },
  };

  assert.equal(safeGetStorageItem('localStorage', 'room', blockedStore), null);
  safeSetStorageItem('localStorage', 'room', 'CUCINA-1', blockedStore);
  assert.equal(safeGetStorageItem('localStorage', 'room', blockedStore), 'CUCINA-1');

  assert.equal(safeGetStorageItem('sessionStorage', 'cid', blockedStore), null);
  safeSetStorageItem('sessionStorage', 'cid', 'cli-ios-1', blockedStore);
  assert.equal(safeGetStorageItem('sessionStorage', 'cid', blockedStore), 'cli-ios-1');
});

test('safeStorage reads/writes cleanly when Storage succeeds', () => {
  const backing = new Map<string, string>();
  const mockStore = {
    getItem(k: string) {
      return backing.get(k) ?? null;
    },
    setItem(k: string, v: string) {
      backing.set(k, v);
    },
  };

  safeSetStorageItem('localStorage', 'theme', 'dark', mockStore);
  assert.equal(safeGetStorageItem('localStorage', 'theme', mockStore), 'dark');
});
