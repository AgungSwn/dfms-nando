import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { one } from './db';

export const SESSION_COOKIE = 'kl_session';
export const SESSION_MAX_AGE = 60 * 60 * 24 * 7; // 7 hari

const SCRYPT = { N: 16384, r: 8, p: 1 };

function secret() {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 32) throw new Error('AUTH_SECRET belum diatur di environment variable.');
  return s;
}

const b64u = (buf) => Buffer.from(buf).toString('base64url');

// Format tersimpan: scrypt$<salt>$<hash>
export function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(String(password), salt, 64, SCRYPT);
  return `scrypt$${b64u(salt)}$${b64u(hash)}`;
}

export function verifyPassword(password, stored) {
  try {
    const [alg, s, h] = String(stored || '').split('$');
    if (alg !== 'scrypt' || !s || !h) return false;
    const expected = Buffer.from(h, 'base64url');
    const got = crypto.scryptSync(String(password), Buffer.from(s, 'base64url'), expected.length, SCRYPT);
    return crypto.timingSafeEqual(got, expected);
  } catch {
    return false;
  }
}

// Token sesi: <payload base64url>.<HMAC-SHA256>
export function signSession(uid) {
  const payload = b64u(JSON.stringify({ uid, exp: Date.now() + SESSION_MAX_AGE * 1000 }));
  const sig = crypto.createHmac('sha256', secret()).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function readSession(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  const expected = crypto.createHmac('sha256', secret()).update(payload).digest('base64url');
  const a = Buffer.from(sig || '');
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!data?.uid || typeof data.exp !== 'number' || data.exp < Date.now()) return null;
    return data;
  } catch {
    return null;
  }
}

// Pengguna yang sedang masuk (dibaca ulang dari database setiap permintaan,
// jadi pengguna yang dinonaktifkan langsung kehilangan akses).
export const getUser = cache(async () => {
  const store = await cookies();
  const session = readSession(store.get(SESSION_COOKIE)?.value);
  if (!session) return null;
  return one(
    `SELECT u.id, u.email, u.full_name, m.role, m.company_id, m.all_projects
       FROM app_users u
       JOIN company_members m ON m.user_id = u.id AND m.is_active
      WHERE u.id = $1 AND u.is_active
      LIMIT 1`,
    [session.uid],
  );
});

export async function requireUser() {
  const user = await getUser();
  if (!user) redirect('/login');
  return user;
}
