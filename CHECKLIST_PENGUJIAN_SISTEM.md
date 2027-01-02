# Checklist Pengujian Lengkap & Uji Cepat Sistem — SPS Al-Huda

Panduan ini mencakup **seluruh fitur, peran (`Admin`, `Pimpinan`, `Petugas`), aturan bisnis, notifikasi, QR Scan, Cetak Kartu, keamanan Supabase, tampilan HP/Desktop, dan 4 penyempurnaan terbaru** — lengkap dengan **perintah uji cepat berbasis kode** untuk fitur yang sulit dites manual (notifikasi, batas storage ≥80%, pengingat backup >30 hari, aturan keringanan, QR, dan PDF).

> **Cara pakai:** Centang `[x]` jika sesuai harapan. Catat setiap kendala di bagian **11. Log Temuan Bug** di paling bawah.

---

## 1. Uji Cepat Otomatis (Jalankan Kode — Selesai dalam 3 Detik!)

Sebelum menguji manual di browser, jalankan perintah ini di terminal proyek (atau GitHub Codespaces/VS Code):

```bash
# 1. Jalankan seluruh unit test logika bisnis, QR, PDF kartu, storage, backup & UI prefs
npx --yes tsx --test src/lib/*.test.ts

# 2. Pastikan tidak ada error TypeScript
npm run lint

# 3. Pastikan build produksi sukses
npm run build
```

Apa saja yang **otomatis teruji** oleh perintah #1 (tanpa repot bikin data palsu di UI):
- [ ] **Otomatisasi Tagihan** (`automationHelpers.test.ts`): format judul bulan, penugasan santri baru, pencegahan duplikasi periode.
- [ ] **Navigasi Kembali / Back Stack** (`backNavigation.test.ts`): tombol back HP menutup modal dulu sebelum pindah halaman.
- [ ] **Aturan Bisnis Keringanan vs Pembebasan** (`billingRules.test.ts`): klasifikasi tagihan bulanan/nonbulanan/satuan, validasi form keringanan, aturan mulai/berakhir, kunci setelah lunas.
- [ ] **Statistik & Pembayaran** (`billingStats.test.ts`, `paymentHelpers.test.ts`): perhitungan sisa, status *lunas/sebagian/belum_lunas/batal*, payload RPC atomik, routing kas tunai vs bank, validasi tahun ajaran aktif.
- [ ] **Scan QR Universal** (`qrScanner.test.ts`): `SANTRI:<token>`, case-insensitive, fallback NIS/ID/nama unik, tolak nama kembar & QR tak dikenal.
- [ ] **Desain Kartu & PDF Vektor** (`studentCardPdf.test.ts`): ukuran ISO ID-1 `85,60 × 53,98 mm`, bleed `3 mm`, grid A4 (8 kartu/halaman), QR EC-H, ekspor 3 PDF valid (`%PDF-`).
- [ ] **Kapasitas Storage & Pengingat Backup** (`dashboardAlerts.test.ts`, `storageMetrics.test.ts`): ambang peringatan `≥80%`, kritis `≥95%`, backup kosong, belum backup, backup `>30 hari`.
- [ ] **Preferensi Ukuran Teks & Kepadatan** (`uiPreferences.test.ts`): isolasi per user ID, validasi nilai aman.

---

## 2. Cek Infrastruktur (GitHub & Supabase)

### A. GitHub & Deploy
- [✔️] Upload semua file terbaru (termasuk `package.json` yang memuat `jsqr`, `jspdf`, `qrcode`, `@types/qrcode`).
- [✔️] Tab **Actions** → workflow `Deploy ke GitHub Pages` berstatus **Hijau (Success)**.
- [✔️] Secrets terisi: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_INSTITUTION_CODE`.
- [✔️] Buka aplikasi via **HTTPS** agar kamera Scan QR & PWA berfungsi di HP.

### B. Supabase SQL Migrations
Pastikan seluruh file di folder `supabase/` sudah dijalankan berurutan di **SQL Editor**:
- [✔️] `supabase/schema.sql`
- [✔️] `supabase/fix_rls_and_reconcile.sql`
- [✔️] `supabase/migration_scheduled_tariff_and_multimonth.sql`
- [✔️] `supabase/migration_automation_and_emergency_edit.sql`
- [✔️] `supabase/migration_security_and_storage.sql`
- [✔️] `supabase/migration_handover_and_concession_rules.sql`
- [✔️] Bucket `santri-private` berstatus **Private** (`public = false`).

---

## 3. Matriks Hak Akses per Peran (RBAC)

Login bergantian sebagai **Admin**, **Petugas**, dan **Pimpinan**, lalu cek:

| Menu / Fitur | Admin | Petugas | Pimpinan | Uji |
| --- | :---: | :---: | :---: | :---: |
| Dashboard (+ banner peringatan sistem) | Ya + Alert | Ya (tanpa alert storage) | Ya + Alert | [✔️] |
| Shortcut **Scan QR Cepat** (HP Dashboard) | Lengkap (6 aksi) | Bayar, Tagihan, Deposit, Detail | Tagihan, Deposit, Detail | [✔️] |
| Data Santri | Kelola penuh | **Hanya lihat** | **Hanya lihat** | [✔️] |
| Cetak Kartu & Stiker | **Ya (Eksklusif)** | Tidak muncul | Tidak muncul | [✔️] |
| Kelas & Kamar | Ya | Tidak muncul | Tidak muncul | [✔️] |
| Tahun Ajaran | Ya | Tidak muncul | Tidak muncul | [✔️] |
| Tagihan | Kelola penuh | Lihat & cari | Lihat & cari | [✔️] |
| Keringanan & Pembebasan | Ya | Tidak muncul | Tidak muncul | [✔️] |
| Pembayaran | Ya | Ya | Tidak muncul | [✔️] |
| Riwayat Transaksi | Ya (+ batal/edit) | Ya | Ya (lihat) | [✔️] |
| Deposit Santri | Ya | Ya | Lihat | [ ] |
| Kas Lain & Biaya | Ya | Tidak muncul | Lihat | [✔️] |
| Kas & Setoran | Ya | Ya (setor tunai) | Lihat / konfirmasi | [✔️] |
| Laporan | Ya | Tidak muncul | Ya | [✔️] |
| Pusat Persetujuan | Ya | Sesuai peran | Ya | [✔️] |
| Pemberitahuan (Notifikasi) | Ya | Ya | Ya | [✔️] |
| Pengguna | Ya | Tidak muncul | Tidak muncul | [✔️] |
| **Pengaturan** | **Ya (Eksklusif)** | **Tidak muncul** | **Tidak muncul** | [✔️] |
| Backup & Reset | Ya | Sesuai peran | Sesuai peran | [✔️] |
| Riwayat Audit | Ya | Tidak muncul | Ya | [✔️] |
| **Profil** (Mode, Warna, Ukuran Teks, Kepadatan) | Ya | Ya | Ya | [✔️] |

---

## 4. Uji 4 Penyempurnaan Terbaru

### A. Sinkronisasi Warna Kartu di Detail Santri
- [✔️] Buka **Cetak Kartu** (Admin) → ubah warna ke preset lain (mis. `Sapphire`) atau *Warna Utama / Emas* kustom.
- [✔️] Buka **Data Santri** → klik nama salah satu santri → tab **Profil**.
- [✔️] Pastikan kartu **Bagian Belakang** dan dropdown **Bagian Depan** langsung memakai warna yang sama seperti di **Cetak Kartu** tanpa perlu refresh!

### B. Shortcut "Scan QR Cepat" di HP (`Dashboard`)
- [✔️] Buka Dashboard di HP (`< 768px`) → pastikan tombol mengambang **`Scan QR`** muncul rapi di kanan bawah **di atas navigasi bawah HP**.
- [✔️] Scan kartu/stiker santri → muncul sheet ringkasan santri (nama, NIS, kelas, jumlah belum lunas, saldo deposit) + tombol aksi sesuai peran.
- [✔️] Uji tombol **Bayar** → langsung membuka `Pembayaran` dengan santri terpilih.
- [✔️] Uji tombol **Lihat Tagihan** → langsung membuka `Tagihan` terfilter ke NIS santri.
- [✔️] Uji tombol **Deposit** → langsung membuka `Deposit` terfilter ke NIS santri.
- [✔️] Uji tombol **Detail Santri** → langsung membuka sheet **Detail Santri** santri tersebut.
- [✔️] Uji sebagai **Admin**: tombol **Keringanan** dan **Cetak Kartu** muncul & langsung memilih santri.
- [✔️] Uji sebagai **Pimpinan**: tombol **Bayar**, **Keringanan**, dan **Cetak Kartu** **tidak** muncul.

### C. Peringatan Kapasitas Penyimpanan (≥80%) & Pengingat Backup (>30 Hari)
- [✔️] Saat ada data santri/tagihan/pembayaran dan belum pernah backup JSON terverifikasi → banner **`Belum Pernah Backup Data`** muncul di Dashboard untuk **Admin** dan **Pimpinan** (tidak muncul untuk Petugas).
- [✔️] Klik **Backup Sekarang** → membuka `Backup & Reset` → buat & unduh backup JSON terverifikasi → kembali ke Dashboard → banner **hilang otomatis**!
- [ ] *(Uji cepat tanpa menunggu 30 hari — lihat bagian 8 di bawah.)*

### D. Preferensi Ukuran Teks & Kepadatan Baris per Pengguna
- [✔️] Buka **Profil Saya** (semua peran), **Pengaturan** (Admin), atau **Menu Aplikasi** (HP).
- [✔️] Ubah **Ukuran Teks** ke **Kecil / Normal / Besar** → teks seluruh aplikasi berubah mulus tanpa merusak layout.
- [✔️] Ubah **Kepadatan Baris** ke **Ringkas** → baris tabel dan kartu menjadi lebih rapat sehingga muat lebih banyak data di layar.
- [✔️] Ganti akun ke peran lain → pastikan preferensi akun pertama **tidak tertimpa** akun kedua.

---

## 5. Uji Tema, Scroll & Navigasi HP / Desktop

- [ ] **Warna Dasar per Role**: ubah warna untuk Admin, Petugas, dan Pimpinan berbeda-beda; uji mode **Terang / Redup / Gelap** di masing-masing warna.
- [ ] **Menu Aplikasi HP**: 3 ikon mode tampilan (**Terang / Redup / Gelap**) berada di **kanan atas header** sebelah `×`; kartu besar "Mode Tampilan" sudah hilang; **Warna Dasar** tampil 2 kolom terbaca jelas.
- [ ] **Cetak Kartu di HP**: bisa di-scroll mulus dari atas sampai tombol PDF paling bawah.
- [ ] **Scroll Mentok di Atas Navigasi HP**: baris tabel paling bawah di semua halaman & tombol **"Simpan & Terbitkan Bukti"** di `Pembayaran` tidak tertutup bottom nav HP.
- [ ] **Desktop Tabel**: judul kolom (`<th>`) sticky saat di-scroll ke bawah dan tetap sinkron saat digeser kanan/kiri; header menu, submenu, dan filter tidak ikut ter-scroll.
- [ ] **Pengaturan & Backup (Desktop)**: submenu horizontal *scroll-spy* mengikuti kartu aktif dan wheel mouse menggeser submenu secara horizontal.

---

## 6. Uji Scan QR Universal di Semua Halaman

Uji dengan **(1) Kamera langsung**, **(2) Pilih/Foto gambar QR**, dan **(3) Ketik manual / Scanner USB**:
- [ ] **Data Santri** (HP & Desktop) → langsung memfilter santri.
- [ ] **Tagihan** → menampilkan semua tagihan santri.
- [ ] **Keringanan & Pembebasan** (filter & pemilih santri) → menyaring / langsung memilih santri.
- [ ] **Pembayaran** → langsung memilih santri & tagihan belum lunasnya.
- [ ] **Riwayat Transaksi** → menampilkan seluruh transaksi santri.
- [ ] **Deposit Santri** → menampilkan saldo & mutasi santri.
- [ ] **Riwayat Audit** → menyaring log berdasarkan **nama lengkap** santri.
- [ ] **Cetak Kartu** → memfokuskan kartu santri (termasuk status lulus/arsip).
- [ ] **Uji Negatif**: QR acak memunculkan pesan error jelas tanpa crash; izin kamera ditolak menampilkan panduan + fallback foto/manual; menutup modal mematikan lampu kamera; tombol **Coba Lagi** bekerja.

---

## 7. Uji Notifikasi (Skenario Simpel + Uji Cepat Kode!)

### A. Uji Manual Cepat di UI
- [ ] Cek ikon **lonceng (Pemberitahuan)** di header: badge angka menunjukkan jumlah notifikasi **belum dibaca** sesuai `role` aktif.
- [ ] Tandai 1 notifikasi sebagai **dibaca** → angka badge berkurang `1`.
- [ ] Klik **Tandai Semua Dibaca** → badge menjadi `0` / hilang.
- [ ] Buat 1 aksi yang memicu notifikasi (contoh: **Admin** membuat permintaan *Reset Data* atau *Perubahan Otomatisasi*, atau **Petugas** mencatat *Setoran Tunai*) → cek notifikasi muncul di **Pimpinan / Admin** dengan tautan navigasi yang tepat.
- [ ] Cek notifikasi **Masa Periode Berakhir**: bila `academicYear.isActive = true` dan `endDate < hari ini`, Admin otomatis menerima notifikasi `"Masa Periode Berakhir"` yang mengarahkan ke **Tahun Ajaran**.

### B. Uji Cepat Notifikasi & Alert Lewat SQL Supabase *(Opsional — Khusus Akun Admin)*
Jika ingin menguji tampilan & badge notifikasi **tanpa harus menjalankan skenario panjang**, jalankan query uji ini di **Supabase SQL Editor**, lalu **hapus kembali** setelah dicek:

```sql
-- 1. Sisipkan 1 notifikasi uji untuk peran admin (ganti 'admin' ke 'petugas'/'pimpinan' untuk uji peran lain)
INSERT INTO public.notifications (role_target, title, body, link_page, is_read)
VALUES (
  'admin',
  '[UJI] Notifikasi Tes Sistem',
  'Ini notifikasi percobaan untuk mengecek badge lonceng, filter peran, dan tautan halaman.',
  'backup_reset',
  false
);

-- 2. Setelah selesai menguji di aplikasi, bersihkan notifikasi uji:
DELETE FROM public.notifications WHERE title = '[UJI] Notifikasi Tes Sistem';
```

---

## 8. Uji Cepat Fitur "Ribet" via Console Browser (`F12`)

Tempel potongan kecil ini di tab **Console** browser (`F12`) untuk menguji fitur yang biasanya memakan waktu:

### A. Uji Simulasi Warna Kartu & Preferensi Teks (Tanpa Klik Berulang)
```js
// Cek key penyimpanan preferensi yang tersimpan di perangkat ini
Object.keys(localStorage)
  .filter(k => k.startsWith('kassantri_'))
  .forEach(k => console.log(k, '=>', localStorage.getItem(k)));
```

### B. Uji Keamanan Akses `anon` Supabase (Harus Ditolak!)
Buka tab **Incognito**, tekan `F12` → **Console**, ganti URL & ANON KEY sesuai `.env`:
```js
// Uji baca tabel sensitif TANPA login (harus status 401/403 atau array kosong [])
fetch('https://PROJECT_REF.supabase.co/rest/v1/students?select=*', {
  headers: {
    apikey: 'SUPABASE_ANON_KEY',
    Authorization: 'Bearer SUPABASE_ANON_KEY'
  }
}).then(async r => console.log('Status:', r.status, 'Body:', await r.text()));
```

### C. Uji Simulasi Alert Storage ≥80% & Backup >30 Hari di Mode Kode
```bash
# Sudah langsung teruji otomatis di file unit test!
npx --yes tsx --test src/lib/dashboardAlerts.test.ts src/lib/storageMetrics.test.ts
```

---

## 9. Uji Aturan Bisnis Kritis (Anti-Salah-Data)

- [ ] **Katalog vs Penerbitan**: buat katalog bulanan/nonbulanan → **tidak** langsung menarget/membuat tagihan santri; penargetan hanya saat **Penerbitan Tagihan**.
- [ ] **Keringanan Bulanan**: hanya untuk tagihan belum lunas; punya *Tanggal Mulai* & *Batas Akhir*; bisa dinonaktifkan sebelum lunas dan **tidak bisa diaktifkan ulang**; jika periode lewat tapi masih menunggak → keringanan tetap melekat sampai lunas; jika semua lunas → otomatis nonaktif.
- [ ] **Keringanan Non-Bulanan / Satuan**: kolom **Batas Akhir** disembunyikan; bisa dinonaktifkan sebelum dibayar; otomatis nonaktif & terkunci setelah dibayar.
- [ ] **Pembebasan**: **hanya** untuk tagihan **menunggak**; jika santri sudah punya keringanan → nominal yang dibebaskan adalah sisa wajib **setelah keringanan**; **tidak bisa dinonaktifkan**.
- [ ] **Pembayaran & Multi-Bulan**: tunai/transfer/deposit; cicilan sebagian; kelebihan bayar masuk deposit; klik cepat tombol simpan **tidak** menggandakan transaksi.
- [ ] **Pembatalan Pembayaran**: status tagihan balik semula, saldo kas berkurang balik, deposit kembali jika sempat dipakai, tercatat di **Riwayat Audit**.
- [ ] **Kas & Setoran Berjenjang**: setor melebihi saldo ditolak; bukti & GPS tersimpan; konfirmasi memindahkan saldo pengirim → penerima tanpa dobel; pencocokan kas mencatat selisih & alasan.
- [ ] **Cetak Kartu PDF**: QR hasil cetak PDF *Kartu Dua Sisi*, *Stiker*, dan *Lembar A4* terbaca akurat saat di-scan HP.

---

## 10. Uji Konsistensi Angka & Keamanan Akhir

- [ ] Total penerimaan periode sama cocok 100% di **Dashboard**, **Riwayat Transaksi**, **Kas & Setoran**, dan **Laporan**.
- [ ] Nominal `<= 0` atau huruf ditolak di semua formulir pembayaran, deposit, setoran, dan pengeluaran.
- [ ] Role **Petugas** tidak bisa mengubah `role` sendiri jadi `admin` atau menghapus data santri/tagihan/audit.
- [ ] Bucket `santri-private` tidak bisa dibuka lewat URL publik tanpa signed URL.
- [ ] Konsol browser (`F12`) bebas error merah berulang.

---

## 11. Log Temuan Bug (Isi Saat Pengujian)

| No | Modul / Fitur | Peran & Perangkat | Langkah Kejadian | Seharusnya | Yang Terjadi | Status |
| -- | --- | --- | --- | --- | --- | :---: |
| 1 |Icon Bayar di halaman dasbord |Peran Pimpinan |Masih ada di halaman dasbord pimpinan dan ketika di klik maka tetap di halaman dasbord dan kembali ke kartu yang paling atas |Seharusnya icon ini gak ada dan di ganti dengan icon yang lain yang sesuai untuk dasbord pimpinan, silahkan kamu kasih rekomendasi yaaa, kalo menurutku di ganti icon riwayat transaksi aja dan ketika di klik akan membuka halaman riwayat transaksi |Icon ini ketika di klik kembali ke kartu paling atas halaman dasbord | [ ] |
| 2 |Halaman Dasbord mode desketop | perangkat mode dasbord dan peran admin, pimpinan, dan petugas|Ketika di secrolll ke atas atau kebawah bagian navigasi dalam keadaan tertutup dan hanya menampilkan icon nya saja, yang terletak di samping mode dasbord, ikut bergerak keatas dan ke bawah|Seharusnya bgian navigasi dasbord ketika mode desketop, ketika di secroll maka gak ikut bergerak naik atau turun, yang bergerak hannya bagian isi nya saja|Yang terjadi malah ikut gerak ketika di secroll ke atas dan bawah| [ ] |
| 3 |Icon profile petugas yang ada di atas ketika mode desketop|perangkat mode desketop dan peran admin, pimpinan, dan petugas|Aku klik icon itu maka tampil halaman detail profile pengguna aplikasi seperti admin, pimpinan, dan petugas|Seharusnya ketika dalam terbuka halaman detail profile pengguna lalu aku klik lagi icon profile pengguna maka akan menutup halaman detail profile pengguna dan akan kembali ke halaman yang terbuka sebelum membuka halaman detail profile pengguna|Yang terjadi ketika di klik lagi icon profile pengguna halaman detail profile pengguna tidak tertutup| [ ] |
| 4 |Icon notifikasi di bagian atas|peran sebagai admin, pimpinan, dan petugas.Perangkat desketop, tablet, dan HP|Ketika aku sedang membuka halaman notifikasi aku meng klik icon notifikasi|Seharusnya ketika icon notifikasi di klik lagi ketika halaman notifikasi sedang di buka maka halaman notifikasi tertutup dan kembali ke halaman  yang terbuka sebelum membuka halaman notifikasi | | [ ] |
| 5 |Pengembalian Deposit|Peran Petugas|Akses untuk petugas untuk mengembalikan deposit tidak ada, icon + gak ada di ekses petugas|Seharus nya petugas bisa mengembalikan Deposit santri|Yang terjadi sekarang Petugas gak punya akses untuk mengembalikan deposit| [ ] |
| 6 |Secroll di halaman dasbord|Peran Admin|Aku login sebagai petugas, kemudian aku coba secroll bagian dasbord, beberapa kali gak bisa di secroll|Seharusnya yaa normal bisa di secroll|Yang terjadi sekarang beberapa kali gak bisa di secroll ke atas atau kebawah , coba kamu cekkk yaaaa| [ ] |
| 5 | | | | | | [ ] |
