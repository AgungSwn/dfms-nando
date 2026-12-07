import Link from 'next/link';
import { q } from '@/lib/db';
import { getRole } from '@/lib/session';
import { ROLES, can, canOpen } from '@/lib/roles';
import { rp, rpShort, n, tgl, todayIso, SCOPE_LABEL } from '@/lib/format';
import { PageHeader, Stat, Status, Flash, NoAccess } from '@/components/ui';
import { approveExpense, createExpense } from '@/app/actions';

const STATUSES = [
  { key: '', label: 'Semua status' },
  { key: 'draft', label: 'Menunggu persetujuan' },
  { key: 'disetujui', label: 'Menunggu posting' },
  { key: 'diposting', label: 'Diposting' },
];

export default async function Pengeluaran({ searchParams }) {
  const sp = await searchParams;
  const role = await getRole();
  if (!canOpen(role, '/pengeluaran')) return <NoAccess roleLabel={ROLES[role].label} />;

  const projects = await q('SELECT id, code, name FROM projects ORDER BY code');
  const proyek = projects.find((p) => p.code === sp?.proyek) || null;
  const status = STATUSES.some((s) => s.key === sp?.status) ? sp.status : '';

  const [rows, totals, units, categories, cashAccounts, suppliers] = await Promise.all([
    q(
      `SELECT e.id, e.doc_no, e.exp_date, e.description, e.status, e.created_by, s.name AS supplier,
              l.scope, p.code AS project, u.unit_no, cc.name AS category, l.amount, ca.name AS account
         FROM expenses e
         JOIN expense_lines l ON l.expense_id = e.id
         JOIN cost_categories cc ON cc.id = l.category_id
         JOIN cash_accounts ca ON ca.id = e.cash_account_id
         LEFT JOIN suppliers s ON s.id = e.supplier_id
         LEFT JOIN projects p ON p.id = l.project_id
         LEFT JOIN units u ON u.id = l.unit_id
        WHERE ($1::uuid IS NULL OR l.project_id = $1::uuid)
          AND ($2 = '' OR e.status::text = $2)
        ORDER BY (e.status = 'draft') DESC, e.exp_date DESC, e.doc_no DESC
        LIMIT 150`,
      [proyek?.id ?? null, status],
    ),
    q(
      `SELECT l.scope, coalesce(sum(l.amount), 0) AS total
         FROM expense_lines l JOIN expenses e ON e.id = l.expense_id
        WHERE e.status = 'diposting' AND ($1::uuid IS NULL OR l.project_id = $1::uuid)
        GROUP BY l.scope`,
      [proyek?.id ?? null],
    ),
    q(`SELECT u.id, u.unit_no, p.code FROM units u JOIN projects p ON p.id = u.project_id ORDER BY p.code, u.unit_no`),
    q('SELECT id, name, default_scope FROM cost_categories ORDER BY default_scope, name'),
    q('SELECT id, name FROM cash_accounts WHERE is_active ORDER BY kind DESC, name'),
    q('SELECT id, name FROM suppliers ORDER BY name'),
  ]);

  const tot = Object.fromEntries(totals.map((t) => [t.scope, n(t.total)]));
  const drafts = rows.filter((r) => r.status === 'draft').length;
  const qs = (o) => {
    const p = new URLSearchParams();
    const pr = o.proyek !== undefined ? o.proyek : proyek?.code;
    const st = o.status !== undefined ? o.status : status;
    if (pr) p.set('proyek', pr);
    if (st) p.set('status', st);
    const s = p.toString();
    return `/pengeluaran${s ? `?${s}` : ''}`;
  };
  const back = qs({});

  return (
    <>
      <PageHeader
        title="Pengeluaran"
        subtitle="Biaya dicatat per kavling (langsung), per proyek (bersama), atau kantor. Disetujui → mutasi kas → draft jurnal."
      />
      <Flash sp={sp} />

      <div className="stats">
        <Stat label="Biaya langsung kavling" value={rpShort(tot.kavling)} hint="diposting" />
        <Stat label="Biaya bersama proyek" value={rpShort(tot.proyek)} hint="jalan, saluran, listrik, fasum" />
        {!proyek ? <Stat label="Biaya kantor" value={rpShort(tot.perusahaan)} hint="gaji, administrasi, pemasaran" /> : null}
        <Stat label="Menunggu persetujuan" value={String(drafts)} tone={drafts ? 'warn' : undefined} hint="pengeluaran draft" />
      </div>

      {can(role, 'createExpense') ? (
        <details className="form-panel">
          <summary>+ Catat pengeluaran baru</summary>
          <div className="form-body">
            <form action={createExpense}>
              <input type="hidden" name="back" value={back} />
              <div className="form-grid">
                <div className="field">
                  <label htmlFor="date">Tanggal</label>
                  <input id="date" name="date" type="date" defaultValue={todayIso()} required />
                </div>
                <div className="field">
                  <label htmlFor="scope">Cakupan biaya</label>
                  <select id="scope" name="scope" defaultValue="kavling">
                    <option value="kavling">Kavling (biaya langsung)</option>
                    <option value="proyek">Proyek (biaya bersama)</option>
                    <option value="perusahaan">Kantor (biaya umum)</option>
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="unit">Kavling (jika cakupan kavling)</label>
                  <select id="unit" name="unit" defaultValue="">
                    <option value="">— pilih kavling —</option>
                    {units.map((u) => (
                      <option key={u.id} value={u.id}>{u.code} · {u.unit_no}</option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="project">Proyek (jika cakupan proyek)</label>
                  <select id="project" name="project" defaultValue={proyek?.id || ''}>
                    <option value="">— pilih proyek —</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="category">Kategori biaya</label>
                  <select id="category" name="category" required>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>{c.name} ({SCOPE_LABEL[c.default_scope]})</option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="amount">Nominal (Rp)</label>
                  <input id="amount" name="amount" inputMode="numeric" placeholder="contoh 18500000" required />
                </div>
                <div className="field">
                  <label htmlFor="cash">Dibayar dari</label>
                  <select id="cash" name="cash">
                    {cashAccounts.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="supplier">Supplier (opsional)</label>
                  <select id="supplier" name="supplier" defaultValue="">
                    <option value="">—</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                </div>
                <div className="field wide">
                  <label htmlFor="description">Keterangan</label>
                  <input id="description" name="description" placeholder="contoh: Rangka atap dan genteng B-10" required />
                </div>
              </div>
              <div className="form-actions">
                <button className="btn" type="submit">Simpan sebagai draft</button>
                <span className="small muted">Direktur atau manager keuangan menyetujui; pembuat tidak bisa menyetujui sendiri.</span>
              </div>
            </form>
          </div>
        </details>
      ) : null}

      <div className="card">
        <div className="filters">
          <Link href={qs({ proyek: '' })} className={!proyek ? 'chip active' : 'chip'}>Semua proyek</Link>
          {projects.map((p) => (
            <Link key={p.id} href={qs({ proyek: p.code })} className={proyek?.id === p.id ? 'chip active' : 'chip'}>
              {p.name}
            </Link>
          ))}
          <span style={{ width: 12 }} />
          {STATUSES.map((s) => (
            <Link key={s.key || 'all'} href={qs({ status: s.key })} className={status === s.key ? 'chip active' : 'chip'}>
              {s.label}
            </Link>
          ))}
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>No.</th><th>Tanggal</th><th>Keterangan</th><th>Cakupan</th><th>Kategori</th>
                <th className="num">Nominal</th><th>Status</th><th />
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="nowrap">{r.doc_no}</td>
                  <td className="nowrap">{tgl(r.exp_date)}</td>
                  <td>
                    {r.description}
                    <div className="small muted">{r.supplier || 'tanpa supplier'} · {r.account}</div>
                  </td>
                  <td className="small">
                    {r.scope === 'kavling' ? `${r.project} · ${r.unit_no}` : r.scope === 'proyek' ? `${r.project} (bersama)` : 'Kantor'}
                  </td>
                  <td className="small">{r.category}</td>
                  <td className="num">{rp(r.amount)}</td>
                  <td><Status value={r.status} /></td>
                  <td className="num">
                    {r.status === 'draft' && can(role, 'approveExpense') ? (
                      <form action={approveExpense}>
                        <input type="hidden" name="id" value={r.id} />
                        <input type="hidden" name="back" value={back} />
                        <button className="btn small good" type="submit">Setujui</button>
                      </form>
                    ) : r.status === 'disetujui' ? (
                      <Link href="/jurnal?status=draft" className="small">ke jurnal</Link>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {rows.length >= 150 ? <p className="note">Menampilkan 150 pengeluaran terbaru.</p> : null}
      </div>
    </>
  );
}
