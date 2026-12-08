import './globals.css';
import { Poppins } from 'next/font/google';
import { getTheme } from '@/lib/session';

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
  const theme = await getTheme();
  return (
    <html lang="id" data-theme={theme} className={poppins.variable}>
      <body>{children}</body>
    </html>
  );
}
