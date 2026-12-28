import "server-only";
import { promises as fs } from "node:fs";
import type { ArchivePost } from "@/types/studio";

const META_CRED_PATH = "/home/arya/meta_credentials.json";
const GRAPH_VERSION = "v22.0";
const BRIDGE_IG_USER_ID = "17841427561725543";
const CACHE_TTL_MS = 2 * 60 * 60 * 1000;

export type IgRefTopicCategory =
  | "semua"
  | "kota"
  | "wisata"
  | "transportasi"
  | "kuliner"
  | "event"
  | "edukasi";

export interface IgRefAccountPreset {
  username: string;
  label: string;
  category: Exclude<IgRefTopicCategory, "semua">;
}

export const IG_REF_CATEGORIES: Array<{
  id: IgRefTopicCategory;
  label: string;
  keywords: string[];
}> = [
  { id: "semua", label: "Semua Topik", keywords: [] },
  {
    id: "kota",
    label: "Kota & Pelayanan",
    keywords: ["pemkot", "layanan", "ktp", "kk", "bpbd", "banjir", "hujan", "kesehatan", "puskesmas", "pajak", "beasiswa", "info"],
  },
  {
    id: "wisata",
    label: "Wisata & Heritage",
    keywords: ["wisata", "kota lama", "tugu", "museum", "taman", "kenjeran", "kalimas", "heritage", "nyore", "liburan"],
  },
  {
    id: "transportasi",
    label: "Transportasi & Lalin",
    keywords: ["bus", "suroboyo bus", "feeder", "wira wiri", "lalin", "macet", "parkir", "jalan", "dishub", "rute"],
  },
  {
    id: "kuliner",
    label: "Kuliner & UMKM",
    keywords: ["kuliner", "makan", "jajan", "swk", "umkm", "kopi", "pasar", "promo", "murah"],
  },
  {
    id: "event",
    label: "Event & Pemuda",
    keywords: ["event", "konser", "festival", "lomba", "olahraga", "car free day", "cfd", "persebay", "komunitas"],
  },
  {
    id: "edukasi",
    label: "Edukasi & Lingkungan",
    keywords: ["sampah", "pilah", "lingkungan", "hijau", "pohon", "sekolah", "kampus", "literasi", "edukasi"],
  },
];

export const IG_REF_PRESETS: IgRefAccountPreset[] = [
  { username: "lovesuroboyo", label: "@lovesuroboyo", category: "wisata" },
  { username: "aslisuroboyo", label: "@aslisuroboyo", category: "kota" },
  { username: "ini_surabaya", label: "@ini_surabaya", category: "kota" },
  { username: "disbudporaparsby", label: "@disbudporaparsby", category: "wisata" },
  { username: "dishubsurabaya", label: "@dishubsurabaya", category: "transportasi" },
  { username: "eventsurabaya", label: "@eventsurabaya", category: "event" },
  { username: "surabayafoodies", label: "@surabayafoodies", category: "kuliner" },
  { username: "surabaya_eatery", label: "@surabaya_eatery", category: "kuliner" },
  { username: "infoseputarsurabaya", label: "@infoseputarsurabaya", category: "kota" },
  { username: "surabayasparkling", label: "@surabayasparkling", category: "wisata" },
  { username: "humas_pemkot_sby", label: "@humas_pemkot_sby", category: "kota" },
  { username: "kemenkomdigi", label: "@kemenkomdigi", category: "edukasi" },
  { username: "dispusip.surabaya", label: "@dispusip.surabaya", category: "edukasi" },
  { username: "dinkes.surabaya", label: "@dinkes.surabaya", category: "kota" },
  { username: "dlhsurabaya", label: "@dlhsurabaya", category: "edukasi" },
];

export interface IgRefSlide {
  id: string;
  mediaType: "image" | "video";
  url: string;
  thumbUrl: string;
}

export interface IgRefPost extends ArchivePost {
  username: string;
  accountLabel: string;
  engagement: number;
  aspectRatio: "4:5" | "9:16" | "1:1";
  slides: IgRefSlide[];
  hasMotionSlide: boolean;
  hasPlayableVideo: boolean;
}

export interface IgRefResponse {
  ok: boolean;
  source: "live" | "cache" | "fallback";
  mode: "auto" | "account";
  resolvedCategory: IgRefTopicCategory;
  accounts: Array<{ username: string; followers: number }>;
  posts: IgRefPost[];
  fetchedAt: string;
  warning?: string;
}

interface RawIgChild {
  id?: string;
  media_type?: string;
  media_url?: string;
  thumbnail_url?: string;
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
  children?: { data?: RawIgChild[] };
}

const accountCache = new Map<
  string,
  { expiresAt: number; followers: number; posts: IgRefPost[]; fetchedAt: string }
>();
const inflightAccount = new Map<
  string,
  Promise<{ ok: boolean; followers: number; posts: IgRefPost[]; error?: string }>
>();

export function isAllowedInstagramMediaUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== "https:") return false;
    if (u.username || u.password) return false;
    if (u.port && u.port !== "443") return false;
    const h = u.hostname.toLowerCase();
    return (
      h.endsWith(".cdninstagram.com") ||
      h.endsWith(".fbcdn.net") ||
      h === "scontent.cdninstagram.com"
    );
  } catch {
    return false;
  }
}

async function readBridgeToken(): Promise<{ token: string; igUserId: string } | null> {
  try {
    const raw = await fs.readFile(META_CRED_PATH, "utf8");
    const creds = JSON.parse(raw) as {
      user_access_token_permanent?: string;
      accounts?: Array<{ ig_user_id?: string; ig_username?: string; page_access_token?: string }>;
    };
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

export function sanitizeIgUsername(raw: string): string {
  return raw
    .trim()
    .replace(/^@+/, "")
    .replace(/[^a-zA-Z0-9._]/g, "")
    .toLowerCase()
    .slice(0, 40);
}

function normalizeRefMedia(username: string, m: RawIgMedia): IgRefPost {
  const caption = (m.caption ?? "").trim();
  const firstLine = caption.split(/\r?\n/)[0] || `Konten @${username}`;
  const mt = (m.media_type ?? "IMAGE").toLowerCase();
  const rawChildren = m.children?.data ?? [];

  const normalizedType: ArchivePost["mediaType"] =
    mt.includes("video") || mt.includes("reel")
      ? "reel"
      : mt.includes("carousel") || rawChildren.length > 1
        ? "carousel"
        : "photo";

  const slides: IgRefSlide[] =
    rawChildren.length > 0
      ? rawChildren
          .map((ch, idx) => {
            const isVid = (ch.media_type || "").toLowerCase().includes("video");
            const url = ch.media_url || ch.thumbnail_url || "";
            const thumbUrl = ch.thumbnail_url || ch.media_url || "";
            return {
              id: ch.id || `${m.id || username}-s${idx + 1}`,
              mediaType: (isVid ? "video" : "image") as "image" | "video",
              url,
              thumbUrl,
            };
          })
          .filter((s) => Boolean(s.url || s.thumbUrl))
      : [
          {
            id: m.id || `${username}-s1`,
            mediaType: (normalizedType === "reel" ? "video" : "image") as "image" | "video",
            url: m.media_url || m.thumbnail_url || "",
            thumbUrl: m.thumbnail_url || m.media_url || "",
          },
        ].filter((s) => Boolean(s.url || s.thumbUrl));

  const likes = Number(m.like_count ?? 0);
  const comments = Number(m.comments_count ?? 0);
  const permalink = m.permalink ?? `https://www.instagram.com/${username}/`;
  const codeMatch = permalink.match(/\/(?:p|reel)\/([^/?#]+)/);
  const hasMotionSlide = normalizedType === "carousel" && slides.some((s) => s.mediaType === "video");
  const hasPlayableVideo = Boolean(
    (normalizedType === "reel" && m.media_url) || slides.some((s) => s.mediaType === "video" && s.url && s.url !== s.thumbUrl),
  );
  const aspectRatio: "4:5" | "9:16" | "1:1" =
    normalizedType === "reel" ? "9:16" : "4:5";

  const primaryThumb = m.thumbnail_url || m.media_url || slides[0]?.thumbUrl || "";
  const primaryFull = m.media_url || m.thumbnail_url || slides[0]?.url || "";

  return {
    code: codeMatch?.[1] ?? m.id ?? `${username}-${Date.now()}`,
    date: (m.timestamp ?? "").slice(0, 10),
    mediaType: normalizedType,
    title: String(firstLine).slice(0, 120),
    caption: caption.slice(0, 1200),
    likes,
    comments,
    plays: null,
    thumb: primaryThumb,
    full: primaryFull,
    permalink,
    source: "live",
    username,
    accountLabel: `@${username}`,
    engagement: likes + comments * 5,
    aspectRatio,
    slides,
    hasMotionSlide,
    hasPlayableVideo,
  };
}

async function fetchSingleAccount(
  username: string,
  limit: number,
  forceRefresh: boolean,
): Promise<{ ok: boolean; followers: number; posts: IgRefPost[]; cached?: boolean; error?: string }> {
  const clean = sanitizeIgUsername(username);
  if (!clean) {
    return { ok: false, followers: 0, posts: [], error: "Username Instagram tidak valid." };
  }

  if (!forceRefresh) {
    const hit = accountCache.get(clean);
    if (hit && hit.expiresAt > Date.now()) {
      return { ok: true, followers: hit.followers, posts: hit.posts, cached: true };
    }
  }

  const existingInflight = inflightAccount.get(clean);
  if (existingInflight) return existingInflight;

  const run = (async () => {
    const creds = await readBridgeToken();
    if (!creds) {
      return {
        ok: false,
        followers: 0,
        posts: [],
        error: "Kredensial Meta lokal tidak tersedia.",
      };
    }

    const fields = `business_discovery.username(${clean}){username,followers_count,media.limit(${limit}){id,caption,media_type,media_url,thumbnail_url,permalink,timestamp,like_count,comments_count,children{id,media_type,media_url,thumbnail_url}}}`;
    const url = `https://graph.facebook.com/${GRAPH_VERSION}/${creds.igUserId}?fields=${encodeURIComponent(fields)}&access_token=${encodeURIComponent(creds.token)}`;

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 9500);
    try {
      const res = await fetch(url, { signal: ctrl.signal, cache: "no-store" });
      const json = (await res.json().catch(() => ({}))) as {
        business_discovery?: {
          username?: string;
          followers_count?: number;
          media?: { data?: RawIgMedia[] };
        };
        error?: { message?: string };
      };
      if (!res.ok || !json.business_discovery) {
        const msg = json.error?.message || `Akun @${clean} tidak ditemukan atau bukan akun Bisnis/Kreator.`;
        return { ok: false, followers: 0, posts: [], error: msg };
      }

      const followers = Number(json.business_discovery.followers_count ?? 0);
      const posts = (json.business_discovery.media?.data ?? []).map((m) =>
        normalizeRefMedia(clean, m),
      );
      accountCache.set(clean, {
        expiresAt: Date.now() + CACHE_TTL_MS,
        followers,
        posts,
        fetchedAt: new Date().toISOString(),
      });
      return { ok: true, followers, posts, cached: false };
    } catch {
      return { ok: false, followers: 0, posts: [], error: `Gagal menghubungi Instagram untuk @${clean}.` };
    } finally {
      clearTimeout(timer);
    }
  })().finally(() => {
    inflightAccount.delete(clean);
  });

  inflightAccount.set(clean, run);
  return run;
}

function inferCategoryFromQuery(query: string): IgRefTopicCategory {
  const q = query.toLowerCase();
  if (!q) return "semua";
  for (const cat of IG_REF_CATEGORIES) {
    if (cat.id === "semua") continue;
    if (cat.keywords.some((kw) => q.includes(kw))) return cat.id;
  }
  return "semua";
}

export async function fetchIgReferencePosts(opts: {
  username?: string;
  query?: string;
  category?: IgRefTopicCategory;
  customAccounts?: string[];
  sort?: "trending" | "latest";
  refresh?: boolean;
}): Promise<IgRefResponse> {
  const cleanUser = sanitizeIgUsername(opts.username || "");
  const query = (opts.query || "").trim().toLowerCase();
  const sort = opts.sort === "latest" ? "latest" : "trending";
  const forceRefresh = Boolean(opts.refresh);

  const requestedCat = opts.category && opts.category !== "semua" ? opts.category : inferCategoryFromQuery(query);
  let targets: string[];
  if (cleanUser) {
    targets = [cleanUser];
  } else if (requestedCat !== "semua") {
    const catAccounts = IG_REF_PRESETS.filter((p) => p.category === requestedCat).map((p) => p.username);
    const extras = (opts.customAccounts ?? []).map(sanitizeIgUsername).filter(Boolean).slice(0, 3);
    targets = Array.from(new Set([...catAccounts, ...extras, "lovesuroboyo", "aslisuroboyo"])).slice(0, 6);
  } else {
    const extras = (opts.customAccounts ?? []).map(sanitizeIgUsername).filter(Boolean).slice(0, 3);
    targets = Array.from(
      new Set([
        "lovesuroboyo",
        "aslisuroboyo",
        "ini_surabaya",
        "disbudporaparsby",
        "dishubsurabaya",
        "eventsurabaya",
        "surabayafoodies",
        ...extras,
      ]),
    ).slice(0, 8);
  }

  const limitPerAccount = cleanUser ? 20 : 8;

  const results = await Promise.all(
    targets.map(async (u) => ({
      username: u,
      res: await fetchSingleAccount(u, limitPerAccount, forceRefresh),
    })),
  );

  const accounts: Array<{ username: string; followers: number }> = [];
  let allPosts: IgRefPost[] = [];
  const errors: string[] = [];
  let anyLive = false;
  let allCached = true;

  for (const item of results) {
    if (item.res.ok) {
      accounts.push({ username: item.username, followers: item.res.followers });
      allPosts.push(...item.res.posts);
      if (!item.res.cached) {
        anyLive = true;
        allCached = false;
      }
    } else if (item.res.error) {
      allCached = false;
      errors.push(item.res.error);
    }
  }

  if (query) {
    const tokens = query.split(/\s+/).filter(Boolean);
    allPosts = allPosts.filter((p) => {
      const hay = `${p.title} ${p.caption} ${p.username}`.toLowerCase();
      return tokens.every((t) => hay.includes(t));
    });
  }

  if (sort === "latest") {
    allPosts.sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  } else {
    allPosts.sort((a, b) => b.engagement - a.engagement);
  }

  return {
    ok: allPosts.length > 0 || errors.length === 0,
    source: anyLive ? "live" : allCached && accounts.length > 0 ? "cache" : "fallback",
    mode: cleanUser ? "account" : "auto",
    resolvedCategory: requestedCat,
    accounts,
    posts: allPosts.slice(0, 36),
    fetchedAt: new Date().toISOString(),
    warning:
      errors.length > 0 && accounts.length === 0
        ? errors[0]
        : undefined,
  };
}
