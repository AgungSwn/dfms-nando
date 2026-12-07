'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const ICONS = {
  '/': 'M3 12l9-8 9 8M5 10v10h5v-6h4v6h5V10',
  '/kas-bank': 'M3 10h18M5 10V20M9 10V20M15 10V20M19 10V20M2 21h20M12 3l9 5H3z',
  '/penjualan': 'M4 21V9l8-6 8 6v12M9 21v-6h6v6',
  '/pengeluaran': 'M12 3v18M17 7H9.5a3 3 0 000 6h5a3 3 0 010 6H6',
  '/jurnal': 'M6 3h11l3 3v15H6zM9 9h8M9 13h8M9 17h5',
  '/laporan': 'M4 20V10M10 20V4M16 20v-7M22 20H2',
};

export default function Nav({ items }) {
  const path = usePathname();
  return (
    <nav className="nav">
      {items.map((it) => {
        const active = it.href === '/' ? path === '/' : path.startsWith(it.href);
        return (
          <Link key={it.href} href={it.href} className={active ? 'nav-link active' : 'nav-link'}>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7"
              strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d={ICONS[it.href]} />
            </svg>
            <span>{it.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
