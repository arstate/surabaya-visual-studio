import "server-only";
import {
  ALLOWED_PORTS,
  MAX_HTML_BYTES,
  decodeHtmlEntities,
  extractMetaTag,
  isBlockedHostname,
  isPinterestHostname,
  resolveSafeTarget,
  sanitizeUntrustedText,
  stripHtmlText,
  type WebPageSummary,
} from "./guards";
import { safeFetchBytes } from "./media";
import {
  callLocalBrowserSidecar,
  safeBrowserWebSearch,
  type SafeWebSearchResult,
} from "./instagram";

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
          ALLOWED_PORTS.has(resolvedImg.port) &&
          !resolvedImg.username &&
          !resolvedImg.password &&
          !isBlockedHostname(resolvedImg.hostname)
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
            if (
              (imgU.protocol === "http:" || imgU.protocol === "https:") &&
              ALLOWED_PORTS.has(imgU.port) &&
              !imgU.username &&
              !imgU.password &&
              !isBlockedHostname(imgU.hostname)
            ) {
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

