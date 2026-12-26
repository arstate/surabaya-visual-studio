import type { StoryboardScene } from "@/types/studio";

export function formatDurationTotal(scenes: StoryboardScene[]): string {
  const total = scenes
    .filter((s) => s.kind !== "pdf")
    .reduce((acc, s) => acc + Math.max(0, Number(s.durationSec || 0)), 0);
  if (total < 60) return `${total.toFixed(total % 1 === 0 ? 0 : 1)} dtk`;
  const m = Math.floor(total / 60);
  const s = Math.round(total % 60);
  return `${m} mnt ${s} dtk`;
}

export function pdfDownloadUrl(rawUrl: string, title: string): string {
  const slug =
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 48) || "dokumen";
  if (rawUrl.startsWith("/api/media/")) {
    const sep = rawUrl.includes("?") ? "&" : "?";
    return `${rawUrl}${sep}download=1&name=${encodeURIComponent(`${slug}.pdf`)}`;
  }
  return rawUrl;
}

export function isPdfItemUrl(url?: string | null): boolean {
  return Boolean(url && /\.pdf([?#].*)?$/i.test(url));
}

export function sceneStatusStyle(status: StoryboardScene["status"]): string {
  if (status === "siap") return "border-[#6DA06F]/50 bg-[#ECF4EC] text-[#141414]";
  if (status === "revisi") return "border-[#BE2930]/40 bg-[#FCECEC] text-[#8E1E24]";
  return "border-[#F6BA42]/60 bg-[#FEF6E4] text-[#8B420F]";
}

export function sceneStatusLabel(status: StoryboardScene["status"]): string {
  if (status === "siap") return "Siap";
  if (status === "revisi") return "Revisi";
  return "Draf";
}
