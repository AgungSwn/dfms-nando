import './globals.css';
import { Poppins } from 'next/font/google';
import Nav from '@/components/Nav';
import RoleSwitcher from '@/components/RoleSwitcher';
import ThemeSwitcher from '@/components/ThemeSwitcher';
import { getRole, getTheme } from '@/lib/session';
import { ROLES, pagesFor } from '@/lib/roles';
import { THEMES } from '@/lib/themes';
import { getCompany } from '@/lib/db';

const poppins = Poppins({
  subsets: ['latin'],
  weight: ['300', '400', '500', '600', '700'],
  variable: '--font-poppins',
  display: 'swap',
});

export const metadata = {
  title: 'Kediri Land — Sistem Keuangan Developer',
  description: 'Kediri Land: kas-bank, penjualan per kavling, pengeluaran, jurnal, dan laporan keuangan developer perumahan.',
};

export const dynamic = 'force-dynamic';

export default async function RootLayout({ children }) {
  const [role, theme] = await Promise.all([getRole(), getTheme()]);
  let company = null;
  try {
    company = await getCompany();
  } catch {
    company = null;
  }
  const nav = pagesFor(role).map(({ href, label }) => ({ href, label }));
  const roles = Object.entries(ROLES).map(([key, r]) => ({ key, label: r.label }));
  const themes = THEMES.map(({ key, label }) => ({ key, label }));

  return (
    <html lang="id" data-theme={theme} className={poppins.variable}>
      <body>
        <div className="app">
          <aside className="sidebar">
            <div className="brand">
              <span className="logo-mark" role="img" aria-label="Logo Kediri Land" />
              <div>
                <div className="brand-name">KEDIRI<b>LAND</b></div>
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
              <div className="topbar-controls">
                <ThemeSwitcher theme={theme} themes={themes} />
                <RoleSwitcher role={role} roles={roles} />
              </div>
            </header>
            <main className="content">{children}</main>
          </div>
        </div>
      </body>
    </html>
  );
}
