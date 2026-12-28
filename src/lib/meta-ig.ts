import "server-only";
import { promises as fs } from "node:fs";
import path from "node:path";
import type { ArchivePost, FeedSyncPayload, LiveIgPayload } from "@/types/studio";
import { getArchivePosts } from "@/lib/store";
import { BRAND_INFO } from "@/config/gsm";
import { computeFeedAnalytics } from "@/lib/feed-analytics";
import {
  getMonthSyncStatuses,
  getPostByCodeFromSqlite,
  readFeedFromSqlite,
  saveFeedToSqlite,
  upsertMonthPostsToSqlite,
  upsertSinglePostToSqlite,
} from "@/lib/sqlite";

export { computeFeedAnalytics };

const META_CRED_PATH = process.env.META_CREDENTIALS_PATH || "/home/arya/meta_credentials.json";
const LEGACY_FEED_CACHE_PATH = path.join(process.cwd(), "data", "feed-cache.json");
const GRAPH_VERSION = "v22.0";
const BRIDGE_IG_USER_ID = "17841427561725543"; // @djadi.creative read-only bridge
const DEFAULT_DISCOVERY_HANDLES = ["surabaya", "sapawargasby"];
const MAX_FEED_LIMIT = 200;
const PAGE_SIZE = 50;
// ponytail: 6-hour SQLite + memory cache so monthly browsing never burns Meta API quota.
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;

interface MetaCreds {
  user_access_token_permanent?: string;
  accounts?: Array<{
    ig_user_id?: string;
    ig_username?: string;
    page_access_token?: string;
  }>;
}

interface RawIgMedia {
  id?: string;
  caption?: string;
  media_type?: string;
  media_url?: string;
  thumbnail_url?: string;
  permalink?: string;
  timestamp?: string;
  like_count?: number;
  comments_count?: number;
  view_count?: number;
}

const RATE_LIMIT_CODES = new Set([4, 17, 32, 613]);

function parseAppUsagePct(header: string | null): number | undefined {
  if (!header) return undefined;
  try {
    const parsed = JSON.parse(header) as {
      call_count?: number;
      total_cputime?: number;
      total_time?: number;
    };
    const vals = [parsed.call_count, parsed.total_cputime, parsed.total_time]
      .filter((v): v is number => typeof v === "number" && Number.isFinite(v));
    if (vals.length === 0) return undefined;
    return Math.round(Math.max(...vals));
  } catch {
    return undefined;
  }
}

let cachedLive: { expiresAt: number; payload: LiveIgPayload } | null = null;
let cachedFeed: { expiresAt: number; payload: FeedSyncPayload } | null = null;

async function readBridgeToken(): Promise<{ token: string; igUserId: string } | null> {
  try {
    const raw = await fs.readFile(META_CRED_PATH, "utf8");
    const creds = JSON.parse(raw) as MetaCreds;
    const bridgeAcc = creds.accounts?.find(
      (a) => a.ig_user_id === BRIDGE_IG_USER_ID || a.ig_username === "djadi.creative",
    );
    const token = creds.user_access_token_permanent || bridgeAcc?.page_access_token || "";
    if (!token) return null;
    return { token, igUserId: bridgeAcc?.ig_user_id || BRIDGE_IG_USER_ID };
  } catch {
    return null;
  }
}

function normalizeMediaItem(m: RawIgMedia): ArchivePost {
  const caption = (m.caption ?? "").trim();
  const firstLine = caption.split(/\r?\n/)[0] || "Kiriman @surabaya";
  const mt = (m.media_type ?? "IMAGE").toLowerCase();
  const normalizedType: ArchivePost["mediaType"] =
    mt.includes("video") || mt.includes("reel")
      ? "reel"
      : mt.includes("carousel")
        ? "carousel"
        : "photo";
  const permalink = m.permalink ?? "https://www.instagram.com/surabaya/";
  const codeMatch = permalink.match(/\/(?:p|reel)\/([^/?#]+)/);
  return {
    code: codeMatch?.[1] ?? m.id ?? "live",
    date: (m.timestamp ?? "").slice(0, 10),
    mediaType: normalizedType,
    title: String(firstLine).slice(0, 110),
    caption: caption.slice(0, 1200),
    likes: Number(m.like_count ?? 0),
    comments: Number(m.comments_count ?? 0),
    plays:
      typeof m.view_count === "number" && Number.isFinite(m.view_count)
        ? Math.round(m.view_count)
        : null,
    thumb: m.thumbnail_url ?? m.media_url ?? "",
    full: m.media_url ?? m.thumbnail_url ?? "",
    permalink,
    source: "live",
  };
}

function mergePosts(livePosts: ArchivePost[], archivePosts: ArchivePost[]): ArchivePost[] {
  const map = new Map<string, ArchivePost>();
  for (const p of archivePosts) {
    if (p.code) map.set(p.code, p);
  }
  for (const p of livePosts) {
    const existing = map.get(p.code);
    if (existing) {
      map.set(p.code, {
        ...existing,
        ...p,
        plays: p.plays ?? existing.plays ?? null,
        thumb: p.thumb || existing.thumb,
        full: p.full || existing.full,
        source: "live",
      });
    } else {
      map.set(p.code, p);
    }
  }
  return Array.from(map.values()).sort((a, b) => (b.date || "").localeCompare(a.date || ""));
}

async function seedSqliteFromLegacyIfEmpty(archive: ArchivePost[]): Promise<void> {
  const current = readFeedFromSqlite();
  if (current.posts.length > 0) return;

  try {
    const raw = await fs.readFile(LEGACY_FEED_CACHE_PATH, "utf8");
    const parsed = JSON.parse(raw) as {
      fetchedAt?: string;
      followers?: number;
      mediaCount?: number;
      pagesFetched?: number;
      hasMore?: boolean;
      posts?: ArchivePost[];
    };
    if (parsed && Array.isArray(parsed.posts) && parsed.posts.length > 0) {
      const merged = mergePosts(parsed.posts, archive);
      saveFeedToSqlite(merged, {
        fetchedAt: parsed.fetchedAt || new Date().toISOString(),
        followers: parsed.followers || BRAND_INFO.followersArchive,
        mediaCount: parsed.mediaCount || BRAND_INFO.mediaCountArchive,
        pagesFetched: parsed.pagesFetched || 0,
        hasMore: Boolean(parsed.hasMore),
      });
      return;
    }
  } catch {
    // No legacy feed-cache.json — fall back to local archive seed
  }

  saveFeedToSqlite(archive, {
    fetchedAt: "2026-12-10T00:00:00.000Z",
    followers: BRAND_INFO.followersArchive,
    mediaCount: BRAND_INFO.mediaCountArchive,
    pagesFetched: 0,
    hasMore: false,
  });
}

function buildPayloadFromSqlite(
  source: FeedSyncPayload["source"],
  warning?: string,
): FeedSyncPayload | null {
  const { meta, posts } = readFeedFromSqlite();
  if (!meta || posts.length === 0) return null;
  return {
    ok: true,
    source,
    storage: "sqlite",
    account: "@surabaya",
    followers: meta.followers || BRAND_INFO.followersArchive,
    mediaCount: meta.mediaCount || BRAND_INFO.mediaCountArchive,
    fetchedAt: meta.fetchedAt,
    pagesFetched: meta.pagesFetched,
    hasMore: meta.hasMore,
    warning,
    monthStatuses: getMonthSyncStatuses(),
    posts,
    analytics: computeFeedAnalytics(posts, meta.followers || BRAND_INFO.followersArchive),
  };
}

// ponytail: in-memory singleflight dedupe prevents bursty concurrent Meta Graph API quota burn
let inflightLive: Promise<LiveIgPayload> | null = null;
let inflightFeed: { limit: number; promise: Promise<FeedSyncPayload> } | null = null;
const inflightMonths = new Map<string, Promise<MonthSyncResult>>();

export async function fetchSurabayaLiveIg(): Promise<LiveIgPayload> {
  if (cachedLive && cachedLive.expiresAt > Date.now()) {
    return cachedLive.payload;
  }
  if (inflightLive) return inflightLive;
  inflightLive = doFetchSurabayaLiveIg().finally(() => {
    inflightLive = null;
  });
  return inflightLive;
}

async function doFetchSurabayaLiveIg(): Promise<LiveIgPayload> {

  const creds = await readBridgeToken();
  if (!creds) {
    return buildFallbackPayload("Kredensial Meta lokal tidak tersedia; menampilkan data tersimpan.");
  }

  const fields =
    "business_discovery.username(surabaya){username,followers_count,media_count,media.limit(12){id,caption,media_type,media_url,thumbnail_url,permalink,timestamp,like_count,comments_count}}";
  const url = `https://graph.facebook.com/${GRAPH_VERSION}/${creds.igUserId}?fields=${encodeURIComponent(fields)}&access_token=${encodeURIComponent(creds.token)}`;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 9000);
  try {
    // Strictly READ-ONLY GET via business_discovery. Never call publish/edit/reply/DM endpoints.
    const res = await fetch(url, { signal: ctrl.signal, cache: "no-store" });
    if (!res.ok) {
      return buildFallbackPayload(`Graph API mengembalikan status ${res.status}; beralih ke database lokal.`);
    }
    const json = (await res.json()) as {
      business_discovery?: {
        username?: string;
        followers_count?: number;
        media_count?: number;
        media?: { data?: RawIgMedia[] };
      };
    };

    const bd = json.business_discovery;
    if (!bd) {
      return buildFallbackPayload("Respons Graph API tidak berisi data @surabaya; menampilkan data tersimpan.");
    }

    const posts = (bd.media?.data ?? []).map(normalizeMediaItem);
    const payload: LiveIgPayload = {
      ok: true,
      source: "live",
      account: "@surabaya",
      followers: Number(bd.followers_count ?? BRAND_INFO.followersArchive),
      mediaCount: Number(bd.media_count ?? BRAND_INFO.mediaCountArchive),
      fetchedAt: new Date().toISOString(),
      posts,
    };
    cachedLive = { expiresAt: Date.now() + 5 * 60 * 1000, payload };
    return payload;
  } catch {
    return buildFallbackPayload("Koneksi Graph API timeout atau offline; menampilkan data tersimpan.");
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchSurabayaAllFeeds(options?: {
  forceRefresh?: boolean;
  limit?: number;
}): Promise<FeedSyncPayload> {
  const normLimit = Math.min(Math.max(options?.limit ?? MAX_FEED_LIMIT, 20), MAX_FEED_LIMIT);
  if (!options?.forceRefresh && inflightFeed && inflightFeed.limit >= normLimit) {
    return inflightFeed.promise;
  }
  const promise = doFetchSurabayaAllFeeds({ ...options, limit: normLimit }).finally(() => {
    if (inflightFeed?.promise === promise) inflightFeed = null;
  });
  inflightFeed = { limit: normLimit, promise };
  return promise;
}

async function doFetchSurabayaAllFeeds(options?: {
  forceRefresh?: boolean;
  limit?: number;
}): Promise<FeedSyncPayload> {
  const limit = Math.min(Math.max(options?.limit ?? MAX_FEED_LIMIT, 20), MAX_FEED_LIMIT);
  const archive = getArchivePosts();

  await seedSqliteFromLegacyIfEmpty(archive);

  if (!options?.forceRefresh && cachedFeed && cachedFeed.expiresAt > Date.now()) {
    return cachedFeed.payload;
  }

  if (!options?.forceRefresh) {
    const dbPayload = buildPayloadFromSqlite("cache");
    if (dbPayload) {
      const age = Date.now() - new Date(dbPayload.fetchedAt).getTime();
      if (age < CACHE_TTL_MS && dbPayload.posts.some((p) => p.source === "live")) {
        cachedFeed = { expiresAt: Date.now() + (CACHE_TTL_MS - age), payload: dbPayload };
        return dbPayload;
      }
    }
  }

  const creds = await readBridgeToken();
  if (!creds) {
    return (
      buildPayloadFromSqlite(
        "cache",
        "Kredensial Meta lokal tidak tersedia; menampilkan data SQLite lokal.",
      ) ?? buildFeedFallback(archive, "Kredensial Meta lokal tidak tersedia; menampilkan arsip lokal.")
    );
  }

  const collected: ArchivePost[] = [];
  let followers: number = BRAND_INFO.followersArchive;
  let mediaCount: number = BRAND_INFO.mediaCountArchive;
  let afterCursor: string | undefined;
  let pagesFetched = 0;
  let hasMore = false;
  let warning: string | undefined;

  const maxPages = Math.ceil(limit / PAGE_SIZE);

  for (let page = 0; page < maxPages; page++) {
    const remaining = limit - collected.length;
    if (remaining <= 0) {
      hasMore = true;
      break;
    }
    const batch = Math.min(PAGE_SIZE, remaining);
    const mediaSpec =
      afterCursor && VALID_GRAPH_CURSOR.test(afterCursor)
        ? `media.after(${afterCursor}).limit(${batch})`
        : `media.limit(${batch})`;
    const fields = `business_discovery.username(surabaya){username,followers_count,media_count,${mediaSpec}{id,caption,media_type,media_url,thumbnail_url,permalink,timestamp,like_count,comments_count,view_count}}`;
    const url = `https://graph.facebook.com/${GRAPH_VERSION}/${creds.igUserId}?fields=${encodeURIComponent(fields)}&access_token=${encodeURIComponent(creds.token)}`;

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 11000);
    try {
      // Strictly READ-ONLY GET via business_discovery. Never mutate IG.
      const res = await fetch(url, { signal: ctrl.signal, cache: "no-store" });
      if (!res.ok) {
      const errBody = (await res.json().catch(() => null)) as { error?: { code?: number } } | null;
      if (errBody?.error?.code && RATE_LIMIT_CODES.has(errBody.error.code)) {
        warning = `Limit Meta Graph API tercapai (kode ${errBody.error.code}). Berhenti otomatis agar kuota aman.`;
      } else {
        warning = `Graph API mengembalikan status ${res.status} pada halaman ${page + 1}.`;
      }
      break;
    }
      const json = (await res.json()) as {
        business_discovery?: {
          followers_count?: number;
          media_count?: number;
          media?: {
            data?: RawIgMedia[];
            paging?: { cursors?: { after?: string }; next?: string };
          };
        };
      };
      const bd = json.business_discovery;
      if (!bd) {
        warning = "Respons Graph API tidak berisi data @surabaya.";
        break;
      }
      followers = Number(bd.followers_count ?? followers);
      mediaCount = Number(bd.media_count ?? mediaCount);

      const batchItems = (bd.media?.data ?? []).map(normalizeMediaItem);
      pagesFetched += 1;
      collected.push(...batchItems);

      const nextAfter = bd.media?.paging?.cursors?.after;
      if (nextAfter && batchItems.length > 0 && collected.length < limit) {
        if (!VALID_GRAPH_CURSOR.test(nextAfter)) {
          warning = `Cursor paging Meta tidak valid pada halaman ${page + 1}; berhenti otomatis.`;
          hasMore = false;
          break;
        }
        afterCursor = nextAfter;
        hasMore = true;
      } else {
        hasMore = Boolean(nextAfter && VALID_GRAPH_CURSOR.test(nextAfter) && batchItems.length > 0);
        break;
      }
    } catch {
      warning = `Koneksi Graph API terhenti pada halaman ${page + 1}; menggunakan data yang sudah ditarik.`;
      break;
    } finally {
      clearTimeout(timer);
    }
  }

  if (collected.length === 0) {
    return (
      buildPayloadFromSqlite(
        "cache",
        warning || "Menggunakan data SQLite lokal karena koneksi live gagal.",
      ) ?? buildFeedFallback(archive, warning || "Tidak ada data live; menampilkan arsip lokal.")
    );
  }

  const fetchedAt = new Date().toISOString();
  const prevDb = readFeedFromSqlite();
  // Merge into SQLite so older months stay permanently stored without extra Meta API calls.
  const merged = mergePosts(collected, mergePosts(prevDb.posts, archive));
  saveFeedToSqlite(merged, {
    fetchedAt,
    followers,
    mediaCount,
    pagesFetched,
    hasMore,
  });

  const payload: FeedSyncPayload = {
    ok: true,
    source: "live",
    storage: "sqlite",
    account: "@surabaya",
    followers,
    mediaCount,
    fetchedAt,
    pagesFetched,
    hasMore,
    warning,
    monthStatuses: getMonthSyncStatuses(),
    posts: merged,
    analytics: computeFeedAnalytics(merged, followers),
  };
  cachedFeed = { expiresAt: Date.now() + CACHE_TTL_MS, payload };
  return payload;
}

export interface MonthSyncResult {
  ok: boolean;
  month: string;
  fetchedCount: number;
  monthTotal: number;
  pagesFetched: number;
  complete: boolean;
  skippedFromCache: boolean;
  usagePct?: number;
  syncedAt?: string;
  warning?: string;
  rateLimited?: boolean;
  posts?: ArchivePost[];
}

function getMonthUnixBoundsWib(month: string): { since: number; until: number } {
  const [yStr, mStr] = month.split("-");
  const y = Number(yStr);
  const m = Number(mStr);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const since = Math.floor(new Date(`${yStr}-${mStr}-01T00:00:00+07:00`).getTime() / 1000);
  const until = Math.floor(
    new Date(`${yStr}-${mStr}-${String(lastDay).padStart(2, "0")}T23:59:59+07:00`).getTime() / 1000,
  );
  return { since, until };
}

export async function fetchSurabayaMonth(options: {
  month: string;
  force?: boolean;
  maxPages?: number;
}): Promise<MonthSyncResult> {
  const key = `${options.month.trim()}|${options.force ? "1" : "0"}|${options.maxPages ?? ""}`;
  const existing = inflightMonths.get(key);
  if (existing) return existing;
  const run = doFetchSurabayaMonth(options).finally(() => {
    if (inflightMonths.get(key) === run) inflightMonths.delete(key);
  });
  inflightMonths.set(key, run);
  return run;
}

async function doFetchSurabayaMonth(options: {
  month: string;
  force?: boolean;
  maxPages?: number;
}): Promise<MonthSyncResult> {
  const month = options.month.trim();
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    return {
      ok: false,
      month,
      fetchedCount: 0,
      monthTotal: 0,
      pagesFetched: 0,
      complete: false,
      skippedFromCache: false,
      warning: "Format bulan harus YYYY-MM.",
    };
  }

  await seedSqliteFromLegacyIfEmpty(getArchivePosts());

  if (!options.force) {
    const statuses = getMonthSyncStatuses();
    const existing = statuses.find((s) => s.month === month);
    if (existing?.complete) {
      return {
        ok: true,
        month,
        fetchedCount: 0,
        monthTotal: existing.postCount,
        pagesFetched: 0,
        complete: true,
        skippedFromCache: true,
        syncedAt: existing.syncedAt,
      };
    }
  }

  const creds = await readBridgeToken();
  if (!creds) {
    return {
      ok: false,
      month,
      fetchedCount: 0,
      monthTotal: 0,
      pagesFetched: 0,
      complete: false,
      skippedFromCache: false,
      warning: "Kredensial Meta lokal tidak tersedia.",
    };
  }

  const { since, until } = getMonthUnixBoundsWib(month);
  const maxPages = Math.min(Math.max(options.maxPages ?? 3, 1), 6);
  const collected: ArchivePost[] = [];
  let followers: number | undefined;
  let mediaCount: number | undefined;
  let afterCursor: string | undefined;
  let pagesFetched = 0;
  let complete = false;
  let usagePct: number | undefined;
  let warning: string | undefined;
  let rateLimited = false;

  for (let page = 0; page < maxPages; page++) {
    const mediaSpec =
      afterCursor && VALID_GRAPH_CURSOR.test(afterCursor)
        ? `media.since(${since}).until(${until}).after(${afterCursor}).limit(${PAGE_SIZE})`
        : `media.since(${since}).until(${until}).limit(${PAGE_SIZE})`;
    const fields = `business_discovery.username(surabaya){username,followers_count,media_count,${mediaSpec}{id,caption,media_type,media_url,thumbnail_url,permalink,timestamp,like_count,comments_count,view_count}}`;
    const url = `https://graph.facebook.com/${GRAPH_VERSION}/${creds.igUserId}?fields=${encodeURIComponent(fields)}&access_token=${encodeURIComponent(creds.token)}`;

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 14000);
    try {
      // Strictly READ-ONLY GET via business_discovery. Never mutate IG.
      const res = await fetch(url, { signal: ctrl.signal, cache: "no-store" });
      usagePct = parseAppUsagePct(res.headers.get("x-app-usage")) ?? usagePct;

      const json = (await res.json()) as {
        error?: { code?: number; message?: string };
        business_discovery?: {
          followers_count?: number;
          media_count?: number;
          media?: {
            data?: RawIgMedia[];
            paging?: { cursors?: { after?: string } };
          };
        };
      };

      if (!res.ok || json.error) {
        const errCode = json.error?.code;
        if (errCode && RATE_LIMIT_CODES.has(errCode)) {
          rateLimited = true;
          warning = `Limit Meta Graph API tercapai (kode ${errCode}). Berhenti otomatis agar kuota aman.`;
        } else {
          warning = `Graph API mengembalikan status ${res.status}${json.error?.message ? `: ${json.error.message}` : ""}.`;
        }
        break;
      }

      const bd = json.business_discovery;
      if (!bd) {
        warning = "Respons Graph API tidak berisi data @surabaya.";
        break;
      }
      if (typeof bd.followers_count === "number") followers = bd.followers_count;
      if (typeof bd.media_count === "number") mediaCount = bd.media_count;

      const batchItems = (bd.media?.data ?? []).map(normalizeMediaItem);
      pagesFetched += 1;
      collected.push(...batchItems);

      const nextAfter = bd.media?.paging?.cursors?.after;
      // business_discovery omits `next` link; only mark complete on empty batch or valid paging object without `after`
      if (batchItems.length === 0 || (bd.media?.paging && !nextAfter) || (nextAfter && nextAfter === afterCursor)) {
        complete = true;
        break;
      }
      if (!nextAfter) {
        warning = `Paging Meta tidak lengkap pada halaman ${page + 1} bulan ${month}.`;
        break;
      }
      if (!VALID_GRAPH_CURSOR.test(nextAfter)) {
        warning = `Cursor paging Meta tidak valid pada halaman ${page + 1} bulan ${month}.`;
        break;
      }
      afterCursor = nextAfter;
    } catch {
      warning = `Koneksi timeout pada halaman ${page + 1} bulan ${month}. Data yang sudah ditarik tetap tersimpan.`;
      break;
    } finally {
      clearTimeout(timer);
    }
  }

  // Filter strictly to requested month (UTC/WIB boundary safety)
  const monthItems = collected.filter((p) => (p.date || "").startsWith(month));
  const saved =
    pagesFetched > 0 || monthItems.length > 0
      ? upsertMonthPostsToSqlite(month, monthItems, complete, {
          followers,
          mediaCount,
        })
      : { monthTotal: 0, syncedAt: new Date().toISOString() };

  // Invalidate in-memory feed cache so next GET /api/meta-feed reads fresh SQLite totals.
  cachedFeed = null;

  const updatedDb = readFeedFromSqlite();
  const payloadPosts = updatedDb.posts.filter((p) => (p.date || "").startsWith(month));

  return {
    ok: !rateLimited && (pagesFetched > 0 || complete),
    month,
    fetchedCount: monthItems.length,
    monthTotal: saved.monthTotal,
    pagesFetched,
    complete,
    skippedFromCache: false,
    usagePct,
    syncedAt: saved.syncedAt,
    warning,
    rateLimited,
    posts: payloadPosts,
  };
}

export interface FoundIgPostResult {
  ok: boolean;
  source: "sqlite" | "meta-live" | "not_found";
  code: string;
  username?: string;
  post?: ArchivePost;
  pagesSearched?: number;
  cachedToSqlite?: boolean;
  warning?: string;
}

export function extractIgPostRef(raw: string): { code: string; username?: string; mediaHint: "reel" | "post" } | null {
  const input = (raw || "").trim();
  if (!input) return null;
  if (/^[A-Za-z0-9_-]{8,16}$/.test(input)) {
    return { code: input, mediaHint: "post" };
  }
  const m = input.match(/instagram\.com\/(?:([A-Za-z0-9._]{2,40})\/)?(p|reel|reels|tv)\/([A-Za-z0-9_-]{5,30})/i);
  if (!m) return null;
  const rawUser = m[1] ? m[1].replace(/^@+/, "").toLowerCase() : "";
  const username = rawUser && !["p", "reel", "reels", "tv", "share"].includes(rawUser) ? rawUser : undefined;
  return {
    code: m[3],
    username,
    mediaHint: m[2].toLowerCase().startsWith("reel") ? "reel" : "post",
  };
}

function matchesPostCode(post: ArchivePost, code: string): boolean {
  if (post.code === code) return true;
  const m = (post.permalink || "").match(/\/(?:p|reel|reels|tv)\/([A-Za-z0-9_-]{5,30})(?:[/?#]|$)/i);
  return m?.[1] === code;
}

const VALID_GRAPH_CURSOR = /^[A-Za-z0-9_=-]{1,512}$/;
const inflightPostLookups = new Map<string, Promise<FoundIgPostResult>>();

export async function findAndCacheIgPost(
  codeOrUrl: string,
  options: { candidateHandles?: string[]; maxPages?: number } = {},
): Promise<FoundIgPostResult> {
  const ref = extractIgPostRef(codeOrUrl);
  if (!ref) {
    return { ok: false, source: "not_found", code: codeOrUrl.trim().slice(0, 32), warning: "Format tautan/shortcode Instagram tidak valid." };
  }
  const key = `${ref.code}|${ref.username ?? ""}|${(options.candidateHandles ?? []).join(",")}|${options.maxPages ?? ""}`;
  const pending = inflightPostLookups.get(key);
  if (pending) return pending;
  const run = doFindAndCacheIgPost(ref, options).finally(() => {
    if (inflightPostLookups.get(key) === run) inflightPostLookups.delete(key);
  });
  inflightPostLookups.set(key, run);
  return run;
}

// ponytail: 1x paginated Meta business_discovery lookup + single-row SQLite upsert avoids repeat quota burn and never touches ig_sync_meta.
async function doFindAndCacheIgPost(
  ref: { code: string; username?: string; mediaHint: "reel" | "post" },
  options: { candidateHandles?: string[]; maxPages?: number },
): Promise<FoundIgPostResult> {
  const code = ref.code;

  // 1. Indexed single-row SQLite lookup first (strict case-sensitive shortcode)
  const exactRow = getPostByCodeFromSqlite(code);
  if (exactRow) {
    const ownerMatch = (exactRow.permalink || "").match(/instagram\.com\/([A-Za-z0-9._]+)\/(?:p|reel|reels|tv)\//i);
    return {
      ok: true,
      source: "sqlite",
      code: exactRow.code,
      username: ownerMatch?.[1]?.toLowerCase() || "surabaya",
      post: exactRow,
      pagesSearched: 0,
      cachedToSqlite: false,
    };
  }

  // 2. Paginate Meta Graph API business_discovery (strictly READ-ONLY)
  const creds = await readBridgeToken();
  if (!creds) {
    return {
      ok: false,
      source: "not_found",
      code,
      warning: "Kredensial Meta tidak tersedia di lingkungan ini dan postingan belum ada di SQLite lokal.",
    };
  }

  const maxPages = Math.min(Math.max(options.maxPages ?? 8, 1), 10);
  const globalPageCap = 12;
  const handles = Array.from(
    new Set(
      [ref.username, ...(options.candidateHandles ?? []), ...DEFAULT_DISCOVERY_HANDLES]
        .map((h) => (h || "").replace(/^@+/, "").trim().toLowerCase())
        .filter((h) => /^[a-z0-9._]{2,40}$/.test(h)),
    ),
  );

  let totalPages = 0;
  let lastWarning: string | undefined;

  for (const handle of handles) {
    if (totalPages >= globalPageCap) break;
    let afterCursor = "";
    for (let page = 0; page < maxPages && totalPages < globalPageCap; page++) {
      if (afterCursor && !VALID_GRAPH_CURSOR.test(afterCursor)) break;
      const mediaSpec = afterCursor
        ? `media.after(${afterCursor}).limit(100)`
        : "media.limit(100)";
      const fields = `business_discovery.username(${handle}){username,followers_count,media_count,${mediaSpec}{id,caption,media_type,media_url,thumbnail_url,permalink,timestamp,like_count,comments_count,view_count}}`;
      const url = `https://graph.facebook.com/${GRAPH_VERSION}/${creds.igUserId}?fields=${encodeURIComponent(fields)}&access_token=${encodeURIComponent(creds.token)}`;

      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 11000);
      try {
        const res = await fetch(url, { signal: ctrl.signal, cache: "no-store" });
        const json = (await res.json().catch(() => null)) as {
          error?: { code?: number };
          business_discovery?: {
            username?: string;
            followers_count?: number;
            media_count?: number;
            media?: {
              data?: RawIgMedia[];
              paging?: { cursors?: { after?: string } };
            };
          };
        } | null;

        if (!res.ok || json?.error) {
          if (json?.error?.code && RATE_LIMIT_CODES.has(json.error.code)) {
            return {
              ok: false,
              source: "not_found",
              code,
              pagesSearched: totalPages,
              warning: `Limit Meta Graph API tercapai (kode ${json.error.code}).`,
            };
          }
          lastWarning = `Graph API HTTP ${res.status} saat mencari di @${handle}.`;
          break;
        }
        const bd = json?.business_discovery;
        if (!bd) break;
        totalPages += 1;

        const batch = (bd.media?.data ?? []).map(normalizeMediaItem);
        const hit = batch.find((p) => matchesPostCode(p, code));
        if (hit) {
          const resolvedUser = (bd.username || handle).toLowerCase();
          // Single-row upsert ONLY for @surabaya; never touch ig_sync_meta
          let cachedToSqlite = false;
          if (resolvedUser === "surabaya") {
            upsertSinglePostToSqlite(hit);
            cachedFeed = null;
            cachedToSqlite = true;
          }
          return {
            ok: true,
            source: "meta-live",
            code: hit.code,
            username: resolvedUser,
            post: hit,
            pagesSearched: totalPages,
            cachedToSqlite,
          };
        }

        const nextAfter = bd.media?.paging?.cursors?.after || "";
        if (!nextAfter || nextAfter === afterCursor || !VALID_GRAPH_CURSOR.test(nextAfter) || batch.length === 0) {
          break;
        }
        afterCursor = nextAfter;
      } catch {
        lastWarning = `Koneksi Graph API terhenti saat memeriksa @${handle}.`;
        break;
      } finally {
        clearTimeout(timer);
      }
    }
  }

  return {
    ok: false,
    source: "not_found",
    code,
    pagesSearched: totalPages,
    warning: lastWarning || `Postingan ${code} tidak ditemukan dalam ${totalPages} halaman Meta (${handles.map((h) => `@${h}`).join(", ")}).`,
  };
}

function buildFeedFallback(archive: ArchivePost[], warning: string): FeedSyncPayload {
  const sorted = [...archive].sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  return {
    ok: true,
    source: "archive",
    storage: "sqlite",
    account: "@surabaya",
    followers: BRAND_INFO.followersArchive,
    mediaCount: BRAND_INFO.mediaCountArchive,
    fetchedAt: new Date().toISOString(),
    pagesFetched: 0,
    hasMore: false,
    warning,
    posts: sorted,
    analytics: computeFeedAnalytics(sorted, BRAND_INFO.followersArchive),
  };
}

function buildFallbackPayload(warning: string): LiveIgPayload {
  return {
    ok: true,
    source: "fallback",
    account: "@surabaya",
    followers: BRAND_INFO.followersArchive,
    mediaCount: BRAND_INFO.mediaCountArchive,
    fetchedAt: new Date().toISOString(),
    warning,
    posts: getArchivePosts().slice(0, 12),
  };
}
