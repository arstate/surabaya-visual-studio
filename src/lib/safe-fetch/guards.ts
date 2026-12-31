import "server-only";
import dns from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import net from "node:net";

export const MAX_REDIRECTS = 4;
export const DEFAULT_TIMEOUT_MS = 8000;
export const MAX_MEDIA_BYTES = 6 * 1024 * 1024; // 6 MB cap for vision base64
export const MAX_HTML_BYTES = 2 * 1024 * 1024; // 2 MB cap for heavy SPA HTML (e.g. Pinterest)
export const ALLOWED_PORTS = new Set(["", "80", "443"]);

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

export interface ResolvedTarget {
  parsed: URL;
  pinnedIp: string;
  pinnedFamily: 4 | 6;
}

export async function resolveSafeTarget(rawUrl: string): Promise<ResolvedTarget> {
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
export function requestPinned(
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

export function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function isSafeUnicodeScalar(cp: number): boolean {
  // Exclude ASCII control chars (except \n/\t), UTF-16 lone surrogates, and out-of-range code points
  if (!Number.isFinite(cp) || cp < 0 || cp > 0x10ffff) return false;
  if (cp >= 0xd800 && cp <= 0xdfff) return false;
  if (cp < 0x20 && cp !== 0x0a && cp !== 0x09) return false;
  if (cp === 0x7f) return false;
  return true;
}

export function decodeHtmlEntities(s: string): string {
  return s
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&nbsp;/gi, " ")
    .replace(/&mdash;/gi, "—")
    .replace(/&ndash;/gi, "–")
    .replace(/&hellip;/gi, "…")
    .replace(/&lsquo;/gi, "‘")
    .replace(/&rsquo;/gi, "’")
    .replace(/&ldquo;/gi, "“")
    .replace(/&rdquo;/gi, "”")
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
export function extractMetaTag(headHtml: string, key: string): string {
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

export function stripHtmlText(html: string): string {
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
