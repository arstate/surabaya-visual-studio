import "server-only";
import net from "node:net";
import {
  ALLOWED_PORTS,
  DEFAULT_TIMEOUT_MS,
  MAX_HTML_BYTES,
  MAX_MEDIA_BYTES,
  MAX_REDIRECTS,
  isBlockedHostname,
  requestPinned,
  resolveSafeTarget,
  type ResolvedTarget,
  type SafeFetchResult,
} from "./guards";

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
