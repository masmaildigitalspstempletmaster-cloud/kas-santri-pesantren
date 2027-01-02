# Checklist Pengujian & Verifikasi Akhir — Sistem Pembayaran Santri (SPS)

Dokumen ini digunakan untuk menguji seluruh fitur, hak akses peran (**Admin**, **Petugas**, **Pimpinan**), aturan bisnis keuangan, keamanan Supabase, tampilan HP/Desktop, Scan QR, serta Cetak Kartu sebelum aplikasi dipakai secara penuh.

> **Cara pakai:** Centang `[x]` jika hasil sesuai harapan. Jika ada yang tidak sesuai, catat nomor skenario dan detailnya di bagian **9. Log Temuan Bug** di paling bawah.

---

## 1. Persiapan & Cek Infrastruktur

### A. GitHub & Deploy
- [✔️] Push / update `package.json` (termasuk `jsqr`, `jspdf`, `qrcode`, `@types/qrcode`) ke branch `main`.
- [✔️] Tab **Actions** → workflow `Deploy ke GitHub Pages` berstatus **Hijau (Success)**.
- [✔️] GitHub Secrets sudah terisi: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_INSTITUTION_CODE`.
- [✔️] Buka URL live di **HTTPS** (wajib agar kamera Scan QR & PWA bisa aktif di HP).

### B. Supabase (Database, Storage & Migrasi SQL)
Pastikan seluruh skrip SQL di folder `supabase/` sudah dijalankan berurutan di **SQL Editor** Supabase:
- [✔️] `supabase/schema.sql` (skema awal)
- [✔️] `supabase/fix_rls_and_reconcile.sql` (kebijakan RLS & fungsi rekonsiliasi)
- [✔️] `supabase/migration_scheduled_tariff_and_multimonth.sql` (tarif terjadwal & bayar multi-bulan)
- [✔️] `supabase/migration_automation_and_emergency_edit.sql` (otomatisasi & edit darurat)
- [✔️] `supabase/migration_security_and_storage.sql` (hardening `anon`, `get_app_storage_metrics`, bucket privat)
- [✔️] `supabase/migration_handover_and_concession_rules.sql` (aturan setoran berjenjang & keringanan)
- [✔️] Bucket Storage `santri-private` berstatus **Private** (`public = false`).

### C. Akun Uji
Siapkan minimal 3 akun aktif di halaman **Pengguna**:
- [ ] 1 akun **Admin** (uji seluruh fitur & konfigurasi)
- [ ] 1 akun **Petugas** (uji pembayaran, deposit, setoran, batas akses)
- [ ] 1 akun **Pimpinan** (uji monitoring, persetujuan, laporan, read-only)

---

## 2. Matriks Hak Akses per Peran (RBAC)

Uji login satu per satu dan pastikan menu yang **tidak berhak** tidak muncul di Sidebar Desktop maupun `Menu Aplikasi` HP:

| Menu / Fitur | Admin | Petugas | Pimpinan | Hasil Uji |
| --- | :---: | :---: | :---: | :---: |
| Dashboard | Ya | Ya | Ya | [ ] |
| Data Santri | Kelola penuh | **Hanya lihat** | **Hanya lihat** | [ ] |
| Cetak Kartu | **Ya (Eksklusif)** | Tidak muncul | Tidak muncul | [ ] |
| Kelas & Kamar | Ya | Tidak muncul | Tidak muncul | [ ] |
| Tahun Ajaran | Ya | Tidak muncul | Tidak muncul | [ ] |
| Tagihan | Kelola penuh | Lihat & cari | Lihat & cari | [ ] |
| Keringanan & Pembebasan | Ya | Tidak muncul | Tidak muncul | [ ] |
| Pembayaran | Ya | Ya | Tidak muncul | [ ] |
| Riwayat Transaksi | Ya (+ batal/edit) | Ya | Ya (lihat) | [ ] |
| Deposit Santri | Ya | Ya | Lihat | [ ] |
| Kas Lain & Biaya | Ya | Tidak muncul | Lihat | [ ] |
| Kas & Setoran | Ya | Ya (setor tunai) | Lihat / konfirmasi | [ ] |
| Laporan | Ya | Tidak muncul | Ya | [ ] |
| Pusat Persetujuan | Ya | Sesuai peran | Ya | [ ] |
| Pemberitahuan | Ya | Ya | Ya | [ ] |
| Pengguna | Ya | Tidak muncul | Tidak muncul | [ ] |
| **Pengaturan** | **Ya (Eksklusif)** | **Tidak muncul** | **Tidak muncul** | [ ] |
| Backup & Reset | Ya | Sesuai peran | Sesuai peran | [ ] |
| Riwayat Audit | Ya | Tidak muncul | Ya | [ ] |
| Profil (Mode & Warna) | Ya | Ya | Ya | [ ] |

- [ ] Saat login sebagai **Petugas** atau **Pimpinan** di HP: menu **Pengaturan** tidak ada, tetapi penggantian **Mode Terang/Redup/Gelap** (3 ikon di kanan atas **Menu Aplikasi**) dan **Warna Dasar** tetap berfungsi.
- [ ] Saat login sebagai **Petugas** atau **Pimpinan** di Desktop: penggantian mode cepat ada di header atas, dan pilihan **Warna Dasar** ada di halaman **Profil**.
- [ ] Jika pengguna non-admin mencoba mengakses route terlarang (mis. `pengaturan` atau `cetak_kartu`), sistem otomatis menolak / mengarahkan kembali ke Dashboard.

---

## 3. Pengujian Tema, Tampilan & Responsivitas

### A. Warna Dasar per Role & 3 Mode Ambience
- [ ] Ubah **Warna Dasar** saat login sebagai **Admin** (mis. `Emerald Al-Huda`) → ubah ke mode Terang, Redup, dan Gelap. Pastikan kontras teks terbaca jelas.
- [ ] Beralih ke akun **Petugas** → ubah **Warna Dasar** ke warna berbeda (mis. `Samudra Sapphire`).
- [ ] Kembali ke akun **Admin** → pastikan warna **Admin** tetap `Emerald Al-Huda` (tidak tertimpa warna Petugas).

### B. Tampilan HP (`< 768px`)
- [ ] **Halaman Cetak Kartu di HP** bisa di-scroll mulus dari atas sampai tombol paling bawah (tidak terkunci).
- [ ] Di **Menu Aplikasi**, **3 ikon mode tampilan (Terang / Redup / Gelap)** berada di **kanan atas header** sebelah tombol tutup (`X`), dan kartu besar "Mode Tampilan" sudah hilang.
- [ ] Scroll di halaman daftar/tabel (Santri, Tagihan, Keringanan, Riwayat, Deposit, Kas & Setoran, Pengguna, Audit) berhenti rapi **tepat di atas navigasi bawah HP** (baris paling bawah tidak tertutup).
- [ ] Tombol **"Simpan & Terbitkan Bukti"** di halaman **Pembayaran** bisa di-scroll sampai terlihat penuh di atas navigasi bawah HP.
- [ ] Filter di semua halaman tampil rapi **1 baris** (tanpa bertumpuk atau memotong layar).

### C. Tampilan Desktop (`≥ 1024px`)
- [ ] Halaman tabel: header menu, submenu, dan bar filter tetap **diam**, hanya area tabel yang di-scroll.
- [ ] Judul kolom tabel (`<th>`) menempel (sticky) saat di-scroll ke bawah dan tetap sejajar saat di-scroll ke kanan/kiri.
- [ ] Halaman `Pengaturan` dan `Backup & Reset`: submenu horizontal *scroll-spy* mengikuti posisi kartu yang sedang di atas, dan wheel mouse di atas submenu menggeser submenu secara horizontal.

---

## 4. Pengujian Fitur Scan QR Universal

Uji menggunakan: **(a) Kamera HP langsung**, **(b) Pilih/Foto gambar QR**, dan **(c) Ketik manual / Scanner USB** (`SANTRI:...` atau NIS).

- [ ] **Data Santri** (HP & Desktop): scan QR langsung menampilkan santri sesuai NIS.
- [ ] **Tagihan**: scan QR langsung menampilkan seluruh tagihan milik santri tersebut.
- [ ] **Keringanan & Pembebasan**:
  - [ ] Scan QR di bar pencarian filter menampilkan data keringanan/pembebasan santri tersebut.
  - [ ] Scan QR di formulir (*Pilih Santri*) langsung memilih santri pada kartu **Santri yang Terpilih**.
- [ ] **Pembayaran**: scan QR di pemilih santri langsung memilih santri & memunculkan daftar tagihan belum lunasnya.
- [ ] **Riwayat Transaksi**: scan QR langsung menampilkan semua riwayat pembayaran santri tersebut.
- [ ] **Deposit Santri**: scan QR di filter maupun di formulir tambah/tarik deposit langsung memilih/menampilkan santri.
- [ ] **Riwayat Audit**: scan QR mencocokkan **nama lengkap** santri pada catatan log.
- [ ] **Cetak Kartu (Admin)**: scan QR langsung memfokuskan kartu santri tersebut (termasuk jika santri berstatus lulus/arsip).
- [ ] **Uji Negatif QR**:
  - [ ] Scan QR acak / bukan kartu santri → muncul pesan kesalahan jelas, **tidak** crash, aplikasi tetap stabil.
  - [ ] Tolak izin kamera → muncul panduan jelas dan fallback **Pilih / Foto Gambar QR** + **Input Manual** tetap berjalan normal.
  - [ ] Tutup modal QR saat kamera menyala → lampu indikator kamera perangkat langsung mati (stream di-release).
  - [ ] Tombol **Coba Lagi** saat kamera gagal benar-benar mencoba ulang membuka kamera.
  - [ ] Pastikan scanner mendukung tombol **ganti kamera** (depan/belakang) dan **lampu flash** (pada HP yang mendukung).

---

## 5. Pengujian Desain & Cetak Kartu Identitas Santri (Admin)

- [ ] Di **Detail Santri** (klik nama santri, bukan ikon mata): bagian **Belakang Kartu** (foto, QR, Nama, NIS, Alamat) tampil pertama; klik baris **Tampilkan Bagian Depan** membuka kartu depan dengan animasi mulus dan ikon panah berputar.
- [ ] **Bagian Depan**: hanya menampilkan logo lembaga, nama *Pondok Pesantren*, judul *Sistem Pembayaran Santri*, slogan *"Mudah, Transparan, dan Terpercaya"*, ornamen Islami & siluet masjid. **Tidak ada** foto, data pribadi, atau QR code.
- [ ] **Bagian Belakang**: foto persegi membulat di kiri atas, QR code asli (`SANTRI:<qrToken>`) di bawah foto, hanya **Nama**, **NIS**, **Alamat** di kanan, plus slogan *"Bersama Membangun Generasi Islami"*.
- [ ] Coba ganti preset warna & color picker *Warna Utama* + *Warna Emas* → preview langsung berubah.
- [ ] **PDF Kartu Dua Sisi**: ukuran presisi `85,60 × 53,98 mm` (+ `3 mm` bleed jika toggle aktif), teks dan QR tajam (vektor).
- [ ] **PDF Stiker** (bagian belakang saja): uji preset `Mini`, `Sedang`, `Standar`, `Besar` dan slider lebar kustom.
- [ ] **PDF Lembar Cetak A4**: pilih beberapa santri, cek susunan grid + tanda potong (*crop marks*) + pembalikan kolom horizontal otomatis untuk cetak bolak-balik (*duplex*).
- [ ] **QR Scan Kartu Hasil Cetak**: cetak / tampilkan PDF di layar lain lalu scan dengan HP dari halaman **Pembayaran** → **harus langsung mengenali santri yang tepat!**

---

## 6. Pengujian Modul & Aturan Bisnis Keuangan

### A. Data Santri, Kelas & Tahun Ajaran
- [ ] Tambah santri baru → NIS terbentuk sesuai format (`[KODE3][YY][MM][URUT]`), `qrToken` unik dibuat otomatis, dan foto (≤ 3 MB, JPG/PNG/WEBP) tersimpan.
- [ ] Klik nama santri/petugas di tabel atau riwayat mana pun → popover/detail terbuka tanpa perlu ikon mata.
- [ ] Tahun ajaran aktif hanya boleh 1; coba aktifkan tahun ajaran baru yang tidak valid → ditolak dengan pesan jelas.
- [ ] Santri berstatus **lulus/keluar/arsip** tetap punya riwayat transaksi & kartu, tetapi tidak ikut tagihan otomatis santri aktif baru.

### B. Katalog, Penargetan & Otomatisasi Tagihan
- [ ] Buat katalog tagihan **bulanan** dan **non-bulanan** → **tidak** langsung menarget/menerbitkan tagihan saat pembuatan katalog.
- [ ] **Penerbitan Tagihan** baru menarget kelas/kamar/santri yang dipilih.
- [ ] Uji **Tambah Tagihan Satuan** → di bawah kolom pilih santri tampil kartu **Santri yang Terpilih** yang konsisten.
- [ ] Uji tagihan otomatis: tidak menduplikasi tagihan untuk santri & periode bulan yang sama.

### C. Aturan Ketat Keringanan vs Pembebasan (SANGAT PENTING!)
- [ ] **Keringanan Bulanan**:
  - [ ] Hanya berlaku untuk tagihan yang sudah terbit / terjadwal & **belum dibayar** (tagihan yang sudah lunas tidak muncul).
  - [ ] Memiliki kolom **Tanggal Mulai** dan **Batas Akhir**.
  - [ ] Bisa **dinonaktifkan** selama belum lunas; setelah dinonaktifkan **tidak bisa diaktifkan lagi** (harus buat baru).
  - [ ] Jika sudah lewat bulan terakhir tetapi tagihan periode keringanan **masih menunggak**, keringanan **tetap melekat** sampai tagihan tersebut lunas.
  - [ ] Jika seluruh tagihan periode keringanan sudah dibayar lunas, keringanan otomatis **nonaktif**.
  - [ ] Santri yang sudah dapat keringanan dan belum jadi tunggakan bisa menerima keringanan baru.
- [ ] **Keringanan Non-Bulanan / Satuan**:
  - [ ] Kolom **Batas Akhir Keringanan** **disembunyikan** (tidak perlu diisi).
  - [ ] Bisa dinonaktifkan sebelum dibayar; otomatis nonaktif & terkunci setelah dibayar.
- [ ] **Pembebasan**:
  - [ ] **Hanya** bisa diberikan untuk tagihan yang **sudah menunggak** (jatuh tempo).
  - [ ] Jika tagihan sudah pernah mendapat keringanan lalu menunggak, **nominal yang dibebaskan** adalah sisa kewajiban **setelah keringanan** (bukan nominal penuh awal).
  - [ ] **Pembebasan TIDAK bisa dinonaktifkan** setelah dibuat.

### D. Pembayaran, Multi-Bulan & Deposit
- [ ] Bayar **Tunai** dan **Transfer** (1 tagihan maupun banyak bulan sekaligus).
- [ ] Uji bayar **sebagian / cicilan** → status tagihan berubah ke *sebagian*, sisa tagihan berkurang akurat.
- [ ] Uji bayar **menggunakan saldo Deposit** → saldo deposit berkurang persis sebesar yang dipakai.
- [ ] Uji **Kelebihan bayar** (jika diizinkan masuk deposit) → tercatat rapi di buku besar deposit (`student_deposit_ledger`).
- [ ] Bukti pembayaran (no. bukti unik, rincian nominal, petugas) terbit dan tidak ganda jika tombol diklik cepat berkali-kali.
- [ ] Saldo **Kas Tunai Petugas/Admin** (untuk Tunai) atau **Bank Pesantren** (untuk Transfer) bertambah tepat sebesar nominal masuk.

### E. Riwayat Transaksi & Pembatalan
- [ ] Batalkan 1 pembayaran uji (oleh Admin) dengan alasan jelas.
- [ ] Pastikan: status tagihan kembali ke semula (*belum bayar / sebagian*), saldo kas berkurang balik, saldo deposit kembali jika sempat dipakai, dan catatan tercatat di **Riwayat Audit**.

### F. Kas & Setoran Berjenjang + Pencocokan Kas
- [ ] Di HP & Desktop, formulir input dibuka lewat tombol **`+` (FAB)** di kanan bawah.
- [ ] Setoran **Petugas → Admin**: masukkan nominal melebihi saldo tunai petugas → harus **ditolak**.
- [ ] Lampirkan bukti setoran / koordinat GPS (jika digunakan) → setelah dikonfirmasi penerima, saldo pengirim berkurang dan saldo penerima bertambah secara otomatis (tidak ganda).
- [ ] Uji **Pencocokan Kas**: selisih kas fisik vs sistem tercatat rapi beserta petugas dan alasan.

### G. Backup, Reset & Kapasitas Penyimpanan
- [ ] Kartu **Kapasitas Penyimpanan** menampilkan pemakaian database & storage serta otomatis memperbarui batas saat preset paket Supabase diubah (mis. *Free* → *Pro*).
- [ ] Uji **Unduh Backup** (JSON/Excel) → file bisa dibuka dan datanya lengkap.
- [ ] Jika ada permintaan **Reset Data**, pastikan melewati alur persetujuan (tidak bisa terhapus langsung tanpa konfirmasi/persetujuan).

---

## 7. Pengujian Keamanan Database (Supabase)

- [ ] **Uji Akses Anonim (`anon`)**: buka tab Incognito, coba akses REST endpoint tabel sensitif (`students`, `bills`, `payments`, `user_profiles`) hanya dengan `VITE_SUPABASE_ANON_KEY` **tanpa login** → harus ditolak (`401` / `403` / array kosong).
- [ ] **Uji Bucket Privat**: coba buka URL objek di bucket `santri-private` tanpa signed token → harus ditolak.
- [ ] **Uji Eskalasi Peran**: sebagai akun `petugas`, pastikan tidak dapat mengubah kolom `role` sendiri menjadi `admin` atau menghapus data santri/tagihan/audit log.
- [ ] **Cek Konsol Browser (`F12`)**: tidak ada error merah berulang, tidak ada kebocoran `service_role` key atau password di kode front-end.

---

## 8. Skenario Uji Anti-Salah-Data (Edge Cases)

- [ ] **Double-Click Submit**: klik cepat 2–3× tombol *Simpan Pembayaran* / *Simpan Setoran* → hanya **1 transaksi** yang masuk.
- [ ] **Koneksi Offline / Lambat**: matikan jaringan sesaat → indikator offline muncul; tidak ada data korup atau hilang diam-diam.
- [ ] **Input Nominal Nol / Negatif / Huruf**: form pembayaran, deposit, setoran, dan pengeluaran menolak angka `<= 0`.
- [ ] **Angka Total Konsisten**: bandingkan total penerimaan di **Dashboard**, **Riwayat Transaksi**, **Kas & Setoran**, dan **Laporan** pada periode yang sama → semua angka harus **cocok 100%**.
- [ ] **Santri Kembar (Nama Sama)**: scan QR atau cari dengan NIS tetap memilih santri yang tepat (pencocokan nama kembar via input manual QR otomatis ditolak agar tidak salah orang).
- [ ] **Hapus / Reset Filter**: setelah scan QR lalu menekan ikon `X` / *Reset Filter*, seluruh data kembali tampil normal.

---

## 9. Log Temuan Bug (Isi Saat Pengujian)

| No | Bagian / Modul | Peran & Perangkat | Langkah Kejadian | Seharusnya | Yang Terjadi | Status |
| -- | --- | --- | --- | --- | --- | --- |
| 1 |Icon Bayar di halaman dasbord |Peran Pimpinan |Masih ada di halaman dasbord pimpinan dan ketika di klik maka tetap di halaman dasbord dan kembali ke kartu yang paling atas |Seharusnya icon ini gak ada dan di ganti dengan icon yang lain yang sesuai untuk dasbord pimpinan, silahkan kamu kasih rekomendasi yaaa, kalo menurutku di ganti icon riwayat transaksi aja dan ketika di klik akan membuka halaman riwayat transaksi |Icon ini ketika di klik kembali ke kartu paling atas halaman dasbord | [ ] |
| 2 |Halaman Dasbord mode desketop | perangkat mode dasbord dan peran admin, pimpinan, dan petugas|Ketika di secrolll ke atas atau kebawah bagian navigasi dalam keadaan tertutup dan hanya menampilkan icon nya saja, yang terletak di samping mode dasbord, ikut bergerak keatas dan ke bawah|Seharusnya bgian navigasi dasbord ketika mode desketop, ketika di secroll maka gak ikut bergerak naik atau turun, yang bergerak hannya bagian isi nya saja|Yang terjadi malah ikut gerak ketika di secroll ke atas dan bawah| [ ] |
| 3 |Icon profile petugas yang ada di atas ketika mode desketop|perangkat mode desketop dan peran admin, pimpinan, dan petugas|Aku klik icon itu maka tampil halaman detail profile pengguna aplikasi seperti admin, pimpinan, dan petugas|Seharusnya ketika dalam terbuka halaman detail profile pengguna lalu aku klik lagi icon profile pengguna maka akan menutup halaman detail profile pengguna dan akan kembali ke halaman yang terbuka sebelum membuka halaman detail profile pengguna|Yang terjadi ketika di klik lagi icon profile pengguna halaman detail profile pengguna tidak tertutup| [ ] |
| 4 |Icon notifikasi di bagian atas|peran sebagai admin, pimpinan, dan petugas.Perangkat desketop, tablet, dan HP|Ketika aku sedang membuka halaman notifikasi aku meng klik icon notifikasi|Seharusnya ketika icon notifikasi di klik lagi ketika halaman notifikasi sedang di buka maka halaman notifikasi tertutup dan kembali ke halaman  yang terbuka sebelum membuka halaman notifikasi | | [ ] |
| 5 | | | | | | [ ] |
