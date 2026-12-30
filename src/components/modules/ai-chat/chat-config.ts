import { BarChart3, Compass, FileText, Lightbulb, RefreshCw } from "lucide-react";
import type { ChatAttachment } from "@/types/studio";

export type ToolId = "feed" | "brief" | "idea" | "sync" | "ui";
export type SkillId =
  | "humanizer"
  | "brainstorming"
  | "uji-netralitas"
  | "bedah-draf"
  | "brief-carousel"
  | "performa-feed"
  | "caveman-ultra"
  | "ponytail-yagni";
export type SpecificModelId = "gemini-4-hydrogen" | "gemini-helium" | "gemini-3.8-flash" | "gemini-3.5-flash-lite";
export type ModelOption = "auto" | SpecificModelId;
export type ThinkingLevel = "minimal" | "low" | "medium" | "high" | "extra_high";

export interface ChatSkillDef {
  id: SkillId;
  tag: string;
  label: string;
  hint: string;
  tool?: ToolId;
}

export const CHAT_SKILLS: ChatSkillDef[] = [
  {
    id: "humanizer",
    tag: "@humanizer",
    label: "Humanizer Caption",
    hint: "Haluskan teks AI jadi bahasa @surabaya yang natural & bebas klise",
    tool: "brief",
  },
  {
    id: "brainstorming",
    tag: "@brainstorming",
    label: "Brainstorming Konten",
    hint: "3–5 angle konten anti-generik + psikologi + hook kuat",
    tool: "idea",
  },
  {
    id: "uji-netralitas",
    tag: "@uji-netralitas",
    label: "Uji Netralitas ASN",
    hint: "Audit diksi politik, kata terlarang, & etika redaksi Pemkot",
    tool: "idea",
  },
  {
    id: "bedah-draf",
    tag: "@bedah-draf",
    label: "Bedah Draf GSM",
    hint: "Audit visual/slide terhadap warna & safe-zone GSM v1.0",
    tool: "brief",
  },
  {
    id: "brief-carousel",
    tag: "@brief-carousel",
    label: "Susun Brief Slide",
    hint: "Rancang brief per slide siap kirim ke modul Brief & Slide",
    tool: "brief",
  },
  {
    id: "performa-feed",
    tag: "@performa-feed",
    label: "Bedah Performa Feed",
    hint: "Cari pola pemenang, jam terbaik, & format unggulan @surabaya",
    tool: "feed",
  },
  {
    id: "caveman-ultra",
    tag: "@caveman-ultra",
    label: "Caveman Ultra (Super Ringkas)",
    hint: "Jawaban padat ~65% lebih singkat: inti dulu, nol basa-basi, fakta utuh",
  },
  {
    id: "ponytail-yagni",
    tag: "@ponytail-yagni",
    label: "Ponytail Ultra YAGNI",
    hint: "Tangga efisiensi senior: buang hal tak perlu, reuse aset ada, versi simpel",
  },
];

export interface ModelCapInfo {
  id: SpecificModelId;
  name: string;
  thinkingLevels: ThinkingLevel[];
  defaultThinking: ThinkingLevel;
}

export const THINKING_META: Record<ThinkingLevel, { label: string; short: string }> = {
  minimal: { label: "Minimal", short: "Min" },
  low: { label: "Rendah", short: "Low" },
  medium: { label: "Sedang", short: "Med" },
  high: { label: "Tinggi", short: "High" },
  extra_high: { label: "Ekstra Tinggi", short: "XHigh" },
};

export const DEFAULT_MODEL_CAPS: Record<SpecificModelId, ThinkingLevel[]> = {
  "gemini-4-hydrogen": ["low", "medium", "high", "extra_high"],
  "gemini-helium": ["minimal", "low", "medium", "high", "extra_high"],
  "gemini-3.8-flash": ["low", "medium", "high"],
  "gemini-3.5-flash-lite": ["minimal", "low", "medium", "high"],
};

export const ALL_AUTO_LEVELS: ThinkingLevel[] = ["minimal", "low", "medium", "high", "extra_high"];

export interface ChatToolDef {
  id: ToolId;
  label: string;
  hint: string;
  placeholder: string;
  color: string;
  icon: typeof BarChart3;
}

export const CHAT_TOOLS: ChatToolDef[] = [
  {
    id: "feed",
    label: "Analisis Feed",
    hint: "Baca ringkasan & unggahan teratas",
    placeholder: "Tanyakan tren, jam terbaik, atau format pemenang...",
    color: "#6DA06F",
    icon: BarChart3,
  },
  {
    id: "brief",
    label: "Buat Brief",
    hint: "Buat proyek & brief dokumen baru",
    placeholder: "Tempel topik atau ringkasan rilis pers OPD...",
    color: "#F6BA42",
    icon: FileText,
  },
  {
    id: "idea",
    label: "Uji Ide",
    hint: "Skor kelayakan, hook & netralitas ASN",
    placeholder: "Tulis ide konten yang mau diuji...",
    color: "#EF844F",
    icon: Lightbulb,
  },
  {
    id: "sync",
    label: "Perbarui Feed",
    hint: "Muat ulang data @surabaya terbaru",
    placeholder: "Minta pembaruan data feed terbaru atau bulan tertentu...",
    color: "#BE2930",
    icon: RefreshCw,
  },
  {
    id: "ui",
    label: "Navigasi",
    hint: "Pindah halaman atau buka pengaturan",
    placeholder: "Contoh: buka Proyek atau Pengaturan...",
    color: "#B6E9D2",
    icon: Compass,
  },
];

export const MODEL_OPTIONS: Array<{ id: ModelOption; label: string; short: string }> = [
  { id: "auto", label: "Otomatis", short: "Otomatis" },
  { id: "gemini-4-hydrogen", label: "Gemini 4 Hydrogen", short: "Hydrogen" },
  { id: "gemini-helium", label: "Gemini Helium", short: "Helium" },
  { id: "gemini-3.8-flash", label: "Gemini 3.8 Flash", short: "3.8 Flash" },
  { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash Lite", short: "3.5 Lite" },
];

export const QUICK_PROMPTS: Array<{ text: string; tool?: ToolId }> = [
  { text: "Cek performa feed", tool: "feed" },
  { text: "Berita Surabaya terbaru" },
  { text: "Buat brief lalin", tool: "brief" },
  { text: "Hari terbaik posting?", tool: "feed" },
];

export function getFollowUpSuggestions(
  lastUser: string,
  lastAssistant: string,
  lastTool?: string,
): Array<{ text: string; tool?: ToolId }> {
  const ctx = `${lastTool ?? ""} ${lastUser} ${lastAssistant}`.toLowerCase();
  if (lastTool === "feed" || /\b(performa|feed|suka|komentar|interaksi|reel|carousel|hari|format)\b/.test(ctx)) {
    return [
      { text: "Bandingkan Reels vs Carousel", tool: "feed" },
      { text: "Susun ide dari post teratas", tool: "idea" },
      { text: "Buat brief format pemenang", tool: "brief" },
    ];
  }
  if (lastTool === "brief" || /\b(brief|slide|rilis|caption|carousel)\b/.test(ctx)) {
    return [
      { text: "Pertajam hook slide 1", tool: "brief" },
      { text: "Uji netralitas ASN draf ini", tool: "idea" },
      { text: "Buat Proyek Baru", tool: "ui" },
    ];
  }
  if (lastTool === "idea" || /\b(ide|uji|hook|skor|netral|asn)\b/.test(ctx)) {
    return [
      { text: "Jadikan brief 5 slide", tool: "brief" },
      { text: "Bandingkan dengan arsip top", tool: "feed" },
      { text: "Beri 2 alternatif hook", tool: "idea" },
    ];
  }
  if (/\b(review|acc|revisi|proyek|draf|lampiran|gambar|poster)\b/.test(ctx)) {
    return [
      { text: "Cek poin perbaikan utama", tool: "idea" },
      { text: "Buka Proyek", tool: "ui" },
      { text: "Susun caption yang cocok", tool: "brief" },
    ];
  }
  if (lastTool === "sync" || /\b(sinkron|terbaru|update)\b/.test(ctx)) {
    return [
      { text: "Ringkas unggahan terbaru", tool: "feed" },
      { text: "Hari terbaik posting?", tool: "feed" },
      { text: "Buka Performa Feed", tool: "ui" },
    ];
  }
  return [
    { text: "Cek performa feed", tool: "feed" },
    { text: "Uji ide konten baru", tool: "idea" },
    { text: "Buat brief 5 slide", tool: "brief" },
  ];
}

export function formatSessionTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function fileExtLabel(name: string, mime: string): string {
  const m = /\.([a-z0-9]{1,5})$/i.exec(name);
  if (m) return m[1].toUpperCase();
  if (mime.includes("pdf")) return "PDF";
  if (mime.includes("png")) return "PNG";
  if (mime.includes("jpeg") || mime.includes("jpg")) return "JPG";
  if (mime.includes("sheet") || mime.includes("csv")) return "CSV";
  return "FILE";
}

export interface PendingAttachment {
  localId: string;
  name: string;
  mime: string;
  sizeBytes: number;
  kind: ChatAttachment["kind"];
  previewUrl?: string;
  uploading: boolean;
  error?: string;
  uploaded?: ChatAttachment;
}

export const ACCEPTED_FILE_TYPES =
  "image/png,image/jpeg,image/webp,image/gif,.pdf,.txt,.md,.csv,.json,.docx,.xlsx,.pptx";
export const MAX_ATTACHMENTS = 6;
