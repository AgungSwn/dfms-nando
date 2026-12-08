import { getTheme } from '@/lib/session';
import { THEMES } from '@/lib/themes';
import { PageHeader } from '@/components/ui';
import { ThemeButton } from '@/components/ThemeSwitcher';

export default async function Tampilan() {
  const current = await getTheme();
  return (
    <>
      <PageHeader
        title="Tampilan"
        subtitle="Pilih satu dari 5 tema. Pilihan tersimpan di browser ini dan langsung berlaku di semua halaman."
      />
      <div className="theme-grid">
        {THEMES.map((t) => (
          <div key={t.key} className={t.key === current ? 'theme-card active' : 'theme-card'}>
            <div className="theme-preview" data-theme={t.key}>
              <div className="tp-side">
                <span className="logo-mark tp-logo" />
                <i className="tp-nav on" />
                <i className="tp-nav" />
                <i className="tp-nav" />
                <i className="tp-nav" />
              </div>
              <div className="tp-main">
                <div className="tp-head" />
                <div className="tp-stats">
                  <div className="tp-stat"><span>Saldo kas</span><b>2,32 M</b></div>
                  <div className="tp-stat"><span>Piutang</span><b className="tp-warn">6,12 M</b></div>
                </div>
                <div className="tp-card">
                  <div className="tp-bars">
                    <i style={{ height: '30%' }} className="in" /><i style={{ height: '55%' }} className="out" />
                    <i style={{ height: '50%' }} className="in" /><i style={{ height: '80%' }} className="out" />
                    <i style={{ height: '95%' }} className="in" /><i style={{ height: '70%' }} className="out" />
                  </div>
                  <span className="tp-btn">Setujui</span>
                </div>
              </div>
            </div>
            <div className="theme-body">
              <div className="theme-title">
                <h3>{t.label}</h3>
                {t.key === current ? <span className="status s-diposting">Dipakai</span> : null}
              </div>
              <p className="muted small">{t.desc}</p>
              <div className="swatches">
                {t.swatches.map((c) => (
                  <span key={c} title={c} style={{ background: c }} />
                ))}
              </div>
              {t.key !== current ? (
                <div className="theme-action">
                  <ThemeButton themeKey={t.key} />
                </div>
              ) : null}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
