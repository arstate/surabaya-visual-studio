import "server-only";
import dns from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import net from "node:net";

const MAX_REDIRECTS = 4;
const DEFAULT_TIMEOUT_MS = 8000;
const MAX_MEDIA_BYTES = 6 * 1024 * 1024; // 6 MB cap for vision base64
const MAX_HTML_BYTES = 2 * 1024 * 1024; // 2 MB cap for heavy SPA HTML (e.g. Pinterest)
const ALLOWED_PORTS = new Set(["", "80", "443"]);

export interface SafeFetchResult {
  ok: boolean;
  url: string;
  status: number;
  contentType: string;
  bytes: Buffer;
  error?: string;
}

function parseIpv6Hextets(ip: string): number[] | null {
  const clean = ip.trim().toLowerCase().split("%")[0];
  if (!clean || !clean.includes(":")) return null;

  let working = clean;
  // Convert trailing dotted-quad IPv4 (e.g. ::ffff:127.0.0.1 or 64:ff9b::127.0.0.1) to 2 hextets
  const v4Tail = working.match(/:(\d+\.\d+\.\d+\.\d+)$/);
  if (v4Tail) {
    if (!net.isIPv4(v4Tail[1])) return null;
    const octets = v4Tail[1].split(".").map(Number);
    const h1 = ((octets[0] << 8) | octets[1]).toString(16);
    const h2 = ((octets[2] << 8) | octets[3]).toString(16);
    working = `${working.slice(0, working.length - v4Tail[1].length)}${h1}:${h2}`;
  }

  const sides = working.split("::");
  if (sides.length > 2) return null;
  const left = sides[0] ? sides[0].split(":") : [];
  const right = sides.length === 2 && sides[1] ? sides[1].split(":") : [];
  const missing = 8 - (left.length + right.length);
  if ((sides.length === 1 && missing !== 0) || (sides.length === 2 && missing < 1)) {
    return null;
  }
  const full = [...left, ...Array.from({ length: Math.max(0, missing) }, () => "0"), ...right];
  if (full.length !== 8) return null;
  const out: number[] = [];
  for (const part of full) {
    if (!/^[0-9a-f]{1,4}$/.test(part)) return null;
    out.push(parseInt(part, 16));
  }
  return out;
}

function isPrivateIpv4Tuple(a: number, b: number, c: number, d: number): boolean {
  if ([a, b, c, d].some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  if (a === 0 || a === 10 || a === 127) return true; // 0/8, 10/8, 127/8
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64/10
  if (a === 169 && b === 254) return true; // link-local 169.254/16
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16/12
  if (a === 192 && b === 0 && c === 0) return true; // 192.0.0.0/24 IETF protocol
  if (a === 192 && b === 0 && c === 2) return true; // 192.0.2.0/24 TEST-NET-1
  if (a === 192 && b === 168) return true; // 192.168/16
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 benchmarking
  if (a === 198 && b === 51 && c === 100) return true; // TEST-NET-2
  if (a === 203 && b === 0 && c === 113) return true; // TEST-NET-3
  if (a >= 224) return true; // multicast + reserved 240/4
  return false;
}

export function isPrivateOrReservedIp(ip: string): boolean {
  const clean = ip.trim().toLowerCase().split("%")[0];
  if (!clean) return true;

  if (net.isIPv4(clean)) {
    const [a, b, c, d] = clean.split(".").map(Number);
    return isPrivateIpv4Tuple(a, b, c, d);
  }

  const h = parseIpv6Hextets(clean);
  if (!h) return true;

  const isAllZero = h.every((x) => x === 0);
  if (isAllZero) return true; // ::/128
  if (h.slice(0, 7).every((x) => x === 0) && h[7] === 1) return true; // ::1/128
  // Deprecated IPv4-compatible IPv6 ::/96 (e.g. ::127.0.0.1, ::169.254.169.254)
  if (h.slice(0, 6).every((x) => x === 0)) return true;
  // IPv4-translated ::ffff:0:0:0/96 (RFC 2765)
  if (h.slice(0, 4).every((x) => x === 0) && h[4] === 0xffff && h[5] === 0) {
    return isPrivateIpv4Tuple(h[6] >> 8, h[6] & 0xff, h[7] >> 8, h[7] & 0xff);
  }
  // IPv4-mapped ::ffff:0:0/96 (also catches expanded 0:0:0:0:0:ffff:...)
  if (h.slice(0, 5).every((x) => x === 0) && h[5] === 0xffff) {
    return isPrivateIpv4Tuple(h[6] >> 8, h[6] & 0xff, h[7] >> 8, h[7] & 0xff);
  }
  // NAT64 well-known 64:ff9b::/96 & local-use 64:ff9b:1::/48
  if (h[0] === 0x0064 && h[1] === 0xff9b) return true;
  // Discard prefix 100::/64
  if (h[0] === 0x0100 && h[1] === 0 && h[2] === 0 && h[3] === 0) return true;
  // Teredo 2001:0000::/32
  if (h[0] === 0x2001 && h[1] === 0x0000) return true;
  // 6to4 2002::/16 (embeds IPv4 in h[1], h[2])
  if (h[0] === 0x2002) {
    return isPrivateIpv4Tuple(h[1] >> 8, h[1] & 0xff, h[2] >> 8, h[2] & 0xff);
  }
  // ULA fc00::/7
  if ((h[0] & 0xfe00) === 0xfc00) return true;
  // Link-local fe80::/10
  if ((h[0] & 0xffc0) === 0xfe80) return true;
  // Multicast ff00::/8
  if ((h[0] & 0xff00) === 0xff00) return true;

  return false;
}

export function isBlockedHostname(hostname: string): boolean {
  const h = hostname.trim().toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (!h) return true;
  if (
    h === "localhost" ||
    h.endsWith(".localhost") ||
    h.endsWith(".local") ||
    h.endsWith(".internal") ||
    h === "metadata.google.internal"
  ) {
    return true;
  }
  if (net.isIP(h)) {
    return isPrivateOrReservedIp(h);
  }
  return false;
}

export function isPinterestHostname(hostname: string): boolean {
  const h = hostname.trim().toLowerCase().replace(/\.$/, "");
  if (h === "pin.it") return true;
  return /^(?:[a-z0-9-]+\.)*pinterest\.(?:com|co\.[a-z]{2}|com\.[a-z]{2}|[a-z]{2})$/.test(h);
}

interface ResolvedTarget {
  parsed: URL;
  pinnedIp: string;
  pinnedFamily: 4 | 6;
}

async function resolveSafeTarget(rawUrl: string): Promise<ResolvedTarget> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error("URL tidak valid.");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Hanya protokol http/https yang diizinkan.");
  }
  if (parsed.username || parsed.password) {
    throw new Error("URL dengan kredensial ditolak.");
  }
  if (!ALLOWED_PORTS.has(parsed.port)) {
    throw new Error("Port tujuan tidak diizinkan.");
  }
  if (
    (parsed.protocol === "http:" && parsed.port === "443") ||
    (parsed.protocol === "https:" && parsed.port === "80")
  ) {
    throw new Error("Kombinasi protokol dan port tidak diizinkan.");
  }
  if (isBlockedHostname(parsed.hostname)) {
    throw new Error("Host lokal atau privat diblokir.");
  }
  const bareHost = parsed.hostname.replace(/^\[|\]$/g, "");
  if (net.isIP(bareHost)) {
    if (isPrivateOrReservedIp(bareHost)) {
      throw new Error("Alamat IP tujuan berada di jaringan privat/lokal.");
    }
    return { parsed, pinnedIp: bareHost, pinnedFamily: net.isIPv6(bareHost) ? 6 : 4 };
  }

  const records = await dns.lookup(bareHost, { all: true, verbatim: true });
  if (!records || records.length === 0) {
    throw new Error("Host tidak dapat di-resolve.");
  }
  for (const r of records) {
    if (isPrivateOrReservedIp(r.address)) {
      throw new Error("Alamat IP tujuan berada di jaringan privat/lokal.");
    }
  }
  const preferred = records.find((r) => r.family === 4) ?? records[0];
  return {
    parsed,
    pinnedIp: preferred.address,
    pinnedFamily: preferred.family === 6 ? 6 : 4,
  };
}

// Pin socket connection directly to the already-validated IP (prevents DNS rebinding TOCTOU)
function requestPinned(
  target: ResolvedTarget,
  options: { maxBytes: number; timeoutMs: number; headers: Record<string, string>; allowTruncate: boolean },
): Promise<{ status: number; contentType: string; location: string; bytes: Buffer }> {
  const { parsed, pinnedIp, pinnedFamily } = target;
  const isHttps = parsed.protocol === "https:";
  const lib = isHttps ? https : http;
  const port = parsed.port ? Number(parsed.port) : isHttps ? 443 : 80;
  const bareHost = parsed.hostname.replace(/^\[|\]$/g, "");
  const pathWithQuery = `${parsed.pathname || "/"}${parsed.search || ""}`;

  return new Promise((resolve, reject) => {
    let settled = false;
    const finishErr = (err: Error) => {
      if (settled) return;
      settled = true;
      reject(err);
    };

    const req = lib.request(
      {
        hostname: pinnedIp,
        port,
        path: pathWithQuery,
        method: "GET",
        family: pinnedFamily,
        // Preserve original hostname for TLS SNI + certificate verification
        ...(isHttps ? { servername: bareHost } : {}),
        headers: {
          Host: parsed.host,
          ...options.headers,
        },
        lookup: (_host, _opts, cb) => {
          cb(null, pinnedIp, pinnedFamily);
        },
      },
      (res) => {
        const status = res.statusCode ?? 0;
        const contentType = String(res.headers["content-type"] || "");
        const location = String(res.headers.location || "");

        if (status >= 300 && status < 400) {
          res.resume();
          settled = true;
          resolve({ status, contentType, location, bytes: Buffer.alloc(0) });
          return;
        }

        const cl = Number(res.headers["content-length"] || 0);
        if (!options.allowTruncate && Number.isFinite(cl) && cl > options.maxBytes) {
          res.destroy();
          finishErr(new Error(`Ukuran file melebihi batas ${(options.maxBytes / (1024 * 1024)).toFixed(0)} MB.`));
          return;
        }

        const chunks: Buffer[] = [];
        let total = 0;
        res.on("data", (chunk: Buffer) => {
          if (settled) return;
          total += chunk.length;
          if (total > options.maxBytes) {
            if (options.allowTruncate) {
              const keep = options.maxBytes - (total - chunk.length);
              if (keep > 0) chunks.push(chunk.subarray(0, keep));
              res.destroy();
              settled = true;
              resolve({ status, contentType, location, bytes: Buffer.concat(chunks) });
              return;
            }
            res.destroy();
            finishErr(new Error(`Ukuran respons melebihi batas ${(options.maxBytes / (1024 * 1024)).toFixed(0)} MB.`));
            return;
          }
          chunks.push(chunk);
        });
        res.on("end", () => {
          if (settled) return;
          settled = true;
          resolve({ status, contentType, location, bytes: Buffer.concat(chunks) });
        });
        res.on("error", (err) => finishErr(err));
      },
    );

    const timer = setTimeout(() => {
      req.destroy(new Error("Waktu permintaan habis."));
    }, Math.max(300, options.timeoutMs));

    req.on("close", () => clearTimeout(timer));
    req.on("error", (err) => finishErr(err));
    req.end();
  });
}

export async function safeFetchBytes(
  rawUrl: string,
  options: {
    maxBytes?: number;
    timeoutMs?: number;
    headers?: Record<string, string>;
    allowHost?: (url: URL) => boolean;
    allowTruncate?: boolean;
  } = {},
): Promise<SafeFetchResult> {
  const maxBytes = options.maxBytes ?? MAX_HTML_BYTES;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  let currentUrl = rawUrl.trim();
  const started = Date.now();

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    let target: ResolvedTarget;
    try {
      target = await resolveSafeTarget(currentUrl);
    } catch (err) {
      return {
        ok: false,
        url: currentUrl,
        status: 0,
        contentType: "",
        bytes: Buffer.alloc(0),
        error: err instanceof Error ? err.message : "URL diblokir.",
      };
    }

    if (options.allowHost && !options.allowHost(target.parsed)) {
      return {
        ok: false,
        url: currentUrl,
        status: 0,
        contentType: "",
        bytes: Buffer.alloc(0),
        error: "Domain tujuan tidak masuk allowlist media.",
      };
    }

    const remaining = timeoutMs - (Date.now() - started);
    if (remaining <= 200) {
      return {
        ok: false,
        url: currentUrl,
        status: 0,
        contentType: "",
        bytes: Buffer.alloc(0),
        error: "Waktu permintaan habis.",
      };
    }

    try {
      const res = await requestPinned(target, {
        maxBytes,
        timeoutMs: remaining,
        allowTruncate: Boolean(options.allowTruncate),
        headers: {
          "User-Agent":
            "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
          "Accept-Language": "id-ID,id;q=0.9,en;q=0.8",
          ...(options.headers ?? {}),
        },
      });

      if (res.status >= 300 && res.status < 400) {
        if (!res.location) {
          return {
            ok: false,
            url: currentUrl,
            status: res.status,
            contentType: "",
            bytes: Buffer.alloc(0),
            error: "Redirect tanpa header Location.",
          };
        }
        const nextUrl = new URL(res.location, target.parsed);
        if (target.parsed.protocol === "https:" && nextUrl.protocol === "http:") {
          return {
            ok: false,
            url: nextUrl.toString(),
            status: res.status,
            contentType: "",
            bytes: Buffer.alloc(0),
            error: "Redirect downgrade HTTPS ke HTTP diblokir.",
          };
        }
        currentUrl = nextUrl.toString();
        continue;
      }

      if (res.status < 200 || res.status >= 300) {
        return {
          ok: false,
          url: target.parsed.toString(),
          status: res.status,
          contentType: res.contentType,
          bytes: Buffer.alloc(0),
          error: `HTTP ${res.status}`,
        };
      }

      return {
        ok: true,
        url: target.parsed.toString(),
        status: res.status,
        contentType: res.contentType,
        bytes: res.bytes,
      };
    } catch (err) {
      return {
        ok: false,
        url: currentUrl,
        status: 0,
        contentType: "",
        bytes: Buffer.alloc(0),
        error: err instanceof Error ? err.message : "Gagal mengunduh URL.",
      };
    }
  }

  return {
    ok: false,
    url: currentUrl,
    status: 0,
    contentType: "",
    bytes: Buffer.alloc(0),
    error: "Terlalu banyak redirect.",
  };
}

export function detectAllowedVisionMime(bytes: Buffer): string | null {
  if (bytes.length < 12) return null;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }
  if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) {
    return "image/gif";
  }
  if (
    bytes.subarray(0, 4).toString("ascii") === "RIFF" &&
    bytes.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  // ISO BMFF video brands only (exclude heic/avif/m4a)
  if (bytes.subarray(4, 8).toString("ascii") === "ftyp") {
    const brand = bytes.subarray(8, 12).toString("ascii").toLowerCase();
    if (["isom", "iso2", "mp41", "mp42", "avc1", "dash", "qt  "].includes(brand)) {
      return brand === "qt  " ? "video/quicktime" : "video/mp4";
    }
  }
  return null;
}

export function isAllowedVisionMediaUrl(url: URL): boolean {
  if (url.protocol !== "https:") return false;
  if (url.username || url.password) return false;
  if (!ALLOWED_PORTS.has(url.port)) return false;
  const h = url.hostname.toLowerCase();
  return (
    h === "scontent.cdninstagram.com" ||
    h.endsWith(".cdninstagram.com") ||
    h.endsWith(".fbcdn.net") ||
    h.endsWith(".pinimg.com")
  );
}

export async function safeFetchPublicImageDataUrl(
  rawUrl: string,
  maxBytes = MAX_MEDIA_BYTES,
): Promise<{ ok: boolean; dataUrl?: string; mime?: string; bytes?: number; error?: string }> {
  const res = await safeFetchBytes(rawUrl, {
    maxBytes,
    timeoutMs: 10_000,
    allowHost: (url) =>
      (url.protocol === "https:" || url.protocol === "http:") &&
      !url.username &&
      !url.password &&
      ALLOWED_PORTS.has(url.port) &&
      !isBlockedHostname(url.hostname),
  });
  if (!res.ok) return { ok: false, error: res.error || "Gagal mengunduh gambar." };
  const mime = detectAllowedVisionMime(res.bytes);
  if (!mime || !mime.startsWith("image/")) {
    return { ok: false, error: "Format biner gambar tidak didukung." };
  }
  return {
    ok: true,
    mime,
    bytes: res.bytes.length,
    dataUrl: `data:${mime};base64,${res.bytes.toString("base64")}`,
  };
}

export async function safeFetchMediaDataUrl(
  rawUrl: string,
  maxBytes = MAX_MEDIA_BYTES,
): Promise<{ ok: boolean; dataUrl?: string; mime?: string; bytes?: number; error?: string }> {
  const res = await safeFetchBytes(rawUrl, {
    maxBytes,
    timeoutMs: 10_000,
    allowHost: isAllowedVisionMediaUrl,
  });
  if (!res.ok) return { ok: false, error: res.error || "Gagal mengunduh media." };
  const mime = detectAllowedVisionMime(res.bytes);
  if (!mime) {
    return { ok: false, error: "Format biner media tidak didukung untuk vision." };
  }
  return {
    ok: true,
    mime,
    bytes: res.bytes.length,
    dataUrl: `data:${mime};base64,${res.bytes.toString("base64")}`,
  };
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isSafeUnicodeScalar(cp: number): boolean {
  // Exclude ASCII control chars (except \n/\t), UTF-16 lone surrogates, and out-of-range code points
  if (!Number.isFinite(cp) || cp < 0 || cp > 0x10ffff) return false;
  if (cp >= 0xd800 && cp <= 0xdfff) return false;
  if (cp < 0x20 && cp !== 0x0a && cp !== 0x09) return false;
  if (cp === 0x7f) return false;
  return true;
}

function decodeHtmlEntities(s: string): string {
  return s
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#(\d+);/g, (_, n) => {
      const code = Number(n);
      return isSafeUnicodeScalar(code) ? String.fromCodePoint(code) : "";
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => {
      const code = parseInt(h, 16);
      return isSafeUnicodeScalar(code) ? String.fromCodePoint(code) : "";
    });
}

// Parse <meta> tags linearly (no nested backtracking / handles apostrophes inside double quotes)
function extractMetaTag(headHtml: string, key: string): string {
  const esc = escapeRegex(key);
  const tagRe = /<meta\b[^>]{1,1500}>/gi;
  let tagMatch: RegExpExecArray | null;
  while ((tagMatch = tagRe.exec(headHtml)) !== null) {
    const tag = tagMatch[0];
    const propMatch = tag.match(new RegExp(`\\b(?:property|name)\\s*=\\s*(["'])${esc}\\1`, "i"));
    if (!propMatch) continue;
    const contentMatch = tag.match(/\bcontent\s*=\s*(["'])([\s\S]*?)\1/i);
    if (contentMatch) {
      return decodeHtmlEntities(contentMatch[2].trim());
    }
  }
  return "";
}

function stripHtmlText(html: string): string {
  return decodeHtmlEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim(),
  );
}

export function sanitizeUntrustedText(text: string): string {
  return (text || "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u2028-\u202F\uFEFF]/g, "")
    .replace(/\[\s*\/?\s*(?:UNTRUSTED_[A-Z_]+|SKILL\s+AKTIF[^\]]*|SYSTEM\s*PROMPT[^\]]*)\s*\]/gi, "[marker]")
    .trim();
}

export interface WebPageSummary {
  ok: boolean;
  url: string;
  finalUrl?: string;
  title: string;
  description: string;
  imageUrl?: string;
  textExcerpt: string;
  usedJinaFallback: boolean;
  error?: string;
}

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

function getLocalBrowserConfig(): { baseUrl: string; key: string } | null {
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

async function callLocalBrowserSidecar<T>(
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

async function safeBrowserIgEmbed(code: string): Promise<{ ok: boolean; html?: string } | null> {
  if (!/^[A-Za-z0-9_-]{6,32}$/.test(code)) return null;
  return callLocalBrowserSidecar<{ ok: boolean; html?: string }>(
    "/ig-embed",
    { url: `https://www.instagram.com/p/${code}/` },
    26_000,
  );
}

async function safeBrowserWebSearch(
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

// ponytail: in-memory TTL cache + SearXNG empty-result cooldown prevents self-DDoS bursts across parallel tool calls.
const WEB_SEARCH_CACHE_TTL_MS = 120_000;
const WEB_SEARCH_CACHE_MAX = 100;
const SEARXNG_EMPTY_COOLDOWN_MS = 60_000;
const webSearchCache = new Map<
  string,
  { expiresAt: number; payload: { ok: boolean; results: SafeWebSearchResult[]; source?: string } }
>();
let searxngCooldownUntil = 0;

export async function safeWebSearchGeneral(
  query: string,
  maxResults = 6,
): Promise<{ ok: boolean; results: SafeWebSearchResult[]; source?: string; error?: string }> {
  const q = query.trim();
  if (!q) return { ok: false, results: [], error: "Kata kunci pencarian kosong." };
  const cap = Math.min(Math.max(maxResults, 1), 10);
  const cacheKey = `${cap}:${q.toLowerCase()}`;
  const cached = webSearchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.payload;
  }
  const cacheAndReturn = (res: { ok: boolean; results: SafeWebSearchResult[]; source?: string }) => {
    if (res.ok && res.results.length > 0) {
      if (webSearchCache.size >= WEB_SEARCH_CACHE_MAX) {
        const firstKey = webSearchCache.keys().next().value;
        if (firstKey) webSearchCache.delete(firstKey);
      }
      webSearchCache.set(cacheKey, { expiresAt: Date.now() + WEB_SEARCH_CACHE_TTL_MS, payload: res });
    }
    return res;
  };

  // 1) Local 9router search (SearXNG first, then Google Grounding ag — capped retry + cooldown)
  const routerSearchUrl = (process.env.SVS_SEARCH_URL || "http://127.0.0.1:20128/v1/search").trim();
  const routerKey = (process.env.SVS_SEARCH_API_KEY || "").trim();
  if (routerKey) {
  try {
    const parsedRouter = new URL(routerSearchUrl);
    const isLocalRouter =
      parsedRouter.hostname === "127.0.0.1" || parsedRouter.hostname === "localhost" || parsedRouter.hostname === "[::1]";
    if (
      isLocalRouter &&
      !parsedRouter.username &&
      !parsedRouter.password &&
      (parsedRouter.protocol === "http:" || parsedRouter.protocol === "https:")
    ) {
      const runRouterQuery = async (
        model: "searxng" | "ag",
        queryText: string,
      ): Promise<SafeWebSearchResult[]> => {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 10_000);
        try {
          const res = await fetch(routerSearchUrl, {
            method: "POST",
            redirect: "error",
            signal: ctrl.signal,
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${routerKey}`,
            },
            body: JSON.stringify({
              model,
              query: queryText,
              search_type: "web",
              max_results: cap,
            }),
          });
          if (!res.ok) return [];
          const data = (await res.json()) as {
            results?: Array<{ title?: string; url?: string; snippet?: string; content?: string }>;
          };
          const out: SafeWebSearchResult[] = [];
          const seen = new Set<string>();
          for (const it of data.results ?? []) {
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
            const snippet = sanitizeUntrustedText(String(it.snippet || it.content || "")).slice(0, 360);
            if (!title) continue;
            out.push({
              title,
              link: cleanLink,
              snippet,
              source: sanitizeUntrustedText(u.hostname.replace(/^www\./i, "")).slice(0, 80),
            });
          }
          return out;
        } finally {
          clearTimeout(timer);
        }
      };

      // Normalized single retry candidate (replaces 11x serial retry storm)
      const igSitePath = q.match(/\bsite:\s*(?:https?:\/\/)?(?:www\.)?instagram\.com\/([A-Za-z0-9._]{1,30})/i);
      const strippedOps = q
        .replace(/\bsite:\s*([^\s]+)/gi, (_, target: string) =>
          target.replace(/^https?:\/\/(www\.)?/i, "").replace(/[/._-]+/g, " "),
        )
        .replace(/["'“”‘’]/g, " ")
        .replace(/\b(?:OR|AND)\b/g, " ")
        .replace(/\s+/g, " ")
        .trim();
      const singleRetryQuery = igSitePath?.[1]
        ? `site:instagram.com "${igSitePath[1]}"`
        : strippedOps.length >= 2 && strippedOps.toLowerCase() !== q.toLowerCase()
          ? strippedOps
          : "";

      // 1a) SearXNG (skip when empty-result circuit-breaker is cooling down)
      if (Date.now() >= searxngCooldownUntil) {
        const sxFirst = await runRouterQuery("searxng", q);
        if (sxFirst.length > 0) {
          return cacheAndReturn({ ok: true, results: sxFirst, source: "searxng" });
        }
        if (singleRetryQuery && singleRetryQuery.toLowerCase() !== q.toLowerCase()) {
          const sxRetry = await runRouterQuery("searxng", singleRetryQuery);
          if (sxRetry.length > 0) {
            return cacheAndReturn({ ok: true, results: sxRetry, source: "searxng" });
          }
        }
        searxngCooldownUntil = Date.now() + SEARXNG_EMPTY_COOLDOWN_MS;
      }

      // 1b) Camoucat local browser search fallback (clean real URLs from Brave/Bing without /sorry CAPTCHA)
      const browserSearch = await safeBrowserWebSearch(singleRetryQuery || q, cap);
      if (browserSearch.ok && browserSearch.results.length > 0) {
        return cacheAndReturn(browserSearch);
      }

      // 1c) Google Grounding (ag) via 9router (max 1 retry query)
      const firstResults = await runRouterQuery("ag", q);
      if (firstResults.length > 0) {
        return cacheAndReturn({ ok: true, results: firstResults, source: "google-grounding" });
      }
      if (strippedOps.length >= 2 && strippedOps.toLowerCase() !== q.toLowerCase()) {
        const retryResults = await runRouterQuery("ag", strippedOps);
        if (retryResults.length > 0) {
          return cacheAndReturn({ ok: true, results: retryResults, source: "google-grounding" });
        }
      }
    }
  } catch {
    // Fall through to browser/DuckDuckGo fallback
  }
  } else {
    const browserSearch = await safeBrowserWebSearch(q, cap);
    if (browserSearch.ok && browserSearch.results.length > 0) {
      return cacheAndReturn(browserSearch);
    }
  }

  // 2) Fallback: DuckDuckGo HTML (SSRF-safe)
  const ddg = await safeWebSearchDdg(q, cap);
  if (ddg.ok) return cacheAndReturn({ ...ddg, source: "duckduckgo" });
  if (routerKey && ddg.error && /privat\/lokal|diblokir/i.test(ddg.error)) {
    return {
      ok: false,
      results: [],
      error: "Tidak ada hasil pencarian web umum untuk kata kunci ini (cadangan DuckDuckGo dibatasi jaringan ISP).",
    };
  }
  return ddg;
}

export async function safeWebSearchDdg(
  query: string,
  maxResults = 6,
): Promise<{ ok: boolean; results: SafeWebSearchResult[]; error?: string }> {
  const q = query.trim();
  if (!q) return { ok: false, results: [], error: "Kata kunci pencarian kosong." };

  const searchUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}&kl=id-id`;
  const res = await safeFetchBytes(searchUrl, {
    maxBytes: 512 * 1024,
    timeoutMs: 8000,
    allowTruncate: true,
    allowHost: (u) =>
      u.protocol === "https:" &&
      !u.username &&
      !u.password &&
      ALLOWED_PORTS.has(u.port) &&
      u.hostname.toLowerCase() === "html.duckduckgo.com",
    headers: {
      Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
      "Accept-Language": "id-ID,id;q=0.9,en;q=0.8",
    },
  });

  if (!res.ok) {
    return { ok: false, results: [], error: res.error || "Pencarian web umum gagal diakses." };
  }

  const htmlText = res.bytes.toString("utf8");
  // DuckDuckGo returns HTTP 202 / anomaly-modal when rate-limiting or serving CAPTCHA
  if (
    !htmlText.includes("result__a") &&
    (res.status === 202 || /anomaly-modal|captcha|Please complete the following challenge/i.test(htmlText))
  ) {
    return {
      ok: false,
      results: [],
      error: "DuckDuckGo sedang membatasi permintaan sementara (CAPTCHA/limit).",
    };
  }

  const results: SafeWebSearchResult[] = [];
  const seenLinks = new Set<string>();
  const blocks = htmlText.split(/class="result\s+results_links/i).slice(1);

  for (const block of blocks) {
    if (results.length >= Math.min(Math.max(maxResults, 1), 10)) break;
    // Skip ad blocks
    const tagEnd = block.indexOf(">");
    const blockHead = block.slice(0, tagEnd > 0 ? Math.min(tagEnd + 1, 300) : 240);
    if (/result--ad\b|ad_domain/i.test(blockHead)) continue;
    const linkMatch = block.match(/class="result__a"[^>]*\bhref=(["'])([^"']+)\1[^>]*>([\s\S]*?)<\/a>/i);
    if (!linkMatch) continue;

    let rawHref = decodeHtmlEntities(linkMatch[2].trim());
    if (rawHref.startsWith("//")) rawHref = `https:${rawHref}`;
    let finalUrl: URL | null = null;
    try {
      const parsed = new URL(rawHref, "https://html.duckduckgo.com");
      const uddg = parsed.searchParams.get("uddg");
      finalUrl = uddg ? new URL(uddg) : parsed;
      if (finalUrl.protocol !== "http:" && finalUrl.protocol !== "https:") continue;
      if (finalUrl.username || finalUrl.password) continue;
      if (!ALLOWED_PORTS.has(finalUrl.port)) continue;
      if (isBlockedHostname(finalUrl.hostname)) continue;
      // Skip DuckDuckGo internal ad redirect endpoints
      const h = finalUrl.hostname.toLowerCase();
      if ((h === "duckduckgo.com" || h.endsWith(".duckduckgo.com")) && finalUrl.pathname.startsWith("/y.js")) {
        continue;
      }
    } catch {
      continue;
    }

    const cleanLink = sanitizeUntrustedText(finalUrl.toString());
    if (seenLinks.has(cleanLink)) continue;
    seenLinks.add(cleanLink);

    const title = sanitizeUntrustedText(stripHtmlText(linkMatch[3])).slice(0, 180);
    if (!title) continue;
    const snipMatch = block.match(/class="result__snippet"[^>]*>([\s\S]*?)<\/(?:a|div)>/i);
    const snippet = sanitizeUntrustedText(snipMatch ? stripHtmlText(snipMatch[1]) : "").slice(0, 320);

    results.push({
      title,
      link: cleanLink,
      snippet,
      source: sanitizeUntrustedText(finalUrl.hostname.replace(/^www\./i, "")).slice(0, 80),
    });
  }

  if (results.length === 0) {
    return {
      ok: false,
      results: [],
      error: "Tidak ada hasil web umum yang terbaca untuk kata kunci ini.",
    };
  }
  return { ok: true, results };
}

export async function safeFetchWebPage(rawUrl: string): Promise<WebPageSummary> {
  const pageRes = await safeFetchBytes(rawUrl, {
    maxBytes: MAX_HTML_BYTES,
    timeoutMs: 9000,
    allowTruncate: true,
    headers: { Accept: "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.5" },
  });
  if (!pageRes.ok) {
    return {
      ok: false,
      url: rawUrl,
      title: "",
      description: "",
      textExcerpt: "",
      usedJinaFallback: false,
      error: pageRes.error || "Gagal membuka halaman web.",
    };
  }

  const ct = pageRes.contentType.toLowerCase();
  const body = pageRes.bytes.toString("utf8");
  const isHtml = ct.includes("html") || /<html|<head|<meta/i.test(body.slice(0, 2000));

  let title = "";
  let description = "";
  let imageUrl = "";
  let textExcerpt = "";

  if (isHtml) {
    // Pinterest & SPA pages emit og:* meta tags past </head>; linear tag scan handles full capped body safely
    const metaScope = body;
    title =
      extractMetaTag(metaScope, "og:title") ||
      extractMetaTag(metaScope, "twitter:title") ||
      decodeHtmlEntities((metaScope.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "").trim());
    description =
      extractMetaTag(metaScope, "og:description") ||
      extractMetaTag(metaScope, "twitter:description") ||
      extractMetaTag(metaScope, "description");
    const rawImg =
      extractMetaTag(metaScope, "og:image:secure_url") ||
      extractMetaTag(metaScope, "og:image") ||
      extractMetaTag(metaScope, "twitter:image");
    if (rawImg) {
      try {
        const resolvedImg = new URL(rawImg, pageRes.url);
        if (
          (resolvedImg.protocol === "https:" || resolvedImg.protocol === "http:") &&
          !resolvedImg.username &&
          !resolvedImg.password
        ) {
          imageUrl = resolvedImg.toString();
        }
      } catch {
        imageUrl = "";
      }
    }
    textExcerpt = stripHtmlText(body).slice(0, 3500);
  } else {
    textExcerpt = body.slice(0, 3500).trim();
  }

  // Upgrade Pinterest thumbnail URLs to sharper variant if available
  if (imageUrl && /https:\/\/i\.pinimg\.com\/(?:236x|474x)\//i.test(imageUrl)) {
    imageUrl = imageUrl.replace(/https:\/\/i\.pinimg\.com\/(?:236x|474x)\//i, "https://i.pinimg.com/736x/");
  }

  let usedJinaFallback = false;
  const finalParsed = new URL(pageRes.url);
  const isPinterest = isPinterestHostname(finalParsed.hostname);
  // Local Camoucat browser fallback for JS-heavy/empty SPA pages (Vercel/React/Pinterest) before third-party Jina Reader
  if (textExcerpt.length < 220 && (!description || (isPinterest && !imageUrl))) {
    let targetSafe = false;
    try {
      await resolveSafeTarget(pageRes.url);
      targetSafe = true;
    } catch {
      targetSafe = false;
    }
    if (targetSafe) {
      const rendered = await callLocalBrowserSidecar<{
        ok: boolean;
        finalUrl?: string;
        title?: string;
        description?: string;
        imageUrl?: string;
        textExcerpt?: string;
      }>("/browse", { url: pageRes.url }, 30_000);
      if (rendered?.ok) {
        if (rendered.title && !title) title = rendered.title;
        if (rendered.description && !description) description = rendered.description;
        if (rendered.imageUrl && !imageUrl) {
          try {
            const imgU = new URL(rendered.imageUrl);
            if ((imgU.protocol === "http:" || imgU.protocol === "https:") && !imgU.username && !imgU.password) {
              imageUrl = imgU.toString();
            }
          } catch {
            // ignore invalid rendered image url
          }
        }
        if (rendered.textExcerpt && rendered.textExcerpt.length > textExcerpt.length) {
          textExcerpt = rendered.textExcerpt.slice(0, 3500);
        }
      }
    }
  }
  // Strip query/hash before third-party Jina fallback to avoid leaking tokens/params
  const cleanUrlForJina = `${finalParsed.origin}${finalParsed.pathname}`;
  if (!isPinterest && textExcerpt.length < 220 && !description) {
    const jinaUrl = `https://r.jina.ai/${cleanUrlForJina}`;
    const jinaRes = await safeFetchBytes(jinaUrl, {
      maxBytes: 256 * 1024,
      timeoutMs: 8000,
      headers: { Accept: "text/plain" },
      allowHost: (u) => u.protocol === "https:" && u.hostname.toLowerCase() === "r.jina.ai",
    });
    if (jinaRes.ok) {
      const md = jinaRes.bytes.toString("utf8").trim();
      if (md.length > textExcerpt.length) {
        textExcerpt = md.slice(0, 3500);
        usedJinaFallback = true;
      }
    }
  }

  return {
    ok: true,
    url: rawUrl,
    finalUrl: pageRes.url,
    title: sanitizeUntrustedText(title).slice(0, 260),
    description: sanitizeUntrustedText(description).slice(0, 900),
    imageUrl: imageUrl || undefined,
    textExcerpt: sanitizeUntrustedText(textExcerpt),
    usedJinaFallback,
  };
}
