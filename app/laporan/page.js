import Link from 'next/link';
import { q, one } from '@/lib/db';
import { getRole } from '@/lib/session';
import { ROLES, can, canOpen } from '@/lib/roles';
import { rp, n, tgl, bulan, KIND_LABEL } from '@/lib/format';
import { PageHeader, Tabs, NoAccess, Status } from '@/components/ui';
import PrintButton from '@/components/PrintButton';

const ALL_TABS = [
  { key: 'laba-rugi', label: 'Laba rugi per proyek', finance: true },
  { key: 'neraca', label: 'Neraca', finance: true },
  { key: 'neraca-saldo', label: 'Neraca saldo', finance: true },
  { key: 'biaya-kavling', label: 'Biaya & margin per kavling', finance: false },
  { key: 'penerimaan', label: 'Rekap penerimaan', finance: true },
];

export default async function Laporan({ searchParams }) {
  const sp = await searchParams;
  const role = await getRole();
  if (!canOpen(role, '/laporan')) return <NoAccess roleLabel={ROLES[role].label} />;
  const finance = can(role, 'seeFinance');
  const tabs = ALL_TABS.filter((t) => finance || !t.finance);
  const tab = tabs.find((t) => t.key === sp?.tab)?.key || tabs[0].key;

  const range = await one(
    `SELECT to_char(min(entry_date), 'YYYY-MM-DD') AS a, to_char(max(entry_date), 'YYYY-MM-DD') AS b
       FROM journal_entries WHERE status IN ('diposting','dibalik')`,
  );

  return (
    <>
      <PageHeader title="Laporan" subtitle={`Dari jurnal yang sudah diposting · ${tgl(range?.a)} s.d. ${tgl(range?.b)}`}>
        <PrintButton />
      </PageHeader>
      <Tabs items={tabs.map((t) => ({ ...t, href: `/laporan?tab=${t.key}` }))} active={tab} />
      {tab === 'laba-rugi' ? <LabaRugi /> : null}
      {tab === 'neraca' ? <Neraca asOf={range?.b} /> : null}
      {tab === 'neraca-saldo' ? <NeracaSaldo /> : null}
      {tab === 'biaya-kavling' ? <BiayaKavling proyekCode={sp?.proyek} /> : null}
      {tab === 'penerimaan' ? <RekapPenerimaan /> : null}
    </>
  );
}

async function LabaRugi() {
  const [projects, rows] = await Promise.all([
    q('SELECT id, code, name FROM projects ORDER BY code'),
    q(`SELECT a.code, a.name, a.type, jl.project_id, sum(jl.credit - jl.debit) AS amt
         FROM journal_lines jl
         JOIN journal_entries je ON je.id = jl.entry_id AND je.status IN ('diposting','dibalik')
         JOIN accounts a ON a.id = jl.account_id
        WHERE a.type IN ('pendapatan','beban')
        GROUP BY a.code, a.name, a.type, jl.project_id ORDER BY a.code`),
  ]);
  const cols = [...projects.map((p) => ({ id: p.id, label: p.name })), { id: null, label: 'Kantor' }];
  const accounts = [];
  const byAcc = {};
  for (const r of rows) {
    if (!byAcc[r.code]) {
      byAcc[r.code] = { code: r.code, name: r.name, type: r.type, v: {} };
      accounts.push(byAcc[r.code]);
    }
    byAcc[r.code].v[r.project_id ?? 'null'] = n(r.amt);
  }
  const val = (acc, colId) => acc.v[colId ?? 'null'] || 0;
  const sumGroup = (filter, colId) =>
    accounts.filter(filter).reduce((s, a) => s + (colId === 'total' ? Object.values(a.v).reduce((x, y) => x + y, 0) : val(a, colId)), 0);
  const isRev = (a) => a.type === 'pendapatan';
  const isCogs = (a) => a.code.startsWith('5');
  const isOpex = (a) => a.type === 'beban' && !a.code.startsWith('5');
  const allCols = [...cols, { id: 'total', label: 'Total' }];
  const cell = (v, key) => <td key={key} className="num">{v ? rp(v) : '—'}</td>;
  const rowFor = (a, sign) => (
    <tr key={a.code}>
      <td className="indent">{a.code} · {a.name}</td>
      {allCols.map((c) => cell(sign * (c.id === 'total' ? Object.values(a.v).reduce((x, y) => x + y, 0) : val(a, c.id)), String(c.id)))}
    </tr>
  );
  const sumRow = (label, fn, cls) => (
    <tr className={cls}>
      <td>{label}</td>
      {allCols.map((c) => <td key={String(c.id)} className="num">{rp(fn(c.id))}</td>)}
    </tr>
  );
  const rev = (c) => sumGroup(isRev, c);
  const cogs = (c) => -sumGroup(isCogs, c);
  const opex = (c) => -sumGroup(isOpex, c);

  return (
    <div className="card">
      <div className="card-head">
        <h2>Laba rugi per proyek</h2>
        <span className="small muted">Pendapatan dan HPP diakui saat serah terima kavling</span>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr><th>Akun</th>{allCols.map((c) => <th key={String(c.id)} className="num">{c.label}</th>)}</tr>
          </thead>
          <tbody>
            <tr className="group"><td colSpan={allCols.length + 1}>Pendapatan</td></tr>
            {accounts.filter(isRev).map((a) => rowFor(a, 1))}
            <tr className="group"><td colSpan={allCols.length + 1}>Harga pokok penjualan</td></tr>
            {accounts.filter(isCogs).map((a) => rowFor(a, -1))}
            {sumRow('Laba kotor', (c) => rev(c) - cogs(c), 'subtotal')}
            <tr>
              <td className="indent small muted">Margin kotor</td>
              {allCols.map((c) => (
                <td key={String(c.id)} className="num small muted">
                  {rev(c.id) ? `${Math.round(((rev(c.id) - cogs(c.id)) / rev(c.id)) * 100)}%` : '—'}
                </td>
              ))}
            </tr>
            <tr className="group"><td colSpan={allCols.length + 1}>Beban usaha</td></tr>
            {accounts.filter(isOpex).map((a) => rowFor(a, -1))}
            {sumRow('Laba (rugi) bersih', (c) => rev(c) - cogs(c) - opex(c), 'total')}
          </tbody>
        </table>
      </div>
      <p className="note">Beban kantor tidak dialokasikan ke proyek. Angka belum memperhitungkan pajak.</p>
    </div>
  );
}

async function Neraca({ asOf }) {
  const rows = await q(`SELECT a.code, a.name, a.type, sum(jl.debit - jl.credit) AS bal
                          FROM journal_lines jl
                          JOIN journal_entries je ON je.id = jl.entry_id AND je.status IN ('diposting','dibalik')
                          JOIN accounts a ON a.id = jl.account_id
                         GROUP BY a.code, a.name, a.type ORDER BY a.code`);
  const pick = (t) => rows.filter((r) => r.type === t && Math.abs(n(r.bal)) >= 0.5);
  const assets = pick('aset');
  const liab = pick('liabilitas');
  const equity = pick('ekuitas');
  const profit = -rows.filter((r) => r.type === 'pendapatan' || r.type === 'beban').reduce((s, r) => s + n(r.bal), 0);
  const tA = assets.reduce((s, r) => s + n(r.bal), 0);
  const tL = liab.reduce((s, r) => s - n(r.bal), 0);
  const tE = equity.reduce((s, r) => s - n(r.bal), 0) + profit;
  const ok = Math.abs(tA - (tL + tE)) < 1;

  return (
    <div className="grid grid-2">
      <div className="card">
        <h2>Aset</h2>
        <table>
          <tbody>
            {assets.map((r) => (
              <tr key={r.code}><td>{r.code} · {r.name}</td><td className="num">{rp(r.bal)}</td></tr>
            ))}
            <tr className="total"><td>Total aset</td><td className="num">{rp(tA)}</td></tr>
          </tbody>
        </table>
      </div>
      <div className="card">
        <h2>Liabilitas dan ekuitas</h2>
        <table>
          <tbody>
            <tr className="group"><td colSpan={2}>Liabilitas</td></tr>
            {liab.map((r) => (
              <tr key={r.code}><td className="indent">{r.code} · {r.name}</td><td className="num">{rp(-n(r.bal))}</td></tr>
            ))}
            <tr className="subtotal"><td>Total liabilitas</td><td className="num">{rp(tL)}</td></tr>
            <tr className="group"><td colSpan={2}>Ekuitas</td></tr>
            {equity.map((r) => (
              <tr key={r.code}><td className="indent">{r.code} · {r.name}</td><td className="num">{rp(-n(r.bal))}</td></tr>
            ))}
            <tr><td className="indent">Laba tahun berjalan</td><td className="num">{rp(profit)}</td></tr>
            <tr className="subtotal"><td>Total ekuitas</td><td className="num">{rp(tE)}</td></tr>
            <tr className="total"><td>Total liabilitas dan ekuitas</td><td className="num">{rp(tL + tE)}</td></tr>
          </tbody>
        </table>
        <p className={ok ? 'note check-ok' : 'note check-bad'}>
          {ok ? `Seimbang per ${tgl(asOf)}` : `Tidak seimbang: selisih ${rp(tA - tL - tE)}`}
        </p>
      </div>
    </div>
  );
}

async function NeracaSaldo() {
  const rows = await q(`SELECT code, name, type, sum(debit) AS d, sum(credit) AS k
                          FROM v_trial_balance GROUP BY code, name, type ORDER BY code`);
  const td = rows.reduce((s, r) => s + n(r.d), 0);
  const tk = rows.reduce((s, r) => s + n(r.k), 0);
  return (
    <div className="card">
      <div className="card-head">
        <h2>Neraca saldo</h2>
        <span className={Math.abs(td - tk) < 1 ? 'check-ok small' : 'check-bad small'}>
          {Math.abs(td - tk) < 1 ? 'Debit = kredit' : `Selisih ${rp(td - tk)}`}
        </span>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr><th>Akun</th><th>Kelompok</th><th className="num">Mutasi debit</th><th className="num">Mutasi kredit</th><th className="num">Saldo</th></tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const bal = n(r.d) - n(r.k);
              return (
                <tr key={r.code}>
                  <td>{r.code} · {r.name}</td>
                  <td className="small muted">{r.type}</td>
                  <td className="num">{rp(r.d)}</td>
                  <td className="num">{rp(r.k)}</td>
                  <td className="num">{bal >= 0 ? `${rp(bal)} D` : `${rp(-bal)} K`}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr><td colSpan={2}>Total</td><td className="num">{rp(td)}</td><td className="num">{rp(tk)}</td><td /></tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}

async function BiayaKavling({ proyekCode }) {
  const projects = await q('SELECT id, code, name, shared_cost_basis FROM projects ORDER BY code');
  const active = projects.find((p) => p.code === proyekCode) || projects[0];
  const rows = await q(
    `WITH land AS (
        SELECT jl.project_id, sum(jl.debit) AS total
          FROM journal_lines jl JOIN accounts a ON a.id = jl.account_id
          JOIN journal_entries je ON je.id = jl.entry_id AND je.status IN ('diposting','dibalik')
         WHERE a.code = '1-1400' GROUP BY jl.project_id),
      basis AS (SELECT project_id, count(*) AS cnt, sum(land_area) AS la FROM units GROUP BY project_id)
     SELECT u.unit_no, u.sale_status, c.net_price, c.customer, vc.direct_cost, vc.shared_cost_alloc,
            round(coalesce(l.total, 0) * CASE WHEN p.shared_cost_basis = 'luas_tanah' AND b.la > 0
                  THEN u.land_area / b.la ELSE 1.0 / b.cnt END, 0) AS land_alloc
       FROM units u
       JOIN projects p ON p.id = u.project_id
       JOIN basis b ON b.project_id = u.project_id
       JOIN v_unit_cost vc ON vc.unit_id = u.id
       JOIN v_unit_card c ON c.unit_id = u.id
       LEFT JOIN land l ON l.project_id = u.project_id
      WHERE u.project_id = $1 ORDER BY u.unit_no`,
    [active.id],
  );
  const t = { price: 0, direct: 0, shared: 0, land: 0 };
  const sold = rows.filter((r) => r.net_price);
  for (const r of sold) {
    t.price += n(r.net_price);
    t.direct += n(r.direct_cost);
    t.shared += n(r.shared_cost_alloc);
    t.land += n(r.land_alloc);
  }
  const tCost = t.direct + t.shared + t.land;

  return (
    <div className="card">
      <div className="card-head">
        <h2>Biaya dan margin sementara per kavling</h2>
        <span className="small muted">Dasar alokasi biaya bersama: {active.shared_cost_basis === 'luas_tanah' ? 'luas tanah' : 'jumlah unit'}</span>
      </div>
      <div className="filters">
        {projects.map((p) => (
          <Link key={p.id} href={`/laporan?tab=biaya-kavling&proyek=${p.code}`} className={p.id === active.id ? 'chip active' : 'chip'}>
            {p.name}
          </Link>
        ))}
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Kavling</th><th>Status</th><th className="num">Harga net</th><th className="num">Biaya langsung</th>
              <th className="num">Porsi bersama</th><th className="num">Porsi tanah</th><th className="num">Total biaya</th>
              <th className="num">Margin sementara</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const cost = n(r.direct_cost) + n(r.shared_cost_alloc) + n(r.land_alloc);
              const margin = r.net_price ? n(r.net_price) - cost : null;
              return (
                <tr key={r.unit_no}>
                  <td>{r.unit_no}<div className="small muted">{r.customer || ''}</div></td>
                  <td><Status value={r.sale_status} /></td>
                  <td className="num">{r.net_price ? rp(r.net_price) : '—'}</td>
                  <td className="num">{rp(r.direct_cost)}</td>
                  <td className="num">{rp(r.shared_cost_alloc)}</td>
                  <td className="num">{rp(r.land_alloc)}</td>
                  <td className="num">{rp(cost)}</td>
                  <td className="num" style={{ color: margin === null ? undefined : margin >= 0 ? 'var(--good)' : 'var(--bad)' }}>
                    {margin === null ? '—' : `${rp(margin)} (${Math.round((margin / n(r.net_price)) * 100)}%)`}
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={2}>Total kavling terjual ({sold.length})</td>
              <td className="num">{rp(t.price)}</td>
              <td className="num">{rp(t.direct)}</td>
              <td className="num">{rp(t.shared)}</td>
              <td className="num">{rp(t.land)}</td>
              <td className="num">{rp(tCost)}</td>
              <td className="num">{rp(t.price - tCost)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="note">
        Margin sementara memakai biaya aktual sampai hari ini. Kavling yang belum selesai dibangun akan menurunkan margin
        seiring bertambahnya biaya.
      </p>
    </div>
  );
}

async function RekapPenerimaan() {
  const [rows, byProject] = await Promise.all([
    q(`SELECT to_char(date_trunc('month', pay_date), 'YYYY-MM') AS m, kind, sum(amount) AS total
         FROM sales_payments WHERE status = 'diposting' GROUP BY 1, 2 ORDER BY 1`),
    q(`SELECT pr.name, s.method, count(DISTINCT s.id) AS sales, sum(p.amount) AS total
         FROM sales_payments p JOIN sales s ON s.id = p.sale_id JOIN projects pr ON pr.id = s.project_id
        WHERE p.status = 'diposting' GROUP BY pr.name, s.method ORDER BY pr.name, s.method`),
  ]);
  const months = [...new Set(rows.map((r) => r.m))];
  const kinds = Object.keys(KIND_LABEL).filter((k) => rows.some((r) => r.kind === k));
  const get = (m, k) => n(rows.find((r) => r.m === m && r.kind === k)?.total);
  const methodLabel = { kpr: 'KPR', tunai: 'Tunai', cicilan: 'Cicilan' };

  return (
    <>
      <div className="card">
        <h2>Penerimaan per bulan dan jenis</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>Jenis</th>{months.map((m) => <th key={m} className="num">{bulan(m)}</th>)}<th className="num">Total</th></tr>
            </thead>
            <tbody>
              {kinds.map((k) => (
                <tr key={k}>
                  <td>{KIND_LABEL[k]}</td>
                  {months.map((m) => <td key={m} className="num">{get(m, k) ? rp(get(m, k)) : '—'}</td>)}
                  <td className="num">{rp(months.reduce((s, m) => s + get(m, k), 0))}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td>Total</td>
                {months.map((m) => <td key={m} className="num">{rp(kinds.reduce((s, k) => s + get(m, k), 0))}</td>)}
                <td className="num">{rp(rows.reduce((s, r) => s + n(r.total), 0))}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
      <div className="card">
        <h2>Penerimaan per proyek dan metode</h2>
        <table>
          <thead><tr><th>Proyek</th><th>Metode</th><th className="num">Jumlah penjualan</th><th className="num">Diterima</th></tr></thead>
          <tbody>
            {byProject.map((r, i) => (
              <tr key={i}><td>{r.name}</td><td>{methodLabel[r.method]}</td><td className="num">{n(r.sales)}</td><td className="num">{rp(r.total)}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
