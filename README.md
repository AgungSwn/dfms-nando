# Kediri Land — Sistem Keuangan Developer (DFMS demo Fase 1)

Aplikasi keuangan untuk developer perumahan: kas-bank, penjualan dan penerimaan per kavling,
pengeluaran per proyek/kavling, jurnal double-entry, dan laporan. Versi ini adalah **demo penawaran**
dengan data fiktif dan pilihan peran tanpa login.

## Stack

- **Next.js 15** (App Router, JavaScript) di **Vercel**, region `sin1`
- **Neon PostgreSQL** (project `dfms`, region Singapore) lewat `@neondatabase/serverless`
- Logika akuntansi penting dijaga di database: constraint, trigger, dan fungsi PL/pgSQL

## Struktur

```
app/                 halaman (dashboard, kas-bank, penjualan, pengeluaran, jurnal, laporan)
app/actions.js       server actions: ganti peran, catat/setujui pengeluaran & penerimaan, posting jurnal
components/          komponen UI
lib/                 koneksi database, peran & hak akses, format angka/tanggal
db/01_schema_fase1.sql        skema Fase 1 (24 tabel, view laporan, trigger)
db/02_workflow_functions.sql  fungsi alur kerja yang dipanggil aplikasi
db/03_demo_seed.sql           data demo PT Griya Mandiri Sejahtera (fiktif)
```

## Alur transaksi

Catat (draft) → disetujui (mutasi kas-bank + draft jurnal otomatis) → jurnal diperiksa dan diposting.
Jurnal yang sudah diposting tidak bisa diubah atau dihapus; koreksi memakai jurnal pembalik.
Periode yang sudah ditutup menolak posting baru.

## Peran demo

| Peran | Akses |
| --- | --- |
| Direktur | Semua halaman; menyetujui pengeluaran; posting jurnal |
| Manager Keuangan | Semua halaman; catat & setujui; posting jurnal |
| Staff Keuangan | Kas-bank, penjualan, pengeluaran, jurnal, laporan; catat pengeluaran; cek & setujui penerimaan |
| Admin Penjualan | Dashboard dan penjualan; catat penerimaan konsumen |
| Project Manager | Dashboard, penjualan, pengeluaran, laporan biaya per kavling; catat pengeluaran |

Pembuat transaksi tidak bisa menyetujui transaksinya sendiri.

## Menjalankan

1. Buat database Neon, jalankan `db/01`, `db/02`, lalu `db/03` (opsional, data demo) berurutan.
2. Atur environment variable `DATABASE_URL` (connection string Neon, pooled).
3. `npm install` lalu `npm run dev`.

Deploy: hubungkan repo ini ke Vercel dan isi `DATABASE_URL` di Project Settings → Environment Variables.

## Catatan

Ini demo, bukan sistem produksi. Sebelum dipakai untuk pembukuan resmi: login sungguhan (Neon Auth),
hak akses per proyek dari `project_members`, serta kebijakan akuntansi dan pajak yang ditinjau akuntan.
