import crypto from 'node:crypto';

export interface SignedSessionPayload {
  sub: string;
  roomCode: string;
  email: string;
  tv: number;
  exp: number;
}

export interface SignedWsTicketPayload {
  sub: string;
  roomCode: string;
  email: string;
  tv: number;
  clientId: string;
  name: string;
  exp: number;
  jti: string;
}

const TOKEN_VERSION = 'v1';

export const SESSION_COOKIE_NAME = 'listaordini_session';
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30;
export const SESSION_TTL_MS = SESSION_TTL_SECONDS * 1000;

export function buildSessionCookieHeader(
  token: string,
  options: { isHttps: boolean; maxAgeSec?: number }
): string {
  const maxAge = options.maxAgeSec ?? SESSION_TTL_SECONDS;
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${Math.max(0, Math.floor(maxAge))}`,
  ];
  if (options.isHttps) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  return parts.join('; ');
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') return result;

  const pairs = cookieHeader.split(';');
  for (const rawPair of pairs) {
    const eqIndex = rawPair.indexOf('=');
    if (eqIndex <= 0) continue;
    const rawKey = rawPair.slice(0, eqIndex).trim();
    const rawVal = rawPair.slice(eqIndex + 1).trim();
    if (!rawKey) continue;
    try {
      result[rawKey] = decodeURIComponent(rawVal);
    } catch {
      result[rawKey] = rawVal;
    }
  }
  return result;
}

export function resolveRuntimeSecret(envValue: string | undefined): string {
  const trimmed = (envValue || '').trim();
  if (trimmed.length >= 16) return trimmed;
  return crypto.randomBytes(32).toString('hex');
}

export function sanitizePlainText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001F\u007F<>`]/g, '')
    .trim()
    .slice(0, maxLen);
}

export function isValidEmailAddress(email: string): boolean {
  if (!email || email.length > 120) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

export function isValidPersonalPin(pin: string): boolean {
  const cleaned = pin.trim();
  return cleaned.length >= 4 && cleaned.length <= 24 && !/[\u0000-\u001F\u007F]/.test(cleaned);
}

export function deriveNameFromEmail(email: string): string {
  const local = (email.split('@')[0] || 'Utente').replace(/[^a-zA-Z0-9._-]+/g, ' ').trim();
  const clean = local.replace(/[._-]+/g, ' ').trim();
  if (!clean) return 'Utente';
  return (clean.charAt(0).toUpperCase() + clean.slice(1)).slice(0, 32);
}

export function hashPin(pin: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(pin.trim(), salt, 64, { N: 16384, r: 8, p: 1 });
  return `${TOKEN_VERSION}:${salt}:${derived.toString('hex')}`;
}

export function verifyPin(pin: string, storedHash: string): boolean {
  if (!storedHash || !pin) return false;
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== TOKEN_VERSION) return false;
  const [, salt, hexExpected] = parts;
  if (!salt || !hexExpected) return false;

  try {
    const expectedBuf = Buffer.from(hexExpected, 'hex');
    const actualBuf = crypto.scryptSync(pin.trim(), salt, expectedBuf.length, {
      N: 16384,
      r: 8,
      p: 1,
    });
    if (expectedBuf.length !== actualBuf.length) return false;
    return crypto.timingSafeEqual(expectedBuf, actualBuf);
  } catch {
    return false;
  }
}

export function timingSafeEqualStrings(a: string, b: string): boolean {
  const aBuf = Buffer.from(a, 'utf-8');
  const bBuf = Buffer.from(b, 'utf-8');
  if (aBuf.length !== bBuf.length) return false;
  return crypto.timingSafeEqual(aBuf, bBuf);
}

function signPayload<T extends object>(payload: T, secret: string): string {
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(payloadB64).digest('base64url');
  return `${payloadB64}.${sig}`;
}

function verifySignedPayload<T extends { exp?: number }>(token: string, secret: string): T | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  const expectedSig = crypto.createHmac('sha256', secret).update(payloadB64).digest('base64url');
  if (!timingSafeEqualStrings(sigB64, expectedSig)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf-8')) as T;
    if (!parsed || typeof parsed !== 'object') return null;
    if (typeof parsed.exp !== 'number' || Date.now() > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function createSessionToken(
  payload: Omit<SignedSessionPayload, 'exp'>,
  secret: string,
  ttlMs = SESSION_TTL_MS
): string {
  return signPayload<SignedSessionPayload>(
    {
      ...payload,
      exp: Date.now() + ttlMs,
    },
    secret
  );
}

export function verifySessionToken(token: string, secret: string): SignedSessionPayload | null {
  return verifySignedPayload<SignedSessionPayload>(token, secret);
}

export function createWsTicket(
  payload: Omit<SignedWsTicketPayload, 'exp' | 'jti'>,
  secret: string,
  ttlMs = 30_000
): string {
  return signPayload<SignedWsTicketPayload>(
    {
      ...payload,
      jti: crypto.randomBytes(12).toString('hex'),
      exp: Date.now() + ttlMs,
    },
    secret
  );
}

export function verifyWsTicket(token: string, secret: string): SignedWsTicketPayload | null {
  return verifySignedPayload<SignedWsTicketPayload>(token, secret);
}

export function hasForbiddenKeys(input: unknown): boolean {
  if (!input || typeof input !== 'object') return false;
  if (Array.isArray(input)) {
    return input.some((item) => hasForbiddenKeys(item));
  }
  for (const key of Object.keys(input)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
      return true;
    }
    if (hasForbiddenKeys((input as Record<string, unknown>)[key])) {
      return true;
    }
  }
  return false;
}

export class AuthRateLimiter {
  private readonly maxFailures: number;
  private readonly windowMs: number;
  private readonly blockMs: number;
  private readonly entries = new Map<string, { failures: number; windowStart: number; blockedUntil: number }>();

  constructor(options: { maxFailures?: number; windowMs?: number; blockMs?: number } = {}) {
    this.maxFailures = options.maxFailures ?? 5;
    this.windowMs = options.windowMs ?? 5 * 60 * 1000;
    this.blockMs = options.blockMs ?? 60 * 1000;
  }

  check(key: string, now = Date.now()): { allowed: boolean; retryAfterSec: number } {
    const entry = this.entries.get(key);
    if (!entry) return { allowed: true, retryAfterSec: 0 };

    if (entry.blockedUntil > now) {
      return {
        allowed: false,
        retryAfterSec: Math.max(1, Math.ceil((entry.blockedUntil - now) / 1000)),
      };
    }

    if (now - entry.windowStart > this.windowMs) {
      this.entries.delete(key);
      return { allowed: true, retryAfterSec: 0 };
    }

    return { allowed: true, retryAfterSec: 0 };
  }

  recordFailure(key: string, now = Date.now()): { blocked: boolean; retryAfterSec: number } {
    const existing = this.entries.get(key);
    if (!existing || now - existing.windowStart > this.windowMs) {
      const next = { failures: 1, windowStart: now, blockedUntil: 0 };
      this.entries.set(key, next);
      return { blocked: false, retryAfterSec: 0 };
    }

    existing.failures += 1;
    if (existing.failures >= this.maxFailures) {
      existing.blockedUntil = now + this.blockMs;
      return {
        blocked: true,
        retryAfterSec: Math.max(1, Math.ceil(this.blockMs / 1000)),
      };
    }
    return { blocked: false, retryAfterSec: 0 };
  }

  reset(key: string): void {
    this.entries.delete(key);
  }
}
