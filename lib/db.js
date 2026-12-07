import { neon } from '@neondatabase/serverless';

let client;

function sql() {
  if (!client) {
    if (!process.env.DATABASE_URL) {
      throw new Error('DATABASE_URL belum diatur di environment variable.');
    }
    client = neon(process.env.DATABASE_URL);
  }
  return client;
}

// Query berparameter ($1, $2, ...). Mengembalikan array baris.
export async function q(text, params = []) {
  return sql().query(text, params);
}

export async function one(text, params = []) {
  const rows = await q(text, params);
  return rows[0] ?? null;
}

export async function getCompany() {
  return one('SELECT id, name FROM companies ORDER BY created_at LIMIT 1');
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function isUuid(v) {
  return typeof v === 'string' && UUID_RE.test(v);
}
