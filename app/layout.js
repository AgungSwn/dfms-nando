import './globals.css';
import Nav from '@/components/Nav';
import RoleSwitcher from '@/components/RoleSwitcher';
import { getRole } from '@/lib/session';
import { ROLES, pagesFor } from '@/lib/roles';
import { getCompany } from '@/lib/db';

export const metadata = {
  title: 'DFMS — Sistem Keuangan Developer Perumahan',
  description: 'Demo Developer Finance Management System: kas-bank, penjualan per kavling, pengeluaran, jurnal, laporan.',
};

export const dynamic = 'force-dynamic';

export default async function RootLayout({ children }) {
  const role = await getRole();
  let company = null;
  try {
    company = await getCompany();
  } catch {
    company = null;
  }
  const nav = pagesFor(role).map(({ href, label }) => ({ href, label }));
  const roles = Object.entries(ROLES).map(([key, r]) => ({ key, label: r.label }));

  return (
    <html lang="id">
      <body>
        <div className="app">
          <aside className="sidebar">
            <div className="brand">
              <div className="brand-mark">DF</div>
              <div>
                <div className="brand-name">DFMS</div>
                <div className="brand-sub">Keuangan Developer</div>
              </div>
            </div>
            <Nav items={nav} />
            <div className="sidebar-foot">
              <div className="demo-pill">Mode demo · data fiktif</div>
            </div>
          </aside>
          <div className="main">
            <header className="topbar">
              <div className="company">
                <span className="company-name">{company ? company.name : 'Database belum tersambung'}</span>
              </div>
              <RoleSwitcher role={role} roles={roles} />
            </header>
            <main className="content">{children}</main>
          </div>
        </div>
      </body>
    </html>
  );
}
