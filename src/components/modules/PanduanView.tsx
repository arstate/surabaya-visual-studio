"use client";

import { useState } from "react";
import { AlertCircle, Check, Copy } from "lucide-react";
import {
  CONTENT_TYPES,
  GSM_AUDIT_ITEMS,
  GSM_COLORS,
  HASHTAG_RULES,
} from "@/config/gsm";

const LOGO_VARIANTS = [
  {
    title: "Horizontal · Merah Outline-B",
    src: "/assets/logos/01_horizontal_solid_red_BE2930.svg",
    dark: false,
    note: "40mm × 12mm (ikon 10.3mm + teks 29mm)",
  },
  {
    title: "Horizontal · Merah Solid-B",
    src: "/assets/logos/04_horizontal_clean_red_BE2930.svg",
    dark: false,
    note: "Pilihan utama untuk header/footer putih",
  },
  {
    title: "Horizontal · Putih (Latar Gelap)",
    src: "/assets/logos/06_horizontal_clean_white_transparent.svg",
    dark: true,
    note: "Gunakan di atas latar foto gelap / hitam",
  },
  {
    title: "Monogram B · Hitam Outline",
    src: "/assets/logos/08_monogram_B_black80_333333.svg",
    dark: false,
    note: "Ikon B tunggal · cocok untuk stempel & ukuran kecil",
  },
  {
    title: "Monogram B · Merah Solid",
    src: "/assets/logos/07_monogram_B_red_BE2930.svg",
    dark: false,
    note: "Ikon B tunggal · cocok untuk avatar & sudut grafis",
  },
  {
    title: "Vertikal · Putih (Latar Gelap)",
    src: "/assets/logos/11_vertical_white_transparent.svg",
    dark: true,
    note: "Susunan vertikal · kontras tinggi di atas bidang gelap",
  },
];

export function PanduanView() {
  const [copiedHex, setCopiedHex] = useState<string | null>(null);

  const copyHex = async (hex: string) => {
    try {
      await navigator.clipboard.writeText(hex);
    } catch {
      // Ignore clipboard failures
    }
    setCopiedHex(hex);
    setTimeout(() => setCopiedHex(null), 1400);
  };

  const [activeTab, setActiveTab] = useState<"semua" | "aset" | "warna" | "audit">("semua");

  const showSection = (sec: "aset" | "warna" | "audit") =>
    activeTab === "semua" || activeTab === sec;

  return (
    <div className="space-y-5">
      {/* Quick section jump bar */}
      <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-[#EAE6E0] bg-[#F7F5F2] p-1.5">
        {(
          [
            { id: "semua", label: "Semua Bagian" },
            { id: "aset", label: "Logo SVG (6)" },
            { id: "warna", label: "Palet Warna (7)" },
            { id: "audit", label: "Tipografi & Audit" },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              activeTab === tab.id
                ? "bg-[#141414] text-white"
                : "text-[#5C5752] hover:bg-white hover:text-[#141414]"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* 6 Official Logo Variations */}
      {showSection("aset") ? (
      <section className="card-warm p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[#141414]">
              6 Variasi Logo Resmi #BanggaSurabaya (Vektor SVG)
            </h2>
            <p className="mt-0.5 text-xs text-[#5C5752]">
              Aset vektor dari pedoman resmi #BanggaSurabaya, siap dipakai di berbagai ukuran layar maupun cetak.
            </p>
          </div>
          <span className="rounded-full bg-[#FCECEC] px-2.5 py-1 text-[11px] font-semibold text-[#8E1E24]">
            Horizontal 40×12mm · Vertikal 10.3×12mm
          </span>
        </div>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {LOGO_VARIANTS.map((logo) => (
              <div
                key={logo.title}
                className="overflow-hidden rounded-2xl border border-[#EAE6E0] bg-white"
              >
                <div
                  className={`flex h-28 items-center justify-center p-5 ${
                    logo.dark ? "bg-[#141414]" : "bg-[#F7F5F2]"
                  }`}
                >
                  <img
                    src={logo.src}
                    alt={logo.title}
                    className="max-h-full max-w-full object-contain"
                  />
                </div>
                <div className="flex items-start justify-between gap-2 p-3">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#141414]">{logo.title}</p>
                    <p className="mt-0.5 text-[11px] text-[#5C5752]">{logo.note}</p>
                  </div>
                  <a
                    href={logo.src}
                    download
                    className="shrink-0 rounded-full border border-[#EAE6E0] bg-[#F7F5F2] px-2.5 py-1 text-[10px] font-semibold text-[#141414] hover:bg-[#EAE6E0]"
                  >
                    SVG
                  </a>
                </div>
              </div>
            ))}
          </div>
      </section>
      ) : null}

      {/* 7 Exact GSM v1.0 Swatches */}
      {showSection("warna") ? (
      <section className="card-warm p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[#141414]">Palet Warna Resmi #BanggaSurabaya</h2>
            <p className="mt-0.5 text-xs text-[#5C5752]">
              Klik kartu warna untuk menyalin kode Hex. Seluruh nilai RGB dan CMYK mengikuti poster resmi.
            </p>
          </div>
          <span className="rounded-full bg-[#FEF6E4] px-2.5 py-1 text-[11px] font-semibold text-[#8B420F]">
            7 Swatch Lengkap (3 Primer · 4 Sekunder)
          </span>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {GSM_COLORS.map((c) => {
            const isCopied = copiedHex === c.hex;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => void copyHex(c.hex)}
                className="group overflow-hidden rounded-2xl border border-[#EAE6E0] bg-white text-left transition-colors hover:border-[#BE2930]/60 cursor-pointer"
              >
                <div
                  className={`flex h-20 items-end justify-between p-3 ${
                    c.hex === "#FFFFFF" ? "border-b border-[#EAE6E0]" : ""
                  }`}
                  style={{ backgroundColor: c.hex, color: c.textColor }}
                >
                  <span className="rounded-full bg-black/10 px-2 py-0.5 text-[10px] font-semibold backdrop-blur-xs">
                    {c.group}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-white/90 px-2 py-0.5 font-mono text-[10px] font-bold text-[#141414]">
                    {isCopied ? <Check className="h-3 w-3 text-[#6DA06F]" /> : <Copy className="h-3 w-3" />}
                    {isCopied ? "Tersalin" : c.hex}
                  </span>
                </div>
                <div className="space-y-1 p-3">
                  <p className="text-xs font-bold text-[#141414]">{c.name}</p>
                  <p className="font-mono text-[10px] text-[#5C5752]">
                    {c.rgb === "-" ? "Nilai warna cetak tidak tercantum" : `RGB: ${c.rgb} · CMYK: ${c.cmyk}`}
                  </p>
                  <p className="text-[11px] leading-snug text-[#5C5752]">{c.contrastNote}</p>
                  <p className="text-[10px] font-medium text-[#8B420F]">{c.auditNote}</p>
                </div>
              </button>
            );
          })}
        </div>
      </section>
      ) : null}

      {/* Typography & 6 Print Audit Notes */}
      {showSection("audit") ? (
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
        <section className="card-warm p-5">
          <h2 className="text-base font-bold text-[#141414]">Aturan Tipografi Slide</h2>
          <div className="mt-4 space-y-3">
            <div className="rounded-2xl border border-[#EAE6E0] bg-[#F7F5F2] p-4">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-[#8E1E24]">
                Headline Tegak
              </span>
              <p className="slide-headline-font mt-1 text-2xl text-[#141414]">
                Helvetica Family
              </p>
              <p className="mt-1 text-xs text-[#5C5752]">
                Light, Oblique, Regular, Bold · digunakan untuk judul utama, angka, dan label kategori slide.
              </p>
            </div>
            <div className="rounded-2xl border border-[#EAE6E0] bg-[#F7F5F2] p-4">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-[#8B420F]">
                Sub-Headline Miring
              </span>
              <p className="slide-sub-font mt-1 text-2xl text-[#141414]">
                Georgia Family
              </p>
              <p className="mt-1 text-xs text-[#5C5752]">
                Regular, Oblique, Bold, Bold Oblique · digunakan untuk subjudul hangat dan aksen cerita kota.
              </p>
            </div>
            <div className="rounded-2xl border border-[#EAE6E0] bg-white p-3.5 text-xs text-[#5C5752]">
              <p className="font-semibold text-[#141414]">Tagar Baku (@surabaya)</p>
              <p className="mt-1">{HASHTAG_RULES.master.join(" ")} · {HASHTAG_RULES.campaign.join(" ")}</p>
              <p className="mt-1 text-[11px]">{HASHTAG_RULES.note}</p>
            </div>
          </div>
        </section>

        <section className="card-warm p-5">
          <details open className="group">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-2 select-none">
              <div className="flex items-center gap-2 min-w-0">
                <AlertCircle className="h-4 w-4 shrink-0 text-[#8B420F]" />
                <h2 className="text-base font-bold text-[#141414]">
                  Catatan Koreksi Poster Cetak ({GSM_AUDIT_ITEMS.length})
                </h2>
              </div>
              <span className="shrink-0 rounded-full border border-[#EAE6E0] bg-[#F7F5F2] px-2.5 py-1 text-[11px] font-semibold text-[#5C5752] group-open:bg-[#141414] group-open:text-white">
                <span className="group-open:hidden">Lihat</span>
                <span className="hidden group-open:inline">Tutup</span>
              </span>
            </summary>
            <div className="mt-4 overflow-x-auto rounded-xl border border-[#EAE6E0]">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#EAE6E0] bg-[#F7F5F2] text-[11px] font-semibold text-[#5C5752]">
                  <tr>
                    <th className="px-3 py-2 w-10">#</th>
                    <th className="px-3 py-2">Tertulis di Poster</th>
                    <th className="px-3 py-2">Acuan Digital</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAE6E0] bg-white">
                  {GSM_AUDIT_ITEMS.map((item) => (
                    <tr key={item.no}>
                      <td className="px-3 py-2.5 font-mono text-[11px] font-bold text-[#8E1E24] tabular-nums">
                        {item.no}
                      </td>
                      <td className="px-3 py-2.5 text-[#5C5752]">{item.found}</td>
                      <td className="px-3 py-2.5 font-semibold text-[#141414]">{item.fix}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </section>
      </div>
      ) : null}

      {/* Content Categories A-F */}
      {showSection("audit") ? (
      <section className="card-warm p-5">
        <h2 className="text-base font-bold text-[#141414]">6 Tipe Konten Resmi @surabaya (A–F)</h2>
        <div className="mt-3.5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {CONTENT_TYPES.map((t) => (
            <div key={t.code} className="rounded-2xl border border-[#EAE6E0] bg-[#F7F5F2] p-4">
              <div className="flex items-center gap-2">
                <span
                  className="inline-flex h-6 w-6 items-center justify-center rounded-lg text-xs font-bold text-[#141414]"
                  style={{ backgroundColor: t.accentHex, color: t.code === "D" || t.code === "F" ? "#FFFFFF" : "#141414" }}
                >
                  {t.code}
                </span>
                <h3 className="text-xs font-bold text-[#141414]">{t.name}</h3>
              </div>
              <p className="mt-2 text-[11px] text-[#5C5752]">{t.palette}</p>
              <p className="mt-1 text-[11px] font-medium text-[#141414]">{t.layout}</p>
            </div>
          ))}
        </div>
      </section>
      ) : null}
    </div>
  );
}
