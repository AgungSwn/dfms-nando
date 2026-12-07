// Peran demo. Di versi produksi peran dibaca dari company_members setelah login.
export const ROLES = {
  direktur: { label: 'Direktur', user: 'demo-direktur' },
  manager_keuangan: { label: 'Manager Keuangan', user: 'demo-manager' },
  staff_keuangan: { label: 'Staff Keuangan', user: 'demo-staff' },
  admin_penjualan: { label: 'Admin Penjualan', user: 'demo-admin' },
  project_manager: { label: 'Project Manager', user: 'demo-pm' },
};

export const DEFAULT_ROLE = 'direktur';

const FINANCE = ['direktur', 'manager_keuangan', 'staff_keuangan'];

export const PAGES = [
  { href: '/', label: 'Dashboard', roles: Object.keys(ROLES) },
  { href: '/kas-bank', label: 'Kas & Bank', roles: FINANCE },
  { href: '/penjualan', label: 'Penjualan & Kavling', roles: Object.keys(ROLES) },
  { href: '/pengeluaran', label: 'Pengeluaran', roles: [...FINANCE, 'project_manager'] },
  { href: '/jurnal', label: 'Jurnal', roles: FINANCE },
  { href: '/laporan', label: 'Laporan', roles: [...FINANCE, 'project_manager'] },
  { href: '/tampilan', label: 'Tampilan', roles: Object.keys(ROLES) },
];

export const CAN = {
  seeFinance: FINANCE,
  seeCost: [...FINANCE, 'project_manager'],
  createExpense: ['manager_keuangan', 'staff_keuangan', 'project_manager'],
  approveExpense: ['direktur', 'manager_keuangan'],
  createReceipt: ['admin_penjualan', 'staff_keuangan'],
  approveReceipt: ['manager_keuangan', 'staff_keuangan'],
  postJournal: ['direktur', 'manager_keuangan'],
};

export function can(role, action) {
  return (CAN[action] || []).includes(role);
}

export function pagesFor(role) {
  return PAGES.filter((p) => p.roles.includes(role));
}

export function canOpen(role, href) {
  const page = PAGES.find((p) => p.href === href);
  return page ? page.roles.includes(role) : true;
}
