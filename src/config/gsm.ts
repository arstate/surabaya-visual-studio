import type { ContentCategory } from "@/types/studio";

export const BRAND_INFO = {
  appName: "Surabaya Studio",
  fullName: "Surabaya Visual Studio",
  handle: "@surabaya",
  agency: "Dinas Komunikasi dan Informatika Kota Surabaya",
  division: "Bidang Informasi dan Komunikasi Publik (IKP)",
  address: "Jl. Jimerto No. 25–27, Lantai 5, Surabaya",
  followersArchive: 544100,
  mediaCountArchive: 7367,
  archiveSampleCount: 74,
  archivePeriodLabel: "Juli–Desember 2026",
} as const;

export const GSM_COLORS = [
  {
    id: "red",
    group: "Primer",
    name: "Red",
    role: "Warna wajib logo & identitas utama",
    hex: "#BE2930",
    rgb: "190 41 48",
    cmyk: "18 97 89 8*",
    textColor: "#FFFFFF",
    contrastNote: "Putih 5.92:1 (WCAG AA)",
    auditNote: "*Digit terakhir CMYK kecil pada foto poster",
  },
  {
    id: "black80",
    group: "Primer",
    name: "Black 80%",
    role: "Tinta utama teks & alternatif monokrom",
    hex: "#333333",
    rgb: "-",
    cmyk: "-",
    textColor: "#FFFFFF",
    contrastNote: "Putih 12.63:1",
    auditNote: "Setara 80% hitam cetak (#333333 digital)",
  },
  {
    id: "white",
    group: "Primer",
    name: "White",
    role: "Bidang bersih & alternatif logo gelap",
    hex: "#FFFFFF",
    rgb: "-",
    cmyk: "-",
    textColor: "#141414",
    contrastNote: "Tinta #141414 18.4:1",
    auditNote: "Tanpa angka CMYK/RGB pada poster cetak",
  },
  {
    id: "bluss-orange",
    group: "Sekunder",
    name: "Bluss Orange",
    role: "Aksen hangat informasi & kategori lalu lintas",
    hex: "#EF844F",
    rgb: "239 132 79",
    cmyk: "2 59 75 0",
    textColor: "#141414",
    contrastNote: "Tinta gelap 7.09:1",
    auditNote: "Ejaan asli poster: Bluss Orange",
  },
  {
    id: "fusion-yellow",
    group: "Sekunder",
    name: "Fusion Yellow",
    role: "Sorotan peringatan ringan & agenda",
    hex: "#F6BA42",
    rgb: "246 186 66",
    cmyk: "3 28 85 0",
    textColor: "#141414",
    contrastNote: "Tinta gelap 10.55:1",
    auditNote: "Koreksi dari salah cetak BE2930 pada poster",
  },
  {
    id: "mint-tosca",
    group: "Sekunder",
    name: "Mint / Tosca",
    role: "Latar lembut edukasi & infografis",
    hex: "#B6E9D2",
    rgb: "182 233 210",
    cmyk: "27 0 23 0",
    textColor: "#141414",
    contrastNote: "Tinta gelap 13.66:1",
    auditNote: "Nama cetak pada poster terlalu pucat",
  },
  {
    id: "lite-green",
    group: "Sekunder",
    name: "Lite Green",
    role: "Aksen progres, ruang hijau & layanan sehat",
    hex: "#6DA06F",
    rgb: "109 160 111",
    cmyk: "62 19 70 2",
    textColor: "#141414",
    contrastNote: "Wajib tinta gelap 6.06:1 (putih hanya 3.04:1)",
    auditNote: "Jangan pasang teks putih di atas swatch ini",
  },
] as const;

export const GSM_AUDIT_ITEMS = [
  {
    no: "01",
    found: "#GraphicStandarManual",
    fix: "#GraphicStandardManual",
  },
  {
    no: "02",
    found: "Judul bagian: Aplication",
    fix: "Application",
  },
  {
    no: "03",
    found: "Caption palet: Secondary Font",
    fix: "Secondary Colour",
  },
  {
    no: "04",
    found: "Fusion Yellow tertulis Hex BE2930",
    fix: "#F6BA42 (sesuai RGB 246 186 66)",
  },
  {
    no: "05",
    found: "Label Georgia ke-3 tertulis Regular",
    fix: "Bold",
  },
  {
    no: "06",
    found: "Horizontal: 10.3mm + 29mm vs label 40mm",
    fix: "39.3mm (selisih 0.7mm)",
  },
] as const;

export const SAFE_ZONES = {
  "4:5": {
    width: 1080,
    height: 1350,
    marginLR: 80,
    headerTop: 0,
    headerBottom: 135,
    safeTop: 135,
    safeBottom: 1215,
    footerBottom: 1350,
    maxWordsPerSlide: 25,
    label: "Feed 4:5 (1080×1350)",
    summary: "Header Y:0–135 · Area Aman 1080×1080 (Y:135–1215) · Footer Y:1215–1350",
  },
  "9:16": {
    width: 1080,
    height: 1920,
    marginLR: 80,
    rightUiMargin: 120,
    headerTop: 0,
    headerBottom: 300,
    safeTop: 300,
    safeBottom: 1400,
    footerBottom: 1920,
    maxWordsPerSlide: 22,
    label: "Reels 9:16 (1080×1920)",
    summary: "Header Y:0–300 · Zona Aman Teks Y:300–1400 · Zona Tombol/Caption Y:1400–1920",
  },
} as const;

export const CONTENT_TYPES: Array<{
  code: ContentCategory;
  name: string;
  palette: string;
  layout: string;
  accentHex: string;
}> = [
  {
    code: "A",
    name: "Pembangunan & Lalu Lintas",
    palette: "Gelap arang + Bluss Orange #EF844F / Fusion Yellow #F6BA42",
    layout: "Foto wide penuh + judul tegas 1/3 atas + peta rute sederhana",
    accentHex: "#EF844F",
  },
  {
    code: "B",
    name: "Edukasi Layanan Publik",
    palette: "Mint #B6E9D2 + permukaan putih + tinta #141414",
    layout: "Pola Mitos vs Fakta atau langkah bernomor 1, 2, 3",
    accentHex: "#B6E9D2",
  },
  {
    code: "C",
    name: "Pariwisata & Kampanye Kota",
    palette: "Harmoni foto alami + aksen kecil #BE2930 / #F6BA42",
    layout: "Foto dominan 90% + subjudul Georgia bersih",
    accentHex: "#F6BA42",
  },
  {
    code: "D",
    name: "Rekap Surabaya Sepekan",
    palette: "Bangga Surabaya Red #BE2930 + abu hangat #F7F5F2",
    layout: "Kartu ringkas berita warga + slide penutup ajakan resmi",
    accentHex: "#BE2930",
  },
  {
    code: "E",
    name: "Agenda & Hiburan Kota",
    palette: "Charcoal #141414 + Lite Green #6DA06F / Bluss Orange",
    layout: "Judul besar berlapis tanggal, lokasi, dan akses transportasi",
    accentHex: "#6DA06F",
  },
  {
    code: "F",
    name: "Sejarah, Seni & Budaya",
    palette: "Krem hangat #F2EFEA + merah bata #8E1E24 + #333333",
    layout: "Nuansa dokumenter Kota Lama + aksen subjudul Georgia",
    accentHex: "#8E1E24",
  },
  {
    code: "G",
    name: "Lainnya",
    palette: "Krem hangat #F2EFEA + tinta #141414 + aksen #BE2930",
    layout: "Fleksibel menyesuaikan kebutuhan konten & arahan PIC",
    accentHex: "#5C5752",
  },
];

export const DEFAULT_FORBIDDEN_WORDS = [
  "coblos",
  "paslon",
  "kampanye politik",
  "partai politik",
  "pilkada",
  "dukung calon",
  "hoaks",
  "judi online",
  "pinjol ilegal",
  "goblok",
  "bodoh",
];

export const HASHTAG_RULES = {
  master: ["#BanggaSurabaya", "#Surabaya"],
  campaign: ["#KeSurabayaAja", "#SurabayaSepekan", "#TransportasiPublik"],
  note: "Gunakan maksimal 5 tagar relevan: 2 wajib + 1 kampanye + 2 topik spesifik.",
} as const;

export const LOCAL_ARCHIVE_PHOTOS = {
  heroBanner: "/assets/images/surabaya-editorial-hero.webp",
  kotaLama: "/assets/images/kota-lama.webp",
  mangrove: "/assets/images/mangrove.webp",
  rekayasaLalin: "/assets/images/rekayasa-lalin.webp",
  natal2026: "/assets/images/natal-2026.webp",
} as const;

export const DEFAULT_PRESS_RELEASE =
  "Dinas Perhubungan Kota Surabaya memberlakukan rekayasa lalu lintas satu arah di Jalan Embong Gayam dan Jalan Embong Sawo mulai Senin pukul 06.00 WIB untuk mengurai kepadatan jam berangkat kerja. Warga diimbau mengikuti rambu sementara dan arahan petugas di simpang Embong Malang.";

export const DRAFT_SAMPLES = [
  {
    id: "sample-lalin",
    label: "Sampel Lalin",
    format: "4:5" as const,
    eyebrow: "Info Lalu Lintas",
    headline: "Rekayasa Lalin Embong Gayam & Embong Sawo",
    subheadline: "Mulai Senin pukul 06.00 WIB untuk mengurai kepadatan pagi.",
    footer: "Dishub Kota Surabaya · #BanggaSurabaya",
    caption:
      "Rek, mulai Senin pukul 06.00 WIB ada rekayasa lalu lintas satu arah di Jl. Embong Gayam dan Embong Sawo. Cek rutenya biar perjalananmu tetap lancar. #BanggaSurabaya #Surabaya #TransportasiPublik",
    image: "/assets/images/rekayasa-lalin.webp",
    textBottomOffsetPx: 14,
  },
  {
    id: "sample-112",
    label: "Sampel Reels 112",
    format: "9:16" as const,
    eyebrow: "Darurat 24 Jam",
    headline: "Call Center 112 Siaga Bencana & Medis",
    subheadline:
      "Gratis bebas pulsa dari seluruh operator seluler di Kota Surabaya untuk laporan pohon tumbang, kebakaran, kecelakaan, dan darurat medis warga setiap hari.",
    footer: "Simpan nomor 112 sekarang · Command Center Surabaya",
    caption:
      "Darurat di jalan, pohon tumbang, atau butuh ambulans? Hubungi Call Center 112 Kota Surabaya, aktif 24 jam dan bebas pulsa. Simpan postingan ini biar gampang dicari ya Rek! #BanggaSurabaya #Surabaya",
    image: "/assets/images/kota-lama.webp",
    textBottomOffsetPx: 24,
  },
  {
    id: "sample-mangrove",
    label: "Sampel Mangrove",
    format: "4:5" as const,
    eyebrow: "Wisata Kota",
    headline: "Akhir Pekan Santai di Kebun Raya Mangrove",
    subheadline: "Nikmati jalur kayu rindang dan perahu wisata di pesisir timur Surabaya.",
    footer: "@surabaya · #BanggaSurabaya #KeSurabayaAja",
    caption:
      "Bosen jalan-jalan di tengah kota Rek? Mlipir dikit ke Kebun Raya Mangrove Surabaya yuk. Cocok buat jalan pagi bareng keluarga! #BanggaSurabaya #Surabaya #KeSurabayaAja",
    image: "/assets/images/mangrove.webp",
    textBottomOffsetPx: 0,
  },
];
