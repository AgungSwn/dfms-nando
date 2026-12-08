'use server';

import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { q, one, getCompany, isUuid } from '@/lib/db';
import { ROLES, can } from '@/lib/roles';
import { THEME_COOKIE } from '@/lib/session';
import { isTheme } from '@/lib/themes';
import { getUser, verifyPassword, signSession, SESSION_COOKIE, SESSION_MAX_AGE } from '@/lib/auth';

function back(formData, fallback) {
  const b = String(formData.get('back') || '');
  return b.startsWith('/') && !b.startsWith('//') ? b : fallback;
}

function withMsg(path, msg, kind = 'ok') {
  const sep = path.includes('?') ? '&' : '?';
  return `${path}${sep}${kind}=${encodeURIComponent(msg)}`;
}

function cleanError(e) {
  const m = String(e?.message || e || 'Terjadi kesalahan');
  return m.replace(/^error:\s*/i, '').split('\n')[0].slice(0, 200);
}

// Pengguna yang sedang masuk + cek hak akses untuk aksi.
async function actor(action) {
  const user = await getUser();
  if (!user) throw new Error('Sesi berakhir. Silakan masuk lagi.');
  if (!can(user.role, action)) {
    throw new Error(`Peran ${ROLES[user.role]?.label || user.role} tidak berwenang untuk aksi ini`);
  }
  return { role: user.role, user: user.id };
}

export async function login(formData) {
  const email = String(formData.get('email') || '').trim().toLowerCase();
  const password = String(formData.get('password') || '');
  let ok = false;
  let err = 'Email atau kata sandi salah.';
  try {
    if (email && password) {
      const u = await one(
        `SELECT u.id, u.password_hash FROM app_users u
           JOIN company_members m ON m.user_id = u.id AND m.is_active
          WHERE lower(u.email) = $1 AND u.is_active LIMIT 1`,
        [email],
      );
      if (u && verifyPassword(password, u.password_hash)) {
        const store = await cookies();
        store.set(SESSION_COOKIE, signSession(u.id), {
          httpOnly: true,
          secure: process.env.NODE_ENV === 'production',
          sameSite: 'lax',
          path: '/',
          maxAge: SESSION_MAX_AGE,
        });
        ok = true;
      }
    } else {
      err = 'Isi email dan kata sandi.';
    }
  } catch (e) {
    err = cleanError(e);
  }
  if (!ok) redirect(`/login?err=${encodeURIComponent(err)}&email=${encodeURIComponent(email)}`);
  revalidatePath('/', 'layout');
  redirect('/');
}

export async function logout() {
  const store = await cookies();
  store.delete(SESSION_COOKIE);
  revalidatePath('/', 'layout');
  redirect('/login');
}

export async function setTheme(formData) {
  const theme = String(formData.get('theme') || '');
  if (isTheme(theme)) {
    const store = await cookies();
    store.set(THEME_COOKIE, theme, { path: '/', maxAge: 60 * 60 * 24 * 365, sameSite: 'lax' });
  }
  revalidatePath('/', 'layout');
  redirect(back(formData, '/tampilan'));
}

export async function approveExpense(formData) {
  const target = back(formData, '/pengeluaran');
  let msg;
  let kind = 'ok';
  try {
    const { user } = await actor('approveExpense');
    const id = String(formData.get('id'));
    if (!isUuid(id)) throw new Error('ID tidak valid');
    await q('SELECT approve_expense($1, $2)', [id, user]);
    msg = 'Pengeluaran disetujui. Draft jurnal sudah dibuat dan menunggu posting.';
  } catch (e) {
    msg = cleanError(e);
    kind = 'err';
  }
  revalidatePath('/', 'layout');
  redirect(withMsg(target, msg, kind));
}

export async function createExpense(formData) {
  const target = back(formData, '/pengeluaran');
  let msg;
  let kind = 'ok';
  try {
    const { user } = await actor('createExpense');
    const company = await getCompany();
    const scope = String(formData.get('scope'));
    if (!['kavling', 'proyek', 'perusahaan'].includes(scope)) throw new Error('Cakupan biaya tidak valid');
    let project = String(formData.get('project') || '');
    const unit = String(formData.get('unit') || '');
    if (scope === 'kavling') {
      if (!isUuid(unit)) throw new Error('Pilih kavling untuk biaya langsung kavling');
      const u = await one('SELECT project_id FROM units WHERE id = $1', [unit]);
      if (!u) throw new Error('Kavling tidak ditemukan');
      project = u.project_id;
    } else if (scope === 'proyek' && !isUuid(project)) {
      throw new Error('Pilih proyek untuk biaya bersama');
    }
    const category = String(formData.get('category') || '');
    const cash = String(formData.get('cash') || '');
    const supplier = String(formData.get('supplier') || '');
    if (!isUuid(category) || !isUuid(cash)) throw new Error('Lengkapi kategori dan rekening');
    const amount = Number(String(formData.get('amount') || '').replace(/[^\d]/g, ''));
    const date = String(formData.get('date') || '');
    const desc = String(formData.get('description') || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('Tanggal tidak valid');
    if (!desc) throw new Error('Isi keterangan pengeluaran');
    const row = await one(
      'SELECT create_expense($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) AS id',
      [
        company.id, user, date, cash, isUuid(supplier) ? supplier : null, desc, scope,
        scope === 'perusahaan' ? null : project, scope === 'kavling' ? unit : null, category, amount,
      ],
    );
    const doc = await one('SELECT doc_no FROM expenses WHERE id = $1', [row.id]);
    msg = `Pengeluaran ${doc.doc_no} tercatat sebagai draft dan menunggu persetujuan.`;
  } catch (e) {
    msg = cleanError(e);
    kind = 'err';
  }
  revalidatePath('/', 'layout');
  redirect(withMsg(target, msg, kind));
}

export async function createReceipt(formData) {
  const target = back(formData, '/penjualan');
  let msg;
  let kind = 'ok';
  try {
    const { user } = await actor('createReceipt');
    const company = await getCompany();
    const sale = String(formData.get('sale') || '');
    const cash = String(formData.get('cash') || '');
    if (!isUuid(sale) || !isUuid(cash)) throw new Error('Data penjualan atau rekening tidak valid');
    const kindVal = String(formData.get('kind') || '');
    if (!['booking_fee', 'dp', 'cicilan', 'pelunasan', 'pencairan_kpr', 'lainnya'].includes(kindVal)) {
      throw new Error('Jenis penerimaan tidak valid');
    }
    const amount = Number(String(formData.get('amount') || '').replace(/[^\d]/g, ''));
    const date = String(formData.get('date') || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('Tanggal tidak valid');
    const ref = String(formData.get('reference') || '').trim() || null;
    const row = await one('SELECT create_receipt($1,$2,$3,$4,$5,$6,$7,$8) AS id', [
      company.id, user, sale, date, kindVal, amount, cash, ref,
    ]);
    const doc = await one('SELECT doc_no FROM sales_payments WHERE id = $1', [row.id]);
    msg = `Penerimaan ${doc.doc_no} tercatat dan menunggu dicek staff keuangan.`;
  } catch (e) {
    msg = cleanError(e);
    kind = 'err';
  }
  revalidatePath('/', 'layout');
  redirect(withMsg(target, msg, kind));
}

export async function approveReceipt(formData) {
  const target = back(formData, '/penjualan');
  let msg;
  let kind = 'ok';
  try {
    const { user } = await actor('approveReceipt');
    const id = String(formData.get('id'));
    if (!isUuid(id)) throw new Error('ID tidak valid');
    await q('SELECT approve_receipt($1, $2)', [id, user]);
    msg = 'Penerimaan disetujui. Mutasi bank tercatat dan draft jurnal menunggu posting.';
  } catch (e) {
    msg = cleanError(e);
    kind = 'err';
  }
  revalidatePath('/', 'layout');
  redirect(withMsg(target, msg, kind));
}

export async function postJournal(formData) {
  const target = back(formData, '/jurnal');
  let msg;
  let kind = 'ok';
  try {
    const { user } = await actor('postJournal');
    const id = String(formData.get('id'));
    if (!isUuid(id)) throw new Error('ID tidak valid');
    await q('SELECT post_journal($1, $2)', [id, user]);
    const je = await one('SELECT doc_no FROM journal_entries WHERE id = $1', [id]);
    msg = `Jurnal ${je.doc_no} berhasil diposting.`;
  } catch (e) {
    msg = cleanError(e);
    kind = 'err';
  }
  revalidatePath('/', 'layout');
  redirect(withMsg(target, msg, kind));
}
