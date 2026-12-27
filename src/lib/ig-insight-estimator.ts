import type { ArchivePost } from "@/types/studio";

export interface IgInsightMetrics {
  post: ArchivePost;
  accountUsername: string;
  followers: number;
  isEstimated: boolean;
  // Top 5 action row
  likes: number;
  comments: number;
  shares: number;
  reposts: number;
  saves: number;
  // Ringkasan
  viewsInstagram: number;
  viewsFacebook: number;
  viewsTotal: number;
  watchTimeLabel: string;
  interactionsTotal: number;
  profileActivity: number;
  // Followers vs Non-followers (%)
  followersPct: number;
  nonFollowersPct: number;
  // Top sources (%)
  sources: Array<{ label: string; pct: number }>;
}

function hashSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function formatWatchTimeId(totalSeconds: number): string {
  const sec = Math.max(60, Math.round(totalSeconds));
  const hours = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const remSec = sec % 60;
  if (hours > 0) return `${hours} jam ${mins} menit ${remSec} detik`;
  return `${mins} menit ${remSec} detik`;
}

/**
 * Compute realistic Instagram Insights metrics grounded in:
 * - Real public metrics (likes, comments, plays/views, followers)
 * - 2026 IG format benchmarks (Socialinsider, Buffer, Fanpage Karma, Statista)
 */
export function computeIgPostInsight(
  post: ArchivePost,
  opts?: { followers?: number; accountUsername?: string },
): IgInsightMetrics {
  const followers = Math.max(1000, opts?.followers || 544151);
  const accountUsername = (opts?.accountUsername || "surabaya").replace(/^@+/, "");
  const seed = hashSeed(post.code || post.title || "ig");
  const jitter = (range: number) => (seed - 0.5) * 2 * range;

  const likes = Math.max(0, Math.round(post.likes || 0));
  const comments = Math.max(0, Math.round(post.comments || 0));

  // 1. Views (Instagram): use real plays for Reels if available; otherwise estimate via 2026 reach/engagement benchmarks
  let viewsInstagram: number;
  if (typeof post.plays === "number" && Number.isFinite(post.plays) && post.plays > 0) {
    viewsInstagram = Math.round(post.plays);
  } else if (post.mediaType === "reel") {
    // Buffer/Socialinsider 2026: Reels engagement ~3.3% of reach, likes ~4-6% of views
    const byLikes = likes > 0 ? Math.round(likes / (0.028 + seed * 0.014)) : 0;
    const byFollowers = Math.round(followers * (0.055 + seed * 0.04));
    viewsInstagram = Math.max(likes * 14, byLikes || byFollowers);
  } else if (post.mediaType === "carousel") {
    // Socialinsider 2026: Carousels average ~6.5% reach rate of followers & ~5-7% engagement by reach
    const byLikes = likes > 0 ? Math.round(likes / (0.052 + seed * 0.016)) : 0;
    const byFollowers = Math.round(followers * (0.045 + seed * 0.03));
    viewsInstagram = Math.max(likes * 10, byLikes || byFollowers);
  } else {
    // Static photo: ~4.0% reach rate & ~4.4% engagement by reach
    const byLikes = likes > 0 ? Math.round(likes / (0.044 + seed * 0.015)) : 0;
    const byFollowers = Math.round(followers * (0.032 + seed * 0.02));
    viewsInstagram = Math.max(likes * 11, byLikes || byFollowers);
  }

  // Facebook cross-post small share (0-2% of IG views, matching IG Insights layout)
  const viewsFacebook = viewsInstagram > 500 ? Math.max(2, Math.round(viewsInstagram * (0.004 + seed * 0.008))) : 0;
  const viewsTotal = viewsInstagram + viewsFacebook;

  // 2. Shares, Reposts, Saves (2026 Statista / dally.ai / Socialinsider ratios relative to likes)
  let shares: number;
  let saves: number;
  let reposts: number;

  if (post.mediaType === "reel") {
    shares = Math.max(1, Math.round(likes * clamp(0.16 + jitter(0.05), 0.08, 0.28)));
    saves = Math.max(1, Math.round(likes * clamp(0.09 + jitter(0.03), 0.04, 0.16)));
    reposts = Math.max(0, Math.round(likes * clamp(0.03 + jitter(0.015), 0.01, 0.06)));
  } else if (post.mediaType === "carousel") {
    // Carousels earn ~2x-3x higher saves than Reels
    shares = Math.max(1, Math.round(likes * clamp(0.11 + jitter(0.04), 0.05, 0.18)));
    saves = Math.max(1, Math.round(likes * clamp(0.21 + jitter(0.06), 0.12, 0.32)));
    reposts = Math.max(0, Math.round(likes * clamp(0.025 + jitter(0.01), 0.01, 0.05)));
  } else {
    shares = Math.max(0, Math.round(likes * clamp(0.08 + jitter(0.03), 0.03, 0.14)));
    saves = Math.max(0, Math.round(likes * clamp(0.07 + jitter(0.03), 0.03, 0.13)));
    reposts = Math.max(0, Math.round(likes * clamp(0.02 + jitter(0.01), 0, 0.04)));
  }

  const interactionsTotal = likes + comments + shares + saves + reposts;

  // 3. Watch time (Reels: ~11-16s average watch per view) & profile activity
  const avgWatchSec = post.mediaType === "reel" ? 11.5 + seed * 4.5 : 0;
  const watchTimeLabel =
    post.mediaType === "reel" ? formatWatchTimeId(viewsInstagram * avgWatchSec) : "-";
  const profileActivity = Math.max(0, Math.round(viewsInstagram * (0.0018 + seed * 0.0022)));

  // 4. Followers vs Non-Followers % (2026 reach distribution)
  const reachRatio = viewsInstagram / followers;
  let followersPct: number;
  if (post.mediaType === "reel") {
    // Official government/PDAM IG accounts: followers typically 65-75% on standard reels
    const baseFollowerShare = reachRatio > 0.15 ? 65 : reachRatio > 0.08 ? 71 : 73;
    followersPct = Number(clamp(baseFollowerShare + jitter(4), 62, 78).toFixed(1));
  } else if (post.mediaType === "carousel") {
    // Carousels are shown twice to followers first -> 68-80% followers
    const baseFollowerShare = reachRatio > 0.12 ? 68 : 74;
    followersPct = Number(clamp(baseFollowerShare + jitter(4), 64, 82).toFixed(1));
  } else {
    followersPct = Number(clamp(75 + jitter(4), 68, 84).toFixed(1));
  }
  const nonFollowersPct = Number((100 - followersPct).toFixed(1));

  // 5. Top View Sources (Cerita, Kabar, Profil, Tab Reels / Jelajah)
  let rawSources: Array<{ label: string; weight: number }>;
  if (post.mediaType === "reel") {
    // Government/city accounts: Story reshares & Feed drive 60-70%, Tab Reels ~2-5% (matching Gambar 12 & 13)
    rawSources = [
      { label: "Cerita", weight: 35 + seed * 8 },
      { label: "Kabar", weight: 29 + (1 - seed) * 6 },
      { label: "Profil", weight: 24 + seed * 5 },
      { label: "Tab Reels", weight: 3.2 + (1 - seed) * 1.8 },
    ];
  } else {
    rawSources = [
      { label: "Kabar", weight: 42 + seed * 8 },
      { label: "Cerita", weight: 27 + (1 - seed) * 7 },
      { label: "Profil", weight: 22 + seed * 5 },
      { label: "Jelajah", weight: 8 + (1 - seed) * 4 },
    ];
  }

  const totalWeight = rawSources.reduce((acc, s) => acc + s.weight, 0);
  const sorted = rawSources
    .map((s) => ({
      label: s.label,
      pct: Number(((s.weight / totalWeight) * 100).toFixed(1)),
    }))
    .sort((a, b) => b.pct - a.pct);

  return {
    post,
    accountUsername,
    followers,
    isEstimated: true,
    likes,
    comments,
    shares,
    reposts,
    saves,
    viewsInstagram,
    viewsFacebook,
    viewsTotal,
    watchTimeLabel,
    interactionsTotal,
    profileActivity,
    followersPct,
    nonFollowersPct,
    sources: sorted,
  };
}
