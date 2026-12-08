import Link from 'next/link';
import { q } from '@/lib/db';
import { isUuid } from '@/lib/db';
import { getRole } from '@/lib/session';
import { ROLES, canOpen } from '@/lib/roles';
import { rp, n, tgl, SOURCE_LABEL } from '@/lib/format';
import { PageHeader, Stat, NoAccess } from '@/components/ui';
import PrintButton from '@/components/PrintButton';

export default async function KasBank({ searchParams }) {
  const sp = await searchParams;
  const role = await getRole();
  if (!canOpen(role, '/kas-bank')) return <NoAccess roleLabel={ROLES[role].label} />;

  const akun = isUuid(sp?.akun) ? sp.akun : null;
  const [accounts, rows] = await Promise.all([
    q(`SELECT ca.id, ca.name, ca.kind, ca.bank_name, ca.account_no, a.code, b.balance
         FROM cash_accounts ca JOIN accounts a ON a.id = ca.account_id
         JOIN v_cash_balance b ON b.cash_account_id = ca.id ORDER BY ca.kind DESC, ca.name`),
    q(
      `SELECT * FROM (
         SELECT t.id, t.trx_date, t.created_at, t.description, t.source_type, t.amount_in, t.amount_out,
                ca.name AS account, p.code AS project,
                ca.opening_balance + sum(t.amount_in - t.amount_out)
                  OVER (PARTITION BY t.cash_account_id ORDER BY t.trx_date, t.created_at, t.id) AS running
           FROM cash_transactions t
           JOIN cash_accounts ca ON ca.id = t.cash_account_id
           LEFT JOIN projects p ON p.id = t.project_id
          WHERE ($1::uuid IS NULL OR t.cash_account_id = $1::uuid)
       ) x ORDER BY trx_date DESC, created_at DESC, id DESC LIMIT 200`,
      [akun],
    ),
  ]);

  const total = accounts.reduce((s, a) => s + n(a.balance), 0);
  const selected = accounts.find((a) => a.id === akun);

  return (
    <>
      <PageHeader title="Kas & Bank" subtitle="Saldo dan mutasi setiap rekening; terisi otomatis dari penerimaan, pengeluaran, dan transfer.">
        <PrintButton />
      </PageHeader>

      <div className="stats">
        <Stat label="Total kas dan bank" value={rp(total)} />
        {accounts.map((a) => (
          <Stat
            key={a.id}
            label={a.name}
            value={rp(a.balance)}
            hint={`${a.kind === 'bank' ? `${a.bank_name} · ` : ''}akun ${a.code}`}
          />
        ))}
      </div>

      <div className="card">
        <div className="card-head">
          <h2>Mutasi {selected ? selected.name : 'semua rekening'}</h2>
          <span className="small muted">{rows.length >= 200 ? '200 mutasi terakhir' : `${rows.length} mutasi`}</span>
        </div>
        <div className="filters">
          <Link href="/kas-bank" className={!akun ? 'chip active' : 'chip'}>Semua rekening</Link>
          {accounts.map((a) => (
            <Link key={a.id} href={`/kas-bank?akun=${a.id}`} className={akun === a.id ? 'chip active' : 'chip'}>
              {a.name}
            </Link>
          ))}
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Tanggal</th>
                <th>Keterangan</th>
                <th>Sumber</th>
                {!akun ? <th>Rekening</th> : null}
                <th className="num">Masuk</th>
                <th className="num">Keluar</th>
                <th className="num">Saldo rekening</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="nowrap">{tgl(r.trx_date)}</td>
                  <td>
                    {r.description}
                    {r.project ? <span className="small muted"> · {r.project}</span> : null}
                  </td>
                  <td className="small">{SOURCE_LABEL[r.source_type]}</td>
                  {!akun ? <td className="small">{r.account}</td> : null}
                  <td className="num" style={{ color: 'var(--good)' }}>{n(r.amount_in) > 0 ? rp(r.amount_in) : ''}</td>
                  <td className="num" style={{ color: 'var(--bad)' }}>{n(r.amount_out) > 0 ? rp(r.amount_out) : ''}</td>
                  <td className="num">{rp(r.running)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
