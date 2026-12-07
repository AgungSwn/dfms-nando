import Link from 'next/link';
import { q } from '@/lib/db';
import { getRole } from '@/lib/session';
import { can } from '@/lib/roles';
import { rp, rpShort, n, num, tgl, METHOD_LABEL, KIND_LABEL } from '@/lib/format';
import { PageHeader, Stat, Status, Progress, Flash } from '@/components/ui';
import { approveReceipt } from '@/app/actions';

export default async function Penjualan({ searchParams }) {
  const sp = await searchParams;
  const role = await getRole();
  const projects = await q('SELECT id, code, name, location FROM projects ORDER BY code');
  const active = projects.find((p) => p.code === sp?.proyek) || projects[0];
  if (!active) return <div className="card empty">Belum ada proyek.</div>;

  const [units, summary, drafts] = await Promise.all([
    q(
      `SELECT c.unit_id, c.unit_no, c.sale_status, c.sale_id, c.sale_no, c.customer, c.method,
              c.net_price, c.received, c.receivable, ht.name AS house_type, u.list_price
         FROM v_unit_card c JOIN units u ON u.id = c.unit_id
         LEFT JOIN house_types ht ON ht.id = u.house_type_id
        WHERE c.project_id = $1 ORDER BY c.unit_no`,
      [active.id],
    ),
    q(
      `SELECT count(*) FILTER (WHERE s.id IS NOT NULL) AS sold,
              coalesce(sum(s.net_price), 0) AS sales_value,
              (SELECT coalesce(sum(p.amount), 0) FROM sales_payments p JOIN sales s2 ON s2.id = p.sale_id
                WHERE s2.project_id = $1 AND p.status = 'diposting') AS received
         FROM units u LEFT JOIN sales s ON s.unit_id = u.id AND s.status <> 'batal'
        WHERE u.project_id = $1`,
      [active.id],
    ),
    q(
      `SELECT p.id, p.doc_no, p.pay_date, p.kind, p.amount, p.status, p.created_by, u.unit_no, c.full_name
         FROM sales_payments p JOIN sales s ON s.id = p.sale_id JOIN units u ON u.id = s.unit_id
         JOIN customers c ON c.id = s.customer_id
        WHERE p.status IN ('draft','disetujui') ORDER BY p.pay_date, p.doc_no`,
    ),
  ]);

  const s = summary[0];
  const sold = units.filter((u) => u.sale_id);
  const piutang = sold.reduce((t, u) => t + Math.max(0, n(u.receivable)), 0);

  return (
    <>
      <PageHeader title="Penjualan & Kavling" subtitle={`${active.name} · ${active.location}`} />
      <Flash sp={sp} />

      <div className="filters">
        {projects.map((p) => (
          <Link key={p.id} href={`/penjualan?proyek=${p.code}`} className={p.id === active.id ? 'chip active' : 'chip'}>
            {p.name}
          </Link>
        ))}
      </div>

      <div className="stats">
        <Stat label="Kavling terjual" value={`${num(s.sold)} / ${num(units.length)}`} />
        <Stat label="Nilai penjualan" value={rpShort(s.sales_value)} />
        <Stat label="Sudah diterima" value={rpShort(s.received)} tone="good" />
        <Stat label="Sisa piutang" value={rpShort(piutang)} tone="warn" />
      </div>

      {drafts.length ? (
        <div className="card">
          <div className="card-head">
            <h2>Penerimaan menunggu proses</h2>
            <span className="small muted">semua proyek</span>
          </div>
          <table>
            <thead>
              <tr>
                <th>No.</th><th>Tanggal</th><th>Kavling</th><th>Konsumen</th><th>Jenis</th>
                <th className="num">Nominal</th><th>Status</th><th />
              </tr>
            </thead>
            <tbody>
              {drafts.map((d) => (
                <tr key={d.id}>
                  <td className="nowrap">{d.doc_no}</td>
                  <td className="nowrap">{tgl(d.pay_date)}</td>
                  <td>{d.unit_no}</td>
                  <td>{d.full_name}</td>
                  <td>{KIND_LABEL[d.kind]}</td>
                  <td className="num">{rp(d.amount)}</td>
                  <td><Status value={d.status} /></td>
                  <td className="num">
                    {d.status === 'draft' && can(role, 'approveReceipt') ? (
                      <form action={approveReceipt}>
                        <input type="hidden" name="id" value={d.id} />
                        <input type="hidden" name="back" value={`/penjualan?proyek=${active.code}`} />
                        <button className="btn small good" type="submit">Cek &amp; setujui</button>
                      </form>
                    ) : d.status === 'disetujui' ? (
                      <span className="small muted">menunggu posting jurnal</span>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      <div className="card">
        <div className="card-head">
          <h2>Peta kavling</h2>
          <span className="small muted">Klik kavling untuk membuka kartu kavling</span>
        </div>
        <div className="legend-inline">
          <span><i className="sw" style={{ background: '#f8fafc' }} />Tersedia</span>
          <span><i className="sw" style={{ background: 'var(--accent-soft)' }} />Terjual (persen = sudah dibayar)</span>
          <span><i className="sw" style={{ background: 'var(--good-soft)' }} />Serah terima</span>
        </div>
        <div className="unit-grid">
          {units.map((u) => {
            const paid = u.sale_id ? n(u.received) / Math.max(1, n(u.net_price)) : null;
            return (
              <Link key={u.unit_id} href={`/penjualan/${u.unit_id}`} className={`unit u-${u.sale_status}`}>
                <b>{u.unit_no}</b>
                {paid === null ? 'tersedia' : `${Math.round(paid * 100)}%`}
              </Link>
            );
          })}
        </div>
      </div>

      <div className="card">
        <h2>Daftar penjualan</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Kavling</th><th>Konsumen</th><th>Metode</th><th>Status</th>
                <th className="num">Harga net</th><th className="num">Diterima</th>
                <th className="num">Sisa piutang</th><th>Pembayaran</th>
              </tr>
            </thead>
            <tbody>
              {sold.map((u) => (
                <tr key={u.unit_id}>
                  <td><Link href={`/penjualan/${u.unit_id}`}>{u.unit_no}</Link><div className="small muted">{u.house_type}</div></td>
                  <td>{u.customer}<div className="small muted">{u.sale_no}</div></td>
                  <td>{METHOD_LABEL[u.method]}</td>
                  <td><Status value={u.sale_status} /></td>
                  <td className="num">{rp(u.net_price)}</td>
                  <td className="num">{rp(u.received)}</td>
                  <td className="num">{rp(u.receivable)}</td>
                  <td><Progress value={n(u.received) / Math.max(1, n(u.net_price))} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
