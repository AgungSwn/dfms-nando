'use client';

import { usePathname } from 'next/navigation';
import { setRole } from '@/app/actions';

export default function RoleSwitcher({ role, roles }) {
  const path = usePathname();
  return (
    <form action={setRole} className="role-switcher">
      <input type="hidden" name="back" value={path} />
      <label htmlFor="role">Lihat sebagai</label>
      <select
        id="role"
        name="role"
        defaultValue={role}
        onChange={(e) => e.currentTarget.form.requestSubmit()}
      >
        {roles.map((r) => (
          <option key={r.key} value={r.key}>
            {r.label}
          </option>
        ))}
      </select>
      <noscript>
        <button type="submit">Ganti</button>
      </noscript>
    </form>
  );
}
