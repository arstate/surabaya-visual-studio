import type { StoryboardScene } from "@/types/studio";

export function formatSingleDuration(seconds: number): string {
  const safe = Math.max(0, Number(seconds || 0));
  if (safe < 60) {
    return `${safe % 1 === 0 ? safe.toFixed(0) : safe.toFixed(1)} dtk`;
  }
  const rounded = Math.round(safe);
  if (rounded < 3600) {
    const m = Math.floor(rounded / 60);
    const s = rounded % 60;
    return `${m} mnt ${s} dtk`;
  }
  const h = Math.floor(rounded / 3600);
  const m = Math.floor((rounded % 3600) / 60);
  const s = rounded % 60;
  return `${h} jam ${m} mnt ${s} dtk`;
}

export function formatDurationTotal(scenes: StoryboardScene[]): string {
  const total = scenes
    .filter((s) => s.kind !== "pdf")
    .reduce((acc, s) => acc + Math.max(0, Number(s.durationSec || 0)), 0);
  return formatSingleDuration(total);
}

export function formatDurationHms(scenes: StoryboardScene[]): string {
  const safe = Math.max(
    0,
    Math.round(
      scenes
        .filter((s) => s.kind !== "pdf")
        .reduce((acc, s) => acc + Math.max(0, Number(s.durationSec || 0)), 0),
    ),
  );
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function pdfDownloadUrl(rawUrl: string, title: string): string {
  const slug =
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 48) || "dokumen";
  if (rawUrl.startsWith("/api/media/")) {
    const hashIdx = rawUrl.indexOf("#");
    const base = hashIdx >= 0 ? rawUrl.slice(0, hashIdx) : rawUrl;
    const hash = hashIdx >= 0 ? rawUrl.slice(hashIdx) : "";
    const sep = base.includes("?") ? "&" : "?";
    return `${base}${sep}download=1&name=${encodeURIComponent(`${slug}.pdf`)}${hash}`;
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
