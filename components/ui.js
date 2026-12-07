import Link from 'next/link';
import { STATUS_LABEL } from '@/lib/format';

export function PageHeader({ title, subtitle, children }) {
  return (
    <div className="page-header">
      <div>
        <h1>{title}</h1>
        {subtitle ? <p className="muted">{subtitle}</p> : null}
      </div>
      {children ? <div className="page-actions">{children}</div> : null}
    </div>
  );
}

export function Flash({ sp }) {
  if (sp?.ok) return <div className="flash ok">{sp.ok}</div>;
  if (sp?.err) return <div className="flash err">{sp.err}</div>;
  return null;
}

export function Status({ value }) {
  return <span className={`status s-${value}`}>{STATUS_LABEL[value] || value}</span>;
}

export function Stat({ label, value, hint, tone }) {
  return (
    <div className={`stat ${tone ? `tone-${tone}` : ''}`}>
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      {hint ? <div className="stat-hint">{hint}</div> : null}
    </div>
  );
}

export function NoAccess({ roleLabel }) {
  return (
    <div className="card empty">
      <h2>Halaman ini tidak tersedia untuk {roleLabel}</h2>
      <p className="muted">
        Hak akses DFMS dibatasi per peran. Ganti peran di kanan atas untuk melihat halaman ini.
      </p>
      <Link href="/" className="btn">Kembali ke dashboard</Link>
    </div>
  );
}

export function Tabs({ items, active }) {
  return (
    <div className="tabs" role="tablist">
      {items.map((t) => (
        <Link key={t.key} href={t.href} className={t.key === active ? 'tab active' : 'tab'} role="tab">
          {t.label}
        </Link>
      ))}
    </div>
  );
}

export function Progress({ value }) {
  const pct = Math.max(0, Math.min(100, Math.round(value * 100)));
  return (
    <div className="progress" title={`${pct}%`}>
      <div className="progress-bar" style={{ width: `${pct}%` }} />
      <span>{pct}%</span>
    </div>
  );
}
