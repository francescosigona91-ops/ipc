import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AuthRateLimiter,
  SESSION_COOKIE_NAME,
  SESSION_TTL_MS,
  buildSessionCookieHeader,
  createSessionToken,
  createWsTicket,
  hasForbiddenKeys,
  hashPin,
  parseCookies,
  sanitizePlainText,
  verifyPin,
  verifySessionToken,
  verifyWsTicket,
} from './security.ts';

test('hashPin and verifyPin use salted scrypt and reject mismatches', () => {
  const hash1 = hashPin('4821');
  const hash2 = hashPin('4821');
  assert.notEqual(hash1, hash2);
  assert.equal(hash1.includes('4821'), false);
  assert.equal(verifyPin('4821', hash1), true);
  assert.equal(verifyPin('0000', hash1), false);
});

test('signed session tokens default to 30-day lifetime and ws tickets verify integrity', () => {
  const secret = 'test-secret-key-at-least-16-chars';
  const beforeCreate = Date.now();
  const defaultToken = createSessionToken(
    {
      sub: 'usr-1',
      roomCode: 'GENERALE',
      email: 'marco@azienda.it',
      tv: 1,
    },
    secret
  );
  const defaultParsed = verifySessionToken(defaultToken, secret);
  assert.ok(defaultParsed);
  assert.equal(defaultParsed.email, 'marco@azienda.it');
  assert.equal(SESSION_TTL_MS, 1000 * 60 * 60 * 24 * 30);
  assert.ok(defaultParsed.exp >= beforeCreate + SESSION_TTL_MS - 1000);

  const expiredToken = createSessionToken(
    {
      sub: 'usr-1',
      roomCode: 'GENERALE',
      email: 'marco@azienda.it',
      tv: 1,
    },
    secret,
    -1000
  );
  assert.equal(verifySessionToken(expiredToken, secret), null);

  const tampered = defaultToken.slice(0, -2) + 'xx';
  assert.equal(verifySessionToken(tampered, secret), null);

  const ticket = createWsTicket(
    {
      sub: 'usr-1',
      roomCode: 'GENERALE',
      email: 'marco@azienda.it',
      tv: 1,
      clientId: 'cli-1',
      name: 'Marco',
    },
    secret,
    10_000
  );
  const verifiedTicket = verifyWsTicket(ticket, secret);
  assert.ok(verifiedTicket);
  assert.equal(verifiedTicket.clientId, 'cli-1');
});

test('parseCookies parses encoded cookies and resists malformed percent sequences', () => {
  const cookies = parseCookies('foo=bar; listaordini_session=abc%2Edef%3D%3D; broken=%E0%A4%A');
  assert.equal(cookies.foo, 'bar');
  assert.equal(cookies.listaordini_session, 'abc.def==');
  assert.equal(cookies.broken, '%E0%A4%A');
  assert.deepEqual(parseCookies(undefined), {});
});

test('AuthRateLimiter blocks repeated failed PIN attempts', () => {
  const limiter = new AuthRateLimiter({ maxFailures: 3, windowMs: 60_000, blockMs: 30_000 });
  const now = 1_000_000;
  assert.equal(limiter.check('ip:a@b.it', now).allowed, true);
  limiter.recordFailure('ip:a@b.it', now);
  limiter.recordFailure('ip:a@b.it', now + 100);
  const third = limiter.recordFailure('ip:a@b.it', now + 200);
  assert.equal(third.blocked, true);
  assert.equal(limiter.check('ip:a@b.it', now + 500).allowed, false);
  assert.equal(limiter.check('ip:a@b.it', now + 35_000).allowed, true);
});

test('sanitizePlainText and hasForbiddenKeys neutralize unsafe inputs', () => {
  assert.equal(sanitizePlainText('<script>alert(1)</script> Latte ', 30), 'scriptalert(1)/script Latte');
  assert.equal(hasForbiddenKeys(JSON.parse('{"__proto__": {"admin": true}}')), true);
  assert.equal(hasForbiddenKeys({ name: 'Farina', quantity: 5 }), false);
});

test('buildSessionCookieHeader emits HttpOnly cookies tailored for HTTPS iframe and HTTP localhost', () => {
  const httpsCookie = buildSessionCookieHeader('tok.en', { isHttps: true });
  assert.equal(httpsCookie.includes(`${SESSION_COOKIE_NAME}=tok.en`), true);
  assert.equal(httpsCookie.includes('HttpOnly'), true);
  assert.equal(httpsCookie.includes('Secure'), true);
  assert.equal(httpsCookie.includes('SameSite=None'), true);
  assert.equal(httpsCookie.includes('Partitioned'), true);

  const localCookie = buildSessionCookieHeader('tok.en', { isHttps: false, maxAgeSec: 0 });
  assert.equal(localCookie.includes('HttpOnly'), true);
  assert.equal(localCookie.includes('SameSite=Lax'), true);
  assert.equal(localCookie.includes('Max-Age=0'), true);
  assert.equal(localCookie.includes('Partitioned'), false);
});
