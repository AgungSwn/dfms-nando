// Akun demo yang ditampilkan di halaman login.
// Matikan dengan environment variable DEMO_MODE=false saat dipakai sungguhan.
export const DEMO_PASSWORD = 'demo1234';

export const DEMO_ACCOUNTS = [
  { email: 'direktur@kediriland.demo', role: 'Direktur', desc: 'Lihat semua, setujui pengeluaran, posting jurnal' },
  { email: 'keuangan@kediriland.demo', role: 'Manager Keuangan', desc: 'Semua modul keuangan dan posting jurnal' },
  { email: 'staff@kediriland.demo', role: 'Staff Keuangan', desc: 'Catat pengeluaran, cek dan setujui penerimaan' },
  { email: 'penjualan@kediriland.demo', role: 'Admin Penjualan', desc: 'Kavling, penjualan, catat penerimaan konsumen' },
  { email: 'pm@kediriland.demo', role: 'Project Manager', desc: 'Pengeluaran proyek dan biaya per kavling' },
];

export function demoMode() {
  return process.env.DEMO_MODE !== 'false';
}
