import Link from 'next/link';
import { q } from '@/lib/db';
import { getRole } from '@/lib/session';
import { ROLES, can, canOpen } from '@/lib/roles';
import { rp, n, tgl, bulan, SOURCE_LABEL } from '@/lib/format';
import { PageHeader, Status, Flash, NoAccess } from '@/components/ui';
import { postJournal } from '@/app/actions';

const FILTERS = [
  { key: '', label: 'Semua' },
  { key: 'draft', label: 'Menunggu posting' },
  { key: 'diposting', label: 'Diposting' },
  { key: 'dibalik', label: 'Dibalik' },
];

export default async function Jurnal({ searchParams }) {
  const sp = await searchParams;
  const role = await getRole();
  if (!canOpen(role, '/jurnal')) return <NoAccess roleLabel={ROLES[role].label} />;
  const status = FILTERS.some((f) => f.key === sp?.status) ? sp.status : '';
  const source = Object.keys(SOURCE_LABEL).includes(sp?.sumber) ? sp.sumber : '';

  const [entries, periods, counts] = await Promise.all([
    q(
      `SELECT je.id, je.doc_no, je.entry_date, je.source_type, je.memo, je.status, je.created_by, je.posted_by,
              json_agg(json_build_object(
                'code', a.code, 'name', a.name, 'd', jl.debit, 'k', jl.credit,
                'p', p.code, 'u', u.unit_no) ORDER BY jl.line_no) AS lines
         FROM journal_entries je
         JOIN journal_lines jl ON jl.entry_id = je.id
         JOIN accounts a ON a.id = jl.account_id
         LEFT JOIN projects p ON p.id = jl.project_id
         LEFT JOIN units u ON u.id = jl.unit_id
        WHERE ($1 = '' OR je.status::text = $1) AND ($2 = '' OR je.source_type::text = $2)
        GROUP BY je.id
        ORDER BY (je.status = 'draft') DESC, je.entry_date DESC, je.doc_no DESC
        LIMIT 60`,
      [status, source],
    ),
    q(`SELECT to_char(period, 'YYYY-MM') AS m, status FROM accounting_periods ORDER BY period`),
    q(`SELECT status, count(*) AS c FROM journal_entries GROUP BY status`),
  ]);
  const count = Object.fromEntries(counts.map((c) => [c.status, n(c.c)]));
  const link = (o) => {
    const p = new URLSearchParams();
    const st = o.status !== undefined ? o.status : status;
    const so = o.sumber !== undefined ? o.sumber : source;
    if (st) p.set('status', st);
    if (so) p.set('sumber', so);
    const s = p.toString();
    return `/jurnal${s ? `?${s}` : ''}`;
  };

  return (
    <>
      <PageHeader
        title="Jurnal"
        subtitle={`${n(count.diposting)} jurnal diposting · ${n(count.draft)} menunggu posting. Jurnal diposting tidak bisa diubah; koreksi lewat jurnal pembalik.`}
      />
      <Flash sp={sp} />

      <div className="card">
        <div className="card-head">
          <h2>Periode akuntansi</h2>
          <span className="small muted">Periode tertutup menolak posting baru</span>
        </div>
        <div className="filters" style={{ marginBottom: 0 }}>
          {periods.map((p) => (
            <span key={p.m} className="chip">
              {bulan(p.m)} · <b style={{ color: p.status === 'tutup' ? 'var(--bad)' : 'var(--good)' }}>{p.status === 'tutup' ? 'ditutup' : 'terbuka'}</b>
            </span>
          ))}
        </div>
      </div>

      <div className="card">
        <div className="filters">
          {FILTERS.map((f) => (
            <Link key={f.key || 'all'} href={link({ status: f.key })} className={status === f.key ? 'chip active' : 'chip'}>
              {f.label}
            </Link>
          ))}
          <span style={{ width: 12 }} />
          <Link href={link({ sumber: '' })} className={!source ? 'chip active' : 'chip'}>Semua sumber</Link>
          {['penerimaan', 'pengeluaran', 'transfer', 'serah_terima', 'manual'].map((s) => (
            <Link key={s} href={link({ sumber: s })} className={source === s ? 'chip active' : 'chip'}>
              {SOURCE_LABEL[s]}
            </Link>
          ))}
        </div>

        {entries.length === 0 ? <p className="muted">Tidak ada jurnal untuk filter ini.</p> : null}

        {entries.map((je) => {
          const d = je.lines.reduce((s, l) => s + n(l.d), 0);
          const k = je.lines.reduce((s, l) => s + n(l.k), 0);
          const balanced = Math.abs(d - k) < 0.005;
          return (
            <div className="journal" key={je.id}>
              <div className="journal-head">
                <div className="meta">
                  <b>{je.doc_no}</b>
                  <span className="small">{tgl(je.entry_date)}</span>
                  <span className="small muted">{SOURCE_LABEL[je.source_type]}</span>
                  <Status value={je.status} />
                </div>
                <div className="meta">
                  <span className={balanced ? 'small check-ok' : 'small check-bad'}>
                    {balanced ? 'Seimbang' : `Selisih ${rp(d - k)}`}
                  </span>
                  {je.status === 'draft' && can(role, 'postJournal') ? (
                    <form action={postJournal}>
                      <input type="hidden" name="id" value={je.id} />
                      <input type="hidden" name="back" value={link({})} />
                      <button className="btn small good" type="submit">Posting</button>
                    </form>
                  ) : null}
                </div>
              </div>
              <div style={{ padding: '6px 14px 0' }} className="small muted">{je.memo}</div>
              <table>
                <thead>
                  <tr><th>Akun</th><th>Proyek / kavling</th><th className="num">Debit</th><th className="num">Kredit</th></tr>
                </thead>
                <tbody>
                  {je.lines.map((l, i) => (
                    <tr key={i}>
                      <td className={n(l.k) > 0 ? 'indent' : ''}>{l.code} · {l.name}</td>
                      <td className="small muted">{[l.p, l.u].filter(Boolean).join(' · ')}</td>
                      <td className="num">{n(l.d) > 0 ? rp(l.d) : ''}</td>
                      <td className="num">{n(l.k) > 0 ? rp(l.k) : ''}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr><td colSpan={2}>Total</td><td className="num">{rp(d)}</td><td className="num">{rp(k)}</td></tr>
                </tfoot>
              </table>
            </div>
          );
        })}
        {entries.length >= 60 ? <p className="note">Menampilkan 60 jurnal terbaru untuk filter ini.</p> : null}
      </div>
    </>
  );
}
