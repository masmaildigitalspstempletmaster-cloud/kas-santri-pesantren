# PRD SISTEM PEMBAYARAN SANTRI

## Revisi 1.1 --- Draft untuk Pemeriksaan Pemilik

**Status:** DRAFT, BELUM DISETUJUI\
**Bahasa:** Indonesia \| **Mata uang:** IDR \| **Zona waktu:**
Asia/Jakarta\
**Tahap:** Analisis/perancangan. Dokumen ini bukan kode, SQL produksi,
atau izin deployment.

> Pembuatan kode hanya boleh dimulai setelah pemilik menyatakan:
> **"SETUJU PRD, SILAHKAN BUAT KODE."**

## 0. Sumber dan urutan keputusan

Dokumen ini menggabungkan: 1. `RANCANGAN_SISTEM_PEMBAYARAN_SANTRI.md`
sebagai sumber aturan bisnis V1. 2.
`RANCANGAN_FITUR_DAN_STRUKTUR_MENU.md` sebagai keputusan fitur, menu,
alur, dan desain. 3. `PRD_SISTEM_PEMBAYARAN_SANTRI.md` versi 1.0. 4.
Keputusan eksplisit pemilik dalam pembahasan lanjutan.

Jika ada konflik, urutan kewenangan: (1) keputusan eksplisit terbaru
pemilik, (2) aturan bisnis V1, (3) rancangan fitur yang disetujui, (4)
usulan teknis. Hal yang belum diputuskan tidak boleh diasumsikan.

## 1. Ringkasan produk

Aplikasi web responsif dan PWA untuk mengelola data santri, tagihan
bulanan/nonbulanan, keringanan, pembayaran tunai/transfer, tunggakan,
deposit santri, pemasukan/pengeluaran, kas, setoran berjenjang, laporan,
dan audit.

Model distribusi adalah **Master Template dengan instalasi terpisah
untuk setiap pesantren**: project Supabase, repository GitHub, database,
storage, identitas, dan konfigurasi masing-masing. Data antarlembaga
tidak boleh bercampur.

Aplikasi mobile-first untuk HP Android, tablet, dan desktop. Gambar
referensi pertama menjadi inspirasi tampilan mobile dan gambar kedua
inspirasi desktop; bukan untuk disalin mentah-mentah.

## 2. Tujuan dan prinsip wajib

-   Perhitungan tagihan, keringanan, pembayaran, deposit, tunggakan,
    kas, setoran, dashboard, dan laporan harus konsisten.
-   Hak akses ditegakkan di backend/database, bukan hanya dengan
    menyembunyikan menu.
-   Tagihan adalah kewajiban; pembayaran adalah uang diterima;
    keringanan bukan pendapatan; deposit adalah hak/kredit santri; kas
    adalah uang yang dikuasai lembaga/pengguna.
-   Pembayaran dan perubahan saldo harus atomik, terlindungi dari
    transaksi ganda.
-   Riwayat keuangan tidak dihapus permanen melalui operasi normal.
-   Semua perubahan finansial harus memiliki audit trail.
-   Jangan menaruh service-role key/rahasia backend di frontend.
-   Jangan membuat data dummy di produksi.
-   Jangan mengklaim fitur sudah diuji jika belum.
-   Jangan mengubah proyek/database/data tanpa instruksi jelas.
-   Utamakan kemudahan HP, performa, keamanan, dan biaya yang hemat.

## 3. Ruang lingkup

### Termasuk V1

Manajemen santri, kelas/kamar/tahun ajaran; tagihan bulanan dan
nonbulanan; penugasan massal; perubahan nominal; keringanan; pembayaran
tunai/transfer, sebagian, multi-tagihan dan periode mendatang; deposit
dan pengembaliannya; pembatalan dengan persetujuan;
pemasukan/pengeluaran; kas dan setoran; dashboard; laporan PDF/Excel;
notifikasi; pusat persetujuan; pencarian global; multi-tab; PWA; kartu
informasi tiap halaman; tabel interaktif; personalisasi; kata motivasi
bergantian; animasi; backup, restore, arsip, reset; dokumentasi
handover.

### Di luar ruang lingkup V1

WhatsApp gateway otomatis, portal konfirmasi pembayaran wali santri,
pencatatan transaksi offline dengan sinkronisasi tertunda, dan database
bersama multi-pesantren.

Kenaikan kelas massal pernah muncul sebagai usulan di PRD 1.0, tetapi
status persetujuan eksplisitnya perlu dikonfirmasi sebelum menjadi
komitmen V1.

## 4. Peran dan hak akses

### Pimpinan

Melihat dashboard keseluruhan, data santri, tagihan/tunggakan,
transaksi, pemasukan/pengeluaran, kas, laporan, dan aktivitas.
Mengonfirmasi penerimaan setoran dari Admin. Memberi satu konfirmasi
Reset Aplikasi. Pada dasarnya read-only selain tindakan khusus tersebut.

### Admin

Mengelola santri, kelas, kamar, tahun ajaran, pengguna, tagihan,
penugasan, keringanan, perubahan nominal, backup/restore/reset,
personalisasi, laporan, dan pusat persetujuan. Memantau pembayaran,
menyetujui/menolak pembatalan, menerima setoran Petugas, menyerahkan
setoran ke Pimpinan, serta mencatat dan mengesahkan
pemasukan/pengeluaran.

### Petugas

Mencari/memilih santri, scan QR, melihat tagihan, mencatat pembayaran,
melihat riwayat yang diperlukan, mengajukan pembatalan, mengelola kas
sendiri, mengajukan setoran, dan memberi satu dari dua konfirmasi
Petugas untuk Reset.

**Keputusan khusus:** Petugas hanya boleh melihat/mencari/memilih data
santri. Petugas tidak boleh menambah, mengedit, mengarsipkan, atau
menghapus data santri.

### Matriks ringkas

  -----------------------------------------------------------------------------
  Area                    Pimpinan          Admin             Petugas
  ----------------------- ----------------- ----------------- -----------------
  Dashboard               Keseluruhan       Operasional       Transaksi/kas
                                                              sendiri

  Data santri             Lihat             Kelola            Lihat saja

  Tagihan/keringanan      Lihat             Kelola            Lihat untuk
                                                              pelayanan

  Pembayaran              Lihat             Pantau            Catat

  Pembatalan              Lihat             Setujui/tolak     Ajukan

  Pemasukan/pengeluaran   Lihat             Catat dan sahkan  Tidak boleh

  Kas/setoran             Konfirmasi        Terima            Ajukan setoran
                          setoran Admin     Petugas/kirim     
                                            Pimpinan          

  Pengguna/pengaturan     Profil sendiri    Kelola            Profil sendiri

  Backup/restore          Tidak             Kelola            Tidak

  Reset                   1 konfirmasi      Ajukan/eksekusi   2 konfirmasi
                                            akhir             berbeda
  -----------------------------------------------------------------------------

Semua pembatasan harus ditegakkan melalui backend, RLS, RPC/Edge
Function, dan pengujian otorisasi.

## 5. Struktur menu

### Pimpinan

Dashboard; Data Santri; Tagihan dan Tunggakan; Keuangan (Pembayaran,
Pemasukan dan Pengeluaran, Saldo Kas, Pencocokan Kas, Setoran dari
Admin); Laporan; Pemberitahuan; Riwayat Aktivitas; Profil.

### Admin

Dashboard; Data Santri (Daftar, Tambah, Arsip); Kelas dan Kamar; Tahun
Ajaran; Pengelolaan Tagihan (Bulanan, Katalog, Penugasan Nonbulanan);
Potongan dan Keringanan; Keuangan (Pembayaran, Riwayat, Pengajuan
Pembatalan, Pemasukan Lain, Pengeluaran, Deposit Santri); Kas dan
Setoran (Kas Petugas, Kas Admin, Pencocokan Kas, Setoran Petugas,
Setoran ke Pimpinan); Laporan; Pusat Persetujuan; Pemberitahuan;
Pengguna dan Hak Akses; Pengaturan; Backup; Riwayat Aktivitas; Profil.

### Petugas

Dashboard; Data Santri (read-only); Cari Santri/Scan QR; Catat
Pembayaran; Riwayat Transaksi; Kas Saya; Pencocokan Uang; Setoran ke
Admin; Pemberitahuan; Profil.

## 6. Standar UI seluruh halaman

Setiap halaman memiliki kartu informasi di bagian paling atas berisi
ikon, nama, deskripsi singkat, statistik aktual yang relevan, status
bila perlu, dan animasi halus. Contoh Data Santri: total, aktif,
nonaktif/arsip.

Setiap halaman menyediakan keadaan loading, empty, success, dan error
yang konsisten. Baris tabel dapat diklik/disentuh untuk membuka detail.
Pada desktop hover memberi umpan balik gerak/visual ringan dan cursor
pointer; pada mobile sentuhan membuka detail. Tombol aksi di dalam baris
tidak boleh ikut memicu pembukaan detail. Interaksi harus
keyboard-accessible dan tidak mengandalkan hover pada layar sentuh.

## 7. Data santri

Field wajib: NIK unik, nama lengkap, jenis kelamin, foto. Data lain:
NIS, alamat, kelas, kamar, tahun masuk opsional. Foto disimpan di
storage privat. QR tidak boleh membocorkan data keuangan.

**Format NIS yang disetujui:** 3 huruf kode lembaga + YYMM + 4 digit
urut, contoh `PPS26120001`. Kode contoh bukan kode wajib semua lembaga.
NIS otomatis, dapat diedit Admin selama unik, dan harus aman dari
duplikasi ketika dua pengguna membuat santri bersamaan.

Santri lulus/keluar diarsipkan, tidak mendapat tagihan baru, tetapi
histori dan tunggakan tetap tersimpan. Perubahan kelas/kamar hanya
memengaruhi tagihan masa depan; tagihan yang sudah terbentuk tetap pada
sasaran awal.

Detail santri memiliki tab Profil, Transaksi, Keringanan, dan Deposit.
Petugas hanya melihat; tombol pengelolaan data hanya untuk Admin.

## 8. Kelas, kamar, tahun ajaran, dan santri baru

Admin mengelola kelas/kamar dan tahun ajaran aktif. Tagihan lama tidak
berpindah saat santri pindah kelas/kamar. Tagihan untuk santri baru
ditentukan Admin: jenis tagihan dan bulan mulai dipilih secara sadar,
bukan otomatis menganggap semua santri memiliki kewajiban yang sama.

Kenaikan kelas massal masih perlu dikonfirmasi sebagai fitur wajib atau
opsional.

## 9. Tagihan

### Bulanan

Dibentuk otomatis berdasarkan aturan aktif: nama, jatuh tempo, tanggal
mulai kewajiban, nominal, tanggal penonaktifan, sasaran, catatan.
Tanggal jatuh tempo dapat dikonfigurasi Admin. Menonaktifkan aturan
hanya menghentikan tagihan baru setelah tanggal efektif; tagihan
lama/tunggakan tetap ada. Tidak boleh ada tagihan ganda untuk santri,
jenis, dan periode yang sama.

### Nonbulanan

Katalog bukan kewajiban sampai Admin membuat penugasan. Penugasan memuat
nominal, jatuh tempo, sasaran, dan catatan. Sasaran mendukung semua
santri, beberapa kelas, beberapa kamar, dan kombinasi. Antar-kelas OR;
antarkamar OR; kombinasi kelas dan kamar menggunakan kelompok kelas AND
kelompok kamar. Penugasan yang sudah dibuat tidak berubah ketika
kelas/kamar santri berubah.

Tagihan belum lunas yang melewati jatuh tempo masuk tunggakan.
Dashboard, daftar, detail, dan laporan memakai perhitungan yang sama.

## 10. Perubahan nominal dan keringanan

Admin menentukan nominal baru, tanggal/rentang efektif, cakupan
periode/sasaran, dan melihat pratinjau dampak sebelum menyimpan.
Pembayaran yang telah diterima tidak dihapus.

Jika pembayaran kurang dari kewajiban baru, sisa tetap menjadi
kewajiban. Jika sama, lunas. Jika pembayaran sah melebihi nominal baru
akibat penurunan nominal, selisih menjadi deposit santri. Semua
perubahan menyimpan nilai lama/baru, cakupan, waktu, Admin pelaku, dan
jumlah tagihan terdampak.

Keringanan berupa nominal tetap atau persentase; dapat untuk
individu/kelompok. Satu santri maksimal satu keringanan aktif untuk satu
jenis tagihan pada waktu yang sama. Nilai tidak boleh melebihi nominal
tagihan. **Persentase dihitung dari nominal tagihan terbaru yang berlaku
dan dihitung ulang ketika nominal berubah sesuai cakupan perubahan.**
Keringanan bukan pendapatan. Perubahan dan dampaknya harus diaudit.
Snapshot historis tidak boleh berubah tanpa aturan perubahan yang
disetujui.

## 11. Pembayaran

Metode tunai dan transfer. Tunai menambah kas tunai Petugas. Transfer
baru sah setelah Petugas memastikan dana benar-benar masuk ke rekening
lembaga; transfer bukan uang tunai yang dipegang Petugas.

Pembayaran sebagian diperbolehkan. Satu transaksi dapat dialokasikan ke
beberapa tagihan/periode, termasuk periode mendatang. Alokasi tidak
boleh melebihi sisa kewajiban. Transaksi harus atomik dan terlindungi
dari double-submit/idempotensi.

Alur satu halaman Petugas: cari/scan santri → lihat identitas, deposit
dan tagihan → pilih tagihan → tentukan alokasi → pilih metode →
verifikasi → simpan → tampilkan bukti otomatis.

Bukti berisi identitas lembaga, nomor transaksi, santri, waktu WIB,
Petugas, metode, rincian tagihan/periode, nominal, deposit terpakai, dan
sisa kewajiban. PDF/cetak thermal/bagikan manual direncanakan;
spesifikasi ukuran dan format akhir dikunci pada desain UI.

## 12. Deposit santri

Deposit adalah hak/kredit santri, bukan pendapatan dan bukan kas bebas.

Deposit terbentuk jika pembayaran sah yang telah diterima melebihi
kewajiban baru akibat penurunan nominal tagihan. Deposit dapat digunakan
untuk tagihan berikutnya dan **dapat dikembalikan kepada santri** sesuai
keputusan pemilik.

Buku mutasi wajib mencatat: - Pembentukan deposit. - Penggunaan untuk
tagihan. - Pembalikan akibat pembatalan yang sah. - Pengembalian kepada
santri. - Koreksi sah dengan alasan. - Saldo sebelum/sesudah, santri,
nominal, tanggal/waktu, pelaku, dan referensi transaksi.

Penggunaan deposit mengurangi saldo dan kewajiban dalam nilai yang sama,
tetapi tidak mencatat penerimaan kas baru. Pengembalian deposit
mengurangi saldo deposit dan harus memiliki metode, pelaksana, waktu,
alasan, referensi/bukti jika ada, serta audit.

**Belum diputuskan:** metode pengembalian, bukti penerimaan, siapa yang
menyerahkan uang secara fisik, dan apakah diperlukan pemeriksa tambahan
selain Admin. Jangan otomatis menyamakan pengembalian deposit dengan
pengeluaran umum. Santri dengan saldo deposit tetap dipertahankan ketika
lulus/keluar atau reset sampai haknya diselesaikan.

## 13. Pembatalan dan koreksi

Transaksi tidak dihapus. Petugas mengajukan pembatalan dengan alasan;
Admin menyetujui/menolak dengan catatan. Jika disetujui, transaksi
berstatus BATAL dan alokasi dibalik secara atomik. Kewajiban santri
dipulihkan sesuai nilai yang dibatalkan; bukti asli tetap tersedia dan
ditandai batal. Koreksi dilakukan melalui pembatalan dan input transaksi
baru yang benar. Pembatalan yang berkaitan dengan deposit harus membalik
mutasi secara benar tanpa saldo ganda.

## 14. Pemasukan dan pengeluaran

Admin dapat mencatat pemasukan lain dan mengelola kategori yang kelak
disetujui.

**Keputusan pengeluaran:** Admin dapat mencatat dan mengesahkan
pengeluaran langsung. Persetujuan Pimpinan sebelum pengeluaran sah tidak
diwajibkan berdasarkan keputusan saat ini. Petugas tidak boleh mencatat
pengeluaran. Pimpinan dapat melihat laporan/riwayat.

Setiap pengeluaran menyimpan Admin pembuat, waktu pembuatan, nominal,
kategori, deskripsi, sumber kas, metode, bukti jika tersedia, serta
histori perubahan: pelaku, waktu, alasan, nilai sebelum/sesudah, dan
status. Catatan asli tidak dihapus. Kategori bawaan dan alur kas sumber
masih belum diputuskan.

## 15. Kas, setoran, dan rekonsiliasi

Model konseptual PRD sebelumnya mengusulkan Kas Tunai Petugas, Kas Tunai
Admin, Kas Tunai Pimpinan, dan Rekening Bank Pesantren. Model ini perlu
divalidasi dalam desain teknis. Transfer bank tidak boleh dihitung
sebagai uang tunai Petugas. Perpindahan antarkantong bukan pendapatan
baru.

Alur setoran yang disepakati: Petugas mengajukan ke Admin; Admin
menghitung/mengonfirmasi; Admin menyerahkan ke Pimpinan; Pimpinan
menghitung/mengonfirmasi. Catat pemberi, penerima, waktu, nominal
aplikasi, nominal aktual, selisih, alasan, dan bukti jika tersedia.
Rekap transaksi berbeda dari serah terima.

**Pencocokan uang masih perlu dibahas.** Jangan menetapkan harian,
setiap pergantian petugas, kapan saja, atau wajib sebelum setoran
sebagai aturan final. Prosedur selisih, saldo awal setiap kantong,
kategori pemasukan/pengeluaran, tujuan rekening, dan apakah semua
pemasukan/pengeluaran mengikuti alur setoran yang sama juga belum
diputuskan. Selisih tidak boleh mengubah transaksi asli tanpa proses
koreksi dan audit.

## 16. Dashboard, pemberitahuan, laporan

Pimpinan: kondisi keseluruhan lembaga, santri aktif, tagihan,
pembayaran, tunggakan, pembayaran hari ini, grafik, metode,
pemasukan/pengeluaran, kas, setoran menunggu, aktivitas.

Admin: statistik santri, tagihan/tunggakan, pembayaran hari ini, kas
Petugas/Admin, pemasukan/pengeluaran, pembatalan, setoran tertunda,
pengingat, aktivitas, dan aksi cepat operasional.

Petugas: transaksi sendiri hari ini, tunai/transfer sendiri, riwayat,
kas sendiri, status pencocokan sesuai aturan kelak, setoran, notifikasi,
pencarian/QR, catat pembayaran.

Kata motivasi bergantian dikelola Admin. Pengingat jatuh tempo muncul
dalam aplikasi; WhatsApp otomatis tidak termasuk.

Laporan: pembayaran, tunggakan, tagihan, keringanan, transaksi batal,
deposit/mutasi, kas Petugas, pemasukan, pengeluaran, saldo/pencocokan,
setoran, aktivitas. Filter relevan dan ekspor PDF/Excel. Deposit harus
dibedakan dari pendapatan/kas.

## 17. Akun dan autentikasi

Admin pertama dibuat developer/penyiap sistem. Semua akun Pimpinan,
Admin, Petugas wajib mengganti password saat login pertama. Password
tidak boleh disimpan/dikirim dalam teks biasa. Admin mengelola akun,
peran, username/email, status aktif/nonaktif, reset password, dan
histori.

Lupa username/password dirancang melalui email terdaftar dengan
OTP/tautan aman, masa berlaku, sekali pakai, pembatasan percobaan, dan
pesan yang tidak membocorkan apakah email terdaftar. Detail provider
email ditetapkan pada desain teknis.

## 18. Multi-tab, PWA, dan routing

Aplikasi harus dapat dibuka pada dua tab browser dengan akun/peran
berbeda. Sesi/hak akses tab tidak boleh tertukar. Refresh mempertahankan
halaman dan sesi yang benar. Logout/pergantian akun pada satu tab harus
diuji terhadap isolasi sesi. Strategi autentikasi, token, state,
routing, dan perilaku logout belum boleh diklaim berhasil sebelum
pengujian nyata.

Aplikasi dapat dipasang dari browser Android ke layar utama, memiliki
nama/ikon, tampilan mobile, dan pembaruan terkendali. V1 online-first;
transaksi keuangan memerlukan internet. Cache hanya untuk aset statis
yang aman; data sensitif tidak boleh tersimpan dalam cache publik.

## 19. Desain premium

Referensi mobile dan desktop menjadi inspirasi. Mobile: kartu membulat,
statistik ringkas, navigasi bawah, formulir sederhana, tabel adaptif.
Desktop: sidebar, area konten luas, kartu statistik, grafik, panel
aktivitas, tabel interaktif.

Palet awal V1: Deep Navy `#071B3A`, Gold `#D4AF5F`, Background
`#F5F7FA`. Admin dapat mengubah nama aplikasi/lembaga, logo, warna
utama/sekunder/latar, motif/elemen visual, dan kata motivasi. Sediakan
preview dan penjaga kontras. Personalisasi tidak mengubah aturan bisnis,
data, perhitungan, atau akses.

Animasi premium untuk perpindahan halaman, menu, detail, hover tabel,
tombol, kartu, modal, dropdown, tab, notifikasi, loading, status, dan
grafik. Animasi harus ringan, tidak berlebihan, tidak memperlambat HP
Android, dan menghormati reduced motion.

## 20. Arsitektur teknis konseptual

Rancangan awal: HTML/CSS/JavaScript modern; Supabase
PostgreSQL/Auth/Storage; RLS, RPC dan/atau Edge Functions; GitHub Pages
atau hosting setara; PWA; bahasa Indonesia; IDR; Asia/Jakarta.

Arsitektur final dipilih setelah evaluasi keamanan, biaya, performa,
pemeliharaan, multi-tab, dan handover. Jangan menjamin kapasitas Free
Tier atau angka pengguna sebelum memeriksa batas layanan aktual dan
melakukan pengujian beban.

## 21. Model data konseptual

Entitas konseptual (bukan SQL final): - Institutions/settings. -
Users/profiles/roles. - Students, classes, rooms, academic_years. -
Payment_types, monthly_billing_rules, bill_assignments, bills. -
Concession_rules dan bill_concession_snapshots. - Payments dan
payment_allocations. - Payment_cancellation_requests. -
Student_deposit_accounts dan student_deposit_ledger. - Other_income dan
expenses. - Cash_accounts, cash_movements, reconciliations,
handover/deposit records. - Notifications, audit_logs. - Backups,
reset_requests, reset_approvals, historical_archives.

Relasi penting: santri memiliki banyak tagihan; pembayaran memiliki
banyak alokasi; tagihan dapat menerima banyak alokasi; keringanan
diterapkan ke tagihan; santri memiliki akun deposit dan buku mutasi;
kas/setoran memiliki pemberi/penerima; reset terkait backup,
persetujuan, eksekusi, dan arsip. Constraint, indeks, transaksi atomik,
dan desain arsip harus ditetapkan pada tahap teknis setelah PRD
disetujui.

## 22. Backup, restore, arsip, dan reset

PDF/Excel adalah laporan/ekspor, bukan backup pemulihan penuh. Backup
lengkap harus mencakup data, struktur/relasi yang diperlukan, metadata,
dan file lampiran sesuai kemampuan platform. Simpan terpisah, lindungi,
verifikasi, dan uji restore. Jangan simpan data pribadi santri dalam
repository publik.

### Reset yang disepakati

-   Backup lengkap wajib berhasil dan diverifikasi.
-   1 akun Pimpinan dan 2 akun Petugas berbeda memberi konfirmasi
    melalui tombol **"Konfirmasi Reset Aplikasi"**.
-   Permintaan berlaku maksimal 24 jam; jika tidak lengkap, kedaluwarsa.
-   Setelah tiga persetujuan lengkap, Admin melakukan konfirmasi
    eksekusi akhir.
-   Semua akun Pimpinan, Admin, dan Petugas tetap dipertahankan.
-   Admin pertama tetap dipertahankan dan dilindungi.
-   Arsip keuangan lama tetap dapat dibuka dari aplikasi.
-   Santri dengan tunggakan atau deposit tetap dipertahankan.
-   Tagihan, referensi, deposit, audit, dan data lain yang diperlukan
    untuk menyelesaikan hak/kewajiban harus tetap tersedia.
-   Jika backup gagal, persetujuan tidak lengkap, atau masa 24 jam
    habis, reset diblokir.

Arsip bersifat baca-saja bagi pengguna biasa dan mempertahankan relasi
transaksi, tagihan, pembayaran, pembatalan, keringanan, deposit,
pemasukan, pengeluaran, kas, rekonsiliasi, setoran, dan audit. Reset
bukan izin penghapusan permanen. Klasifikasi tepat data operasional yang
dibersihkan setelah diarsipkan masih harus dirinci dan disetujui. Tidak
ada penghapusan permanen tanpa keputusan eksplisit.

Alur: Admin ajukan alasan/cakupan → sistem tampilkan dampak → backup dan
verifikasi → 1 Pimpinan konfirmasi → 2 Petugas berbeda konfirmasi → cek
batas 24 jam → Admin konfirmasi akhir → reset aman dan audit → arsip
tetap dapat dibuka.

## 23. Pengujian dan kriteria penerimaan

Ini rencana pengujian, bukan klaim telah dilakukan.

-   Petugas tidak dapat menambah/mengubah/mengarsipkan santri melalui UI
    maupun API.
-   Tidak ada akses lintas lembaga atau kebocoran dari QR/pencarian.
-   Tidak ada tagihan ganda.
-   Sasaran tagihan mengikuti logika OR/AND.
-   Persentase keringanan mengikuti nominal terbaru.
-   Perubahan nominal menampilkan pratinjau dan audit.
-   Pembayaran tunai/transfer masuk ke sumber yang benar.
-   Transfer hanya sah setelah dana diterima.
-   Pembayaran multi-tagihan dan sebagian teralokasi benar.
-   Double-submit tidak membuat transaksi ganda.
-   Deposit terbentuk, digunakan, dikembalikan, dan dibalik secara
    benar; saldo sama dengan buku mutasi.
-   Admin dapat mengesahkan pengeluaran; histori pembuat/perubahan tetap
    ada; Petugas ditolak.
-   Setoran mencatat pemberi/penerima dan nominal aktual.
-   Reset gagal jika backup tidak terverifikasi, persetujuan kurang,
    atau lewat 24 jam.
-   Semua akun tetap ada; arsip tetap dapat dibuka; santri dengan
    tunggakan/deposit tidak hilang.
-   Dua tab dapat menggunakan peran berbeda; refresh mempertahankan
    sesi/halaman yang benar.
-   PWA dapat dipasang pada Android.
-   Kartu informasi, tabel detail, animasi, reduced motion,
    loading/empty/success/error berfungsi.
-   Uji pada HP Android, tablet, dan desktop; performa tidak dikorbankan
    demi animasi.

## 24. Keputusan final yang telah dikonfirmasi

1.  Dashboard dibedakan: Pimpinan keseluruhan, Admin operasional,
    Petugas pekerjaan/kas sendiri.
2.  Kata motivasi berganti-ganti dan dikelola Admin.
3.  Reset memerlukan 1 Pimpinan + 2 Petugas berbeda.
4.  Reset berlaku 24 jam dan memerlukan backup lengkap terverifikasi.
5.  Admin melakukan konfirmasi eksekusi akhir.
6.  Semua akun Pimpinan, Admin, dan Petugas dipertahankan setelah reset.
7.  Admin pertama tetap dilindungi.
8.  Arsip keuangan tetap dapat dibuka dari aplikasi.
9.  Santri dengan tunggakan atau deposit tetap dipertahankan.
10. Semua akun wajib ganti password pada login pertama.
11. Admin dapat mempersonalisasi nama, logo, warna, dan elemen tampilan.
12. Dua tab dapat menggunakan akun/peran berbeda; refresh mempertahankan
    halaman dan hak akses.
13. Aplikasi dapat dipasang ke layar utama melalui PWA.
14. Setiap halaman memiliki kartu informasi bagian atas.
15. Baris tabel interaktif dan dapat membuka detail.
16. Tampilan premium mobile/desktop mengikuti gambar referensi.
17. Animasi konsisten, ringan, dan mendukung reduced motion.
18. Keringanan persentase mengikuti nominal tagihan terbaru.
19. Saldo deposit terbentuk dari kelebihan pembayaran akibat penurunan
    nominal.
20. Deposit dapat digunakan untuk tagihan berikutnya dan dapat
    dikembalikan.
21. Format NIS 3 huruf kode lembaga + YYMM + 4 digit urut.
22. Petugas hanya melihat/mencari/memilih data santri.
23. Admin dapat mencatat dan mengesahkan pengeluaran.
24. Riwayat pembuatan dan perubahan pengeluaran wajib tersimpan.
25. Pencocokan uang belum diputuskan dan harus dibahas.

## 25. Hal yang masih belum diputuskan

1.  Jadwal/frekuensi/kewajiban pencocokan uang.
2.  Prosedur penanganan selisih kas.
3.  Saldo awal setiap kantong kas/rekening.
4.  Kategori pemasukan lain dan kategori pengeluaran bawaan.
5.  Alur kas sumber/tujuan pemasukan dan pengeluaran.
6.  Detail pengembalian deposit: metode, bukti penerimaan, pelaksana
    fisik, pemeriksa tambahan.
7.  Detail tanggal efektif/cakupan periode perubahan nominal.
8.  Detail tagihan santri baru.
9.  Koreksi transaksi selain pembatalan pembayaran.
10. Deposit santri lulus/keluar yang belum diselesaikan.
11. Status kenaikan kelas massal sebagai fitur wajib/opsional.
12. Backup otomatis/manual, lokasi, enkripsi, retensi, jadwal uji
    restore.
13. Kapasitas Supabase berdasarkan paket dan pemakaian aktual.
14. Hosting/routing final dan detail isolasi sesi multi-tab.
15. Format final kuitansi, thermal, dan laporan.
16. Prioritas dan aturan notifikasi.
17. Pemilihan akun aktif yang berhak menyetujui reset (jumlah
    persetujuan sudah final).
18. Klasifikasi data operasional yang dibersihkan setelah diarsipkan;
    tidak ada penghapusan permanen tanpa persetujuan.

## 26. Risiko dan mitigasi

  -----------------------------------------------------------------------
  Risiko                              Mitigasi
  ----------------------------------- -----------------------------------
  Tagihan/pembayaran tidak konsisten  Satu sumber perhitungan, transaksi
                                      atomik, uji skenario

  Deposit tercampur pendapatan/kas    Buku mutasi terpisah dan
                                      rekonsiliasi

  Transaksi ganda                     Idempotensi dan constraint

  Kebocoran akses                     RLS dan validasi backend

  Reset menghilangkan histori         Backup, arsip in-app, persetujuan
                                      berlapis

  Sesi multi-tab tertukar             Desain isolasi dan pengujian
                                      browser

  Backup tidak pulih                  Uji restore nyata

  Performa buruk di HP                Optimasi query, pagination, aset,
                                      animasi

  Biaya layanan melebihi rencana      Pantau penggunaan dan batas aktual
  -----------------------------------------------------------------------

## 27. Tahapan proyek dan gerbang persetujuan

1.  Pemilik memeriksa PRD dan keputusan terbuka.
2.  Revisi PRD sampai konsisten.
3.  Pembuatan kode hanya setelah persetujuan eksplisit: **"SETUJU PRD,
    SILAHKAN BUAT KODE."**
4.  Implementasi bertahap, uji setiap fitur, tanpa mengubah aturan tanpa
    izin.
5.  Dokumentasi handover sesuai implementasi nyata.

Dokumentasi wajib: README, PRD final, arsitektur, struktur folder/file,
database/relasi, RLS, RPC/Edge Functions, konfigurasi, autentikasi,
tagihan/pembayaran/keringanan/deposit, kas/setoran,
backup/restore/reset, panduan tiap peran, instalasi/deployment,
pengujian nyata, fitur selesai/belum selesai, masalah diketahui, riwayat
perubahan, keputusan arsitektur, dan instruksi handover.

## 28. Instruksi wajib untuk AI/developer

-   Baca PRD ini bersama dua dokumen rancangan sumber.
-   Jangan mengubah keputusan final.
-   Jangan mengasumsikan hal yang belum diputuskan.
-   Jangan mulai coding sebelum persetujuan eksplisit.
-   Jangan membuat data dummy di produksi.
-   Jangan mengklaim pengujian yang belum dilakukan.
-   Jangan mengubah database/proyek/data tanpa instruksi.
-   Utamakan keamanan, konsistensi uang, kemudahan HP, performa, dan
    biaya hemat.
-   Jangan menaruh rahasia backend di frontend.
-   Semua perubahan uang harus diaudit.
-   Jangan menghapus riwayat keuangan permanen.
-   Pastikan tagihan, pembayaran, keringanan, deposit, kas, setoran,
    dashboard, dan laporan konsisten.
-   Sediakan dokumentasi lengkap agar proyek dapat dilanjutkan
    AI/developer lain.
-   Kumpulkan pertanyaan tersisa secara efisien dalam satu balasan,
    tanpa menanyakan ulang keputusan final.

------------------------------------------------------------------------

**Akhir PRD Revisi 1.1 --- DRAFT MENUNGGU PEMERIKSAAN DAN PERSETUJUAN
PEMILIK.**\
**Tidak ada kode, SQL produksi, perubahan database, atau deployment yang
dibuat melalui dokumen ini.**
