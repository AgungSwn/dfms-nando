'use client';

import { usePathname } from 'next/navigation';
import { setTheme } from '@/app/actions';

export default function ThemeSwitcher({ theme, themes }) {
  const path = usePathname();
  return (
    <form action={setTheme} className="role-switcher">
      <input type="hidden" name="back" value={path} />
      <label htmlFor="theme">Tema</label>
      <select
        id="theme"
        name="theme"
        defaultValue={theme}
        onChange={(e) => e.currentTarget.form.requestSubmit()}
      >
        {themes.map((t) => (
          <option key={t.key} value={t.key}>
            {t.label}
          </option>
        ))}
      </select>
      <noscript>
        <button type="submit">Ganti</button>
      </noscript>
    </form>
  );
}
