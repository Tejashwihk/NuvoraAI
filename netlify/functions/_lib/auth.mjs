import crypto from 'node:crypto';
import { getDb, toIso } from './db.mjs';
import { COOKIE_NAME, getSessionTtlDays } from './config.mjs';

const SCRYPT_KEYLEN = 64;
const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1 };

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, SCRYPT_KEYLEN, SCRYPT_PARAMS).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, originalHex] = storedHash.split(':');
  const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN, SCRYPT_PARAMS);
  const original = Buffer.from(originalHex, 'hex');
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

export function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export async function createSession(userId) {
  const { sql } = getDb();
  const id = crypto.randomUUID();
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(rawToken);
  const ttlDays = getSessionTtlDays();
  const expiresAt = new Date(Date.now() + ttlDays * 24 * 60 * 60 * 1000).toISOString();

  await sql`
    INSERT INTO sessions (id, token_hash, user_id, expires_at)
    VALUES (${id}, ${tokenHash}, ${userId}, ${expiresAt})
  `;

  return { rawToken, expiresAt, ttlDays };
}

export async function deleteSessionByToken(rawToken) {
  if (!rawToken) return;
  const { sql } = getDb();
  const tokenHash = hashToken(rawToken);
  await sql`DELETE FROM sessions WHERE token_hash = ${tokenHash}`;
}

export async function deleteAllUserSessions(userId) {
  const { sql } = getDb();
  await sql`DELETE FROM sessions WHERE user_id = ${userId}`;
}

export function readSessionToken(req, context) {
  const fromContext = context?.cookies?.get?.(COOKIE_NAME);
  if (fromContext) return fromContext;

  const header = req.headers.get('cookie') || '';
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === COOKIE_NAME) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

export async function getUserBySessionToken(rawToken) {
  if (!rawToken || typeof rawToken !== 'string') return null;
  const { sql } = getDb();
  const tokenHash = hashToken(rawToken);
  const rows = await sql`
    SELECT u.id, u.email, u.name, u.created_at, u.updated_at
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ${tokenHash} AND s.expires_at > NOW()
    LIMIT 1
  `;

  if (!rows.length) return null;
  const row = rows[0];
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

export function isSecureRequest(req) {
  try {
    const url = new URL(req.url);
    if (url.protocol === 'https:') return true;
    const forwarded = req.headers.get('x-forwarded-proto');
    return forwarded === 'https';
  } catch {
    return false;
  }
}

export function buildSetCookieHeader(req, rawToken) {
  const maxAge = getSessionTtlDays() * 24 * 60 * 60;
  const secure = isSecureRequest(req) ? '; Secure' : '';
  return `${COOKIE_NAME}=${encodeURIComponent(rawToken)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${secure}`;
}

export function buildClearCookieHeader(req) {
  const secure = isSecureRequest(req) ? '; Secure' : '';
  return `${COOKIE_NAME}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secure}`;
}
