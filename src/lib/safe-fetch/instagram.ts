import "server-only";
import {
  ALLOWED_PORTS,
  decodeHtmlEntities,
  extractMetaTag,
  isBlockedHostname,
  isSafeUnicodeScalar,
  sanitizeUntrustedText,
  stripHtmlText,
} from "./guards";
import { isAllowedVisionMediaUrl, safeFetchBytes } from "./media";

export interface SafeIgEmbedResult {
  ok: boolean;
  code: string;
  username: string;
  mediaType: "reel" | "carousel" | "photo";
  likes: number;
  comments: number;
  plays: number | null;
  caption: string;
  displayUrl?: string;
  videoUrl?: string;
  permalink: string;
  error?: string;
}

function unescapeEmbeddedJsonString(raw: string, isHtmlAttr = false): string {
  // Single-pass unescape supporting single (\/), double (\\/), and triple-backslash (\\\/) IG embed escapes.
  const unescaped = raw.replace(
    /\\\\\\(\/)|\\\\(u[0-9a-f]{4}|n|r|t|"|\/|\\)|\\(u[0-9a-f]{4}|n|r|t|"|\/|\\)/gi,
    (_, tSlash?: string, dTok?: string, sTok?: string) => {
      if (tSlash) return "/";
      const tok = (dTok || sTok || "").toLowerCase();
      if (tok.startsWith("u")) {
        const cp = parseInt(tok.slice(1), 16);
        return isSafeUnicodeScalar(cp) ? String.fromCodePoint(cp) : "";
      }
      if (tok === "n") return "\n";
      if (tok === "r") return "";
      if (tok === "t") return " ";
      if (tok === '"') return '"';
      if (tok === "/") return "/";
      if (tok === "\\") return "\\";
      return "";
    },
  );
  return isHtmlAttr ? decodeHtmlEntities(unescaped) : unescaped;
}

function extractIgShortcodeForEmbed(urlOrCode: string): string | null {
  const s = (urlOrCode || "").trim();
  if (!s) return null;
  if (/^[A-Za-z0-9_-]{5,30}$/.test(s)) return s;
  const m = s.match(/instagram\.com\/(?:[A-Za-z0-9._-]+\/)?(?:reel|reels|p|tv)\/([A-Za-z0-9_-]{5,30})/i);
  return m ? m[1] : null;
}

function extractEmbeddedJsonField(html: string, key: string, maxLen = 8000): string | null {
  // Deterministic linear scanner supporting both plain JSON ("k":"v") and double-escaped (\"k\":\"v\")
  const markers = [`\\"${key}\\":\\"`, `"${key}":"`];
  for (const marker of markers) {
    const isEsc = marker.startsWith("\\");
    let pos = 0;
    while (pos < html.length) {
      const idx = html.indexOf(marker, pos);
      if (idx === -1) break;
      const start = idx + marker.length;
      let out = "";
      let i = start;
      const limit = Math.min(html.length, start + maxLen);
      let closed = false;
      while (i < limit) {
        if (isEsc) {
          if (html[i] === "\\" && html[i + 1] === '"') {
            closed = true;
            break;
          }
          if (html[i] === "\\" && html[i + 1] === "\\") {
            out += html.slice(i, i + 2);
            i += 2;
            continue;
          }
        } else {
          if (html[i] === '"') {
            closed = true;
            break;
          }
          if (html[i] === "\\") {
            out += html.slice(i, i + 2);
            i += 2;
            continue;
          }
        }
        out += html[i];
        i += 1;
      }
      if (closed && out.length > 0) return out;
      pos = start;
    }
  }
  return null;
}

function validateAllowedIgCdnUrl(raw?: string, isHtmlAttr = false): string | undefined {
  if (!raw) return undefined;
  const cleaned = unescapeEmbeddedJsonString(raw, isHtmlAttr).trim();
  try {
    const u = new URL(cleaned);
    if (!isAllowedVisionMediaUrl(u)) return undefined;
    if (u.hostname.toLowerCase().endsWith(".pinimg.com")) return undefined;
    if (u.pathname.includes("\\")) return undefined;
    return u.toString();
  } catch {
    return undefined;
  }
}

function parseCompactCount(raw: string): number {
  const cleaned = raw.trim().toLowerCase().replace(/\s+/g, "");
  const suffix = cleaned.match(/^([\d.,]+)([km])$/);
  if (suffix) {
    const num = Number(suffix[1].replace(/,/g, "."));
    if (!Number.isFinite(num)) return 0;
    return Math.round(num * (suffix[2] === "m" ? 1_000_000 : 1_000));
  }
  return Number(cleaned.replace(/[^\d]/g, "")) || 0;
}

export async function safeFetchIgEmbed(urlOrCode: string): Promise<SafeIgEmbedResult> {
  const code = extractIgShortcodeForEmbed(urlOrCode);
  if (!code) {
    return {
      ok: false,
      code: "",
      username: "",
      mediaType: "photo",
      likes: 0,
      comments: 0,
      plays: null,
      caption: "",
      permalink: "",
      error: "Kode atau tautan Instagram tidak valid.",
    };
  }

  const permalink = `https://www.instagram.com/p/${code}/`;
  const allowIgHost = (u: URL) =>
    u.protocol === "https:" &&
    !u.username &&
    !u.password &&
    ALLOWED_PORTS.has(u.port) &&
    (u.hostname.toLowerCase() === "www.instagram.com" || u.hostname.toLowerCase() === "instagram.com");

  const candidates = [
    `https://www.instagram.com/reel/${code}/embed/captioned/`,
    `https://www.instagram.com/p/${code}/embed/captioned/`,
  ];

  let body = "";
  let lastErr = "Halaman embed Instagram tidak tersedia.";
  for (const embedUrl of candidates) {
    const res = await safeFetchBytes(embedUrl, {
      maxBytes: 512 * 1024,
      timeoutMs: 8000,
      allowTruncate: true,
      allowHost: allowIgHost,
      headers: {
        // Non-browser UA receives SSR embed HTML with gql_data/EmbeddedMediaImage/video_url
        "User-Agent": "curl/8.5.0",
        Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "id-ID,id;q=0.9,en;q=0.8",
      },
    });
    if (!res.ok) {
      lastErr = res.error || lastErr;
      continue;
    }
    const htmlText = res.bytes.toString("utf8");
    if (
      htmlText.includes("EmbeddedMediaImage") ||
      htmlText.includes("video_url") ||
      htmlText.includes("shortcode_media")
    ) {
      body = htmlText;
      break;
    }
  }

  if (!body) {
    // Optional local Camoucat browser fallback for JS/anti-bot IG embed walls
    const browserEmbed = await safeBrowserIgEmbed(code);
    if (browserEmbed && browserEmbed.ok && browserEmbed.html) {
      body = browserEmbed.html;
    }
  }

  if (!body) {
    return {
      ok: false,
      code,
      username: "",
      mediaType: "photo",
      likes: 0,
      comments: 0,
      plays: null,
      caption: "",
      permalink,
      error: lastErr,
    };
  }

  const userMatch =
    body.match(/class="UsernameText"[^>]*>([^<]{1,60})</i) ||
    body.match(/\\?"username\\?":\\?"([A-Za-z0-9._]{1,60})\\?"/i);
  const username = sanitizeUntrustedText((userMatch?.[1] || "").replace(/^@+/, "")).slice(0, 60);

  const likesMatch =
    body.match(/edge_liked_by\\?":\{\\?"count\\?":(\d+)\}/) ||
    body.match(/class="HoverCardStatus"[\s\S]{0,200}?([\d.,]+\s*[kKmM]?)\s+(?:likes?|suka)/i);
  const commentsMatch = body.match(/edge_media_to_comment\\?":\{\\?"count\\?":(\d+)\}/);
  const viewsMatch = body.match(/video_view_count\\?":(\d+)/);

  const rawCapField = (() => {
    const idx = body.indexOf("edge_media_to_caption");
    return idx === -1 ? null : extractEmbeddedJsonField(body.slice(idx, idx + 12000), "text", 8000);
  })();
  let caption = rawCapField ? unescapeEmbeddedJsonString(rawCapField, false) : "";
  if (!caption) {
    const capDiv = body.match(/class="Caption"[^>]*>([\s\S]{0,8000}?)<\/div>/i);
    if (capDiv) {
      caption = stripHtmlText(capDiv[1]).slice(0, 1800);
    }
  }
  caption = sanitizeUntrustedText(caption).slice(0, 1800);

  const rawDisplayAttr = body.match(/class="EmbeddedMediaImage"[^>]*\bsrc="([^"]+)"/i)?.[1];
  const rawDisplayJson = rawDisplayAttr ? undefined : extractEmbeddedJsonField(body, "display_url", 2400) ?? undefined;
  const displayUrl = rawDisplayAttr
    ? validateAllowedIgCdnUrl(rawDisplayAttr, true)
    : validateAllowedIgCdnUrl(rawDisplayJson, false);

  // Extract video_url deterministically (no nested regex backtracking, handles double-escaped JSON & \u0026)
  const rawVideoJson = extractEmbeddedJsonField(body, "video_url", 2400) ?? undefined;
  const videoUrl = validateAllowedIgCdnUrl(rawVideoJson, false);

  const isSidecar = /GraphSidecar/.test(body);
  const isVideo = Boolean(videoUrl) || /\\?"is_video\\?":true|GraphVideo/i.test(body);
  const mediaType: SafeIgEmbedResult["mediaType"] = isVideo
    ? "reel"
    : isSidecar
      ? "carousel"
      : "photo";

  const likes = likesMatch ? parseCompactCount(likesMatch[1]) : 0;
  const comments = commentsMatch ? Number(commentsMatch[1]) || 0 : 0;
  const plays = viewsMatch ? Number(viewsMatch[1]) || 0 : null;

  if (!displayUrl && !videoUrl && !caption) {
    return {
      ok: false,
      code,
      username,
      mediaType,
      likes,
      comments,
      plays,
      caption: "",
      permalink,
      error: "Postingan IG mungkin privat atau dibatasi oleh Instagram.",
    };
  }

  return {
    ok: true,
    code,
    username,
    mediaType,
    likes,
    comments,
    plays,
    caption,
    displayUrl,
    videoUrl,
    permalink: isVideo ? `https://www.instagram.com/reel/${code}/` : permalink,
  };
}

export interface SafeWebSearchResult {
  title: string;
  link: string;
  snippet: string;
  source: string;
}

export interface SafeIgProfileResult {
  ok: boolean;
  handle: string;
  fullName: string;
  bio: string;
  followers: number | string | null;
  following: number | string | null;
  postsCount: number | string | null;
  isVerified: boolean;
  isPrivate: boolean;
  profilePicUrl: string;
  bioLinks: Array<{ title: string; url: string }>;
  posts: Array<{
    code: string;
    mediaType: "photo" | "carousel" | "reel";
    permalink: string;
    caption: string;
    displayUrl: string;
    alt: string;
  }>;
  error?: string;
}

export function getLocalBrowserConfig(): { baseUrl: string; key: string } | null {
  const baseUrl = (process.env.SVS_BROWSER_URL || "").trim().replace(/\/+$/, "");
  const key = (process.env.SVS_BROWSER_KEY || "").trim();
  if (!baseUrl || !key) return null;
  try {
    const u = new URL(baseUrl);
    const isLoopback = u.hostname === "127.0.0.1" || u.hostname === "localhost" || u.hostname === "[::1]";
    if (!isLoopback || u.username || u.password || (u.protocol !== "http:" && u.protocol !== "https:")) {
      return null;
    }
    return { baseUrl: `${u.protocol}//${u.host}`, key };
  } catch {
    return null;
  }
}

export async function callLocalBrowserSidecar<T>(
  endpoint: "/ig-profile" | "/ig-embed" | "/browse" | "/search",
  payload: Record<string, unknown>,
  timeoutMs = 30_000,
): Promise<T | null> {
  const cfg = getLocalBrowserConfig();
  if (!cfg) return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${cfg.baseUrl}${endpoint}`, {
      method: "POST",
      redirect: "error",
      signal: ctrl.signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${cfg.key}`,
      },
      body: JSON.stringify(payload),
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function safeBrowserIgProfile(handle: string): Promise<SafeIgProfileResult | null> {
  const clean = handle.trim().replace(/^@+/, "");
  if (!/^[A-Za-z0-9._]{1,30}$/.test(clean)) return null;
  const raw = await callLocalBrowserSidecar<SafeIgProfileResult>("/ig-profile", { handle: clean }, 32_000);
  if (!raw || !raw.ok) return null;
  const bioLinks: Array<{ title: string; url: string }> = [];
  for (const bl of Array.isArray(raw.bioLinks) ? raw.bioLinks.slice(0, 5) : []) {
    try {
      const u = new URL(String(bl?.url || ""));
      if ((u.protocol === "http:" || u.protocol === "https:") && !u.username && !u.password && ALLOWED_PORTS.has(u.port) && !isBlockedHostname(u.hostname)) {
        bioLinks.push({
          title: sanitizeUntrustedText(String(bl?.title || "")).slice(0, 80),
          url: sanitizeUntrustedText(u.toString()).slice(0, 300),
        });
      }
    } catch {
      continue;
    }
  }
  const posts: SafeIgProfileResult["posts"] = [];
  for (const p of Array.isArray(raw.posts) ? raw.posts.slice(0, 12) : []) {
    const code = String(p?.code || "").trim();
    if (!/^[A-Za-z0-9_-]{6,32}$/.test(code)) continue;
    const mediaType = p?.mediaType === "reel" ? "reel" : p?.mediaType === "carousel" ? "carousel" : "photo";
    const displayUrl = validateAllowedIgCdnUrl(String(p?.displayUrl || ""), false) || "";
    posts.push({
      code,
      mediaType,
      permalink: `https://www.instagram.com/${mediaType === "reel" ? "reel" : "p"}/${code}/`,
      caption: sanitizeUntrustedText(String(p?.caption || "")).slice(0, 320),
      displayUrl,
      alt: sanitizeUntrustedText(String(p?.alt || "")).slice(0, 160),
    });
  }
  return {
    ok: true,
    handle: sanitizeUntrustedText(clean).slice(0, 30),
    fullName: sanitizeUntrustedText(String(raw.fullName || "")).slice(0, 120),
    bio: sanitizeUntrustedText(String(raw.bio || "")).slice(0, 600),
    followers: typeof raw.followers === "number" || typeof raw.followers === "string" ? raw.followers : null,
    following: typeof raw.following === "number" || typeof raw.following === "string" ? raw.following : null,
    postsCount: typeof raw.postsCount === "number" || typeof raw.postsCount === "string" ? raw.postsCount : null,
    isVerified: Boolean(raw.isVerified),
    isPrivate: Boolean(raw.isPrivate),
    profilePicUrl: validateAllowedIgCdnUrl(String(raw.profilePicUrl || ""), false) || "",
    bioLinks,
    posts,
  };
}

export async function safeBrowserIgEmbed(code: string): Promise<{ ok: boolean; html?: string } | null> {
  if (!/^[A-Za-z0-9_-]{6,32}$/.test(code)) return null;
  return callLocalBrowserSidecar<{ ok: boolean; html?: string }>(
    "/ig-embed",
    { url: `https://www.instagram.com/p/${code}/` },
    26_000,
  );
}

export async function safeBrowserWebSearch(
  query: string,
  cap: number,
): Promise<{ ok: boolean; results: SafeWebSearchResult[]; source?: string }> {
  const raw = await callLocalBrowserSidecar<{
    ok: boolean;
    source?: string;
    results?: Array<{ title?: string; url?: string; snippet?: string; source?: string }>;
  }>("/search", { query, maxResults: cap }, 30_000);
  if (!raw || !raw.ok || !Array.isArray(raw.results)) return { ok: false, results: [] };
  const out: SafeWebSearchResult[] = [];
  const seen = new Set<string>();
  for (const it of raw.results) {
    if (out.length >= cap) break;
    const rawLink = String(it.url || "").trim();
    if (!rawLink) continue;
    let u: URL;
    try {
      u = new URL(rawLink);
      if (u.protocol !== "http:" && u.protocol !== "https:") continue;
      if (u.username || u.password) continue;
      if (!ALLOWED_PORTS.has(u.port)) continue;
      if (isBlockedHostname(u.hostname)) continue;
    } catch {
      continue;
    }
    const cleanLink = sanitizeUntrustedText(u.toString());
    if (seen.has(cleanLink)) continue;
    seen.add(cleanLink);
    const title = sanitizeUntrustedText(String(it.title || u.hostname)).slice(0, 180);
    if (!title) continue;
    out.push({
      title,
      link: cleanLink,
      snippet: sanitizeUntrustedText(String(it.snippet || "")).slice(0, 360),
      source: sanitizeUntrustedText(String(it.source || u.hostname.replace(/^www\./i, ""))).slice(0, 80),
    });
  }
  return { ok: out.length > 0, results: out, source: raw.source || "camoucat" };
}

