const rupiahFmt = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  maximumFractionDigits: 0,
});
const numFmt = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 });
const dateFmt = new Intl.DateTimeFormat('id-ID', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});
const monthFmt = new Intl.DateTimeFormat('id-ID', { month: 'short', year: 'numeric', timeZone: 'UTC' });

export function n(v) {
  const x = Number(v);
  return Number.isFinite(x) ? x : 0;
}

export function rp(v) {
  return rupiahFmt.format(n(v));
}

// Ringkas: Rp1,82 M / Rp480 jt
export function rpShort(v) {
  const x = n(v);
  const abs = Math.abs(x);
  if (abs >= 1e9) return `Rp${(x / 1e9).toLocaleString('id-ID', { maximumFractionDigits: 2 })} M`;
  if (abs >= 1e6) return `Rp${(x / 1e6).toLocaleString('id-ID', { maximumFractionDigits: 1 })} jt`;
  return rp(x);
}

export function num(v) {
  return numFmt.format(n(v));
}

function toDate(v) {
  if (!v) return null;
  if (v instanceof Date) return v;
  const s = String(v);
  return new Date(s.length === 10 ? `${s}T00:00:00Z` : s);
}

export function tgl(v) {
  const d = toDate(v);
  return d && !Number.isNaN(d.getTime()) ? dateFmt.format(d) : '—';
}

export function bulan(ym) {
  // ym: 'YYYY-MM'
  return monthFmt.format(new Date(`${ym}-01T00:00:00Z`));
}

export function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

export const STATUS_LABEL = {
  draft: 'Draft',
  disetujui: 'Disetujui',
  diposting: 'Diposting',
  dibalik: 'Dibalik',
  batal: 'Batal',
  tersedia: 'Tersedia',
  dipesan: 'Dipesan',
  terjual: 'Terjual',
  serah_terima: 'Serah terima',
  aktif: 'Aktif',
};

export const KIND_LABEL = {
  booking_fee: 'Booking fee',
  dp: 'DP',
  cicilan: 'Cicilan',
  pelunasan: 'Pelunasan',
  pencairan_kpr: 'Pencairan KPR',
  lainnya: 'Lainnya',
};

export const METHOD_LABEL = { kpr: 'KPR', tunai: 'Tunai', cicilan: 'Cicilan' };

export const SCOPE_LABEL = { kavling: 'Kavling', proyek: 'Proyek (bersama)', perusahaan: 'Kantor' };

export const SOURCE_LABEL = {
  manual: 'Manual',
  penerimaan: 'Penerimaan',
  pengeluaran: 'Pengeluaran',
  transfer: 'Transfer',
  serah_terima: 'Serah terima',
  saldo_awal: 'Saldo awal',
  pembalik: 'Pembalik',
};
