import { redirect } from 'next/navigation';
import { getUser } from '@/lib/auth';
import { DEMO_ACCOUNTS, DEMO_PASSWORD, demoMode } from '@/lib/demo';
import { login } from '@/app/actions';

export const metadata = { title: 'Masuk — Kediri Land' };

export default async function LoginPage({ searchParams }) {
  const sp = await searchParams;
  let user = null;
  try {
    user = await getUser();
  } catch {
    user = null;
  }
  if (user) redirect('/');
  const demo = demoMode();

  return (
    <div className="login-page">
      <section className="login-brand">
        <div className="login-brand-inner">
          <span className="logo-mark login-logo" role="img" aria-label="Logo Kediri Land" />
          <div className="login-wordmark">KEDIRI<b>LAND</b></div>
          <div className="login-tagline">YOUR MULTIFUNCTIONAL HOME</div>
          <p className="login-pitch">
            Sistem keuangan developer: kas-bank, penjualan per kavling, pengeluaran proyek, jurnal, dan laporan
            dalam satu tempat.
          </p>
        </div>
      </section>

      <section className="login-panel">
        <div className="login-card">
          <h1>Masuk</h1>
          <p className="muted">Gunakan email dan kata sandi akun Anda.</p>
          {sp?.err ? <div className="flash err">{sp.err}</div> : null}
          <form action={login} className="login-form">
            <div className="field">
              <label htmlFor="email">Email</label>
              <input id="email" name="email" type="email" autoComplete="username" defaultValue={sp?.email || ''} required />
            </div>
            <div className="field">
              <label htmlFor="password">Kata sandi</label>
              <input id="password" name="password" type="password" autoComplete="current-password" required />
            </div>
            <button type="submit" className="btn login-submit">Masuk</button>
          </form>

          {demo ? (
            <div className="demo-accounts">
              <div className="demo-head">
                <span>Akun demo</span>
                <span className="small muted">kata sandi: <code>{DEMO_PASSWORD}</code></span>
              </div>
              {DEMO_ACCOUNTS.map((a) => (
                <form key={a.email} action={login} className="demo-row">
                  <input type="hidden" name="email" value={a.email} />
                  <input type="hidden" name="password" value={DEMO_PASSWORD} />
                  <div className="demo-info">
                    <b>{a.role}</b>
                    <span className="small muted">{a.desc}</span>
                  </div>
                  <button type="submit" className="btn small ghost">Masuk</button>
                </form>
              ))}
            </div>
          ) : null}
        </div>
      </section>
    </div>
  );
}
