import Nav from '@/components/Nav';
import ThemeSwitcher from '@/components/ThemeSwitcher';
import { requireUser } from '@/lib/auth';
import { getTheme } from '@/lib/session';
import { ROLES, pagesFor } from '@/lib/roles';
import { THEMES } from '@/lib/themes';
import { getCompany } from '@/lib/db';
import { logout } from '@/app/actions';

function initials(name) {
  return String(name || '?')
    .replace(/\(.*?\)/g, '')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');
}

function UserBox({ user, variant }) {
  return (
    <div className={`user-box ${variant}`}>
      <span className="avatar" aria-hidden="true">{initials(user.full_name)}</span>
      <div className="user-text">
        <span className="user-name">{user.full_name}</span>
        <span className="user-role">{ROLES[user.role]?.label || user.role}</span>
      </div>
      <form action={logout}>
        <button type="submit" className="logout-btn" title="Keluar">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9" /></svg>
          <span>Keluar</span>
        </button>
      </form>
    </div>
  );
}

export default async function AppLayout({ children }) {
  const user = await requireUser();
  const [theme, company] = await Promise.all([getTheme(), getCompany().catch(() => null)]);
  const nav = pagesFor(user.role).map(({ href, label }) => ({ href, label }));
  const themes = THEMES.map(({ key, label }) => ({ key, label }));
  const companyName = company ? company.name : 'Database belum tersambung';

  return (
    <>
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
            <UserBox user={user} variant="in-drawer" />
            <ThemeSwitcher key={`m-${theme}`} theme={theme} themes={themes} idSuffix="-m" />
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
                Sistem Keuangan Developer · <b>{ROLES[user.role]?.label || user.role}</b>
              </span>
            </div>
            <div className="topbar-controls">
              <ThemeSwitcher key={`d-${theme}`} theme={theme} themes={themes} />
              <UserBox user={user} variant="in-topbar" />
            </div>
          </header>
          <main className="content">{children}</main>
        </div>
      </div>
    </>
  );
}
