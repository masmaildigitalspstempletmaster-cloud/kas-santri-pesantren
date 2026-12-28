# Sistem Pembayaran Santri (KasSantri)

Aplikasi web responsif dan PWA untuk pengelolaan pembayaran santri, tagihan bulanan & nonbulanan (logika OR/AND), perubahan nominal dengan perhitungan ulang persentase keringanan & deposit otomatis, pembayaran tunai/transfer multi-tagihan, kas & setoran berjenjang (`Petugas → Admin → Pimpinan`), laporan Excel/PDF, audit trail, dan arsip reset aman berbasis **Supabase PostgreSQL + Auth + Storage + RLS + RPC**.

## Keputusan Final yang Diterapkan
1. **Petugas read-only pada data santri** (ditegakkan pada UI & Supabase RLS/RPC).
2. **Persentase keringanan** dihitung dari **nominal tagihan terbaru** dan dihitung ulang otomatis saat nominal berubah.
3. **Deposit Santri** otomatis terbentuk dari kelebihan bayar akibat penurunan nominal; detail santri memiliki **4 tab** (`Profil`, `Transaksi`, `Keringanan`, `Deposit`).
4. **Pengeluaran** dicatat dan disahkan langsung oleh **Admin** dengan histori perubahan permanen; Petugas ditolak.
5. **Format NIS**: `3 huruf kapital kode lembaga + YYMM + 4 digit urut` (contoh: `PPS26120001`), aman konkurensi.
6. **Reset Aplikasi**: pengarsipan baca-saja (bukan hapus permanen), wajib backup terverifikasi, persetujuan **1 Pimpinan + 2 Petugas berbeda** (batas 24 jam), dan eksekusi akhir Admin.
7. **Desain Personal Finance Dashboard (3 Tema)**: **Dark Plum**, **Soft Lavender**, dan **Cream Peach** dengan aksen Mint & Coral, grafik Bar, Radar, Donut, Spline, efek **parallax**, **magnetic button**, **bottom sheet menu**, dan **bottom navigation** HP/tablet tanpa emoji.

## File & Folder Utama
- `supabase/schema.sql` — Skema SQL Supabase produksi lengkap (tabel, RLS, Storage privat, generator NIS, RPC pembayaran/deposit/reset, bebas data dummy).
- `.github/workflows/deploy.yml` — Workflow otomatis build & deploy ke GitHub Pages.
- `PANDUAN_PEMASANGAN_SUPABASE_DAN_GITHUB.md` — Panduan pemasangan lengkap pemula untuk HP Android mode desktop.
- `src/lib/supabase.ts` & `src/lib/supabaseSync.ts` — Klien Supabase dengan isolasi sesi multi-tab (`sessionStorage`) dan sinkronisasi data.
- `src/components/BentoDashboard.tsx` — Dashboard bento interaktif dengan grafik Recharts.
- `src/components/MotionUI.tsx` — Efek parallax, tombol magnetik, bottom sheet, dan instalasi PWA.

## Menjalankan Lokal
```bash
npm install
npm run dev
```
Salin `.env.example` menjadi `.env` lalu isi `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, dan `VITE_INSTITUTION_CODE` (jangan pernah memasukkan `service_role` key ke frontend).

## Melanjutkan dari Akun Lain
Repository utama: `https://github.com/masmaildigitalspstempletmaster-cloud/kas-santri-pesantren`
1. Impor atau clone repository ini ke akun/editor baru (AI Studio, GitHub, atau Vercel).
2. Pastikan variabel lingkungan (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_INSTITUTION_CODE`) terpasang di Secrets/Environment Variables.
3. Jangan pernah melakukan commit file `.env` atau folder `node_modules/` dan `dist/`.

