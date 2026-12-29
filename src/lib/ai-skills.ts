import "server-only";

export type StudioSkillId =
  | "humanizer"
  | "brainstorming"
  | "uji-netralitas"
  | "bedah-draf"
  | "brief-carousel"
  | "performa-feed"
  | "caveman-ultra"
  | "ponytail-yagni";

export interface StudioSkillMeta {
  id: StudioSkillId;
  tag: string;
  label: string;
  hint: string;
  linkedAppModule?: "radar" | "brief" | "uji" | "review" | "performa" | "panduan";
}

export const STUDIO_SKILLS: StudioSkillMeta[] = [
  {
    id: "humanizer",
    tag: "@humanizer",
    label: "Humanizer Caption",
    hint: "Haluskan teks AI jadi bahasa @surabaya yang natural & bebas klise",
    linkedAppModule: "brief",
  },
  {
    id: "brainstorming",
    tag: "@brainstorming",
    label: "Brainstorming Konten",
    hint: "3–5 angle konten IG anti-generik + trigger psikologis + hook",
    linkedAppModule: "radar",
  },
  {
    id: "uji-netralitas",
    tag: "@uji-netralitas",
    label: "Uji Netralitas ASN",
    hint: "Audit diksi politik, kata terlarang, dan kepatuhan redaksi Pemkot",
    linkedAppModule: "radar",
  },
  {
    id: "bedah-draf",
    tag: "@bedah-draf",
    label: "Bedah Draf GSM",
    hint: "Audit visual/slide terhadap warna, safe-zone 4:5/9:16, & hierarki GSM v1.0",
    linkedAppModule: "uji",
  },
  {
    id: "brief-carousel",
    tag: "@brief-carousel",
    label: "Susun Brief Slide",
    hint: "Rancang brief & alur slide siap kirim ke modul Brief & Slide",
    linkedAppModule: "brief",
  },
  {
    id: "performa-feed",
    tag: "@performa-feed",
    label: "Bedah Performa Feed",
    hint: "Cari pola pemenang, jam terbaik, & format unggulan @surabaya",
    linkedAppModule: "performa",
  },
  {
    id: "caveman-ultra",
    tag: "@caveman-ultra",
    label: "Caveman Ultra (Super Ringkas)",
    hint: "Kompres jawaban ~65% lebih pendek: inti dulu, nol basa-basi, fakta utuh",
  },
  {
    id: "ponytail-yagni",
    tag: "@ponytail-yagni",
    label: "Ponytail Ultra YAGNI",
    hint: "Tangga efisiensi senior: buang hal tak perlu, reuse aset ada, versi paling simpel",
  },
];

const SKILL_SET = new Set<string>(STUDIO_SKILLS.map((s) => s.id));

// Repo-bundled progressive skill manuals (zero external host filesystem dependency)
const EMBEDDED_SKILL_GUIDES: Record<StudioSkillId, { mandate: string; checklist: string }> = {
  humanizer: {
    mandate:
      "Audit dan tulis ulang teks agar terdengar seperti manusia/admin @surabaya asli: hapus klise AI/birokrasi kaku (menyelami, krusial, transformasi, lanskap, sinergi tanpa isi, merangkul, optimalisasi), variasi panjang kalimat (4–7 kata selang-seling 14–22 kata), pertahankan semua fakta/angka/jadwal/tautan.",
    checklist: [
      "1. Hapus pembuka klise ('Di era digital saat ini...', 'Mari kita simak...', 'Tidak hanya..., tetapi juga...').",
      "2. Ganti frasa pasif birokratis ('dilaksanakan oleh', 'diharapkan dapat') ke kalimat aktif warga ('bisa langsung', 'yuk cek').",
      "3. Pakai sapaan hangat khas Surabaya (Rek / Warga Surabaya / dulur) secukupnya — jangan berlebihan.",
      "4. Batasi emoji maksimal 2–3 yang relevan dan maks 5 hashtag (#BanggaSurabaya wajib ada).",
      "5. Tutup dengan CTA spesifik (lokasi, tanggal, tautan layanan, atau ajakan komentar bermakna).",
    ].join("\n"),
  },
  brainstorming: {
    mandate:
      "Jangan kasih ide klise. Berikan 3–5 angle konten yang kontras satu sama lain, sertakan mekanisme psikologis (curiosity gap, social proof, loss aversion, contrast before/after, identity pride), contoh hook 3 detik / slide 1, dan 1 rekomendasi utama paling realistis untuk tim IKP Surabaya.",
    checklist: [
      "1. Setiap angle wajib beda format/sudut (misal: POV warga, data komparasi, mitos vs fakta, behind the scenes).",
      "2. Hook slide 1 / 3 detik pertama maksimal 8–10 kata yang langsung menyentuh masalah/manfaat warga.",
      "3. Sertakan alasan kenapa layak di-save atau di-share (Save/Share utility).",
      "4. Pastikan ide lolos netralitas ASN dan tidak butuh produksi yang mustahil untuk tim magang.",
      "5. Tutup dengan pilihan terbaik + langkah produksi 1-2-3 yang konkret.",
    ].join("\n"),
  },
  "uji-netralitas": {
    mandate:
      "Periksa netralitas ASN & etika komunikasi publik Pemkot Surabaya: pastikan bebas kampanye/afiliasi politik praktis, bebas klaim berlebih tanpa data resmi, bebas kata terlarang studio, dan tetap inklusif & ramah warga.",
    checklist: [
      "1. Audit kata terlarang & diksi politis (coblos, paslon, pilkada, partai, dukung calon, hoaks, judi online, pinjol ilegal).",
      "2. Tandai kalimat yang memuji personal berlebihan alih-alih menyoroti manfaat layanan publik untuk warga.",
      "3. Cek keakuratan angka, tanggal, lokasi, dan atribusi OPD resmi.",
      "4. Berikan status tegas: AMAN / PERLU REVISI / RISIKO TINGGI beserta kalimat pengganti yang netral.",
    ].join("\n"),
  },
  "bedah-draf": {
    mandate:
      "Evaluasi draf poster/carousel/reels berdasarkan GSM v1.0 #BanggaSurabaya: safe-zone 4:5 (Y:135–1215) & 9:16 (Y:300–1400), kontras tipografi, kepadatan teks slide 1, palet warna baku, dan penempatan logo/tagar.",
    checklist: [
      "1. Safe-zone: 4:5 (1080×1350, area aman Y:135–1215, margin kiri/kanan 80px, maks ~25 kata/slide) | 9:16 (1080×1920, area aman Y:300–1400, margin kanan tombol 120px, maks ~22 kata/slide).",
      "2. Warna baku: Red #BE2930, Black 80% #333333, White #FFFFFF, Bluss Orange #EF844F, Fusion Yellow #F6BA42, Mint/Tosca #B6E9D2, Lite Green #6DA06F (WAJIB teks gelap di atas Lite Green!).",
      "3. Hierarki visual: 1 fokus utama per slide, judul terbaca dalam 2 detik, hindari teks kecil menempel tepi.",
      "4. Jika ada gambar/video referensi yang dilampirkan, deskripsikan elemen visual nyatanya (komposisi, ritme gerak, warna, tipografi) lalu terjemahkan ke aturan GSM #BanggaSurabaya.",
    ].join("\n"),
  },
  "brief-carousel": {
    mandate:
      "Susun brief terstruktur per slide (Slide 1 Hook <=8 kata, Slide 2–4 Inti/Data/Alur, Slide akhir CTA layanan Pemkot), lengkap dengan arahan visual, palet kategori A–G, & caption siap kirim ke modul Brief & Slide.",
    checklist: [
      "1. Tentukan Kategori A–G + Format (4:5 Carousel atau 9:16 Reels) + Palet GSM.",
      "2. Slide 1: Hook kuat <=8 kata + sub-hook 1 baris + arahan foto/framing.",
      "3. Slide 2–N: 1 ide per slide, maks 25 kata (4:5) atau 22 kata (9:16), ada progres cerita.",
      "4. Slide Penutup: CTA jelas (simpan/bagikan/lokasi/kanal resmi Pemkot Surabaya) + logo #BanggaSurabaya.",
      "5. Caption siap pakai: pembuka nyambung dengan Slide 1 + detail praktis + maks 5 hashtag.",
    ].join("\n"),
  },
  "performa-feed": {
    mandate:
      "Bandingkan performa nyata @surabaya (likes, komentar, format Reels vs Carousel vs Foto, tren bulanan/hari tayang) menggunakan tool data feed lalu simpulkan pola yang wajib diulang dan format yang perlu dikurangi.",
    checklist: [
      "1. Selalu panggil get_feed_analytics atau search_posts agar angka berdasar SQLite nyata (jangan mengarang).",
      "2. Bandingkan rata-rata interaksi antar format (reel vs carousel vs photo) dan sebutkan 3 postingan teratas.",
      "3. Identifikasi kesamaan topik, struktur judul, atau durasi dari pemenang.",
      "4. Tutup dengan 2–3 rekomendasi eksperimen terukur untuk jadwal minggu depan.",
    ].join("\n"),
  },
  "caveman-ultra": {
    mandate:
      "Kompresi prose maksimum ala Caveman Ultra: jawab langsung inti di kalimat pertama, potong semua basa-basi pembuka/penutup, kata sambung bertele-tele, dan pengulangan pertanyaan. Target 60–70% lebih ringkas, namun seluruh angka, tanggal, shortcode IG, URL, negasi (jangan/bukan/tidak/hanya), dan perintah wajib utuh 100%.",
    checklist: [
      "1. Answer-first: [Status/Hasil]. [Inti/Angka/Akar Masalah]. [Langkah/Opsi].",
      "2. Maksimal 3–5 bullet padat (<= 14 kata per bullet) atau 1 tabel ringkas — dilarang paragraf panjang.",
      "3. Pertahankan utuh: angka metrik, kode postingan, URL markdown, negasi, dan peringatan risiko.",
      "4. Guardrail klien: jika diminta membuat caption IG / copy publik, tulis captionnya dalam bahasa manusia natural, hanya pengantar/penjelasannya yang super ringkas.",
    ].join("\n"),
  },
  "ponytail-yagni": {
    mandate:
      "Prinsip lazy senior developer (Ponytail Ultra YAGNI): jangan menambah slide, fitur, konsep, atau kode jika versi lebih sederhana sudah menyelesaikan tujuan. Selalu jalankan tangga YAGNI sebelum mengusulkan rencana atau draf.",
    checklist: [
      "1. Rung 1 (Perlu ada?): Tantang dan pangkas bagian/slide/fitur yang tidak berdampak langsung ke tujuan.",
      "2. Rung 2 (Reuse): Pakai dulu arsip @surabaya, template GSM, atau fitur studio yang sudah tersedia sebelum bikin baru.",
      "3. Rung 3 (Minimal viable): Pilih format paling ringan yang efektif (misal 1 foto/3 slide padat alih-alih 8 slide bertele-tele, atau diff kode terpendek).",
      "4. Akhiri dengan ringkasan maksimal 3 baris: apa yang dipilih, apa yang dipangkas, dan kapan baru perlu ditambah.",
    ].join("\n"),
  },
};

export function extractMentionedSkills(text: string, explicitSkillIds?: string[]): StudioSkillId[] {
  const found = new Set<StudioSkillId>();
  for (const id of explicitSkillIds ?? []) {
    if (SKILL_SET.has(id)) found.add(id as StudioSkillId);
  }
  const matches = text.match(/(?<![a-z0-9._-])@([a-z0-9-]+)/gi) ?? [];
  for (const m of matches) {
    const slug = m.slice(1).toLowerCase();
    if (SKILL_SET.has(slug)) found.add(slug as StudioSkillId);
  }
  return Array.from(found);
}

export function getSkillGuide(skillId: string): { meta: StudioSkillMeta; mandate: string; checklist: string } | null {
  if (!SKILL_SET.has(skillId)) return null;
  const id = skillId as StudioSkillId;
  const meta = STUDIO_SKILLS.find((s) => s.id === id);
  if (!meta) return null;
  return { meta, ...EMBEDDED_SKILL_GUIDES[id] };
}

export function buildSkillSystemDirectives(skillIds: StudioSkillId[]): string {
  if (skillIds.length === 0) return "";
  const blocks: string[] = [];

  for (const id of skillIds.slice(0, 3)) {
    const guide = getSkillGuide(id);
    if (!guide) continue;
    blocks.push(
      `[SKILL AKTIF: ${guide.meta.tag} — ${guide.meta.label}]\n` +
        `Mandat utama: ${guide.mandate}\n` +
        `Checklist eksekusi:\n${guide.checklist}`,
    );
  }

  return (
    "USER MEMANGGIL SKILL KHUSUS BERIKUT — WAJIB IKUTI POLA KERJANYA:\n" +
    blocks.join("\n\n")
  );
}
