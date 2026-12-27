# Panduan Pemasangan Lengkap Sistem Pembayaran Santri
### Khusus Pemula — Menggunakan Browser HP Android (Mode Desktop)

Panduan ini ditulis dengan bahasa sederhana dan urut langkah demi langkah dari **awal sampai selesai** agar bisa diikuti langsung dari **HP Android (Google Chrome — Mode Situs Desktop)** tanpa perlu laptop.

> **Penting — Keamanan Data:**
> Jangan pernah menaruh **`service_role` key** Supabase di GitHub atau di file frontend. Yang boleh dipasang di frontend hanyalah **Project URL** dan **`anon` / publishable key**.

---

## Ringkasan File Penting di Proyek Ini

| Lokasi & Nama File | Fungsi | Perlu Diedit Pemula? |
|---|---|---|
| `supabase/schema.sql` | Seluruh tabel, RLS keamanan, Storage privat, generator NIS, dan RPC pembayaran/deposit/reset | **Tidak perlu diedit** — cukup disalin & ditempel ke SQL Editor Supabase |
| `.env.example` | Contoh variabel lingkungan frontend (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_INSTITUTION_CODE`) | Lihat saja sebagai referensi nama variabel |
| `src/lib/supabase.ts` | Koneksi frontend ke Supabase dengan isolasi sesi multi-tab (`sessionStorage`) | Tidak perlu diedit (otomatis membaca `VITE_SUPABASE_URL` & `VITE_SUPABASE_ANON_KEY`) |
| `vite.config.ts` | Pengaturan Vite dan PWA (manifest, ikon, cache aman aset statis saja) | Edit baris `base` hanya jika hosting di subfolder GitHub Pages |
| `index.html` | Judul aplikasi, font (`Plus Jakarta Sans`, `DM Sans`, `JetBrains Mono`), dan meta PWA | Opsional: ubah baris `<title>` jika ingin ganti nama tab browser |
| `src/index.css` | Definisi 3 tema warna sesuai gambar referensi (`dark-plum`, `soft-lavender`, `cream-peach`) | Tidak perlu diedit |
| `public/icon.svg` | Ikon aplikasi PWA | Opsional: ganti dengan logo pesantren Anda |
| `src/data/initialState.ts` | State kosong produksi & data pratinjau lokal | Tidak perlu diedit |

---

## BAGIAN A: Persiapan Browser HP Mode Desktop

1. Buka aplikasi **Google Chrome** di HP Android Anda.
2. Tekan ikon **titik tiga** di pojok kanan atas.
3. Centang kotak **Situs desktop** (*Desktop site*).
4. Agar mudah menyalin teks panjang, gunakan fitur **Pilih semua** (*Select all*) lalu **Salin** (*Copy*).

---

## BAGIAN B: Membuat & Memasang Database di Supabase

### Langkah 1 — Buat Akun & Project Baru
1. Buka `https://supabase.com` lalu tekan **Start your project**.
2. Masuk menggunakan akun GitHub atau Google Anda.
3. Tekan **New project**.
4. Isi formulir:
   - **Organization**: pilih organisasi default Anda.
   - **Name**: contoh `pembayaran-santri-pesantren`.
   - **Database Password**: buat password kuat (minimal 12 karakter, simpan di catatan aman HP Anda!).
   - **Region**: pilih **Southeast Asia (Singapore)** agar cepat dari Indonesia.
5. Tekan **Create new project** dan tunggu 1–2 menit sampai status menjadi **Healthy / Active**.

### Langkah 2 — Jalankan Skema SQL Lengkap (`supabase/schema.sql`)
1. Di menu sebelah kiri Supabase, tekan ikon **SQL Editor**.
2. Tekan tombol **New query** (atau tanda `+`).
3. Buka file **`supabase/schema.sql`** dari proyek/repository Anda.
4. Salin **seluruh isi file** mulai baris `1` sampai baris terakhir (jangan ada yang terlewat).
5. Tempel ke dalam kotak editor SQL di Supabase.
6. Tekan tombol hijau **Run** (di pojok kanan bawah editor).
7. Tunggu beberapa detik. Pastikan muncul pesan **Success. No rows returned** (tanpa kotak error merah).

### Langkah 3 — Verifikasi Tabel & Keamanan RLS
1. Tekan **New query** di SQL Editor.
2. Tempel perintah verifikasi ini:
   ```sql
   SELECT tablename, rowsecurity
   FROM pg_tables
   WHERE schemaname = 'public'
   ORDER BY tablename;
   ```
3. Tekan **Run**.
4. Pastikan semua tabel penting (`students`, `bills`, `payments`, `student_deposit_accounts`, `student_deposit_ledger`, `expenses`, `handover_deposits`, `reset_requests`, `historical_archives`, dll.) memiliki kolom **`rowsecurity = true`**.

### Langkah 4 — Periksa Bucket Storage Privat (Foto Santri & Bukti)
1. Di menu kiri Supabase, tekan **Storage**.
2. Pastikan sudah muncul bucket bernama **`santri-private`**.
3. Pastikan labelnya **Private** (bukan Public), sehingga foto santri tidak bisa diakses sembarangan dari link umum.

### Langkah 5 — Buat Akun Admin Pertama (Developer / Penyiap Sistem)
1. Di menu kiri Supabase, tekan **Authentication** → **Users**.
2. Tekan **Add user** → **Create new user**.
3. Masukkan:
   - **Email**: email Admin utama pesantren.
   - **Password**: password sementara yang kuat.
   - Centang **Auto Confirm User**.
4. Tekan **Create user**.
5. **Salin User UID** (berupa kode panjang seperti `a1b2c3d4-...`) dari baris user yang baru dibuat.
6. Buka **SQL Editor** → **New query**, lalu jalankan perintah ini (ganti bagian dalam tanda kutip):
   ```sql
   INSERT INTO public.user_profiles (
     id, username, full_name, email, role, is_first_admin, must_change_password, is_active
   ) VALUES (
     'TEMPEL_USER_UID_DI_SINI',
     'admin.utama',
     'Nama Admin Utama',
     'email.admin@pesantren.id',
     'admin',
     true,
     true,
     true
   );
   ```
7. Tekan **Run**. Akun Admin pertama Anda kini terlindungi (`is_first_admin = true`) dan wajib ganti password saat login pertama (`must_change_password = true`).

### Langkah 6 — Ambil Project URL & Anon Key (Untuk GitHub)
1. Di menu kiri Supabase, tekan **Project Settings** (ikon gerigi) → **API**.
2. Salin **2 nilai berikut** ke catatan HP:
   - **Project URL** (contoh: `https://xyzcompany.supabase.co`)
   - **`anon` `public` key** (teks panjang berawalan `eyJ...`)
3. **JANGAN** menyalin `service_role` key ke frontend/GitHub!

### Langkah 7 — Atur Nama & Kode 3 Huruf Pesantren (Format NIS)
1. Di SQL Editor, jalankan (ganti dengan nama dan 3 huruf kode lembaga Anda):
   ```sql
   UPDATE public.institution_settings
   SET
     institution_name = 'Pesantren Contoh Anda',
     institution_code = 'PDH',
     app_name = 'KasSantri',
     bank_name = 'BSI',
     bank_account_number = '7123456789',
     bank_account_holder = 'Yayasan Pesantren';
   ```
   *(Kode 3 huruf kapital `PDH` akan otomatis dipakai untuk format NIS seperti `PDH26120001`.)*

---

## BAGIAN C: Mengunggah Frontend ke GitHub (Dari HP Mode Desktop)

### Langkah 1 — Buat Repository Baru
1. Buka `https://github.com` (pastikan mode **Situs desktop** aktif) dan login.
2. Tekan tombol `+` di kanan atas → **New repository**.
3. Isi:
   - **Repository name**: contoh `kas-santri-pesantren`
   - Pilih **Private** (disarankan) atau **Public** (*ingat: tidak boleh ada rahasia atau data santri di dalam repository!*).
4. Tekan **Create repository**.

### Langkah 2 — Unggah File Proyek
1. Di halaman repository baru, tekan tautan **uploading an existing file**.
2. Unggah seluruh file proyek (folder `src/`, `public/`, `supabase/`, `index.html`, `package.json`, `tsconfig.json`, `vite.config.ts`, `.env.example`, dan file panduan ini).
   - **Jangan** mengunggah folder `node_modules/` atau `dist/`.
   - **Jangan** mengunggah file `.env` yang berisi kunci rahasia!
3. Tulis pesan commit: `Upload awal Sistem Pembayaran Santri`.
4. Tekan **Commit changes**.

### Langkah 3 — Pasang Variabel Lingkungan (Secrets / Env)

**Pilihan 1 (Paling Mudah & Gratis HTTPS): Deploy via Vercel / Netlify**
1. Buka `https://vercel.com` → login dengan akun GitHub Anda.
2. Tekan **Add New** → **Project** → pilih repository `kas-santri-pesantren` → **Import**.
3. Buka bagian **Environment Variables**, lalu tambahkan 3 variabel ini:
   - Name: `VITE_SUPABASE_URL` → Value: *Project URL Supabase Anda*
   - Name: `VITE_SUPABASE_ANON_KEY` → Value: *anon public key Supabase Anda*
   - Name: `VITE_INSTITUTION_CODE` → Value: *3 huruf kode lembaga (mis. `PDH`)*
4. Tekan **Deploy**. Tunggu ±1–2 menit. Aplikasi Anda langsung aktif dengan HTTPS & PWA!

**Pilihan 2: GitHub Pages**
1. Buka file **`vite.config.ts`** di repository GitHub Anda (tekan ikon pensil *Edit*).
2. Tambahkan `base: '/nama-repository-anda/',` tepat di bawah `return {` (baris sekitar **10**).
   - Contoh: jika nama repository `kas-santri-pesantren`, tulis `base: '/kas-santri-pesantren/',`.
3. Buka tab **Settings** → **Secrets and variables** → **Actions** → **New repository secret**.
4. Tambahkan `VITE_SUPABASE_URL` dan `VITE_SUPABASE_ANON_KEY`.
5. Tambahkan workflow GitHub Actions (`.github/workflows/deploy.yml`) yang menjalankan `npm ci` lalu `npm run build` dengan `env` tersebut dan mempublikasikan folder `dist/` ke GitHub Pages.

### Langkah 4 — Daftarkan Alamat Web di Supabase Auth
1. Salin alamat web aplikasi Anda yang sudah online (mis. `https://kas-santri.vercel.app`).
2. Buka Supabase → **Authentication** → **URL Configuration**.
3. Isi **Site URL** dengan alamat web tersebut dan tambahkan ke **Redirect URLs**.
4. Tekan **Save**.

---

## BAGIAN D: Memasang Aplikasi ke Layar Utama HP (PWA)

1. Buka alamat aplikasi Anda di **Google Chrome HP Android**.
2. Tekan tombol **Pasang Aplikasi** yang muncul di bagian atas/menu aplikasi, **atau** tekan titik tiga Chrome → **Tambahkan ke layar utama** (*Install app*).
3. Aplikasi **KasSantri** akan muncul seperti aplikasi HP asli dengan ikon sendiri.

---

## BAGIAN E: Pemecahan Masalah Umum (Checklist Pemula)

| Masalah | Penyebab | Solusi |
|---|---|---|
| Muncul error saat klik **Run** di SQL Editor | Hanya sebagian teks `supabase/schema.sql` yang tersalin | Hapus editor, salin ulang dari baris 1 sampai baris terakhir lalu klik **Run** |
| Data tidak muncul / masih mode pratinjau | Variabel `VITE_SUPABASE_URL` atau `VITE_SUPABASE_ANON_KEY` belum diisi atau belum di-redeploy | Isi variabel di Vercel/GitHub Actions lalu jalankan **Redeploy** |
| Petugas tidak bisa menambah santri | **Normal (sesuai PRD Revisi)** | Petugas memang dikunci **read-only** untuk data santri di UI & RLS database |
| Foto santri tidak tampil di tab baru | Bucket `santri-private` bersifat privat | Pastikan frontend meminta *signed URL* dengan sesi login aktif |
| Dua tab browser membuka akun sama | Jika sesi lama masih ada | Setiap tab memakai `sessionStorage` terpisah — cukup login dengan akun berbeda pada tab baru |
| Reset Aplikasi diblokir | Belum memenuhi syarat aman | Pastikan ada **backup terverifikasi**, **1 Pimpinan + 2 Petugas berbeda** sudah menekan **Konfirmasi Reset Aplikasi**, dan belum lewat **24 jam** |
