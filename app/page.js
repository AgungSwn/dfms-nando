import Link from 'next/link';
import { q, one } from '@/lib/db';
import { getRole } from '@/lib/session';
import { ROLES, can } from '@/lib/roles';
import { rp, rpShort, n, num, tgl, bulan, SOURCE_LABEL } from '@/lib/format';
import { PageHeader, Stat, Flash } from '@/components/ui';

export default async function Dashboard({ searchParams }) {
  const sp = await searchParams;
  const role = await getRole();
  const finance = can(role, 'seeFinance');

  const asOf = await one(
    "SELECT to_char(coalesce(max(trx_date), current_date), 'YYYY-MM-DD') AS d FROM cash_transactions",
  );
  const asOfDate = asOf?.d;

  const [cash, month, piutang, units, monthly, pending, recent] = await Promise.all([
    q('SELECT name, kind, balance FROM v_cash_balance ORDER BY kind DESC, name'),
    one(
      `SELECT coalesce(sum(amount_in) FILTER (WHERE source_type = 'penerimaan'), 0) AS inn,
              coalesce(sum(amount_out) FILTER (WHERE source_type = 'pengeluaran'), 0) AS outt
         FROM cash_transactions WHERE trx_date >= date_trunc('month', $1::date)`,
      [asOfDate],
    ),
    one(`SELECT coalesce(sum(receivable), 0) AS total, count(*) AS n
           FROM v_unit_card WHERE sale_id IS NOT NULL AND receivable > 0`),
    q(`SELECT p.code, p.name, count(*) AS total,
              count(*) FILTER (WHERE u.sale_status = 'tersedia') AS tersedia,
              count(*) FILTER (WHERE u.sale_status IN ('terjual','dipesan')) AS terjual,
              count(*) FILTER (WHERE u.sale_status = 'serah_terima') AS serah_terima
         FROM units u JOIN projects p ON p.id = u.project_id GROUP BY p.code, p.name ORDER BY p.code`),
    q(`SELECT to_char(date_trunc('month', trx_date), 'YYYY-MM') AS m,
              coalesce(sum(amount_in) FILTER (WHERE source_type = 'penerimaan'), 0) AS inn,
              coalesce(sum(amount_out) FILTER (WHERE source_type = 'pengeluaran'), 0) AS outt
         FROM cash_transactions GROUP BY 1 ORDER BY 1`),
    one(`SELECT (SELECT count(*) FROM expenses WHERE status = 'draft') AS exp_draft,
                (SELECT count(*) FROM sales_payments WHERE status = 'draft') AS rc_draft,
                (SELECT count(*) FROM journal_entries WHERE status = 'draft') AS je_draft`),
    q(`SELECT t.trx_date, t.description, t.source_type, t.amount_in, t.amount_out, ca.name AS account
         FROM cash_transactions t JOIN cash_accounts ca ON ca.id = t.cash_account_id
        WHERE t.source_type <> 'saldo_awal'
        ORDER BY t.trx_date DESC, t.created_at DESC LIMIT 8`),
  ]);

  const totalCash = cash.reduce((s, r) => s + n(r.balance), 0);
  const maxBar = Math.max(1, ...monthly.map((m) => Math.max(n(m.inn), n(m.outt))));
  const totalUnits = units.reduce((s, u) => s + n(u.total), 0);
  const soldUnits = units.reduce((s, u) => s + n(u.terjual) + n(u.serah_terima), 0);

  return (
    <>
      <PageHeader
        title={`Selamat datang, ${ROLES[role].label}`}
        subtitle={`Posisi keuangan per ${tgl(asOfDate)} · semua proyek`}
      />
      <Flash sp={sp} />

      <div className="stats">
        {finance ? <Stat label="Saldo kas dan bank" value={rpShort(totalCash)} hint={`${cash.length} rekening`} /> : null}
        {finance ? (
          <Stat label={`Penerimaan ${bulan(asOfDate.slice(0, 7))}`} value={rpShort(month.inn)} tone="good" hint="dari konsumen" />
        ) : null}
        {finance ? (
          <Stat label={`Pengeluaran ${bulan(asOfDate.slice(0, 7))}`} value={rpShort(month.outt)} tone="warn" hint="proyek dan kantor" />
        ) : null}
        <Stat label="Piutang konsumen" value={rpShort(piutang.total)} hint={`${num(piutang.n)} kavling belum lunas`} />
        <Stat label="Kavling terjual" value={`${num(soldUnits)} / ${num(totalUnits)}`} hint={`${Math.round((soldUnits / Math.max(1, totalUnits)) * 100)}% dari total kavling`} />
      </div>

      <div className="grid grid-3">
        {finance ? (
          <div className="card">
            <div className="card-head">
              <h2>Penerimaan dan pengeluaran per bulan</h2>
              <div className="legend">
                <span><i style={{ background: 'var(--good)' }} />Penerimaan</span>
                <span><i style={{ background: '#e07a5f' }} />Pengeluaran</span>
              </div>
            </div>
            <div className="bars">
              {monthly.map((m) => (
                <div className="bar-group" key={m.m}>
                  <div className="bar-pair">
                    <div className="bar in" style={{ height: `${(n(m.inn) / maxBar) * 100}%` }} title={`Penerimaan ${rp(m.inn)}`} />
                    <div className="bar out" style={{ height: `${(n(m.outt) / maxBar) * 100}%` }} title={`Pengeluaran ${rp(m.outt)}`} />
                  </div>
                </div>
              ))}
            </div>
            <div className="bar-labels">
              {monthly.map((m) => (
                <div key={m.m}>
                  {bulan(m.m)}
                  <br />
                  <span className="small">{rpShort(m.inn)} / {rpShort(m.outt)}</span>
                </div>
              ))}
            </div>
            <p className="note">Bulan terakhir dihitung sampai {tgl(asOfDate)}. Transfer antar rekening dan saldo awal tidak dihitung.</p>
          </div>
        ) : (
          <div className="card">
            <h2>Status kavling per proyek</h2>
            <UnitTable units={units} />
          </div>
        )}

        <div className="card">
          <h2>Perlu tindakan</h2>
          <table>
            <tbody>
              <tr>
                <td>Pengeluaran menunggu persetujuan</td>
                <td className="num"><Link href="/pengeluaran?status=draft">{num(pending.exp_draft)}</Link></td>
              </tr>
              <tr>
                <td>Penerimaan menunggu dicek</td>
                <td className="num"><Link href="/penjualan">{num(pending.rc_draft)}</Link></td>
              </tr>
              <tr>
                <td>Jurnal menunggu posting</td>
                <td className="num"><Link href="/jurnal?status=draft">{num(pending.je_draft)}</Link></td>
              </tr>
            </tbody>
          </table>
          {finance ? (
            <>
              <h3 style={{ marginTop: 18 }}>Saldo per rekening</h3>
              <table>
                <tbody>
                  {cash.map((c) => (
                    <tr key={c.name}>
                      <td>{c.name}</td>
                      <td className="num">{rp(c.balance)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          ) : null}
        </div>
      </div>

      {finance ? (
        <div className="grid grid-2" style={{ marginTop: 16 }}>
          <div className="card">
            <h2>Status kavling per proyek</h2>
            <UnitTable units={units} />
          </div>
          <div className="card">
            <div className="card-head">
              <h2>Mutasi terakhir</h2>
              <Link href="/kas-bank" className="small">Lihat semua</Link>
            </div>
            <div className="table-wrap">
              <table>
                <tbody>
                  {recent.map((r, i) => (
                    <tr key={i}>
                      <td className="nowrap small">{tgl(r.trx_date)}</td>
                      <td>
                        {r.description}
                        <div className="small muted">{SOURCE_LABEL[r.source_type]} · {r.account}</div>
                      </td>
                      <td className="num" style={{ color: n(r.amount_in) > 0 ? 'var(--good)' : 'var(--bad)' }}>
                        {n(r.amount_in) > 0 ? `+${rp(r.amount_in)}` : `−${rp(r.amount_out)}`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}

function UnitTable({ units }) {
  return (
    <table>
      <thead>
        <tr>
          <th>Proyek</th>
          <th className="num">Total</th>
          <th className="num">Tersedia</th>
          <th className="num">Terjual</th>
          <th className="num">Serah terima</th>
        </tr>
      </thead>
      <tbody>
        {units.map((u) => (
          <tr key={u.code}>
            <td>
              <Link href={`/penjualan?proyek=${u.code}`}>{u.name}</Link>
            </td>
            <td className="num">{num(u.total)}</td>
            <td className="num">{num(u.tersedia)}</td>
            <td className="num">{num(u.terjual)}</td>
            <td className="num">{num(u.serah_terima)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
