import Link from 'next/link';
import { notFound } from 'next/navigation';
import { q, one, isUuid } from '@/lib/db';
import { getRole } from '@/lib/session';
import { can } from '@/lib/roles';
import { rp, n, tgl, todayIso, METHOD_LABEL, KIND_LABEL } from '@/lib/format';
import { PageHeader, Stat, Status, Progress, Flash } from '@/components/ui';
import { createReceipt, approveReceipt } from '@/app/actions';
import PrintButton from '@/components/PrintButton';

export default async function KartuKavling({ params, searchParams }) {
  const { unitId } = await params;
  const sp = await searchParams;
  if (!isUuid(unitId)) notFound();
  const role = await getRole();

  const unit = await one(
    `SELECT u.id, u.unit_no, u.land_area, u.building_area, u.list_price, u.sale_status,
            p.id AS project_id, p.code AS project_code, p.name AS project_name, ht.name AS house_type,
            c.sale_id, c.sale_no, c.customer, c.method, c.net_price, c.received, c.receivable
       FROM units u JOIN projects p ON p.id = u.project_id
       LEFT JOIN house_types ht ON ht.id = u.house_type_id
       JOIN v_unit_card c ON c.unit_id = u.id
      WHERE u.id = $1`,
    [unitId],
  );
  if (!unit) notFound();

  const [sale, payments, cost, cashAccounts] = await Promise.all([
    unit.sale_id
      ? one(
          `SELECT s.sale_date, s.price, s.discount, s.kpr_bank, s.kpr_plafond, s.status, s.handover_date,
                  c.full_name, c.phone, c.address
             FROM sales s JOIN customers c ON c.id = s.customer_id WHERE s.id = $1`,
          [unit.sale_id],
        )
      : null,
    unit.sale_id
      ? q(
          `SELECT p.id, p.doc_no, p.pay_date, p.kind, p.amount, p.reference, p.status, ca.name AS account
             FROM sales_payments p JOIN cash_accounts ca ON ca.id = p.cash_account_id
            WHERE p.sale_id = $1 ORDER BY p.pay_date, p.doc_no`,
          [unit.sale_id],
        )
      : [],
    can(role, 'seeCost') ? one('SELECT direct_cost, shared_cost_alloc FROM v_unit_cost WHERE unit_id = $1', [unitId]) : null,
    q('SELECT id, name FROM cash_accounts WHERE is_active ORDER BY kind DESC, name'),
  ]);

  const back = `/penjualan/${unitId}`;
  const paidRatio = unit.sale_id ? n(unit.received) / Math.max(1, n(unit.net_price)) : 0;

  return (
    <>
      <PageHeader
        title={`Kavling ${unit.unit_no}`}
        subtitle={`${unit.project_name} · ${unit.house_type || ''} · tanah ${n(unit.land_area)} m², bangunan ${n(unit.building_area)} m²`}
      >
        <Link href={`/penjualan?proyek=${unit.project_code}`} className="btn ghost">Kembali ke peta</Link>
        <PrintButton />
      </PageHeader>
      <Flash sp={sp} />

      {!unit.sale_id ? (
        <div className="card">
          <h2>Kavling belum terjual</h2>
          <p className="muted">Harga jual {rp(unit.list_price)}. Penjualan baru dicatat oleh admin penjualan (modul pemesanan di Fase 2).</p>
        </div>
      ) : (
        <>
          <div className="stats">
            <Stat label="Harga net" value={rp(unit.net_price)} hint={n(sale.discount) > 0 ? `diskon ${rp(sale.discount)}` : 'tanpa diskon'} />
            <Stat label="Sudah diterima" value={rp(unit.received)} tone="good" hint="hanya yang sudah diposting" />
            <Stat label="Sisa piutang" value={rp(unit.receivable)} tone={n(unit.receivable) > 0 ? 'warn' : 'good'} />
            <div className="stat">
              <div className="stat-label">Progres pembayaran</div>
              <div style={{ marginTop: 10 }}><Progress value={paidRatio} /></div>
              <div className="stat-hint"><Status value={unit.sale_status} /></div>
            </div>
          </div>

          <div className="grid grid-2">
            <div className="card">
              <h2>Data penjualan</h2>
              <dl className="kv">
                <dt>No. penjualan</dt><dd>{unit.sale_no}</dd>
                <dt>Konsumen</dt><dd>{sale.full_name}</dd>
                <dt>Telepon</dt><dd>{sale.phone}</dd>
                <dt>Tanggal</dt><dd>{tgl(sale.sale_date)}</dd>
                <dt>Metode</dt><dd>{METHOD_LABEL[unit.method]}{sale.kpr_bank ? ` · Bank ${sale.kpr_bank}` : ''}</dd>
                {sale.kpr_plafond ? (<><dt>Plafon KPR</dt><dd>{rp(sale.kpr_plafond)}</dd></>) : null}
                <dt>Harga daftar</dt><dd>{rp(sale.price)}</dd>
                <dt>Serah terima</dt><dd>{sale.handover_date ? tgl(sale.handover_date) : 'Belum'}</dd>
              </dl>
            </div>
            {cost ? (
              <div className="card">
                <h2>Biaya kavling sampai saat ini</h2>
                <table>
                  <tbody>
                    <tr><td>Biaya langsung (pondasi s.d. finishing)</td><td className="num">{rp(cost.direct_cost)}</td></tr>
                    <tr><td>Porsi biaya bersama proyek</td><td className="num">{rp(cost.shared_cost_alloc)}</td></tr>
                    <tr className="subtotal"><td>Total biaya bangun</td><td className="num">{rp(n(cost.direct_cost) + n(cost.shared_cost_alloc))}</td></tr>
                    <tr><td>Harga jual net</td><td className="num">{rp(unit.net_price)}</td></tr>
                  </tbody>
                </table>
                <p className="note">Belum termasuk porsi tanah. Margin lengkap per kavling ada di Laporan → Biaya per kavling.</p>
              </div>
            ) : (
              <div className="card">
                <h2>Ringkasan</h2>
                <p className="muted">Rincian biaya hanya terlihat oleh keuangan dan project manager.</p>
              </div>
            )}
          </div>

          <div className="card">
            <h2>Riwayat pembayaran</h2>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>No.</th><th>Tanggal</th><th>Jenis</th><th>Rekening</th><th>Referensi</th>
                    <th className="num">Nominal</th><th>Status</th><th />
                  </tr>
                </thead>
                <tbody>
                  {payments.map((p) => (
                    <tr key={p.id}>
                      <td className="nowrap">{p.doc_no}</td>
                      <td className="nowrap">{tgl(p.pay_date)}</td>
                      <td>{KIND_LABEL[p.kind]}</td>
                      <td className="small">{p.account}</td>
                      <td className="small muted">{p.reference}</td>
                      <td className="num">{rp(p.amount)}</td>
                      <td><Status value={p.status} /></td>
                      <td className="num">
                        {p.status === 'draft' && can(role, 'approveReceipt') ? (
                          <form action={approveReceipt}>
                            <input type="hidden" name="id" value={p.id} />
                            <input type="hidden" name="back" value={back} />
                            <button className="btn small good" type="submit">Cek &amp; setujui</button>
                          </form>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={5}>Total diposting</td>
                    <td className="num">{rp(unit.received)}</td>
                    <td colSpan={2} />
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {can(role, 'createReceipt') && unit.sale_status !== 'batal' ? (
            <details className="form-panel">
              <summary>+ Catat penerimaan untuk kavling {unit.unit_no}</summary>
              <div className="form-body">
                <form action={createReceipt}>
                  <input type="hidden" name="sale" value={unit.sale_id} />
                  <input type="hidden" name="back" value={back} />
                  <div className="form-grid">
                    <div className="field">
                      <label htmlFor="date">Tanggal</label>
                      <input id="date" name="date" type="date" defaultValue={todayIso()} required />
                    </div>
                    <div className="field">
                      <label htmlFor="kind">Jenis</label>
                      <select id="kind" name="kind" defaultValue={unit.method === 'cicilan' ? 'cicilan' : 'dp'}>
                        {Object.entries(KIND_LABEL).map(([k, v]) => (
                          <option key={k} value={k}>{v}</option>
                        ))}
                      </select>
                    </div>
                    <div className="field">
                      <label htmlFor="amount">Nominal (Rp)</label>
                      <input id="amount" name="amount" inputMode="numeric" placeholder="contoh 25000000" required />
                    </div>
                    <div className="field">
                      <label htmlFor="cash">Masuk ke rekening</label>
                      <select id="cash" name="cash">
                        {cashAccounts.map((c) => (
                          <option key={c.id} value={c.id}>{c.name}</option>
                        ))}
                      </select>
                    </div>
                    <div className="field">
                      <label htmlFor="reference">No. referensi / bukti</label>
                      <input id="reference" name="reference" placeholder="No. transfer atau kuitansi" />
                    </div>
                  </div>
                  <div className="form-actions">
                    <button className="btn" type="submit">Simpan sebagai draft</button>
                    <span className="small muted">Staff keuangan mengecek dana masuk, lalu menyetujui.</span>
                  </div>
                </form>
              </div>
            </details>
          ) : null}
        </>
      )}
    </>
  );
}
