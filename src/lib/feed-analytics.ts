import type { ArchivePost, FeedAnalytics } from "@/types/studio";

const DAY_NAMES = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
const MONTH_NAMES_ID = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];
const MONTH_SHORT_ID = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
];

export interface MonthOption {
  key: string; // YYYY-MM
  label: string; // Desember 2026
  shortLabel: string; // Des 2026
  count: number;
}

export function formatMonthLabel(monthKey: string, short = false): string {
  const m = monthKey.match(/^(\d{4})-(\d{2})$/);
  if (!m) return monthKey;
  const idx = Number(m[2]) - 1;
  const names = short ? MONTH_SHORT_ID : MONTH_NAMES_ID;
  const name = names[idx];
  return name ? `${name} ${m[1]}` : monthKey;
}

export function listAvailableMonths(posts: ArchivePost[]): MonthOption[] {
  const counts = new Map<string, number>();
  for (const p of posts) {
    const key = (p.date || "").slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(key)) continue;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([key, count]) => ({
      key,
      label: formatMonthLabel(key, false),
      shortLabel: formatMonthLabel(key, true),
      count,
    }));
}

export function computeFeedAnalytics(posts: ArchivePost[], followers: number): FeedAnalytics {
  const totalPosts = posts.length;
  const livePostsCount = posts.filter((p) => p.source === "live").length;
  const archivePostsCount = totalPosts - livePostsCount;
  const totalLikes = posts.reduce((acc, p) => acc + (p.likes || 0), 0);
  const totalComments = posts.reduce((acc, p) => acc + (p.comments || 0), 0);
  const avgLikes = totalPosts ? Math.round(totalLikes / totalPosts) : 0;
  const avgComments = totalPosts ? Math.round(totalComments / totalPosts) : 0;
  const avgInteraction = totalPosts ? Math.round((totalLikes + totalComments) / totalPosts) : 0;
  const avgEngagementRatePct =
    totalPosts && followers > 0
      ? Number((((totalLikes + totalComments) / totalPosts / followers) * 100).toFixed(3))
      : null;

  const formatBuckets: Record<
    "reel" | "carousel" | "photo",
    { count: number; likes: number; comments: number }
  > = {
    reel: { count: 0, likes: 0, comments: 0 },
    carousel: { count: 0, likes: 0, comments: 0 },
    photo: { count: 0, likes: 0, comments: 0 },
  };

  const monthMap = new Map<string, { count: number; likes: number; comments: number }>();
  const dayMap = new Map<number, { count: number; interaction: number }>();

  for (const p of posts) {
    const key: "reel" | "carousel" | "photo" =
      p.mediaType === "reel" ? "reel" : p.mediaType === "carousel" ? "carousel" : "photo";
    formatBuckets[key].count += 1;
    formatBuckets[key].likes += p.likes || 0;
    formatBuckets[key].comments += p.comments || 0;

    const month = (p.date || "").slice(0, 7) || "Tidak diketahui";
    const m = monthMap.get(month) ?? { count: 0, likes: 0, comments: 0 };
    m.count += 1;
    m.likes += p.likes || 0;
    m.comments += p.comments || 0;
    monthMap.set(month, m);

    if (p.date && /^\d{4}-\d{2}-\d{2}$/.test(p.date)) {
      const dow = new Date(`${p.date}T12:00:00+07:00`).getDay();
      const d = dayMap.get(dow) ?? { count: 0, interaction: 0 };
      d.count += 1;
      d.interaction += (p.likes || 0) + (p.comments || 0);
      dayMap.set(dow, d);
    }
  }

  const byFormat = (["reel", "carousel", "photo"] as const).map((fmt) => {
    const b = formatBuckets[fmt];
    return {
      format: fmt,
      label: fmt === "reel" ? "Reels" : fmt === "carousel" ? "Carousel" : "Foto",
      count: b.count,
      avgLikes: b.count ? Math.round(b.likes / b.count) : 0,
      avgComments: b.count ? Math.round(b.comments / b.count) : 0,
      avgInteraction: b.count ? Math.round((b.likes + b.comments) / b.count) : 0,
    };
  });

  const bestFormatObj = [...byFormat]
    .filter((f) => f.count > 0)
    .sort((a, b) => b.avgInteraction - a.avgInteraction)[0];

  const byMonth = Array.from(monthMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(-12)
    .map(([month, v]) => ({
      month,
      count: v.count,
      likes: v.likes,
      comments: v.comments,
      avgInteraction: v.count ? Math.round((v.likes + v.comments) / v.count) : 0,
    }));

  const byDayOfWeek = [1, 2, 3, 4, 5, 6, 0].map((dow) => {
    const d = dayMap.get(dow) ?? { count: 0, interaction: 0 };
    return {
      day: DAY_NAMES[dow],
      count: d.count,
      avgInteraction: d.count ? Math.round(d.interaction / d.count) : 0,
    };
  });

  const topPosts = [...posts]
    .sort((a, b) => b.likes + b.comments - (a.likes + a.comments))
    .slice(0, 8);

  return {
    totalPosts,
    livePostsCount,
    archivePostsCount,
    totalLikes,
    totalComments,
    avgLikes,
    avgComments,
    avgInteraction,
    avgEngagementRatePct,
    bestFormat: bestFormatObj ? bestFormatObj.label : "-",
    byFormat,
    byMonth,
    byDayOfWeek,
    topPosts,
  };
}
