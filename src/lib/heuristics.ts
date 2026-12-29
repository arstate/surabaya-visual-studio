import type {
  ArchivePost,
  BriefGenerationResult,
  CarouselSlide,
  ContentCategory,
  DraftAuditResult,
  IdeaTestResult,
  SlideFormat,
} from "@/types/studio";

function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function trimWord(text: string, maxLen: number): string {
  const clean = text.trim();
  if (clean.length <= maxLen) return clean;
  const cut = clean.slice(0, maxLen);
  const lastSpace = cut.lastIndexOf(" ");
  return (lastSpace > maxLen * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd();
}

export function buildLocalBrief(
  rawText: string,
  format: SlideFormat,
  contentType: ContentCategory,
  forbiddenWords: string[],
): BriefGenerationResult {
  const lower = rawText.toLowerCase();
  const hitForbidden = forbiddenWords.filter((w) => w && lower.includes(w.toLowerCase()));
  const hasPolitical = /\b(coblos|paslon|pilkada|partai politik|kampanye\s+(?:politik|pilkada|pemilu|calon|paslon|partai)|caleg|dukung calon)\b/i.test(rawText);
  const hasPrivacyRisk = /\b(\d{16}|nik\s*:?\s*\d{6,}|08\d{9,11}|password|rahasia)\b/i.test(rawText);
  const hasSourceOpd = /\b(dishub|dinas perhubungan|diskominfo|bpbd|dinkes|dinas kesehatan|pemkot|dispendukcapil|disbudporapar|bmkg|satpol|dlh|112|gobis)\b/i.test(
    rawText,
  );
  const isTooFormal = /\b(dengan hormat|sehubungan dengan|menindaklanjuti|diharapkan kepada seluruh)\b/i.test(rawText);

  const checks: BriefGenerationResult["checks"] = [
    {
      key: "fakta",
      label: "Fakta & Sumber OPD",
      status: hasSourceOpd ? "lolos" : "revisi",
      note: hasSourceOpd
        ? "Rujukan dinas atau kanal resmi sudah tercantum."
        : "Cantumkan nama OPD sumber atau layanan resmi (misal Dishub / 112).",
    },
    {
      key: "netralitas",
      label: "Netralitas ASN",
      status: hasPolitical ? "tahan" : "lolos",
      note: hasPolitical
        ? "Terdeteksi istilah politik partisan. Eskalasi ke atasan Bidang IKP."
        : "Bebas muatan politik partisan dan promosi pribadi.",
    },
    {
      key: "nada",
      label: "Nada & Empati Warga",
      status: isTooFormal || rawText.trim().length < 30 ? "revisi" : "lolos",
      note: isTooFormal
        ? "Ubah pembuka birokratis menjadi sapaan hangat khas Surabaya."
        : "Hook pendek dan mudah dipindai pengguna HP.",
    },
    {
      key: "privasi",
      label: "Privasi Data",
      status: hasPrivacyRisk || hitForbidden.length > 0 ? "tahan" : "lolos",
      note:
        hasPrivacyRisk || hitForbidden.length > 0
          ? `Periksa kata/pola sensitif: ${[...hitForbidden, ...(hasPrivacyRisk ? ["pola NIK/nomor pribadi"] : [])].join(", ")}`
          : "Tidak ditemukan data pribadi sensitif atau kata terlarang.",
    },
    {
      key: "kanal",
      label: "Kesesuaian Kanal @surabaya",
      status: rawText.length > 20 ? "lolos" : "revisi",
      note: "Fokus layanan warga Kota Surabaya sesuai pedoman resmi.",
    },
  ];

  const hasHold = checks.some((c) => c.status === "tahan");
  const reviseCount = checks.filter((c) => c.status === "revisi").length;
  const overallStatus = hasHold
    ? "TAHAN — ESKALASI ATASAN"
    : reviseCount > 0
      ? "PERLU REVISI RINGAN"
      : "LOLOS";
  const score = Math.max(25, 96 - (hasHold ? 42 : 0) - reviseCount * 11);

  const sentences = rawText
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const rawLead = (sentences[0] || "Info Layanan Warga Surabaya")
    .replace(/^(?:pemerintah kota surabaya|pemkot surabaya|dinas\s+[a-z]+(?:\s+[a-z]+)?(?:\s+kota surabaya)?|bpbd(?:\s+kota surabaya)?)\s+(?:memberlakukan|mengimbau|membuka|menggelar|menutup|mengatur|menyediakan)\s+(?:warga\s+)?/i, "")
    .replace(/[.,;:]$/, "")
    .trim();
  const firstTopic = rawLead ? rawLead[0].toUpperCase() + rawLead.slice(1) : "Info Layanan Warga Surabaya";

  const slidesRaw: CarouselSlide[] = [
    {
      index: 1,
      eyebrow: contentType === "A" ? "Info Lalu Lintas" : "Info Warga Surabaya",
      headline: trimWord(firstTopic, 48),
      subheadline: "Simak ringkasan jadwal dan panduan resminya.",
      body: trimWord(sentences[0] || "Informasi resmi Pemerintah Kota Surabaya untuk warga.", 150),
      footer: "@surabaya · #BanggaSurabaya",
      tone: "red",
      wordCount: 0,
    },
    {
      index: 2,
      eyebrow: "Poin Utama",
      headline: "Apa yang Perlu Diketahui?",
      subheadline: "Pastikan waktu, lokasi, dan ketentuan layanan.",
      body: trimWord(sentences[1] || "Cek rambu sementara serta arahan petugas di lokasi terkait.", 120),
      footer: "Geser untuk detail →",
      tone: "cream",
      wordCount: 0,
    },
    {
      index: 3,
      eyebrow: "Panduan Praktis",
      headline: "Langkah Mudah bagi Warga",
      subheadline: "Siapkan rencana perjalanan atau dokumen sejak awal.",
      body: trimWord(sentences[2] || "Pantau pembaruan layanan real-time lewat kanal resmi Pemkot.", 120),
      footer: "@surabaya",
      tone: "mint",
      wordCount: 0,
    },
    {
      index: 4,
      eyebrow: "Catatan Penting",
      headline: "Aturan Zona Aman & Jam Padat",
      subheadline: "Utamakan keselamatan dan ketertiban bersama.",
      body: "Berangkat lebih awal dan gunakan transportasi publik Surabaya bila memungkinkan.",
      footer: "@surabaya",
      tone: "yellow",
      wordCount: 0,
    },
    {
      index: 5,
      eyebrow: "Kontak Resmi",
      headline: "Simpan & Bagikan Info Ini",
      subheadline: "Darurat di jalan hubungi Call Center 112 (bebas pulsa).",
      body: "Ikuti pembaruan resmi berikutnya hanya di Instagram @surabaya.",
      footer: "#BanggaSurabaya",
      tone: "cream",
      wordCount: 0,
    },
  ];
  const slides: CarouselSlide[] = slidesRaw.map((s) => ({
    ...s,
    wordCount: countWords(`${s.headline} ${s.subheadline}`),
  }));

  const hashtags = ["#BanggaSurabaya", "#Surabaya", "#TransportasiPublik"];
  const caption = `Rek, cek info terbaru biar aktivitasmu di Surabaya tetap lancar!\n\n${sentences.slice(0, 2).join(" ")}\n\nSimpan postingan ini dan bagikan ke teman sejalurmu ya. ${hashtags.join(" ")}`;
  const waBrief = [
    `*BRIEF KONTEN @surabaya*`,
    `Format: ${format === "4:5" ? "Carousel 4:5 (5 Slide)" : "Reels 9:16 (1080×1920)"}`,
    `Status Kepatuhan: ${overallStatus} (${score}/100)`,
    `Warna Primer: #BE2930 · Font Slide: Helvetica Neue + Georgia`,
    ``,
    ...slides.map((s) => `Slide ${String(s.index).padStart(2, "0")}: ${s.headline} — ${s.subheadline}`),
    ``,
    `Safe-Zone: ${format === "4:5" ? "Y:135–1215 (1080×1080)" : "Y:300–1400 (margin kanan 120px)"}`,
  ].join("\n");

  return {
    source: "offline",
    model: "Aturan lokal",
    overallStatus,
    score,
    checks,
    slides,
    caption,
    hashtags,
    waBrief,
    contentType,
    format,
  };
}

export function buildLocalDraftAudit(params: {
  format: SlideFormat;
  headline: string;
  subheadline: string;
  caption: string;
  textBottomOffsetPx: number;
  forbiddenWords: string[];
}): DraftAuditResult {
  const maxWords = params.format === "4:5" ? 25 : 22;
  const wordCount = countWords(`${params.headline} ${params.subheadline}`);
  const safeLimit = params.format === "4:5" ? "Y:1215" : "Y:1400";
  const safeRange = params.format === "4:5" ? "Y:135–1215" : "Y:300–1400";
  const safeBroken = params.textBottomOffsetPx > 8;
  const dense = wordCount > maxWords;
  const lowerCap = params.caption.toLowerCase();
  const hasBadWord = params.forbiddenWords.some((w) => w && lowerCap.includes(w.toLowerCase()));
  const hasTag = lowerCap.includes("#banggasurabaya");

  const score = Math.max(
    35,
    100 -
      (safeBroken ? 16 : 0) -
      (dense ? 8 : 0) -
      (!hasTag ? 4 : 0) -
      (hasBadWord ? 28 : 0),
  );
  const statusLabel = score >= 85 ? "Layak Tayang" : score >= 65 ? "Perlu Revisi" : "Tahan";

  const findings: DraftAuditResult["findings"] = [
    {
      number: "01",
      title: safeBroken ? `Geser teks bawah ke atas ${safeLimit}` : `Posisi safe-zone ${safeRange} aman`,
      detail: safeBroken
        ? `Teks terdeteksi terlalu rendah (${params.textBottomOffsetPx}px di luar batas aman ${safeLimit}). Pastikan berada di zona ${safeRange}.`
        : `Semua teks utama berada di dalam area aman ${params.format} sehingga tidak tertutup UI Instagram.`,
      severity: safeBroken ? "warn" : "pass",
    },
    {
      number: "02",
      title: dense ? `Ringkas kepadatan kata (${wordCount}/${maxWords})` : `Kepadatan kata ideal (${wordCount}/${maxWords})`,
      detail: dense
        ? `Pangkas subjudul agar maksimal ${maxWords} kata supaya cepat terbaca dalam 3 detik pertama.`
        : "Jumlah kata nyaman dipindai di layar ponsel.",
      severity: dense ? "warn" : "pass",
    },
    {
      number: "03",
      title: hasBadWord
        ? "Bersihkan kata sensitif di caption"
        : hasTag
          ? "Tagar wajib #BanggaSurabaya sudah aktif"
          : "Tambahkan tagar #BanggaSurabaya",
      detail: hasBadWord
        ? "Caption memuat kata terlarang. Revisi sebelum tayang."
        : "Pastikan rujukan OPD atau nomor layanan resmi (misal 112) dicantumkan jelas di bagian akhir.",
      severity: hasBadWord ? "hold" : hasTag ? "pass" : "warn",
    },
  ];

  const waRevision = [
    `Halo tim, draf ${params.format === "4:5" ? "Feed 4:5" : "Reels 9:16"} mendapat skor ${score}/100 (${statusLabel}).`,
    safeBroken ? `• Geser teks bawah ke atas batas ${safeLimit} (zona aman ${safeRange}).` : `• Safe-zone sudah aman.`,
    dense ? `• Ringkas teks slide menjadi maksimal ${maxWords} kata (saat ini ${wordCount} kata).` : `• Jumlah kata sudah pas.`,
    !hasTag ? `• Tambahkan #BanggaSurabaya pada caption.` : `• Pastikan sumber OPD/kontak resmi terbaca jelas.`,
    `Terima kasih.`,
  ].join("\n");

  return {
    source: "offline",
    model: "Audit aturan lokal",
    score,
    statusLabel,
    safeZoneStatus: safeBroken ? "Perlu Geser" : "Aman",
    colorMatchPct: hasBadWord ? 72 : 88,
    contrastRatio: "6.2:1",
    wordCount,
    maxWords,
    findings,
    waRevision,
    format: params.format,
  };
}

export function buildLocalIdeaTest(idea: string, archive: ArchivePost[]): IdeaTestResult {
  const stopWords = new Set([
    "yang", "bikin", "untuk", "dengan", "dari", "tentang", "detik", "menit",
    "reels", "reel", "carousel", "video", "post", "konten", "baru", "surabaya",
  ]);
  const tokens = idea
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 4 && !stopWords.has(t));

  const scored = archive
    .map((post) => {
      const hay = `${post.title} ${post.caption}`.toLowerCase();
      let hits = 0;
      for (const tok of tokens) {
        if (hay.includes(tok)) hits += 1;
      }
      return { post, hits, eng: post.likes + post.comments * 3 + (post.plays ?? 0) / 100 };
    })
    .sort((a, b) => b.hits - a.hits || b.eng - a.eng);

  const seenTitles = new Set<string>();
  const similarPosts: ArchivePost[] = [];
  for (const item of scored) {
    const key = item.post.title.trim().toLowerCase();
    if (seenTitles.has(key)) continue;
    seenTitles.add(key);
    similarPosts.push(item.post);
    if (similarPosts.length === 3) break;
  }
  const hookTopic = (tokens.length > 0 ? tokens.slice(0, 2).join(" ") : "info kota ini").replace(
    /\b(suroboyo|surabaya)\b/gi,
    (m) => m[0].toUpperCase() + m.slice(1).toLowerCase()
  );
  const isPolitical = /\b(coblos|paslon|pilkada|kampanye|partai|politik)\b/i.test(idea);
  const maxHits = scored[0]?.hits ?? 0;
  const rawScore = isPolitical ? 28 : Math.min(94, 62 + maxHits * 9 + (/\b(reels|carousel|bus|kota lama|mangrove|112|lalin|cuaca)\b/i.test(idea) ? 10 : 0));
  const verdict = isPolitical ? "KURANG MASUK" : rawScore >= 78 ? "LAYAK GAS" : "PERLU DIPERTAJAM";

  return {
    source: "offline",
    model: `Pembanding ${archive.length} Post`,
    score: rawScore,
    verdict,
    reason: isPolitical
      ? "Topik berpotensi melanggar netralitas ASN untuk akun resmi @surabaya."
      : `Topik punya kemiripan kuat dengan arsip @surabaya (rata-rata interaksi baik pada topik layanan warga, transportasi, dan ruang publik).`,
    isPolitical,
    recommendedFormat: /\b(reels|video|detik|rute|wisata)\b/i.test(idea)
      ? "Reels 9:16 (24–30 detik)"
      : "Carousel 4:5 (5 slide)",
    hooks: [
      {
        title: "Opsi Hook A (3 Detik)",
        copy: `"Mau keliling Surabaya tanpa ribet? Cek fakta terbaru seputar ${hookTopic}, Rek!"`,
        tone: "mint",
      },
      {
        title: "Opsi Hook B (3 Detik)",
        copy: `"Warga Surabaya wajib simpan info ini sebelum berangkat akhir pekan nanti!"`,
        tone: "yellow",
      },
    ],
    similarPosts,
  };
}
