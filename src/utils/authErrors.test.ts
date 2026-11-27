import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatAuthErrorMessage,
  formatFirestoreWriteErrorMessage,
} from './authErrors';

test('maps Firebase popup blocked error with external browser suggestion', () => {
  const res = formatAuthErrorMessage({ code: 'auth/popup-blocked', message: 'Firebase: Error (auth/popup-blocked).' });
  assert.equal(res.code, 'auth/popup-blocked');
  assert.equal(res.suggestExternalBrowser, true);
  assert.match(res.message, /Popup bloccato/i);
});

test('maps Firebase unauthorized domain error including hostname', () => {
  const res = formatAuthErrorMessage(
    new Error('Firebase: Error (auth/unauthorized-domain).'),
    'custom.example.com'
  );
  assert.equal(res.code, 'auth/unauthorized-domain');
  assert.equal(res.suggestExternalBrowser, true);
  assert.match(res.message, /custom\.example\.com/);
});

test('extracts permission-denied from structured FirestoreErrorInfo JSON payload', () => {
  const jsonErr = new Error(
    JSON.stringify({
      error: '7 PERMISSION_DENIED: Missing or insufficient permissions.',
      operationType: 'write',
      path: 'rooms/GENERALE/members/u1',
    })
  );
  const res = formatAuthErrorMessage(jsonErr);
  assert.equal(res.code, 'permission-denied');
  assert.match(res.message, /Permesso negato/i);
});

test('maps popup-closed-by-user without suggesting external browser switch', () => {
  const res = formatAuthErrorMessage({ code: 'auth/popup-closed-by-user' });
  assert.equal(res.code, 'auth/popup-closed-by-user');
  assert.equal(res.suggestExternalBrowser, false);
});

test('formats Firestore write errors clearly with error codes', () => {
  const perm = formatFirestoreWriteErrorMessage({
    code: 'permission-denied',
    message: 'Missing or insufficient permissions.',
  });
  assert.match(perm, /permission-denied/);

  const quota = formatFirestoreWriteErrorMessage(new Error('Quota exceeded for write ops.'));
  assert.match(quota, /resource-exhausted/);

  const authQuota = formatAuthErrorMessage({
    code: 'resource-exhausted',
    message: 'Quota exceeded for quota metric Free daily write units per project.',
  });
  assert.equal(authQuota.code, 'resource-exhausted');
  assert.match(authQuota.message, /resource-exhausted/);

  const invalid = formatFirestoreWriteErrorMessage(
    new Error('Function updateDoc() called with invalid data. Unsupported field value: undefined')
  );
  assert.match(invalid, /invalid-argument/);

  const contextual = formatFirestoreWriteErrorMessage(
    { code: 'permission-denied' },
    'salvataggio Gestione'
  );
  assert.match(contextual, /permission-denied/);
  assert.match(contextual, /\[salvataggio Gestione\]/);
});

