# RANCANGAN FITUR, STRUKTUR MENU, ATURAN BISNIS, DAN DESAIN

## Sistem Pembayaran Santri

**Dokumen:** RANCANGAN_FITUR_DAN_STRUKTUR_MENU.md\
**Status:** Rancangan gabungan V1 dan keputusan pembahasan fitur\
**Bahasa:** Indonesia\
**Mata uang:** Rupiah (IDR)\
**Zona waktu:** Asia/Jakarta\
**Tahap:** Analisis dan perancangan; belum merupakan PRD final dan belum
merupakan izin membuat kode.

------------------------------------------------------------------------

## 1. Tujuan dokumen

Dokumen ini menggabungkan: 1. Aturan bisnis dari
`RANCANGAN_SISTEM_PEMBAYARAN_SANTRI.md`. 2. Keputusan struktur menu,
fitur, alur kerja, dashboard, dan tampilan yang telah disetujui dalam
pembahasan. 3. Tambahan kebutuhan aplikasi mobile, multi-tab, interaksi
tabel, personalisasi, backup, dan reset aplikasi. 4. Hal-hal yang masih
belum diputuskan dan wajib diklarifikasi sebelum PRD final.

Dokumen ini menjadi bahan utama untuk analisis dan penyusunan Product
Requirements Document (PRD). Bagian yang sudah disepakati tidak boleh
diubah sepihak. Bagian yang belum diputuskan tidak boleh diisi dengan
asumsi tanpa klarifikasi atau persetujuan.

**Penting:** Dokumen ini bukan instruksi untuk langsung membuat
aplikasi. Tahap berikutnya adalah analisis dan wawancara terarah,
kemudian penyusunan PRD. Pembuatan kode hanya boleh dimulai setelah
pengguna memeriksa dan menyetujui PRD secara jelas.

## 2. Prinsip dasar proyek

-   Aplikasi mengelola pembayaran santri sekaligus kas dan keuangan
    pesantren.
-   Setiap pesantren/instansi menggunakan instalasi terpisah: project
    Supabase, repository GitHub, database, penyimpanan, identitas, dan
    konfigurasi masing-masing.
-   Data antarinstansi tidak boleh bercampur.
-   Perhitungan tagihan, keringanan, pembayaran, tunggakan, kas,
    setoran, dashboard, dan laporan harus konsisten.
-   Riwayat keuangan tidak boleh dihapus permanen melalui operasi
    normal.
-   Perubahan finansial harus dapat diaudit.
-   Hak akses ditegakkan di backend/database, bukan hanya melalui
    tampilan.
-   Pengalaman penggunaan harus mudah, terutama melalui HP Android.
-   Solusi harus mempertimbangkan performa dan biaya operasional yang
    hemat.
-   Jangan membuat data contoh/dummy di lingkungan produksi.
-   Jangan mengklaim fitur telah diuji jika belum benar-benar diuji.
-   Jangan mengubah proyek, database, atau data yang sudah ada tanpa
    instruksi yang jelas.
-   Jangan menaruh kunci rahasia atau service-role key di frontend.

## 3. Peran dan hak akses

### 3.1 Pimpinan

Peran utama: pengawasan dan pemantauan kondisi lembaga.

Akses yang direncanakan: - Dashboard keseluruhan lembaga. - Melihat data
santri. - Melihat tagihan dan tunggakan. - Melihat transaksi. - Melihat
laporan. - Melihat riwayat aktivitas. - Melihat kondisi kas dan setoran
sesuai kewenangan. - Mengonfirmasi penerimaan setoran dari Admin.

Pimpinan pada dasarnya bersifat read-only. Pengecualian yang telah
ditetapkan adalah tindakan konfirmasi penerimaan setoran dari Admin.
Untuk kebutuhan Reset Aplikasi, Pimpinan juga diberi tindakan khusus
berupa konfirmasi reset sesuai prosedur khusus pada Bagian 15.

### 3.2 Admin

Peran utama: pengelolaan operasional aplikasi.

Akses yang direncanakan: - Mengelola data santri. - Mengelola kelas dan
kamar. - Mengelola tahun ajaran. - Mengelola pengguna dan hak akses. -
Membuat dan mengatur tagihan bulanan. - Mengelola katalog dan penugasan
tagihan nonbulanan. - Mengelola potongan/keringanan. - Memantau
pembayaran. - Menyetujui atau menolak pembatalan transaksi. - Menerima
setoran dari Petugas. - Menyerahkan setoran kepada Pimpinan dan mencatat
prosesnya. - Mengelola pemasukan lain dan pengeluaran sesuai
kewenangan. - Mengakses laporan. - Mengelola pengaturan identitas dan
tampilan. - Mengelola backup. - Mengakses Pusat Persetujuan. - Memantau
aktivitas pengguna.

### 3.3 Petugas

Peran utama: pelayanan pembayaran dan pengelolaan uang yang menjadi
tanggung jawabnya.

Akses yang direncanakan: - Mencari dan memilih santri. - Memindai QR
Code. - Melihat tagihan dan informasi pembayaran sesuai hak akses. -
Mencatat pembayaran tunai dan transfer setelah transfer benar-benar
diterima. - Melihat riwayat transaksi yang diperlukan. - Mengajukan
pembatalan transaksi dengan alasan. - Mencatat dan mencocokkan uang yang
dipegang dengan catatan aplikasi. - Menyetorkan uang kepada Admin. -
Melihat ringkasan kas dan transaksi miliknya sendiri.

### 3.4 Ketentuan akses umum

-   Setiap peran hanya dapat melakukan tindakan yang diizinkan.
-   Pembatasan wajib dilakukan di database/backend, bukan sekadar
    menyembunyikan tombol.
-   Data antarinstansi harus terisolasi.
-   QR Code tidak boleh membocorkan informasi keuangan tanpa pemeriksaan
    hak akses.
-   Setiap tindakan sensitif harus memvalidasi identitas, peran, dan
    otorisasi saat tindakan dilakukan.

## 4. Struktur menu yang disepakati

Struktur ini merupakan rancangan dasar. Detail final dan batas akses
setiap submenu perlu dipastikan dalam PRD.

### 4.1 Menu Pimpinan

1.  Dashboard
2.  Data Santri
3.  Tagihan dan Tunggakan
4.  Keuangan
    -   Pembayaran
    -   Pemasukan dan Pengeluaran
    -   Saldo Kas
    -   Pencocokan Kas
    -   Setoran dari Admin
5.  Laporan
6.  Pemberitahuan
7.  Riwayat Aktivitas
8.  Profil

Pimpinan dapat melakukan konfirmasi penerimaan setoran dari Admin sesuai
kewenangan khusus. Pimpinan juga dapat memberikan konfirmasi Reset
Aplikasi sesuai prosedur khusus.

### 4.2 Menu Admin

1.  Dashboard
2.  Data Santri
    -   Daftar Santri
    -   Tambah Santri
    -   Arsip Santri
3.  Kelas dan Kamar
4.  Tahun Ajaran
5.  Pengelolaan Tagihan
    -   Tagihan Bulanan
    -   Katalog Tagihan
    -   Penugasan Tagihan Nonbulanan
6.  Potongan dan Keringanan
7.  Keuangan
    -   Pembayaran
    -   Riwayat Transaksi
    -   Pengajuan Pembatalan
    -   Pemasukan Lain
    -   Pengeluaran
8.  Kas dan Setoran
    -   Kas Petugas
    -   Kas Admin
    -   Pencocokan Kas
    -   Setoran Petugas
    -   Setoran ke Pimpinan
9.  Laporan
10. Pusat Persetujuan
11. Pemberitahuan
12. Pengguna dan Hak Akses
13. Pengaturan
14. Backup
15. Riwayat Aktivitas
16. Profil

### 4.3 Menu Petugas

1.  Dashboard
2.  Data Santri
3.  Cari Santri / Scan QR
4.  Catat Pembayaran
5.  Riwayat Transaksi
6.  Kas Saya
7.  Pencocokan Uang
8.  Setoran ke Admin
9.  Pemberitahuan
10. Profil

### 4.4 Pusat Persetujuan Admin

Admin memiliki halaman khusus untuk memantau dan memproses hal-hal yang
memerlukan keputusan, setidaknya: - Pengajuan pembatalan transaksi. -
Konfirmasi atau penerimaan setoran Petugas sesuai alur. -
Permintaan/konfirmasi terkait proses reset aplikasi. - Persetujuan lain
jika kelak disepakati dalam aturan bisnis.

Jangan menambahkan jenis persetujuan baru sebagai aturan final tanpa
klarifikasi.

## 5. Pengelolaan data santri

### 5.1 Data utama

-   NIK: wajib.
-   NIS: dibuat otomatis, tetapi dapat diedit.
-   Nama lengkap: wajib.
-   Alamat.
-   Kelas.
-   Kamar.
-   Jenis kelamin: laki-laki/perempuan.
-   Tahun masuk: opsional.
-   Foto: wajib.
-   QR Code: dibuat otomatis.

Format NIS yang direncanakan pada dokumen awal: tiga huruf pertama nama
lembaga tanpa spasi, huruf kapital, diikuti komponen tanggal/waktu dan
empat karakter unik. Detail format final perlu dipastikan saat
implementasi.

### 5.2 Kelas dan kamar

-   Admin membuat dan mengelola daftar kelas dan kamar.
-   Petugas memilih kelas/kamar dari daftar ketika menambah atau
    mengubah data santri, sesuai hak akses.
-   Admin dapat menambah, mengubah nama, atau menonaktifkan kelas/kamar.
-   Daftar kelas/kamar digunakan untuk sasaran tagihan dan keringanan.
-   Perubahan kelas/kamar santri berlaku untuk penentuan tagihan
    berikutnya.
-   Tagihan yang sudah ditugaskan tetap tersimpan sesuai sasaran saat
    dibuat dan tidak berpindah otomatis ketika santri pindah
    kelas/kamar.

### 5.3 Daftar santri dan pencarian

Tabel daftar santri menampilkan: - Foto. - NIK. - NIS. - Nama. -
Alamat. - Kelas. - Kamar. - Jenis kelamin. - Tahun masuk.

Pencarian mendukung nama, NIK, NIS, kelas, kamar, dan data terkait
lainnya. Pencarian cepat dan QR merupakan fitur yang telah disetujui.

### 5.4 Detail santri

Detail santri memiliki tiga bagian utama: 1. Profil. 2. Transaksi,
terdiri dari tagihan/tunggakan dan riwayat transaksi. 3. Potongan,
berisi riwayat potongan santri.

Detail perlu menyajikan informasi dengan jelas tanpa mencampur status
kewajiban, pembayaran, dan keringanan.

### 5.5 Santri keluar atau lulus

-   Santri diarsipkan, bukan dihapus permanen.
-   Santri yang diarsipkan tidak menerima tagihan baru.
-   Tunggakan yang masih ada tetap disimpan.
-   Riwayat transaksi dan potongan tetap tersedia.
-   Data santri tidak dihapus permanen.

## 6. Tahun ajaran

-   Aplikasi memiliki pengaturan tahun ajaran aktif.
-   Tahun ajaran digunakan sebagai dasar pengelompokan tagihan dan
    laporan.
-   Detail perilaku ketika tahun ajaran berganti perlu dirancang dalam
    PRD tanpa mengubah riwayat tahun sebelumnya.

## 7. Pengelolaan tagihan

### 7.1 Tagihan bulanan

Data yang dikelola: - ID tagihan. - Nama tagihan. - Tanggal jatuh tempo
setiap bulan. - Tanggal mulai kewajiban. - Nominal. - Tanggal
penonaktifan. - Sasaran santri. - Keterangan.

Ketentuan: - Tagihan bulanan dibentuk otomatis berdasarkan aturan aktif
dan sasaran. - Jika dinonaktifkan, sistem berhenti membentuk tagihan
baru setelah tanggal efektif penonaktifan. - Tagihan yang sudah
terbentuk tetap tersimpan. - Tunggakan tetap tersimpan dan tidak
otomatis dihapus. - Tanggal jatuh tempo dapat dikonfigurasi sesuai
aturan lembaga; jangan mengunci satu tanggal universal.

### 7.2 Katalog tagihan nonbulanan

Contoh: - Uang ujian. - Uang daftar ulang. - Uang kegiatan. - Uang
pembangunan. - Uang perlengkapan.

Data: - ID jenis tagihan. - Nama. - Nominal. - Status aktif/nonaktif. -
Keterangan.

Jenis tagihan katalog belum menjadi kewajiban santri sebelum Admin
membuat penugasan.

### 7.3 Penugasan tagihan nonbulanan

Admin memilih jenis tagihan dari katalog dan menentukan: - Nominal yang
digunakan. - Tanggal jatuh tempo. - Sasaran santri. - Keterangan.

Satu jenis tagihan katalog dapat digunakan pada beberapa penugasan
berbeda. Penugasan massal merupakan fitur yang telah disetujui.

### 7.4 Sasaran tagihan

Sasaran dapat berupa: - Semua santri yang memenuhi ketentuan. - Satu
atau beberapa kamar. - Satu atau beberapa kelas. - Kombinasi kelas dan
kamar.

Logika sasaran: - Beberapa kamar dalam kategori kamar menggunakan OR. -
Beberapa kelas dalam kategori kelas menggunakan OR. - Jika kelas dan
kamar dipilih bersama, kategori kelas dan kategori kamar digabung
menggunakan AND.

Contoh: Kamar 1 ATAU Kamar 2, DAN Kelas 1. Santri harus berada di salah
satu kamar yang dipilih sekaligus berada di Kelas 1.

Penugasan yang sudah dibuat tidak berubah hanya karena santri pindah
kelompok.

### 7.5 Santri baru

-   Untuk santri yang masuk di tengah bulan/tahun ajaran, Admin
    menentukan tagihan yang berlaku.
-   Sistem menyediakan cara bagi Admin untuk menetapkan tagihan yang
    relevan.
-   Sistem tidak boleh menganggap semua santri baru memiliki kewajiban
    sama tanpa keputusan Admin.
-   Detail aturan pembentukan tagihan santri baru masih perlu
    diklarifikasi.

## 8. Perubahan nominal tagihan bulanan

Aturan yang telah disepakati: penyesuaian otomatis tagihan yang sudah
terbentuk, termasuk tagihan beberapa bulan ke depan, sesuai tanggal
efektif dan cakupan perubahan yang ditentukan.

Ketika nominal tagihan berubah: 1. Sistem menerapkan nominal baru pada
tagihan yang terkena perubahan sesuai tanggal efektif. 2. Tagihan
periode berjalan dan periode mendatang yang sudah terbentuk dihitung
ulang jika masuk cakupan perubahan. 3. Pembayaran yang sudah diterima
tidak dihapus atau diubah. 4. Jika pembayaran lebih kecil daripada
nominal baru, tagihan menjadi DIBAYAR SEBAGIAN. 5. Selisih menjadi
kekurangan/kewajiban santri. 6. Jika pembayaran sama dengan nominal
baru, tagihan tetap LUNAS. 7. Jika pembayaran lebih besar daripada
nominal baru, sistem tidak boleh diam-diam menghapus atau mengubah
pembayaran. Penanganan kelebihan akibat penurunan nominal masih belum
ditentukan. 8. Riwayat nominal sebelum/sesudah, tanggal efektif, Admin
yang melakukan perubahan, dan dampaknya harus tercatat.

Contoh: tagihan lama Rp300.000 per bulan, dibayar tiga bulan sekaligus.
Nominal baru Rp350.000 berlaku untuk Februari dan Maret, sedangkan
Januari tidak termasuk cakupan. Kekurangan masing-masing Februari dan
Maret adalah Rp50.000, total Rp100.000.

Jika lembaga tidak ingin menagih sebagian/seluruh selisih kenaikan,
Admin dapat memberikan keringanan. Keringanan harus tercatat sebagai
keringanan, bukan menghapus riwayat perubahan nominal.

## 9. Potongan dan keringanan

Jenis: - Nominal tetap. - Persentase dari nominal awal tagihan.

Sasaran: - Individu. - Kelompok.

Data potongan: - ID potongan. - Jenis tagihan. - Santri atau kelompok
sasaran. - Alamat/kelas/kamar jika sasaran perorangan sesuai
kebutuhan. - Tanggal mulai. - Tanggal berakhir. - Jenis potongan. -
Nilai potongan. - Status aktif/nonaktif.

Aturan: 1. Satu santri hanya boleh memiliki satu potongan untuk satu
jenis tagihan. 2. Potongan tidak boleh melebihi nominal tagihan. 3.
Potongan persentase dihitung dari nominal awal tagihan. 4. Jika potongan
dinonaktifkan ketika tagihan bulan berjalan sudah terbentuk tetapi belum
dibayar, tagihan kembali ke nominal normal. 5. Perubahan nominal
kewajiban karena pengaktifan/penonaktifan potongan dicatat dalam
riwayat. 6. Riwayat potongan tidak dihapus. 7. Keringanan tidak boleh
dianggap sebagai pembayaran atau pendapatan. 8. Snapshot dan histori
aturan yang telah diterapkan harus dipertahankan sesuai keputusan
bisnis.

## 10. Sistem pembayaran

### 10.1 Metode pembayaran

-   Tunai.
-   Transfer.

Untuk transfer, Petugas hanya mencatat pembayaran setelah memastikan
uang benar-benar masuk. Tidak ada alur konfirmasi pembayaran oleh wali
santri.

### 10.2 Pembayaran sebagian dan alokasi

-   Pembayaran sebagian diperbolehkan.
-   Sisa pembayaran tetap menjadi kewajiban.
-   Tagihan yang melewati tanggal jatuh tempo otomatis masuk tunggakan.
-   Pembayaran tidak boleh melebihi sisa kewajiban.
-   Satu transaksi dapat digunakan untuk membayar beberapa tagihan.
-   Alokasi ke setiap tagihan tidak boleh melebihi sisa tagihan
    tersebut.
-   Setiap transaksi mencatat santri, Petugas, waktu, metode, nominal,
    dan rincian alokasi.
-   Pencatatan harus mencegah pembayaran ganda dan menjaga konsistensi
    saldo.

Contoh: tagihan Rp500.000 dibayar Rp200.000, lalu Rp100.000. Sisa
kewajiban Rp200.000.

### 10.3 Pembayaran beberapa bulan ke depan

-   Petugas dapat memilih beberapa periode tagihan bulanan sekaligus.
-   Setiap periode merupakan kewajiban/tagihan tersendiri.
-   Pembayaran sekaligus dialokasikan ke periode yang dipilih.
-   Status lunas/sebagian dihitung per periode.
-   Perubahan nominal berikutnya mengikuti aturan perubahan nominal.
-   Sistem menampilkan periode yang lunas, dibayar sebagian, atau masih
    memiliki kekurangan.

### 10.4 Bukti pembayaran

Setiap transaksi berhasil menghasilkan bukti berisi: - Identitas dan
logo pesantren. - Nomor transaksi. - Identitas santri. - Tanggal
pembayaran. - Nama Petugas. - Metode pembayaran. - Rincian
tagihan/periode. - Nominal dibayar. - Sisa kewajiban jika ada.

Pencatatan pembayaran satu halaman dan bukti pembayaran otomatis
merupakan fitur yang telah disetujui. Detail cetak/unduh perlu
diklarifikasi.

## 11. Pembatalan transaksi

Pembatalan tidak dilakukan dengan menghapus transaksi.

Alur: 1. Petugas memilih transaksi. 2. Petugas mengajukan pembatalan
dengan alasan. 3. Admin memeriksa pengajuan. 4. Admin menyetujui atau
menolak. 5. Jika disetujui, transaksi berstatus BATAL. 6. Kewajiban
santri dikembalikan sesuai nominal transaksi yang dibatalkan. 7. Bukti
transaksi lama tetap tersedia dan diberi status BATAL.

Pengajuan, alasan, keputusan, pelaku, dan waktu harus tercatat.
Transaksi tidak dihapus permanen.

## 12. Pemasukan lain dan pengeluaran

Aplikasi mencatat: - Pemasukan pesantren selain pembayaran santri. -
Pengeluaran pesantren.

Setiap catatan minimal: - Tanggal. - Kategori/jenis. - Keterangan. -
Nominal. - Metode atau sumber/destinasi uang. - Pencatat. - Bukti
transaksi jika tersedia.

Kategori, alur persetujuan, dan batas hak akses untuk
pemasukan/pengeluaran masih belum ditentukan. Jangan menetapkan kategori
atau approval sebagai aturan final sebelum klarifikasi.

## 13. Kas, pencocokan uang, dan setoran

Aplikasi membandingkan: - Uang menurut catatan aplikasi. - Uang yang
benar-benar dipegang pengguna. - Uang yang sudah diserahkan kepada
pengguna berikutnya. - Uang di rekening/tempat penyimpanan lain jika
dicatat.

Setiap pengguna yang memegang uang perlu memiliki pencatatan
saldo/tanggung jawab dan fitur pencocokan dengan uang nyata.

### 13.1 Alur setoran

1.  Petugas menyerahkan uang kepada Admin.
2.  Admin menghitung dan mengonfirmasi penerimaan.
3.  Admin menyerahkan uang kepada Pimpinan.
4.  Pimpinan menghitung dan mengonfirmasi penerimaan.

### 13.2 Data serah terima

Setiap serah terima mencatat: - Penyerah dan penerima. - Tanggal dan
waktu. - Nominal menurut aplikasi. - Nominal aktual
diserahkan/diterima. - Selisih. - Keterangan/alasan selisih. - Bukti
atau catatan pendukung.

Pimpinan memiliki izin khusus untuk mengonfirmasi penerimaan setoran
meskipun umumnya read-only.

Tunai dan transfer harus dibedakan. Uang transfer yang masuk rekening
tidak boleh dianggap sebagai uang tunai yang dipegang Petugas.

### 13.3 Rekap kas Petugas

Minimal menampilkan: - Jumlah transaksi. - Total pembayaran tunai. -
Total pembayaran transfer. - Total keseluruhan. - Rekap per tanggal. -
Rekap per Petugas.

Rekap transaksi berbeda dari proses serah terima/setoran. Keduanya harus
dapat ditelusuri.

Saldo awal, rekening/kas tujuan, alur pemasukan/pengeluaran, jadwal
rekonsiliasi, dan prosedur selisih masih perlu diklarifikasi.

## 14. Dashboard, pemberitahuan, dan laporan

### 14.1 Dashboard Pimpinan

Fokus pada kondisi keseluruhan lembaga: - Jumlah santri aktif. - Total
tagihan. - Total pembayaran. - Total tunggakan. - Pembayaran hari ini. -
Grafik pembayaran. - Ringkasan metode pembayaran. - Pemasukan dan
pengeluaran. - Ringkasan saldo/kas sesuai hak akses. - Setoran yang
menunggu konfirmasi. - Aktivitas terbaru.

### 14.2 Dashboard Admin

Fokus pada operasional dan pekerjaan yang perlu ditangani: - Statistik
santri. - Tagihan dan tunggakan. - Pembayaran hari ini. - Kas Petugas
dan Admin sesuai hak akses. - Pemasukan lain dan pengeluaran. -
Pengajuan pembatalan. - Setoran Petugas yang menunggu proses. -
Pengingat jatuh tempo. - Aktivitas pengguna. - Akses cepat ke tambah
santri, tambah pengguna, buat tagihan, kelola keringanan, Pusat
Persetujuan, laporan, dan rekonsiliasi.

### 14.3 Dashboard Petugas

Fokus pada transaksi dan kas milik Petugas: - Transaksi hari ini. -
Pembayaran tunai dan transfer miliknya. - Riwayat transaksi. - Saldo kas
yang menjadi tanggung jawabnya. - Status pencocokan uang. - Status
setoran. - Pemberitahuan. - Akses cepat ke pencarian/QR, catat
pembayaran, riwayat, rekonsiliasi, dan setoran.

Seluruh angka harus berasal dari data aktual dan dibatasi oleh hak
akses. Jangan menggunakan angka contoh di lingkungan produksi.

### 14.4 Kata motivasi

Kata motivasi ditampilkan bergantian. Admin dapat mengelola kumpulan
kata motivasi. Tampilan tidak boleh mengganggu fokus pekerjaan atau
menutupi informasi penting.

### 14.5 Pemberitahuan

Pengingat jatuh tempo muncul di dashboard dan pusat pemberitahuan dalam
aplikasi. Integrasi WhatsApp belum termasuk ruang lingkup yang
disepakati.

### 14.6 Laporan

Laporan yang direncanakan: - Pembayaran. - Tunggakan. - Tagihan. -
Potongan/keringanan. - Transaksi batal. - Kas Petugas. - Pemasukan
lain. - Pengeluaran. - Saldo kas dan pencocokan uang. - Setoran
berjenjang. - Aktivitas pengguna.

Filter dapat mencakup tanggal, santri, kelas, kamar, jenis tagihan,
Petugas, metode pembayaran, dan dimensi relevan lainnya. Ekspor PDF dan
Excel telah disetujui.

## 15. Pengguna, login, dan keamanan akun

-   Terdapat peran Pimpinan, Admin, dan Petugas.
-   Akun Admin pertama dibuat oleh developer/penyiap sistem.
-   Admin mengelola akun pengguna lainnya sesuai kewenangan.
-   Semua akun Pimpinan, Admin, dan Petugas wajib mengganti password
    pada login pertama.
-   Password tidak boleh disimpan atau dikirim dalam bentuk teks biasa.
-   Rancangan alur akun mencakup pembuatan pengguna, penetapan peran,
    username/email, password sementara, kewajiban ganti password
    pertama, aktivasi/nonaktivasi, reset password, dan riwayat
    aktivitas.
-   Lupa username dan lupa password direncanakan melalui email
    terdaftar.
-   Pemulihan harus mempertimbangkan OTP atau tautan pemulihan, masa
    berlaku, sekali pakai, pembatasan percobaan, dan pesan yang tidak
    membocorkan apakah email terdaftar.
-   Implementasi email mengikuti konfigurasi SMTP yang dipilih dan
    dikonfirmasi pada tahap teknis.
-   Detail alur pemulihan akun harus dikunci di PRD.

## 16. Multi-tab browser dan persistensi halaman

Kebutuhan yang disetujui: - Aplikasi dapat dibuka pada dua tab browser
berbeda secara bersamaan. - Setiap tab dapat menggunakan akun/peran
berbeda, misalnya tab pertama Admin dan tab kedua Petugas. - Sesi dan
hak akses satu tab tidak boleh tertukar atau saling menimpa secara tidak
sengaja. - Ketika tab di-refresh, pengguna tetap berada pada
halaman/menu yang sesuai dan hak aksesnya tetap sesuai dengan sesi tab
tersebut.

Tim teknis harus menganalisis strategi autentikasi, isolasi sesi,
penyimpanan state, token, routing, dan perilaku logout. Jangan mengklaim
perilaku ini aman sebelum diuji di browser/perangkat yang ditargetkan.

## 17. PWA dan pengalaman seperti aplikasi mobile

Aplikasi harus dapat dipasang melalui browser ke layar utama HP dan
tampil seperti aplikasi mobile.

Kebutuhan: - Nama dan ikon aplikasi. - Manifest PWA. - Tampilan aplikasi
yang sesuai layar HP. - Navigasi dan interaksi mobile yang nyaman. -
Pembaruan aplikasi yang terkendali. - Cache yang aman untuk aset statis.

Dukungan offline untuk pencatatan transaksi tidak boleh diasumsikan.
Jika kelak diperlukan, mekanisme sinkronisasi, konflik, idempotensi, dan
pencegahan transaksi ganda harus dirancang serta disetujui terlebih
dahulu.

## 18. Kartu informasi di setiap halaman

Setiap halaman menu menampilkan kartu informasi pada bagian paling atas.
Kartu disesuaikan dengan konteks halaman dan dapat berisi: - Ikon. -
Nama halaman. - Teks/penjelasan singkat. - Statistik penting. - Status
atau ringkasan relevan. - Animasi halus.

Contoh halaman Data Santri: - Total santri. - Santri aktif. - Santri
nonaktif/arsip sesuai definisi status yang ditetapkan.

Informasi kartu harus memakai data aktual, menghormati hak akses, dan
tidak menampilkan angka palsu. Jangan memaksakan statistik yang tidak
relevan pada halaman tertentu.

## 19. Tabel interaktif dan halaman detail

Setiap baris tabel harus terasa sebagai elemen yang dapat dipilih.

Desktop: - Hover menampilkan perubahan visual yang halus. - Baris dapat
sedikit terangkat/bergeser secara halus. - Kursor menunjukkan baris
dapat diklik.

Mobile: - Sentuhan pada baris membuka detail. - Jangan mengandalkan
hover pada layar sentuh.

Ketika baris dipilih, buka halaman atau panel detail yang sesuai. Tombol
aksi khusus di dalam baris (misalnya edit, hapus/nonaktif, cetak, atau
menu lainnya) tidak boleh tanpa sengaja memicu pembukaan detail baris.
Gunakan pola interaksi yang jelas, keyboard-accessible, dan ramah
pembaca layar.

## 20. Personalisasi tampilan oleh Admin

Admin dapat menyesuaikan: - Nama aplikasi/lembaga. - Logo. - Warna
utama. - Warna sekunder. - Warna latar. - Elemen visual
pendukung/motif. - Kata motivasi. - Identitas lembaga dan informasi
tampilan lainnya.

Sediakan preview sebelum perubahan diterapkan. Personalisasi hanya
mengubah tampilan/identitas, bukan aturan bisnis, data transaksi,
perhitungan, atau hak akses.

## 21. Arah desain premium

Dua gambar referensi diberikan: 1. Gambar pertama: referensi UI mobile
bergaya aplikasi finansial modern. 2. Gambar kedua: referensi dashboard
desktop sistem pendidikan dengan sidebar dan panel analitik.

Gambar digunakan sebagai inspirasi, bukan disalin mentah-mentah.

### 21.1 Mobile

Karakter visual: - Bersih, modern, ringan. - Kartu membulat. - Ikon
informatif dan konsisten. - Warna lembut dan harmonis. - Statistik mudah
dibaca. - Grafik sederhana. - Navigasi bawah yang mudah dijangkau. -
Jarak antarkomponen nyaman. - Formulir ringkas dan jelas. - Tabel
diadaptasi untuk layar kecil.

### 21.2 Desktop

Karakter visual: - Dashboard profesional dan premium. - Sidebar
navigasi. - Area konten luas. - Kartu statistik. - Grafik keuangan. -
Panel aktivitas dan ringkasan. - Navigasi terstruktur. - Tata letak yang
efisien dan tidak terlalu padat.

### 21.3 Warna dasar dan personalisasi

Palet awal dari dokumen V1: - Deep Navy: `#071B3A` - Gold: `#D4AF5F` -
Background: `#F5F7FA`

Referensi gambar juga memberi inspirasi aksen hijau/mint untuk tampilan
mobile serta navy/ungu/emas untuk desktop. Hasil akhir perlu harmonis
dan dapat disesuaikan Admin. Warna tidak boleh mengurangi kontras dan
keterbacaan.

### 21.4 Responsivitas

-   Mobile-first.
-   Mendukung HP Android, tablet, dan desktop.
-   Kartu statistik dua kolom pada HP jika sesuai ruang.
-   Navigasi bawah pada HP.
-   Sidebar pada desktop.
-   Dashboard desktop dapat memakai empat kolom jika ruang mencukupi.
-   Jangan gunakan carousel horizontal untuk statistik utama.
-   Formulir dan tabel harus tetap nyaman di layar kecil.

### 21.5 Animasi

Pengguna menginginkan animasi premium dan konsisten pada perpindahan
halaman serta interaksi, termasuk: - Transisi halaman. -
Pembukaan/penutupan menu. - Pembukaan detail. - Hover baris tabel. -
Tombol. - Kartu statistik. - Modal/dialog. - Dropdown. - Tab. -
Notifikasi. - Loading. - Perubahan status. - Grafik.

Animasi harus halus, tidak berlebihan, tidak memperlambat aplikasi, dan
tidak mengganggu pekerjaan. Hormati pengaturan reduced motion. Sediakan
keadaan loading, kosong, berhasil, dan gagal dengan desain yang
konsisten.

## 22. Teknologi dan arsitektur yang direncanakan

Rancangan teknologi awal: - Frontend: HTML5, CSS3, JavaScript modern. -
Database: Supabase PostgreSQL. - Login: Supabase Auth. - Penyimpanan:
Supabase Storage. - Backend aman: Supabase RPC dan RLS. - Hosting
frontend: GitHub Pages atau pilihan setara yang layak. - Pengalaman
perangkat: PWA. - Bahasa: Indonesia. - Mata uang: Rupiah (IDR). - Zona
waktu: Asia/Jakarta.

Arsitektur harus dianalisis dari sisi keamanan, performa, biaya,
kemudahan pemeliharaan, dan kemampuan dilanjutkan oleh AI/developer
lain. Tidak boleh menaruh service-role key atau rahasia backend di
frontend.

## 23. Keamanan, audit, dan pencadangan

Ketentuan wajib: - RLS pada tabel yang berisi data aplikasi. - Foto
santri disimpan di storage privat. - Riwayat transaksi tidak dihapus
permanen dalam operasi normal. - Perubahan tagihan, keringanan,
pembayaran, pembatalan, dan setoran dapat diaudit. - Operasi pembayaran
dan pembatalan menjaga konsistensi data. - Sistem mencegah
transaksi/tagihan ganda. - Backup tersedia. - Pengguna hanya dapat
mengakses tindakan sesuai peran. - Perubahan nominal tagihan memiliki
catatan sebelum/sesudah. - Pencocokan uang dapat ditelusuri berdasarkan
pengguna dan periode. - Rahasia server tidak pernah dikirim ke
frontend. - Data antarinstansi terisolasi.

## 24. Backup, pemulihan, dan Reset Aplikasi

### 24.1 Jenis backup yang perlu dirancang

Pembedaan penting: - PDF: laporan yang mudah dibaca manusia, bukan
backup pemulihan penuh. - Excel: data terstruktur untuk
pemeriksaan/pengolahan, bukan backup pemulihan penuh. - Backup pemulihan
lengkap: data database beserta struktur/relasi yang diperlukan dan file
lampiran seperti foto santri, sesuai kemampuan teknis platform.

Backup lengkap harus disimpan terpisah dari data aplikasi aktif.
Prosedur verifikasi backup dan uji pemulihan perlu dirancang.

### 24.2 Reset Aplikasi --- keputusan yang telah disepakati

-   Backup lengkap wajib dibuat sebelum reset.
-   Reset memerlukan konfirmasi dari **1 Pimpinan dan 2 Petugas**.
-   Konfirmasi dilakukan melalui tombol khusus **"Konfirmasi Reset
    Aplikasi"**.
-   Akun Admin pertama yang dibuat oleh developer/penyiap sistem harus
    tetap dipertahankan.

### 24.3 Perlindungan reset

Reset adalah tindakan berisiko tinggi dan bukan penghapusan rutin.
Prosedur harus: - Menjelaskan cakupan data yang akan direset. -
Menjelaskan data yang dipertahankan. - Memastikan backup lengkap
berhasil dibuat dan diverifikasi. - Mencatat siapa yang meminta,
menyetujui, dan menjalankan reset beserta waktu dan alasan. - Memastikan
konfirmasi berasal dari akun yang sah dan berbeda sesuai ketentuan 1
Pimpinan + 2 Petugas. - Mencegah reset jika backup gagal atau
persetujuan belum lengkap. - Mempertahankan akun Admin pertama. -
Memastikan dampak pada riwayat transaksi, kewajiban, saldo, audit, dan
identitas pengguna dibahas secara eksplisit.

**Catatan konflik yang harus diselesaikan di PRD:** aturan V1 melarang
penghapusan permanen riwayat keuangan, sedangkan reset aplikasi dapat
berpotensi menghapus data. Reset harus dirancang sebagai prosedur khusus
yang tidak mengabaikan kewajiban backup, audit, dan aturan retensi.
Definisi tepat "reset" dan data yang dihapus/dipertahankan masih harus
diklarifikasi; jangan mengasumsikan reset berarti menghapus semua data.

## 25. Fitur tambahan yang telah disetujui

1.  Pencarian santri cepat dan QR.
2.  Pencatatan pembayaran satu halaman.
3.  Bukti pembayaran otomatis.
4.  Rekap kas Petugas.
5.  Penugasan tagihan massal.
6.  Riwayat perubahan tagihan.
7.  Laporan tunggakan otomatis.
8.  Pembatalan transaksi dengan persetujuan.
9.  Riwayat aktivitas pengguna.
10. Hak akses berdasarkan peran.
11. Satu transaksi untuk beberapa tagihan.
12. Pembayaran tunai dan transfer.
13. Filter data.
14. Status keuangan santri.
15. Ekspor PDF dan Excel.
16. Pengingat jatuh tempo.
17. Pengarsipan santri.
18. Pencadangan data.
19. Pusat Persetujuan Admin.
20. Pusat Aktivitas Keuangan.
21. Ringkasan Kondisi Kas.
22. Pencarian Global.
23. Multi-tab dengan sesi/hak akses terpisah dan halaman tetap setelah
    refresh.
24. PWA yang dapat dipasang ke layar utama HP.
25. Kartu informasi pada bagian atas setiap halaman.
26. Tabel interaktif yang membuka detail baris.
27. Personalisasi identitas dan tema oleh Admin.
28. Kata motivasi bergantian yang dikelola Admin.
29. Animasi premium dan konsisten di seluruh aplikasi.
30. Reset aplikasi dengan backup lengkap, konfirmasi 1 Pimpinan dan 2
    Petugas, serta mempertahankan Admin pertama.
31. Ganti password wajib pada login pertama untuk semua peran.

## 26. Hal yang masih belum diputuskan

Hal-hal berikut sengaja dibiarkan terbuka dan harus diklarifikasi
sebelum PRD final:

1.  Kategori pemasukan selain pembayaran santri.
2.  Kategori pengeluaran dan apakah memerlukan persetujuan.
3.  Saldo awal kas Petugas, Admin, Pimpinan, dan rekening.
4.  Apakah semua pemasukan/pengeluaran mengikuti alur setoran yang sama
    atau memiliki alur berbeda.
5.  Jadwal pencocokan uang: harian, setiap pergantian Petugas, atau
    sesuai kebutuhan.
6.  Prosedur ketika uang aktual berbeda dari catatan aplikasi.
7.  Penanganan penurunan nominal tagihan jika pembayaran yang sudah
    diterima lebih besar daripada nominal baru.
8.  Detail tanggal efektif dan cakupan periode perubahan nominal
    tagihan.
9.  Detail pembentukan tagihan bagi santri baru.
10. Detail cetak/unduh bukti pembayaran dan laporan.
11. Detail backup, verifikasi, pemulihan, lokasi penyimpanan, dan
    retensi.
12. Kapasitas serta batas penggunaan Supabase.
13. Detail saldo dan perpindahan uang antarpengguna.
14. Prosedur koreksi transaksi keuangan selain pembatalan pembayaran.
15. Detail final format NIS.
16. Definisi dan cakupan Reset Aplikasi: data apa yang dihapus,
    dipertahankan, dan diarsipkan.
17. Masa berlaku permintaan reset dan masa berlaku persetujuan.
18. Apakah satu Pimpinan dan dua Petugas yang menyetujui reset harus
    merupakan akun aktif tertentu atau dapat dipilih dari pengguna
    aktif.
19. Apakah reset memerlukan konfirmasi akhir tambahan dari Admin setelah
    tiga persetujuan.
20. Detail teknis perilaku multi-tab, khususnya logout dan pergantian
    akun pada tab yang berbeda.
21. Apakah PWA hanya memerlukan pengalaman installable online atau kelak
    memerlukan fitur offline tertentu.
22. Detail animasi, preferensi tema awal, dan batas personalisasi agar
    kontras tetap terjaga.
23. Batasan menu dan tindakan detail untuk tiap peran pada setiap
    halaman.
24. Detail notifikasi dan prioritas pemberitahuan.
25. Mekanisme backup otomatis/manual dan uji pemulihan berkala.

## 27. Alur kerja proyek: wawancara → PRD → persetujuan → coding

### Tahap 1 --- Analisis dan wawancara

AI/developer harus: 1. Membaca dokumen aturan V1 secara lengkap. 2.
Membaca dokumen rancangan fitur ini. 3. Memeriksa kedua gambar referensi
mobile dan desktop. 4. Mengidentifikasi keputusan final, bagian terbuka,
konflik, risiko, dan ketergantungan teknis. 5. Mengumpulkan semua
pertanyaan penting dalam **satu balasan**, dikelompokkan per topik. 6.
Tidak menanyakan ulang hal yang sudah diputuskan. 7. Menggunakan bahasa
Indonesia sederhana dan memberi rekomendasi beserta konsekuensi. 8.
Tidak memecah wawancara menjadi satu pertanyaan kecil per balasan jika
dapat dikumpulkan sekaligus.

### Tahap 2 --- Penyusunan PRD

Setelah jawaban wawancara lengkap, AI menyusun PRD yang mencakup: -
Ringkasan produk dan tujuan. - Ruang lingkup. - Pengguna dan hak
akses. - Struktur menu dan fitur per halaman. - Alur kerja setiap
peran. - Aturan bisnis. - Alur tagihan dan pembayaran. - Keringanan. -
Pembatalan. - Pemasukan/pengeluaran. - Kas, rekonsiliasi, dan setoran. -
Dashboard, laporan, dan notifikasi. - Manajemen pengguna dan
autentikasi. - Backup, restore, dan reset. - Personalisasi dan desain. -
PWA dan multi-tab. - Arsitektur teknis. - Rancangan database
konseptual. - Keamanan dan audit. - Validasi, pengujian, dan kriteria
penerimaan. - Risiko dan keputusan terbuka. - Tahapan implementasi. -
Rencana dokumentasi dan handover.

### Tahap 3 --- Pemeriksaan dan persetujuan

-   PRD ditampilkan kepada pengguna untuk diperiksa.
-   Jika ada revisi, perbaiki PRD terlebih dahulu.
-   **Tidak boleh mulai coding sebelum pengguna menyatakan setuju secara
    jelas.**

### Tahap 4 --- Implementasi

Setelah persetujuan eksplisit: - Bangun sesuai PRD. - Kerjakan bertahap
dan uji setiap fitur. - Jangan mengubah aturan bisnis tanpa
persetujuan. - Jangan melakukan perubahan data/proyek tanpa instruksi
yang jelas. - Jangan mengklaim pengujian yang belum dilakukan.

### Tahap 5 --- Dokumentasi dan handover

Dokumentasi wajib agar proyek dapat dilanjutkan AI/developer lain: -
README. - PRD final. - Gambaran arsitektur. - Struktur folder/file. -
Struktur database dan relasi. - RLS dan hak akses. - Fungsi
database/RPC. - Edge Functions jika digunakan. - Konfigurasi aplikasi. -
Alur autentikasi. - Alur tagihan dan pembayaran. - Aturan keringanan. -
Alur kas dan setoran. - Panduan instalasi dan deployment. - Panduan
penggunaan tiap peran. - Backup dan restore. - Pengujian. - Fitur
selesai/belum selesai. - Masalah yang diketahui. - Riwayat perubahan. -
Keputusan arsitektur. - Instruksi handover untuk AI berikutnya.

Dokumentasi harus sesuai implementasi yang benar-benar dibuat, bukan
dokumentasi contoh.

## 28. Instruksi wajib untuk AI/developer berikutnya

1.  Dokumen aturan V1 adalah sumber utama aturan bisnis.
2.  Dokumen ini merupakan penggabungan keputusan fitur dan tampilan yang
    telah dibahas.
3.  Jangan mengubah keputusan final tanpa persetujuan pengguna.
4.  Jangan menganggap bagian belum diputuskan sebagai izin menentukan
    aturan sendiri.
5.  Jangan langsung membuat kode pada tahap analisis.
6.  Lakukan analisis dan wawancara terarah dalam satu balasan berisi
    seluruh pertanyaan penting.
7.  Susun PRD sebelum coding.
8.  Tunggu persetujuan eksplisit pengguna terhadap PRD.
9.  Jangan membuat data dummy di produksi.
10. Jangan mengklaim fitur telah diuji jika belum.
11. Jangan mengubah database/proyek atau menghapus data tanpa instruksi
    jelas.
12. Utamakan keamanan, konsistensi transaksi, kemudahan penggunaan HP,
    performa, dan biaya operasional hemat.
13. Jangan menaruh rahasia backend di frontend.
14. Semua perubahan uang harus memiliki audit trail.
15. Jangan menghapus riwayat keuangan secara permanen melalui operasi
    normal.
16. Pastikan pembayaran, tunggakan, keringanan, kas, dan setoran
    konsisten.
17. Sediakan dokumentasi lengkap untuk handover.

------------------------------------------------------------------------

**Akhir dokumen.**

Dokumen ini adalah rancangan fitur, struktur menu, aturan bisnis, dan
desain untuk tahap analisis. Dokumen ini belum menggantikan PRD final
dan belum memberi izin untuk memulai coding.
