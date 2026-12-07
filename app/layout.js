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

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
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
  const companyName = company ? company.name : 'Database belum tersambung';

  return (
    <html lang="id" data-theme={theme} className={poppins.variable}>
      <body>
        <input type="checkbox" id="nav-toggle" className="nav-toggle" aria-hidden="true" tabIndex={-1} />
        <div className="app">
          <aside className="sidebar" aria-label="Menu utama">
            <div className="brand">
              <span className="logo-mark" role="img" aria-label="Logo Kediri Land" />
              <div className="brand-text">
                <div className="brand-name">KEDIRI<b>LAND</b></div>
                <div className="brand-sub">Keuangan Developer</div>
              </div>
              <label htmlFor="nav-toggle" className="drawer-close" aria-label="Tutup menu">
                <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
              </label>
            </div>
            <Nav items={nav} />
            <div className="drawer-controls">
              <ThemeSwitcher key={`m-${theme}`} theme={theme} themes={themes} idSuffix="-m" />
              <RoleSwitcher role={role} roles={roles} idSuffix="-m" />
            </div>
            <div className="sidebar-foot">
              <div className="demo-pill">Mode demo · data fiktif</div>
            </div>
          </aside>
          <label htmlFor="nav-toggle" className="scrim" aria-hidden="true" />

          <div className="main">
            <header className="topbar">
              <label htmlFor="nav-toggle" className="menu-btn" aria-label="Buka menu">
                <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
              </label>
              <span className="logo-mark topbar-logo" aria-hidden="true" />
              <div className="company">
                <span className="company-name">{companyName}</span>
                <span className="company-sub">
                  Sistem Keuangan Developer · <b>{ROLES[role].label}</b>
                </span>
              </div>
              <div className="topbar-controls">
                <ThemeSwitcher key={`d-${theme}`} theme={theme} themes={themes} />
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
