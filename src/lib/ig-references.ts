import "server-only";
import { promises as fs } from "node:fs";
import type { ArchivePost } from "@/types/studio";

const META_CRED_PATH = "/home/arya/meta_credentials.json";
const GRAPH_VERSION = "v22.0";
const BRIDGE_IG_USER_ID = "17841427561725543";
const CACHE_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours cache per username

export interface IgRefAccountPreset {
  username: string;
  label: string;
  category: "Kota & OPD" | "Komunitas & Wisata" | "Kuliner & Event";
}

export const IG_REF_PRESETS: IgRefAccountPreset[] = [
  { username: "lovesuroboyo", label: "@lovesuroboyo", category: "Komunitas & Wisata" },
  { username: "aslisuroboyo", label: "@aslisuroboyo", category: "Komunitas & Wisata" },
  { username: "ini_surabaya", label: "@ini_surabaya", category: "Komunitas & Wisata" },
  { username: "disbudporaparsby", label: "@disbudporaparsby", category: "Kota & OPD" },
  { username: "dishubsurabaya", label: "@dishubsurabaya", category: "Kota & OPD" },
  { username: "eventsurabaya", label: "@eventsurabaya", category: "Kuliner & Event" },
  { username: "surabayafoodies", label: "@surabayafoodies", category: "Kuliner & Event" },
];

export interface IgRefPost extends ArchivePost {
  username: string;
  accountLabel: string;
  engagement: number;
}

export interface IgRefResponse {
  ok: boolean;
  source: "live" | "cache" | "fallback";
  mode: "auto" | "account";
  accounts: Array<{ username: string; followers: number }>;
  posts: IgRefPost[];
  fetchedAt: string;
  warning?: string;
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
}

const accountCache = new Map<
  string,
  { expiresAt: number; followers: number; posts: IgRefPost[]; fetchedAt: string }
>();
const inflightAccount = new Map<
  string,
  Promise<{ ok: boolean; followers: number; posts: IgRefPost[]; error?: string }>
>();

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
  const normalizedType: ArchivePost["mediaType"] =
    mt.includes("video") || mt.includes("reel")
      ? "reel"
      : mt.includes("carousel")
        ? "carousel"
        : "photo";
  const likes = Number(m.like_count ?? 0);
  const comments = Number(m.comments_count ?? 0);
  const permalink = m.permalink ?? `https://www.instagram.com/${username}/`;
  const codeMatch = permalink.match(/\/(?:p|reel)\/([^/?#]+)/);

  return {
    code: codeMatch?.[1] ?? m.id ?? `${username}-${Date.now()}`,
    date: (m.timestamp ?? "").slice(0, 10),
    mediaType: normalizedType,
    title: String(firstLine).slice(0, 120),
    caption: caption.slice(0, 1200),
    likes,
    comments,
    plays: null,
    thumb: m.thumbnail_url ?? m.media_url ?? "",
    full: m.media_url ?? m.thumbnail_url ?? "",
    permalink,
    source: "live",
    username,
    accountLabel: `@${username}`,
    engagement: likes + comments * 5,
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

    const fields = `business_discovery.username(${clean}){username,followers_count,media.limit(${limit}){id,caption,media_type,media_url,thumbnail_url,permalink,timestamp,like_count,comments_count}}`;
    const url = `https://graph.facebook.com/${GRAPH_VERSION}/${creds.igUserId}?fields=${encodeURIComponent(fields)}&access_token=${encodeURIComponent(creds.token)}`;

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 9000);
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

export async function fetchIgReferencePosts(opts: {
  username?: string;
  query?: string;
  sort?: "trending" | "latest";
  refresh?: boolean;
}): Promise<IgRefResponse> {
  const cleanUser = sanitizeIgUsername(opts.username || "");
  const query = (opts.query || "").trim().toLowerCase();
  const sort = opts.sort === "latest" ? "latest" : "trending";
  const forceRefresh = Boolean(opts.refresh);

  const targets = cleanUser
    ? [cleanUser]
    : ["lovesuroboyo", "aslisuroboyo", "ini_surabaya", "disbudporaparsby", "eventsurabaya"];
  const limitPerAccount = cleanUser ? 24 : 10;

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
      if (item.res.cached) {
        // stay cached
      } else {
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
    accounts,
    posts: allPosts.slice(0, 36),
    fetchedAt: new Date().toISOString(),
    warning:
      errors.length > 0 && accounts.length === 0
        ? errors[0]
        : errors.length > 0
          ? `Sebagian akun gagal dimuat (${errors.length}).`
          : undefined,
  };
}
