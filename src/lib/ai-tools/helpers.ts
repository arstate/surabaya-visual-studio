import "server-only";
import { isBlockedHostname, isPinterestHostname, sanitizeUntrustedText } from "@/lib/safe-fetch";
import type { ArchivePost, ChatTraceLink, ChatTraceLinkKind } from "@/types/studio";

export function extractIgShortcode(input: string): string | null {
  const s = (input || "").trim();
  const urlMatch = s.match(/instagram\.com\/(?:[^/]+\/)?(?:p|reel|reels|tv)\/([A-Za-z0-9_-]{5,30})/i);
  if (urlMatch) return urlMatch[1];
  if (/^[A-Za-z0-9_-]{8,16}$/.test(s)) return s;
  return null;
}

export function extractAllUrls(text: string): string[] {
  const out = new Set<string>();
  const re = /https?:\/\/[^\s<>"')\]}]+/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text || "")) !== null) {
    const cleaned = m[0].replace(/[.,;:!?]+$/, "");
    out.add(cleaned);
  }
  return Array.from(out).slice(0, 8);
}

export function isPinterestUrl(rawUrl: string): boolean {
  try {
    return isPinterestHostname(new URL(rawUrl).hostname);
  } catch {
    return false;
  }
}

export function extractAllIgShortcodes(text: string): string[] {
  const out = new Set<string>();
  const re = /instagram\.com\/(?:[^/\s]+\/)?(?:p|reel|reels|tv)\/([A-Za-z0-9_-]{5,30})/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text || "")) !== null) {
    out.add(m[1]);
  }
  return Array.from(out);
}

export function formatPostBrief(p: ArchivePost) {
  return {
    code: p.code,
    date: p.date,
    mediaType: p.mediaType,
    title: p.title,
    caption: p.caption.slice(0, 600),
    likes: p.likes,
    comments: p.comments,
    plays: p.plays,
    permalink: p.permalink,
    source: p.source,
  };
}

export const IG_EMBED_RL_WINDOW_MS = 60_000;
export const IG_EMBED_RL_MAX = 12;
export const igEmbedRateBucket = new Map<string, number[]>();
export const webSearchRateBucket = new Map<string, number[]>();
export const fetchUrlRateBucket = new Map<string, number[]>();
export const projectCreateRateBucket = new Map<string, number[]>();
export const refSaveRateBucket = new Map<string, number[]>();

export function checkProfileRateLimit(
  bucket: Map<string, number[]>,
  profileId: string | undefined,
  maxPerMin: number,
): boolean {
  const key = profileId || "anon";
  const now = Date.now();
  if (bucket.size > 200) {
    for (const [k, list] of bucket) {
      const alive = list.filter((ts) => now - ts < IG_EMBED_RL_WINDOW_MS);
      if (alive.length === 0) bucket.delete(k);
      else bucket.set(k, alive);
    }
  }
  const kept = (bucket.get(key) ?? []).filter((ts) => now - ts < IG_EMBED_RL_WINDOW_MS);
  if (kept.length >= maxPerMin) {
    bucket.set(key, kept);
    return false;
  }
  kept.push(now);
  bucket.set(key, kept);
  return true;
}

export function allowIgEmbedLookup(profileId?: string): boolean {
  return checkProfileRateLimit(igEmbedRateBucket, profileId, IG_EMBED_RL_MAX);
}

export function allowWebFetchLookup(profileId?: string): boolean {
  return checkProfileRateLimit(fetchUrlRateBucket, profileId, 15);
}

export const trimTraceQuery = (q: string, max = 38): string => {
  const clean = q.replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
};

export const stripUntrustedTag = (s: string): string =>
  s.replace(/\[\/?UNTRUSTED_[A-Z_]+\]\s*/g, "").trim();

export function safeTraceUrl(raw: unknown, allowInternal = false): string | null {
  if (typeof raw !== "string") return null;
  const v = stripUntrustedTag(raw).trim();
  if (!v) return null;
  if (allowInternal && v.startsWith("/") && !v.startsWith("//") && !v.startsWith("/\\")) {
    return v.slice(0, 400);
  }
  try {
    const u = new URL(v);
    if ((u.protocol !== "http:" && u.protocol !== "https:") || u.username || u.password) return null;
    return u.toString().slice(0, 600);
  } catch {
    return null;
  }
}

export function safeTraceThumb(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const v = stripUntrustedTag(raw).trim();
  if (!v) return undefined;
  if (
    v.startsWith("/") &&
    !v.startsWith("//") &&
    !v.startsWith("/\\") &&
    (v.startsWith("/assets/") ||
      v.startsWith("/api/radar/ig-references/media?") ||
      v.startsWith("/api/media/") ||
      v.startsWith("/api/ai/attachments/"))
  ) {
    return v.slice(0, 600);
  }
  try {
    const u = new URL(v);
    if (
      (u.protocol !== "https:" && u.protocol !== "http:") ||
      (u.port && u.port !== "80" && u.port !== "443") ||
      u.username ||
      u.password ||
      isBlockedHostname(u.hostname)
    ) {
      return undefined;
    }
    const host = u.hostname.toLowerCase();
    // Avoid broken hotlinks / proxy-only Instagram CDN URLs unless proxied by caller
    if (host.includes("cdninstagram.com") || host.includes("fbcdn.net")) {
      return `/api/radar/ig-references/media?url=${encodeURIComponent(u.toString())}`;
    }
    return u.toString().slice(0, 600);
  } catch {
    return undefined;
  }
}

export function makeTraceLink(
  title: unknown,
  rawUrl: unknown,
  opts: { source?: unknown; kind?: ChatTraceLinkKind; meta?: unknown; thumb?: unknown; allowInternal?: boolean } = {},
): ChatTraceLink | null {
  const url = safeTraceUrl(rawUrl, Boolean(opts.allowInternal));
  if (!url) return null;
  const cleanTitle = sanitizeUntrustedText(stripUntrustedTag(String(title || url))).slice(0, 140);
  if (!cleanTitle) return null;
  const source = opts.source ? sanitizeUntrustedText(stripUntrustedTag(String(opts.source))).slice(0, 60) : undefined;
  const meta = opts.meta ? sanitizeUntrustedText(stripUntrustedTag(String(opts.meta))).slice(0, 80) : undefined;
  const thumb = safeTraceThumb(opts.thumb);
  return {
    title: cleanTitle,
    url,
    ...(source ? { source } : {}),
    ...(opts.kind ? { kind: opts.kind } : {}),
    ...(meta ? { meta } : {}),
    ...(thumb ? { thumb } : {}),
  };
}

export function compactTraceLinks(items: Array<ChatTraceLink | null | undefined>, max = 8): ChatTraceLink[] {
  const seen = new Set<string>();
  const out: ChatTraceLink[] = [];
  for (const it of items) {
    if (!it || seen.has(it.url)) continue;
    seen.add(it.url);
    out.push(it);
    if (out.length >= max) break;
  }
  return out;
}
