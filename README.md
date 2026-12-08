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
db/03_demo_seed.sql           data demo PT. Kediri Land (angka fiktif)
```

## Alur transaksi

Catat (draft) → disetujui (mutasi kas-bank + draft jurnal otomatis) → jurnal diperiksa dan diposting.
Jurnal yang sudah diposting tidak bisa diubah atau dihapus; koreksi memakai jurnal pembalik.
Periode yang sudah ditutup menolak posting baru.

## Login dan peran

Login memakai email dan kata sandi. Kata sandi disimpan sebagai hash scrypt di `app_users.password_hash`,
dan sesi disimpan di cookie httpOnly yang ditandatangani HMAC-SHA256 (`AUTH_SECRET`), berlaku 7 hari.
Peran dibaca dari `company_members` pada setiap permintaan. Semua halaman di `app/(app)` mewajibkan login,
dan setiap server action memeriksa ulang peran pengguna.

Akun demo (kata sandi `demo1234`, tampil di halaman login selama `DEMO_MODE` tidak `false`):

| Email | Peran | Akses |
| --- | --- | --- |
| direktur@kediriland.demo | Direktur | Semua halaman; menyetujui pengeluaran; posting jurnal |
| keuangan@kediriland.demo | Manager Keuangan | Semua halaman; catat & setujui; posting jurnal |
| staff@kediriland.demo | Staff Keuangan | Kas-bank, penjualan, pengeluaran, jurnal, laporan; catat pengeluaran; setujui penerimaan |
| penjualan@kediriland.demo | Admin Penjualan | Dashboard dan penjualan; catat penerimaan konsumen |
| pm@kediriland.demo | Project Manager | Dashboard, penjualan, pengeluaran, laporan biaya per kavling |

Pembuat transaksi tidak bisa menyetujui transaksinya sendiri.

## Menjalankan

1. Buat database Neon, jalankan `db/01`, `db/02`, `db/03` (data demo, opsional), lalu `db/04` (login) berurutan.
2. Atur environment variable `DATABASE_URL` (connection string Neon, pooled) dan `AUTH_SECRET` (string acak minimal 32 karakter).
3. `npm install` lalu `npm run dev`.

Deploy: hubungkan repo ini ke Vercel dan isi `DATABASE_URL` di Project Settings → Environment Variables.

## Catatan

Ini demo, bukan sistem produksi. Sebelum dipakai untuk pembukuan resmi: set `DEMO_MODE=false` dan ganti semua kata sandi,
tambahkan pembatasan percobaan login, hak akses per proyek dari `project_members`, serta kebijakan akuntansi dan pajak yang ditinjau akuntan.
