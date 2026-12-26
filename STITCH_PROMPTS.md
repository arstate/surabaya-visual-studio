# Prompt Google Stitch — Surabaya Visual Studio (`@surabaya`, v2 Ramah & Modern)

Panduan pemakaian agar semua layar di Google Stitch seragam:
1. Buat project baru di **Google Stitch**, lalu unggah / tempel isi file **`DESIGN.md`** sebagai sistem desain proyek (*Manage Design System*).
2. Generate **1 layar per prompt** (urut Prompt 1 sampai Prompt 7). Struktur utama mengikuti layout **sidebar gelap membulat + kanvas putih hangat + kartu lembut dengan cincin progres + panel kanan ilustrasi Surabaya & kalender mingguan**, tapi seluruh warna tetap 100% mengikuti **GSM v1.0 `#BanggaSurabaya`** (tanpa ungu/lavender).
3. Jika ingin cepat tanpa upload `DESIGN.md`, pakai **Lampiran: Ringkasan Kendala Desain** di paling bawah.

---

## Prompt 1 — Beranda Ruang Kerja (`Dashboard` Utama)

```text
Rancang layar web desktop modern bernama "Surabaya Visual Studio" untuk tim redaksi dan mahasiswa magang Diskominfo Kota Surabaya (khusus kanal Instagram @surabaya). Gunakan tata letak tiga kolom yang ramah, segar, dan hidup di dalam satu bingkai membulat besar — bukan tabel datar birokrasi.

PLATFORM: Web App, Desktop-first (1440x900)

PAGE STRUCTURE:
1. Sidebar Kiri Gelap Membulat (lebar 212px, latar hitam arang pekat, sudut membulat 20px):
   - Bagian atas: ikon monogram kecil merah-putih dan teks "Surabaya Studio".
   - Daftar menu vertikal dengan ikon garis tipis: "Beranda" (aktif — berbentuk pil merah solid #BE2930 teks putih), "Brief & Carousel", "Uji Draf", "Panduan & Arsip", "Radar & Ide", "Ruang Review", "Pengaturan".
   - Bagian dasar sidebar: satu kartu ilustrasi kompak berlatar mint lembut #B6E9D2 (garis luar hitam tipis, motif gedung Balai Kota & Tugu Pahlawan bergaya flat ceria) bertuliskan "Panduan GSM v1.0", subteks "Aturan warna & ukuran resmi @surabaya.", dan tombol pil "Buka →".
2. Kolom Tengah (Kanvas Putih Bersih & Lega):
   - Baris atas: kotak pencarian berbentuk pil ("Cari draf, topik, atau arsip...").
   - Sapaan besar dua baris: "Halo, Tim Redaksi IKP" di kiri, dan pil tanggal di kanan ("Jumat, 25 Des 2026").
   - Dua Kartu Sorotan Berdampingan (sudut membulat 20px, bayangan sangat halus):
     - Kartu 1: ikon avatar kategori pastel oranye #FDEFE8, pil label kanan "Carousel 4:5", judul tebal "Rekayasa Lalin Embong Gayam", baris bawah kiri inisial tumpuk tim ("Kolaborator"), baris bawah kanan cincin progres hijau 75% ("Skor GSM"), catatan kaki "Bidang IKP · 5 Slide".
     - Kartu 2: ikon avatar kategori pastel kuning #FEF6E4, pil label kanan "Reels 9:16", judul tebal "Panduan Call Center 112", baris bawah kiri inisial tumpuk tim, baris bawah kanan cincin progres hijau 92% ("Skor GSM"), catatan kaki "Dishub & BPBD · 30 Detik".
   - Bagian bawah tengah "Proyek Konten Aktif" dengan dropdown pil kustom "Aktif", tombol ikon cari, dan tombol tambah bulat merah "+" di kanan.
   - Daftar 4 baris kartu membulat (sudut 16px, bayangan tipis, terpisah rapi):
     - Baris 1: kotak pastel oranye "CR" · "Kilas Balik Kota Lama Surabaya" · "PIC: Nadia · 5 Slide · Update 2 jam lalu" · cincin progres 80% · tombol kecil "Buka →".
     - Baris 2: kotak pastel mint "RE" · "Jalur Baru Suroboyo Bus Wisata" · "PIC: Raka · 30 detik · Menunggu v2" · cincin progres 55% · tombol kecil "Uji →".
     - Baris 3: kotak pastel kuning "CR" · "Jadwal Faskes 24 Jam Akhir Tahun" · "PIC: Bachtiar · 4 Slide · Siap review" · cincin progres 90% · tombol kecil "ACC →".
     - Baris 4: kotak pastel merah muda "FT" · "Imbauan Cuaca & Genangan BMKG" · "PIC: Raka · 1 Poster · Draf awal" · cincin progres 35% · tombol kecil "Lanjut →".
3. Kolom Kanan (Panel Visual & Jadwal, lebar 330px):
   - Area atas: banner ilustrasi besar sudut membulat 20px bergaya flat-editorial modern dengan garis luar tinta hitam, latar mint lembut #B6E9D2, aksen kuning #F6BA42, oranye #EF844F, dan merah #BE2930 — menampilkan 3 anak muda tim redaksi sedang berkolaborasi merancang konten di depan ikon Tugu Pahlawan, Sura & Buaya sederhana, dan Suroboyo Bus (jangan gunakan warna biru atau ungu). Di sudut kanan atas ilustrasi terdapat ikon lonceng notifikasi dan avatar profil kecil plus titik hijau status "AI Lokal".
   - Kalender Mingguan: judul "Desember 2026" di antara tombol panah bulat kiri-kanan; 7 kolom hari "Sen 21" sampai "Min 27", dengan hari aktif "Jum 25" disorot pil vertikal merah #BE2930 teks putih.
   - Bagian bawah "Menunggu Persetujuan":
     - Item 1: kotak pastel kuning "CR" · "Rekayasa Lalin Embong Gayam" · "Revisi v2 · Batas 26 Des" · tombol pil tipis "Tinjau →".
     - Item 2: kotak pastel mint "RE" · "Panduan Call Center 112" · "Siap ACC · Batas 27 Des" · tombol pil tipis "Tinjau →".
     - Tautan kecil rata tengah di dasar: "Lihat semua 5 draf".

Catatan: Tanpa warna ungu/lavender/indigo, tanpa emoji, tanpa teks dummy Lorem ipsum, tanpa garis miring ganda, tanpa nama akun lain selain @surabaya.
```

---

## Prompt 2 — Halaman `Brief & Carousel` (Ubah Rilis Jadi Slide)

```text
Rancang layar web desktop "Brief & Carousel" di dalam bingkai yang sama persis dengan layar Beranda: sidebar gelap kiri membulat (212px, menu "Brief & Carousel" aktif dengan pil merah solid #BE2930) dan kanvas putih bersih di kanan yang terbagi dua area rapi.

PLATFORM: Web App, Desktop-first (1440x900)

PAGE STRUCTURE:
1. Sidebar Kiri Gelap Membulat: Sama seperti layar Beranda (menu aktif: "Brief & Carousel").
2. Area Kerja Kanan (Dua Kolom Tidak Simetris — 44% Input & Kepatuhan, 56% Pratinjau Slide):
   - Kepala halaman ringkas: judul "Ubah Rilis Humas Jadi Brief dan Slide" dan tombol pil kanan "Buat Link Review".
   - Kolom Kiri (Kontrol & Hasil Uji):
     - Kartu input membulat (radius 20px) berlabel "Teks Rilis Pers / Info OPD" berisi contoh nyata pengumuman rekayasa lalu lintas Jalan Embong Gayam dan Embong Sawo Surabaya untuk kelancaran arus kendaraan.
     - Dua dropdown pil kustom sejajar: "Carousel 4:5 · 5 Slide" dan "Layanan Publik & Lalin".
     - Tombol pil utama merah solid "Uji Kepatuhan & Buat Brief" dan tombol sekunder "Kata Terlarang".
     - Kartu "5 Cek Kepatuhan Publik" dengan cincin skor keseluruhan 84% di pojok kanan atas dan 5 baris ringkas bertanda pil pastel: Fakta & Sumber OPD (Lolos), Netralitas ASN (Lolos), Nada & Empati Warga (Perlu Revisi — hook lebih ringkas), Privasi Data (Lolos), Kesesuaian @surabaya (Lolos).
     - Kartu ringkas "Brief WA Siap Kirim" dengan tombol pil "Salin Brief WA".
   - Kolom Kanan (Pratinjau Visual Slide 4:5):
     - Baris alat atas berbentuk pil: sakelar "5 Slide" atau "Grid 3×3", sakelar "Batas Safe-Zone", serta tombol pil "Unduh PNG" dan "Unduh SVG".
     - Kanvas utama membulat lembut yang memamerkan Slide 01 rasio 4:5 resmi @surabaya (tipografi tegas Helvetica Bold "Rekayasa Lalin Embong Gayam", subjudul miring Georgia "Berlaku mulai Senin pukul 06.00 WIB", identitas @surabaya di atas, warna merah #BE2930 dan krem bersih) dengan overlay garis putus-putus safe-zone "Area Aman 1080×1080 (Y:135–1215)".
     - Strip 5 thumbnail kecil di bawah kanvas (Slide 01 sampai Slide 05) dengan pil jumlah kata per slide ("18/25 kata").

Catatan: Tanpa warna ungu/lavender, tanpa emoji, tanpa dropdown bawaan browser, tanpa teks Lorem ipsum, seluruh angka tabular-nums.
```

---

## Prompt 3 — Halaman `Uji Draf` (Cek Safe-Zone & Chat Revisi)

```text
Rancang layar web desktop "Uji Draf" di dalam bingkai yang sama: sidebar gelap kiri membulat (menu "Uji Draf" aktif dengan pil merah #BE2930) dan kanvas kerja putih di kanan terbagi dua kolom seimbang.

PLATFORM: Web App, Desktop-first (1440x900)

PAGE STRUCTURE:
1. Sidebar Kiri Gelap Membulat: Sama seperti layar Beranda (menu aktif: "Uji Draf").
2. Area Kerja Kanan (52% Kanvas Inspeksi, 48% Skor & Revisi):
   - Kepala halaman: judul "Uji Draf Sebelum Tayang" dan 3 tombol pil sampel cepat di kanan ("Sampel Lalin", "Sampel Reels 112", "Sampel Mangrove").
   - Kolom Kiri (Kanvas Inspeksi Visual):
     - Bilah pil ringkas: pemilih rasio "Feed 4:5" atau "Reels 9:16", sakelar "Batas Grid 1:1", "Tombol UI Reels", dan tombol "Ganti File".
     - Kartu kanvas membulat (radius 20px) menampilkan contoh poster Call Center 112 Surabaya dengan lapisan safe-zone lembut yang menyorot baris teks bawah terlalu dekat tombol UI Instagram ("Terpotong 24px di zona bawah").
     - Kolom input membulat di bawah kanvas: "Draf Caption Instagram" siap ikut diuji.
   - Kolom Kanan (Skor & Pesan Revisi):
     - Kartu skor utama membulat berisi cincin progres besar 76% berwarna kuning #F6BA42 ("Perlu Revisi") di kiri, dan 4 metrik baris kompak di kanan: Safe-Zone (Perlu Geser), Warna GSM (Sesuai 88%), Kontras Teks (Lulus 6.2:1), Jumlah Kata (29/25 Padat).
     - Kartu "3 Temuan Spesifik" berisi 3 baris membulat bernomor (`01`, `02`, `03`) dengan instruksi konkret: pindahkan jadwal ke atas Y:1215, pangkas subjudul maks 22 kata, cantumkan rujukan resmi Call Center 112.
     - Kartu "Pesan Revisi WhatsApp" siap salin diikuti dua tombol pil sejajar: tombol utama merah "Salin Chat Revisi WA" dan tombol sekunder "Kirim ke Ruang Review".

Catatan: Tanpa warna ungu/lavender, tanpa emoji, tanpa garis miring ganda, tanpa teks putih di atas kuning #F6BA42 atau hijau muda #6DA06F.
```

---

## Prompt 4 — Halaman `Panduan & Arsip` (GSM v1.0, Grafik & Excel)

```text
Rancang layar web desktop "Panduan & Arsip" dalam bingkai tiga kolom yang konsisten: sidebar gelap kiri membulat (menu "Panduan & Arsip" aktif), area tengah panduan visual GSM v1.0 yang lega, dan kolom kanan arsip postingan @surabaya + ekspor Excel.

PLATFORM: Web App, Desktop-first (1440x900)

PAGE STRUCTURE:
1. Sidebar Kiri Gelap Membulat: Sama seperti layar Beranda (menu aktif: "Panduan & Arsip").
2. Kolom Tengah (Panduan Visual Resmi GSM v1.0):
   - Baris atas: judul "Panduan Resmi #BanggaSurabaya" dan pil navigasi bagian ("Logo", "Warna", "Tipografi", "Audit v1.0", "Grafik Bulanan").
   - Kartu "6 Variasi Logo & Ukuran Minimum": tampilkan monogram B berisi Sura & Buaya dalam 6 kotak rapi (baris atas horizontal: merah outline, merah solid, putih di kotak gelap; baris bawah vertikal: hitam outline, merah solid, putih di kotak gelap) dengan label ukuran minimum "Horizontal 40mm × 12mm" dan "Vertikal 10.3mm × 12mm · 5pt".
   - Kartu "Palet Warna Baku GSM v1.0": deretan kartu swatch warna membulat lengkap CMYK, RGB, Hex, dan tombol salin kecil — Primer Red #BE2930 (putih 5.92:1), Black 80% #333333, White #FFFFFF; Sekunder Bluss Orange #EF844F, Fusion Yellow #F6BA42 (badge "Koreksi cetak BE2930"), Mint/Tosca #B6E9D2 ("Nama pudar"), Lite Green #6DA06F (tinta gelap).
   - Kartu "Aturan Tipografi Slide": perbandingan Helvetica Family (headline tegas) dan Georgia (sub-headline miring) dengan contoh nyata "Kami Bangga Menjadi Warga Surabaya" dan "Surabaya yang aman, bersih dan nyaman".
   - Kartu "Grafik Konten Bulanan (Juli–Desember 2026)": grafik batang minimalis membulat tanpa sumbu tebal — hanya batang tertinggi "Sep 18" berwarna merah #BE2930, bulan lain abu lembut #DCD8D2 ("Jul 13", "Agu 13", "Okt 13", "Nov 12", "Des 5") dengan angka langsung di atas tiap batang.
   - Kartu ringkas "Audit 7 Inkonsistensi GSM v1.0" (catatan perbaikan dari poster cetak lama ke sistem digital).
3. Kolom Kanan (Arsip @surabaya & Excel, lebar 340px):
   - Sakelar pil: "Arsip 74 Post" dan "Live Meta API".
   - Tiga angka metrik rapi dalam kartu lembut: Pengikut "544.100", Kiriman "7.367", Arsip "74".
   - Dropdown pil filter Bulan & Format + tombol pil merah utama "Unduh Excel (.xlsx)" ("2 sheet: Ringkasan & Detail").
   - Daftar 2 kolom thumbnail rasio 4:5 (sudut membulat 14px) postingan nyata @surabaya ("Kota Lama Surabaya", "Kebun Raya Mangrove", "Rekayasa Lalin", "Hari Santri", "Ucapan Natal 2026") lengkap badge format, tanggal, suka, dan catatan "Live API: kolom plays -".

Catatan: Fokus 100% akun @surabaya, tanpa warna ungu/biru brand lain, tanpa emoji, tanpa garis miring ganda.
```

---

## Prompt 5 — Halaman `Radar & Ide` (Uji Ide Segar + Isu Warga)

```text
Rancang layar web desktop "Radar & Ide" dalam bingkai yang sama: sidebar gelap kiri membulat (menu "Radar & Ide" aktif pil merah #BE2930), area utama berisi validator ide segar di atas dan radar isu layanan publik di bawah, serta panel kanan berisi 3 post pembanding serupa dari @surabaya.

PLATFORM: Web App, Desktop-first (1440x900)

PAGE STRUCTURE:
1. Sidebar Kiri Gelap Membulat: Sama seperti layar Beranda (menu aktif: "Radar & Ide").
2. Kolom Tengah (Uji Ide & Radar Isu):
   - Kepala halaman: judul "Radar Isu & Uji Ide Segar".
   - Kartu "Validasi Ide Konten" (radius 20px, bayangan halus): input pil lebar berisi contoh "Bikin Reels 30 detik jalur baru Suroboyo Bus ke Wisata Kota Lama", pilihan sumber pembanding ("Arsip 74 Post" / "Live API"), dan tombol pil merah "Uji Kelayakan".
   - Kartu hasil uji bersebelahan dengan cincin progres hijau 84% ("Layak Gas"), alasan ringkas berbasis data historis, 2 kotak opsi hook 3 detik bernuansa pastel mint/kuning, dan tombol pil "Kirim ke Brief".
   - Bagian bawah "Radar Isu Layanan Warga": baris filter pil ("Semua", "Lalu Lintas", "Cuaca & 112", "Adminduk", "Agenda Kota") plus lencana kecil "Filter Non-Politik Aktif".
   - Daftar 4 baris kartu membulat (radius 16px): penyesuaian jam angkutan kota, imbauan hujan & genangan, jadwal layanan akhir pekan, serta 1 baris abu-abu lembut bertanda "Disaring · Politik Partisan" (menunjukkan pagar netralitas ASN). Tiap baris aman punya tombol pil "Jadikan Brief →".
3. Kolom Kanan (Pembanding Data @surabaya, lebar 320px):
   - Judul "3 Post Serupa @surabaya".
   - Tiga kartu baris membulat berisi thumbnail kecil 4:5, judul singkat, format, angka suka/tayangan (tabular-nums), dan tautan lihat contoh.
   - Kartu bawah "Ringkasan Kategori": grafik mini horizontal sederhana menunjukkan format Reels & Carousel terbaik bulan lalu.

Catatan: Jangan rekomendasikan isu politik partisan. Tanpa warna ungu/lavender, tanpa emoji, tanpa garis miring ganda.
```

---

## Prompt 6 — Halaman `Ruang Review` (Daftar Proyek & Status ACC)

```text
Rancang layar web desktop "Ruang Review" dalam bingkai yang sama: sidebar gelap kiri membulat (menu "Ruang Review" aktif pil merah #BE2930), area tengah daftar proyek membulat yang mudah dipindai, dan kolom kanan kalender jadwal tayang & ringkasan status.

PLATFORM: Web App, Desktop-first (1440x900)

PAGE STRUCTURE:
1. Sidebar Kiri Gelap Membulat: Sama seperti layar Beranda (menu aktif: "Ruang Review").
2. Kolom Tengah (Daftar Proyek Persetujuan):
   - Kepala halaman: judul "Ruang Review & Persetujuan" di kiri, tombol pil merah "Buat Ruang Baru" di kanan.
   - Empat kartu metrik kecil sejajar dalam satu baris (radius 16px, warna pastel lembut GSM): "Total Draf 12", "Menunggu Review 4" (kuning lembut), "Perlu Revisi 3" (oranye lembut), "ACC Siap Unduh 5" (hijau lembut).
   - Bilah pencarian pil + filter status dropdown kustom.
   - Daftar 4 baris kartu proyek membulat (radius 16px, bayangan tipis):
     - "Rekayasa Lalin Embong Gayam · Carousel 4:5 · v2" · pil status "Perlu Revisi" · cincin 75% · tombol "Salin Link" & "Buka →".
     - "Panduan Call Center 112 · Reels 9:16 · v3" · pil status "ACC Siap Unduh" · cincin 100% · tombol "Salin Link" & "Buka →".
     - "Kilas Balik Kota Lama Surabaya · Carousel 4:5 · v1" · pil status "Menunggu Review" · cincin 82% · tombol "Salin Link" & "Buka →".
     - "Jadwal Faskes 24 Jam Libur Akhir Tahun · Carousel 4:5 · v2" · pil status "ACC Siap Unduh" · cincin 100% · tombol "Salin Link" & "Buka →".
   - Catatan halus di bawah: "Akses lokal via tautan acak tanpa login. Jangan unggah dokumen rahasia sebelum jadwal rilis."
3. Kolom Kanan (Jadwal Tayang & Aktivitas, lebar 320px):
   - Kalender mingguan 7 hari ("Desember 2026", aktif "Jum 25" pil merah #BE2930) dengan titik penanda kecil pada hari ada jadwal tayang.
   - Daftar "Komentar Terbaru": 3 item singkat berisi avatar inisial, nama staf (Raka, Nadia, Bachtiar), waktu WIB, dan nomor slide terkait.

Catatan: Tanpa warna ungu/lavender, tanpa emoji, tanpa teks putih di atas kuning/hijau muda, seluruh tombol nowrap.
```

---

## Prompt 7 — Halaman Share `/review/[id]` (Tampilan Reviewer Tanpa Sidebar)

```text
Rancang halaman mandiri tautan berbagi review konten (/review/[id]) yang bersih dan ramah untuk staf atau pejabat Bidang IKP di desktop maupun HP. Tidak memakai sidebar gelap penuh agar reviewer langsung fokus memeriksa slide dan memberi keputusan ACC.

PLATFORM: Web App, Desktop & Mobile responsive (tampilkan versi Desktop 1440x900)

PAGE STRUCTURE:
1. Bilah Atas Membulat (latar putih di dalam bingkai hangat #F2EFEA):
   - Kiri: logo monogram kecil + judul "Rekayasa Lalin Embong Gayam", pil versi "v2", pil status "Menunggu Review".
   - Kanan: tombol pil sekunder "Salin Link" dan tombol unduh terkunci bertuliskan "Menunggu ACC" (dengan catatan kecil "Aktif otomatis setelah ACC").
2. Area Kerja Dua Kolom (58% Pratinjau Slide, 42% Komentar & Keputusan):
   - Kolom Kiri (Viewer Slide & Riwayat Versi):
     - Pemilih versi pil datar: "v1 Awal" dan "v2 Terkini" (aktif), serta sakelar "Batas Safe-Zone" dan tombol "Naikkan Revisi v3".
     - Kartu pratinjau besar membulat menampilkan Slide 02 rasio 4:5 resmi @surabaya (tipografi Helvetica + Georgia, warna #BE2930 dan krem bersih) dengan panah kiri-kanan bulat.
     - Strip 5 thumbnail kecil di bawahnya; Slide 02 dan Slide 04 menampilkan titik kecil jumlah catatan belum selesai.
   - Kolom Kanan (Komentar per Slide & Keputusan ACC):
     - Kartu daftar komentar urut waktu per slide (avatar inisial pastel, nama, waktu, teks catatan, pil status "Selesai di v2" atau "Terbuka"). Contoh: "Slide 02 · Raka · 10.14 WIB: Perbesar nomor hotline Dishub agar terbaca di layar HP" dan "Slide 04 · Nadia · 11.02 WIB: Naikkan judul 20px agar aman di grid profil".
     - Form tambah komentar membulat: input "Nama Anda", dropdown pil "Slide 04", kotak pesan, tombol pil "Tambah Catatan".
     - Panel Keputusan Akhir menempel rapi di bawah: tombol pil sekunder tegas "Minta Revisi" dan tombol pil utama merah solid "Setujui (ACC) & Buka Unduhan".

Catatan: Pada mobile (360–768px), pratinjau berada di atas panel komentar, seluruh tombol tinggi minimal 44px nowrap. Tanpa warna ungu/lavender, tanpa emoji, tanpa garis miring ganda.
```

---

## Lampiran: Ringkasan Kendala Desain (1 Prompt Cepat)

```text
Kendala desain (layout modern ramah + palet resmi GSM v1.0 #BanggaSurabaya):
- Bingkai luar #F2EFEA, kanvas & kartu #FFFFFF, permukaan pil #F7F5F2, border lembut #EAE6E0, bayangan sangat tipis
- Sidebar kiri gelap #111111 (lebar 212px, radius 20px) dengan pil menu aktif merah #BE2930 teks putih (5.92:1) dan 1 kartu ilustrasi bawah mint #B6E9D2
- Warna primer @surabaya: Red #BE2930 (hover #8E1E24). Dilarang keras ungu, lavender, indigo, atau biru brand lain
- Aksen pastel GSM v1.0 (untuk kotak kode, lencana kategori, cincin progres, ilustrasi): Bluss Orange #EF844F (#FDEFE8), Fusion Yellow #F6BA42 (#FEF6E4, koreksi typo cetak BE2930), Mint #B6E9D2 (#EBF8F2), Lite Green #6DA06F (#ECF4EC). Selalu gunakan tinta gelap #141414 di atas warna sekunder
- Teks & status kontras tinggi: judul #141414, isi #333333, sekunder #595959, Lolos #355E37, Revisi #8B420F, Hold #8E1E24
- Font UI: Plus Jakarta Sans (judul bold tegak roman, body 13–14px). Khusus isi pratinjau slide @surabaya: Helvetica Neue + Georgia (patuh GSM v1.0). Metadata angka: JetBrains Mono tabular-nums
- Sudut: bingkai/kartu 20px, baris kartu 16px, badge kotak 12px, tombol/input/tab aktif pil 9999px
- Komponen khas: kartu sorotan berdampingan + cincin progres SVG, daftar baris kartu membulat, banner ilustrasi flat-editorial Kota Surabaya (Tugu Pahlawan, Sura & Buaya, Suroboyo Bus), kalender mingguan 7 hari pil merah
- Tinggi tombol/input minimal 44px nowrap, dropdown kustom membulat (bukan dropdown bawaan browser), tanpa emoji, tanpa Lorem ipsum, tanpa garis miring ganda, 100% Bahasa Indonesia & akun @surabaya
```
