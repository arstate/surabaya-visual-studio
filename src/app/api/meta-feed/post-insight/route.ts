import "server-only";
import { promises as fs } from "node:fs";
import { NextResponse } from "next/server";
import { getActiveProfile } from "@/lib/auth";
import { readFeedFromSqlite } from "@/lib/sqlite";
import type { ArchivePost } from "@/types/studio";

export const dynamic = "force-dynamic";

const META_CRED_PATH = "/home/arya/meta_credentials.json";
const GRAPH_VERSION = "v22.0";
const BRIDGE_IG_USER_ID = "17841427561725543";
const DEFAULT_DISCOVERY_ACCOUNTS = ["surabaya", "sapawargasby"];

function parseIgUrl(raw: string): { code: string; usernameFromUrl: string; mediaHint: "reel" | "post" } | null {
  const input = raw.trim();
  if (!input) return null;

  // Bare shortcode support (e.g. DhZeIRnH904)
  if (/^[A-Za-z0-9_-]{6,32}$/.test(input)) {
    return { code: input, usernameFromUrl: "", mediaHint: "post" };
  }

  let parsed: URL;
  try {
    parsed = new URL(input.startsWith("http") ? input : `https://${input}`);
  } catch {
    return null;
  }
  const host = parsed.hostname.toLowerCase();
  if (!host.endsWith("instagram.com") && !host.endsWith("instagr.am")) {
    return null;
  }

  const parts = parsed.pathname.split("/").filter(Boolean);
  // Patterns:
  // /p/<code>/ | /reel/<code>/ | /reels/<code>/ | /tv/<code>/
  // /<username>/p/<code>/ | /<username>/reel/<code>/
  if (parts.length >= 2 && ["p", "reel", "reels", "tv"].includes(parts[0].toLowerCase())) {
    return {
      code: parts[1],
      usernameFromUrl: "",
      mediaHint: parts[0].toLowerCase().startsWith("reel") ? "reel" : "post",
    };
  }
  if (parts.length >= 3 && ["p", "reel", "reels", "tv"].includes(parts[1].toLowerCase())) {
    return {
      code: parts[2],
      usernameFromUrl: parts[0].replace(/^@+/, "").toLowerCase(),
      mediaHint: parts[1].toLowerCase().startsWith("reel") ? "reel" : "post",
    };
  }
  return null;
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

async function resolveFromEmbedPage(
  code: string,
  hint: "reel" | "post",
): Promise<{
  username: string;
  caption: string;
  thumb: string;
  likes: number;
  comments: number;
  mediaType: ArchivePost["mediaType"];
} | null> {
  const pathType = hint === "reel" ? "reel" : "p";
  const url = `https://www.instagram.com/${pathType}/${encodeURIComponent(code)}/embed/captioned/`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: {
        "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
        "Accept-Language": "id-ID,id;q=0.9,en;q=0.8",
      },
      cache: "no-store",
    });
    if (!res.ok) return null;
    const html = await res.text();

    const userMatch =
      html.match(/"owner":\s*\{[^}]*"username":\s*"([a-zA-Z0-9._]+)"/) ||
      html.match(/class="UsernameText"[^>]*>([a-zA-Z0-9._]+)</) ||
      html.match(/instagram\.com\/([a-zA-Z0-9._]+)\/"/);
    const username = userMatch?.[1]?.toLowerCase() || "";

    const imgMatch =
      html.match(/class="EmbeddedMediaImage"[^>]*src="([^"]+)"/) ||
      html.match(/"display_url":\s*"([^"]+)"/);
    const thumb = imgMatch?.[1]?.replace(/\\u0026/g, "&").replace(/&amp;/g, "&") || "";

    const capMatch = html.match(/class="Caption"[^>]*>[\s\S]*?<\/a>([\s\S]*?)<div class="CaptionComments"/);
    const caption = capMatch?.[1]
      ? capMatch[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()
      : "";

    const likeMatch = html.match(/([\d.,]+)\s*(?:likes|suka)/i);
    const likes = likeMatch ? Number(likeMatch[1].replace(/[.,]/g, "")) || 0 : 0;

    const isVideo = /EmbedVideo|video_url|"is_video":\s*true/i.test(html) || hint === "reel";
    return {
      username,
      caption,
      thumb,
      likes,
      comments: 0,
      mediaType: isVideo ? "reel" : "photo",
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function queryBusinessDiscoveryForPost(
  username: string,
  code: string,
): Promise<{ post: ArchivePost; followers: number; username: string } | null> {
  const cleanUser = username.replace(/^@+/, "").toLowerCase();
  if (!/^[a-z0-9._]{2,40}$/.test(cleanUser)) return null;
  const creds = await readBridgeToken();
  if (!creds) return null;

  const fields = `business_discovery.username(${cleanUser}){username,followers_count,media.limit(100){id,caption,media_type,media_url,thumbnail_url,permalink,timestamp,like_count,comments_count,view_count}}`;
  const url = `https://graph.facebook.com/${GRAPH_VERSION}/${creds.igUserId}?fields=${encodeURIComponent(fields)}&access_token=${encodeURIComponent(creds.token)}`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 9500);
  try {
    const res = await fetch(url, { signal: ctrl.signal, cache: "no-store" });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      business_discovery?: {
        username?: string;
        followers_count?: number;
        media?: {
          data?: Array<{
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
          }>;
        };
      };
    };
    const bd = json.business_discovery;
    if (!bd) return null;
    const followers = Number(bd.followers_count || 0);
    const hit = (bd.media?.data || []).find((m) => {
      const mCode = (m.permalink || "").match(/\/(?:p|reel|tv)\/([^/?#]+)/)?.[1];
      return mCode === code || m.id === code;
    });
    if (!hit) return null;
    const mt = (hit.media_type || "IMAGE").toLowerCase();
    const mediaType: ArchivePost["mediaType"] =
      mt.includes("video") || mt.includes("reel")
        ? "reel"
        : mt.includes("carousel")
          ? "carousel"
          : "photo";
    const caption = (hit.caption || "").trim();
    const firstLine = caption.split(/\r?\n/)[0] || `Kiriman @${cleanUser}`;
    return {
      username: bd.username || cleanUser,
      followers,
      post: {
        code,
        date: (hit.timestamp || "").slice(0, 10),
        mediaType,
        title: firstLine.slice(0, 110),
        caption: caption.slice(0, 1200),
        likes: Number(hit.like_count || 0),
        comments: Number(hit.comments_count || 0),
        plays:
          typeof hit.view_count === "number" && Number.isFinite(hit.view_count)
            ? Math.round(hit.view_count)
            : null,
        thumb: hit.thumbnail_url || hit.media_url || "",
        full: hit.media_url || hit.thumbnail_url || "",
        permalink: hit.permalink || `https://www.instagram.com/p/${code}/`,
        source: "live",
      },
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function GET(req: Request) {
  const activeProfile = await getActiveProfile();
  if (!activeProfile) {
    return NextResponse.json(
      { ok: false, error: "Silakan masuk ke profil terlebih dahulu." },
      { status: 401 },
    );
  }

  const { searchParams } = new URL(req.url);
  const rawUrl = (searchParams.get("url") || searchParams.get("code") || "").trim();
  const parsed = parseIgUrl(rawUrl);
  if (!parsed) {
    return NextResponse.json(
      { ok: false, error: "Masukkan link postingan / Reels Instagram yang valid." },
      { status: 400 },
    );
  }

  // 1. Check local SQLite @surabaya archive first
  const { meta, posts } = readFeedFromSqlite();
  const localHit = posts.find(
    (p) =>
      p.code.toLowerCase() === parsed.code.toLowerCase() ||
      (p.permalink || "").includes(`/${parsed.code}`),
  );
  if (localHit) {
    return NextResponse.json({
      ok: true,
      source: "sqlite",
      username: "surabaya",
      followers: meta?.followers || 544151,
      post: localHit,
    });
  }

  // 2. Try embed page to discover owner username & fallback metadata
  const embed = await resolveFromEmbedPage(parsed.code, parsed.mediaHint);

  // 3. Query Meta business_discovery (read-only) across candidate handles
  const candidates = Array.from(
    new Set(
      [parsed.usernameFromUrl, embed?.username, ...DEFAULT_DISCOVERY_ACCOUNTS]
        .map((u) => (u || "").replace(/^@+/, "").trim().toLowerCase())
        .filter(Boolean),
    ),
  );
  for (const handle of candidates) {
    const live = await queryBusinessDiscoveryForPost(handle, parsed.code);
    if (live) {
      return NextResponse.json({
        ok: true,
        source: "live",
        username: live.username,
        followers: live.followers || 100000,
        post: live.post,
      });
    }
  }

  const targetUser = candidates[0] || "surabaya";

  // 4. Fallback to embed metadata if account is non-business or post is older than latest 100
  if (embed && (embed.thumb || embed.caption || embed.likes > 0)) {
    return NextResponse.json({
      ok: true,
      source: "embed",
      username: targetUser,
      followers: targetUser === "surabaya" ? meta?.followers || 544151 : 120000,
      post: {
        code: parsed.code,
        date: new Date().toISOString().slice(0, 10),
        mediaType: embed.mediaType,
        title: (embed.caption.split(/\r?\n/)[0] || `Postingan @${targetUser}`).slice(0, 110),
        caption: embed.caption.slice(0, 1200),
        likes: embed.likes,
        comments: embed.comments,
        plays: null,
        thumb: embed.thumb,
        full: embed.thumb,
        permalink: `https://www.instagram.com/${parsed.mediaHint === "reel" ? "reel" : "p"}/${parsed.code}/`,
        source: "live",
      } satisfies ArchivePost,
    });
  }

  const checkedList = candidates.map((u) => `@${u}`).join(", ");
  return NextResponse.json(
    {
      ok: false,
      error: `Postingan ${parsed.code} tidak ditemukan di ${checkedList}. Jika dari akun lain, gunakan link berformat instagram.com/username/p/${parsed.code}/ atau instagram.com/username/reel/${parsed.code}/.`,
    },
    { status: 404 },
  );
}
