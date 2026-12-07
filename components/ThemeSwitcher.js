'use client';

import { useRouter } from 'next/navigation';
import { useTransition } from 'react';

const THEME_COOKIE = 'kl_theme';

// Terapkan tema langsung di browser (tanpa menunggu server), simpan di cookie,
// lalu segarkan komponen server agar label "Dipakai" dan pilihan ikut berubah.
export function applyTheme(key) {
  document.cookie = `${THEME_COOKIE}=${encodeURIComponent(key)}; path=/; max-age=31536000; samesite=lax`;
  document.documentElement.setAttribute('data-theme', key);
}

export default function ThemeSwitcher({ theme, themes, idSuffix = '' }) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  return (
    <div className="role-switcher">
      <label htmlFor={`theme${idSuffix}`}>Tema</label>
      <select
        id={`theme${idSuffix}`}
        name="theme"
        defaultValue={theme}
        onChange={(e) => {
          applyTheme(e.currentTarget.value);
          startTransition(() => router.refresh());
        }}
      >
        {themes.map((t) => (
          <option key={t.key} value={t.key}>
            {t.label}
          </option>
        ))}
      </select>
    </div>
  );
}

export function ThemeButton({ themeKey, label = 'Pakai tema ini' }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <button
      type="button"
      className="btn small"
      disabled={pending}
      onClick={() => {
        applyTheme(themeKey);
        startTransition(() => router.refresh());
      }}
    >
      {pending ? 'Menerapkan…' : label}
    </button>
  );
}
