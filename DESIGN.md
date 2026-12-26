---
version: "alpha"
name: "Surabaya Visual Studio"
description: "Ruang kerja modern redaksi @surabaya (Diskominfo Surabaya): sidebar gelap ramping, kanvas putih hangat membulat lembut, ilustrasi tematik Surabaya, dan aksen resmi GSM v1.0 #BanggaSurabaya."
colors:
  outer-backdrop: "#F2EFEA"
  sidebar-bg: "#111111"
  sidebar-surface: "#1E1E1E"
  sidebar-ink: "#F5F3EF"
  sidebar-ink-muted: "#A3A09A"
  sidebar-active-bg: "#BE2930"
  sidebar-active-ink: "#FFFFFF"
  canvas-bg: "#FFFFFF"
  surface-soft: "#F7F5F2"
  border-hairline: "#EAE6E0"
  border-strong: "#D4CEC6"
  ink-strong: "#141414"
  ink-primary: "#333333"
  ink-secondary: "#595959"
  brand-red: "#BE2930"
  brand-red-hover: "#8E1E24"
  brand-red-tint: "#FCECEC"
  brand-red-ink: "#FFFFFF"
  secondary-bluss-orange: "#EF844F"
  secondary-bluss-orange-tint: "#FDEFE8"
  secondary-fusion-yellow: "#F6BA42"
  secondary-fusion-yellow-tint: "#FEF6E4"
  secondary-mint: "#B6E9D2"
  secondary-mint-tint: "#EBF8F2"
  secondary-lite-green: "#6DA06F"
  secondary-lite-green-tint: "#ECF4EC"
  status-pass: "#355E37"
  status-pass-tint: "#ECF4EC"
  status-warn: "#8B420F"
  status-warn-tint: "#FEF6E4"
  status-hold: "#8E1E24"
  status-hold-tint: "#FCECEC"
typography:
  display-greeting:
    fontFamily: "Plus Jakarta Sans, Helvetica Neue, Arial, sans-serif"
    fontSize: "28px"
    fontWeight: 700
    lineHeight: "1.18"
    letterSpacing: "-0.025em"
  heading-section:
    fontFamily: "Plus Jakarta Sans, Helvetica Neue, Arial, sans-serif"
    fontSize: "18px"
    fontWeight: 700
    lineHeight: "1.25"
    letterSpacing: "-0.015em"
  heading-card:
    fontFamily: "Plus Jakarta Sans, Helvetica Neue, Arial, sans-serif"
    fontSize: "16px"
    fontWeight: 700
    lineHeight: "1.3"
    letterSpacing: "-0.01em"
  slide-headline-gsm:
    fontFamily: "Helvetica Neue, Helvetica, Arial, sans-serif"
    fontSize: "26px"
    fontWeight: 700
    lineHeight: "1.15"
    letterSpacing: "-0.02em"
  slide-subheadline-gsm:
    fontFamily: "Georgia, serif"
    fontSize: "15px"
    fontWeight: 700
    fontStyle: "italic"
    lineHeight: "1.35"
  body-default:
    fontFamily: "Plus Jakarta Sans, Helvetica Neue, Arial, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: "1.5"
  body-compact:
    fontFamily: "Plus Jakarta Sans, Helvetica Neue, Arial, sans-serif"
    fontSize: "13px"
    fontWeight: 500
    lineHeight: "1.4"
  label-chip:
    fontFamily: "Plus Jakarta Sans, Helvetica Neue, Arial, sans-serif"
    fontSize: "11px"
    fontWeight: 600
    lineHeight: "1.2"
    letterSpacing: "0.02em"
  mono-meta:
    fontFamily: "JetBrains Mono, monospace"
    fontSize: "11px"
    fontWeight: 500
    lineHeight: "1.3"
rounded:
  shell: "24px"
  sidebar: "20px"
  card: "20px"
  hero-art: "20px"
  row-item: "16px"
  badge-square: "12px"
  button: "9999px"
  pill: "9999px"
  input: "9999px"
  textarea: "16px"
spacing:
  unit: "4px"
  shell-padding: "14px"
  sidebar-width: "212px"
  panel-gap: "20px"
  card-padding: "20px"
  control-height: "44px"
  container-max: "1440px"
elevation:
  card-soft: "0 8px 24px -12px rgba(20, 20, 20, 0.08)"
  row-soft: "0 4px 16px -8px rgba(20, 20, 20, 0.06)"
  none: "none"
motion:
  ui-fast:
    duration: "150ms"
    timingFunction: "cubic-bezier(0.22, 1, 0.36, 1)"
components:
  sidebar-nav:
    background: "{colors.sidebar-bg}"
    activePillBackground: "{colors.sidebar-active-bg}"
    activePillText: "{colors.sidebar-active-ink}"
    activePillRadius: "{rounded.pill}"
    radius: "{rounded.sidebar}"
    width: "{spacing.sidebar-width}"
  search-pill:
    background: "{colors.surface-soft}"
    border: "1px solid {colors.border-hairline}"
    radius: "{rounded.input}"
    height: "{spacing.control-height}"
  button-primary:
    background: "{colors.brand-red}"
    text: "{colors.brand-red-ink}"
    hoverBackground: "{colors.brand-red-hover}"
    radius: "{rounded.button}"
    height: "{spacing.control-height}"
  button-secondary:
    background: "{colors.canvas-bg}"
    text: "{colors.ink-primary}"
    border: "1px solid {colors.border-strong}"
    radius: "{rounded.button}"
    height: "{spacing.control-height}"
  card-elevated:
    background: "{colors.canvas-bg}"
    border: "1px solid {colors.border-hairline}"
    radius: "{rounded.card}"
    shadow: "{elevation.card-soft}"
  row-card:
    background: "{colors.canvas-bg}"
    border: "1px solid {colors.border-hairline}"
    radius: "{rounded.row-item}"
    shadow: "{elevation.row-soft}"
---

# Design System: Surabaya Visual Studio (v2 — Warm Friendly Workspace)

## 1. Arah Visual & DNA Referensi
Surabaya Visual Studio meninggalkan tampilan tabel datar yang kaku. Struktur antarmuka diadaptasi langsung dari DNA **aplikasi produktivitas modern tiga kolom**:
1. **Sidebar kiri gelap membulat (`#111111`, lebar `212px`, radius `20px`)** yang tegas namun hangat, berisi identitas `#BanggaSurabaya`, menu berbentuk **pil aktif solid `#BE2930`**, dan **1 kartu ilustrasi kompak** di bagian bawah (`Panduan GSM v1.0`).
2. **Kanvas tengah terang & ramah (`#FFFFFF` di dalam bingkai hangat `#F2EFEA`)** berisi bilah pencarian pil, sapaan kontekstual + pil tanggal, **2 kartu fitur utama berdampingan** dengan lencana kategori pastel & **cincin progres skor**, lalu **daftar baris kartu membulat** (`radius 16px`, bayangan sangat halus) untuk draf, kepatuhan, atau agenda.
3. **Panel kanan visual & jadwal (lebar `320px–360px`)** berisi **banner ilustrasi flat-editorial bertema Kota Surabaya** (diadaptasi dari palet sekunder GSM v1.0 — bukan biru/ungu SaaS), **strip kalender mingguan 7 hari** dengan tanggal aktif berbentuk pil `#BE2930`, dan daftar **Antrean Tayang / Menunggu ACC**.

**Pemisahan Brand yang Tegas:**
- **Kulit UI Web (`Plus Jakarta Sans`):** Ramah, segar, mudah dipindai staf redaksi & mahasiswa magang setiap hari.
- **Isi Pratinjau Slide `@surabaya` (`Helvetica Neue` + `Georgia`):** Tetap **100% patuh GSM v1.0 `#BanggaSurabaya`** agar hasil PNG/SVG siap tayang tanpa menyalahi panduan Pemkot.

## 2. Palet Warna (GSM v1.0 `#BanggaSurabaya` — Tanpa Ungu/Indigo)

### Bingkai & Permukaan
- **Warm Studio Backdrop (`#F2EFEA`):** Latar luar tipis yang membungkus jendela kerja membulat.
- **Clean Canvas (`#FFFFFF`):** Permukaan kerja utama dan kartu konten.
- **Soft Pill Surface (`#F7F5F2`):** Latar input pencarian pil, dropdown kustom, dan kartu pasif.
- **Hairline Soft (`#EAE6E0`):** Garis pemisah tipis agar kartu tetap rapi tanpa terlihat berkotak-kotak keras.
- **Strong Control Stroke (`#D4CEC6`):** Tepi tombol sekunder & kontrol aktif.

### Sidebar Gelap (Tegas, Bukan Abu-abu Kusam)
- **Ink Charcoal Rail (`#111111`):** Latar sidebar kiri membulat (`radius 20px`).
- **Rail Text (`#F5F3EF`) & Muted Rail (`#A3A09A`):** Teks menu dan ikon garis tipis.
- **Active Nav Pill (`#BE2930`, teks `#FFFFFF` `5.92:1`):** Penanda halaman aktif — menggantikan warna ungu referensi agar identitas `@surabaya` langsung terasa.

### Aksen Primer & Pastel Sekunder (Turunan Resmi GSM v1.0)
- **Bangga Surabaya Red (`#BE2930`, hover `#8E1E24`, RGB `190 41 48`, CMYK `18 97 89 8*`):** Tombol utama pil, menu aktif sidebar, tanggal aktif kalender mingguan, dan penanda batas safe-zone.
- **Bluss Orange (`#EF844F`) / Pastel Tint (`#FDEFE8`):** Kotak kode format (`CR` / `RE`) & kategori `Lalu Lintas`, teks gelap `#141414`.
- **Fusion Yellow (`#F6BA42`) / Pastel Tint (`#FEF6E4`):** Koreksi dari salah cetak `Hex BE2930` pada poster fisik GSM v1.0. Dipakai untuk kategori `Cuaca & 112` & status `Revisi Ringan`, teks gelap `#141414`.
- **Mint / Tosca (`#B6E9D2`) / Pastel Tint (`#EBF8F2`):** Nama cetak pada poster terlalu pucat tanpa file PDF asli. Dipakai untuk latar banner ilustrasi Kota Surabaya & kategori `Agenda Kota`, teks gelap `#141414`.
- **Lite Green (`#6DA06F`) / Pastel Tint (`#ECF4EC`):** Cincin progres kepatuhan & kategori `Wisata / Mangrove`. **Jangan** pakai teks putih di atas `#6DA06F` (`3.04:1`) — selalu pakai tinta gelap `#141414` (`5.73:1`).

### Teks & Status Kontras Tinggi (WCAG AA `>= 4.5:1`)
- **Heading Ink (`#141414`) & Body Ink (`#333333`, selaras Black 80% GSM v1.0):** Teks judul & isi utama.
- **Secondary Copy (`#595959`):** Keterangan kecil, tanggal, dan metrik pendukung.
- **Status Lulus / ACC (`#355E37` di atas `#ECF4EC`):** Kontras `6.73:1`.
- **Status Revisi (`#8B420F` di atas `#FEF6E4`):** Kontras `6.78:1`.
- **Status Tahan / Hold (`#8E1E24` di atas `#FCECEC`):** Kontras `7.72:1`.

**Larangan warna:** Dilarang keras memakai ungu/lavender/indigo (`#7A82F5`, `#6366f1`, dan turunannya) atau warna biru `@sapawargasby`. Ilustrasi tematik & lencana pastel wajib memakai keluarga warna `#BE2930`, `#EF844F`, `#F6BA42`, `#B6E9D2`, dan `#6DA06F`.

## 3. Tipografi
- **Antarmuka Web (`Plus Jakarta Sans, Helvetica Neue, Arial, sans-serif`):** Bobot `400/500/600/700`. Judul sapaan `28px` bold tegak roman (`letter-spacing -0.025em`), judul panel `18px` bold, teks isi `13–14px`. Ramah, modern, dan tidak terasa seperti formulir birokrasi kaku.
- **Pratinjau Slide `@surabaya` (`Helvetica Neue` + `Georgia`):** Khusus di dalam kanvas slide `4:5` / `9:16` dan dokumentasi GSM v1.0 (judul tegak Helvetica Bold, sub-headline miring Georgia Bold Oblique).
- **Metadata & Angka (`JetBrains Mono` / `tabular-nums`):** Khusus ukuran piksel, kode warna `Hex/RGB/CMYK`, tanggal ISO, dan angka skor/cincin progres agar lurus sejajar.

## 4. Aturan Logo & Audit GSM v1.0 (Wajib di Tab `Panduan & Arsip`)
- **Konstruksi:** Ikon Sura & Buaya + huruf `B` = monogram `#BanggaSurabaya`.
- **6 Variasi Resmi:** Horizontal (outline merah, solid merah, putih di kotak gelap) dan Vertikal (outline hitam/gelap, solid merah, putih di kotak gelap).
- **Ukuran Minimum:** Horizontal `40mm × 12mm` (ikon `10.3mm` + teks `29mm`, catatan audit: jumlah `39.3mm`, selisih `0.7mm`). Vertikal: ikon `10.3mm × 12mm`, teks bawah `5pt Capital`.
- **7 Temuan Audit GSM v1.0:** `#GraphicStandarManual`, `Aplication`, `Secondary Font`, `Fusion Yellow Hex BE2930` → `#F6BA42`, label Georgia `Regular` ganda (bentuk Bold), selisih `39.3mm vs 40mm`, nama `#B6E9D2` terlalu pucat.

## 5. Komponen Khas (Berbasis DNA Referensi)
- **Sidebar Gelap (`212px`, `radius 20px`):** Logo `#BanggaSurabaya` di atas; menu bernomor tipis tanpa ramai (`Beranda & Brief`, `Uji Draf`, `Panduan & Arsip`, `Radar & Ide`, `Ruang Review`); kartu ilustrasi kecil `Panduan GSM v1.0` dengan tombol pil terang `Buka →` di dasar sidebar.
- **Kotak Pencarian Pil (`44px`, `rounded-full`):** Di kiri atas kanvas tengah, latar `#F7F5F2`, ikon kaca pembesar garis tipis.
- **2 Kartu Sorotan Berdampingan (`radius 20px`, bayangan halus):** Berisi avatar ikon kecil (monogram kategori pastel), pil label kategori (`Carousel 4:5`, `Reels 9:16`), judul tebal 2 baris, tumpukan inisial kolaborator (misal staf IKP & magang), **cincin progres SVG** skor kepatuhan (`75%`, `92%`) berwarna `#6DA06F` / `#F6BA42`, dan baris metadata bawah (`Pengampu · Jumlah Slide`).
- **Daftar Baris Kartu Membulat (`radius 16px`, bayangan tipis, jarak `10px`):** Tiap baris memiliki lencana kotak membulat pastel `40×40px` (`CR`, `RE`, `FT`, `IG`), judul + subjudul singkat, **cincin progres** mini + persentase, dan tombol pil kanan (`Uji →`, `Buka →`, `Salin`).
- **Banner Ilustrasi Kanan (`radius 20px`):** Gaya *flat editorial vector* hangat dengan latar `#B6E9D2` (mint lembut GSM), garis luar tinta gelap `#141414`, aksen `#F6BA42`, `#EF844F`, dan `#BE2930`. Subjek autentik Surabaya: ikon Tugu Pahlawan, Sura & Buaya sederhana, Suroboyo Bus, serta ilustrasi tim redaksi muda Diskominfo. **Tanpa** karakter biru/ungu.
- **Kalender Mingguan 7 Hari:** Judul bulan + tombol panah bulat `< >`; tujuh kolom `Sen–Min` dengan tanggal hari aktif berbentuk kapsul vertikal `#BE2930` teks putih.
- **Tombol & Dropdown:** Semua tombol utama/sekunder berbentuk pil (`rounded-full`, tinggi `44px`, `nowrap`). Semua dropdown memakai panel kustom membulat (`radius 14px`), bukan dropdown bawaan browser.
- **Status Kepatuhan & Ikon:** Ikon garis monoline `lucide` (`1.75px` stroke). Tanpa emoji warna-warni di antarmuka kerja (kecuali sapaan Opsional jika diminta — default **tanpa emoji**).

## 6. Tata Letak Responsif
- **Desktop (`1280px–1440px`):** Tiga kolom dalam bingkai membulat (`212px` sidebar gelap + area tengah fleksibel + `320px–350px` panel kanan).
- **Layar Khusus Editor / Uji Draf (`1440px`):** Sidebar gelap tetap `212px` (bisa diciutkan ke rel ikon `72px` agar kanvas pratinjau slide `4:5` & `9:16` lebih lega).
- **Tablet & Mobile (`360px–768px`):** Sidebar berubah menjadi bilah navigasi bawah/drawer bersih, panel kanan turun rapi di bawah daftar utama, seluruh tombol `>= 44px` `nowrap`, `overflow-x: clip`, grid pakai `minmax(0, 1fr)`.

## 7. Standar Konten & Kualitas
- 100% **Bahasa Indonesia** natural dan hangat (bukan gaya kaku birokrasi atau terjemahan mesin).
- 100% fokus akun **`@surabaya`** (Pemerintah Kota Surabaya); **tanpa** nama atau warna akun lain.
- Gunakan data nyata: `544.100 pengikut`, `7.367 kiriman`, `74 arsip` (`Jul 13`, `Agu 13`, `Sep 18`, `Okt 13`, `Nov 12`, `Des 5`), `Rekayasa Lalin Embong Gayam`, `Call Center 112`, `Suroboyo Bus`, `Kebun Raya Mangrove`, `Kota Lama Surabaya`.
- Tanpa teks *Lorem ipsum*, tanpa karakter garis miring ganda, tanpa kata klise AI, tanpa nama framework atau istilah tata letak internal di teks layar.
- Mode AI lokal & Graph API tetap ditampilkan ringan sebagai titik status kecil di dekat avatar profil kanan atas (`AI Lokal Aktif`), bukan blok peringatan teknis yang mengganggu.
