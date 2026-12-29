"use client";

import { useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Globe,
  Instagram,
  Link2,
  X,
} from "lucide-react";
import type { ChatMessage, ChatReferencedPost, ChatTraceLink, ChatTraceNode } from "@/types/studio";

const safeHref = (raw: string | undefined): string | null => {
  if (!raw) return null;
  const v = raw.trim();
  if (!v) return null;
  try {
    const u = new URL(v);
    if ((u.protocol !== "http:" && u.protocol !== "https:") || u.username || u.password) return null;
    return u.toString();
  } catch {
    return null;
  }
};

const safeThumbUrl = (raw?: string): string | null => {
  if (!raw) return null;
  const v = raw.trim();
  if (!v) return null;
  if (
    v.startsWith("/") &&
    !v.startsWith("//") &&
    !v.startsWith("/\\") &&
    (v.startsWith("/assets/") ||
      v.startsWith("/api/radar/ig-references/media?") ||
      v.startsWith("/api/media/") ||
      v.startsWith("/api/ai/attachments/"))
  ) {
    return v;
  }
  try {
    const u = new URL(v);
    if ((u.protocol !== "https:" && u.protocol !== "http:") || u.username || u.password) return null;
    return u.toString();
  } catch {
    return null;
  }
};

export const domainOf = (url: string): string => {
  try {
    return new URL(url).hostname.replace(/^www\./i, "");
  } catch {
    return "";
  }
};

export const faviconUrlOf = (rawUrl: string): string | null => {
  const host = domainOf(rawUrl);
  if (!host || host === "localhost" || host === "127.0.0.1") return null;
  return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=64`;
};

const normalizeUrlKey = (raw: string): string => {
  try {
    const u = new URL(raw);
    u.hash = "";
    const path = u.pathname.replace(/\/+$/, "") || "/";
    return `${u.hostname.replace(/^www\./i, "").toLowerCase()}${path}${u.search}`;
  } catch {
    return raw.trim().replace(/\/+$/, "").toLowerCase();
  }
};

const stripUntrusted = (s: string): string =>
  s.replace(/\[\/?UNTRUSTED_[A-Z_]+\]\s*/g, "").trim();

function titleFromUrlSlug(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    const seg = u.pathname
      .split("/")
      .map((p) => p.trim())
      .filter(Boolean)
      .pop();
    if (!seg) return "";
    const cleaned = decodeURIComponent(seg)
      .replace(/\.(html?|php|aspx?|jsp)$/i, "")
      .replace(/[-_]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (!cleaned || cleaned.length < 8 || /^\d+$/.test(cleaned)) return "";
    return cleaned.replace(/\b\w/g, (c) => c.toUpperCase());
  } catch {
    return "";
  }
}

function resolveLegacyTitle(detail: string | undefined, url: string): string {
  const d = detail ? stripUntrusted(detail).replace(/\s+/g, " ").trim() : "";
  const slug = titleFromUrlSlug(url);
  if (d && slug && d.length >= 34 && d.length <= 65 && /[A-Za-z0-9]$/.test(d)) {
    const slugLower = slug.toLowerCase();
    const dLower = d.toLowerCase();
    if (slugLower.startsWith(dLower) && slugLower.length > dLower.length) {
      return slug;
    }
    const lastWord = d.split(/\s+/).pop() || "";
    if (
      lastWord.length >= 2 &&
      slugLower.includes(lastWord.toLowerCase()) &&
      !new RegExp(`\\b${lastWord.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(slugLower)
    ) {
      return slug;
    }
  }
  return d || slug || domainOf(url) || url;
}

const IG_SHORTCODE_RE = /instagram\.com\/(?:[A-Za-z0-9._-]+\/)?(?:p|reel|reels|tv)\/([A-Za-z0-9_-]{6,})/i;
const MD_LINK_RE = /\[([^\]\n]{1,120})\]\((https?:\/\/[^\s)<>]+)\)/g;
const BARE_URL_RE = /https?:\/\/[^\s)<>\]]+/g;
const GENERIC_SOURCE_WORDS = new Set([
  "web",
  "berita",
  "instagram",
  "link bio",
  "jina reader",
  "rss",
  "rss radar",
  "sqlite",
  "koleksi",
]);

function isLinkUsedInContent(
  item: ChatTraceLink,
  contentLower: string,
  contentUrlKeys: Set<string>,
): boolean {
  if (!contentLower) return false;

  const urlKey = normalizeUrlKey(item.url);
  if (contentUrlKeys.has(urlKey) || contentLower.includes(item.url.toLowerCase())) {
    return true;
  }

  const igCode = item.url.match(IG_SHORTCODE_RE)?.[1]?.toLowerCase();
  if (igCode && contentLower.includes(igCode)) {
    return true;
  }

  const host = domainOf(item.url).toLowerCase();
  if (host && host.includes(".") && host !== "instagram.com") {
    const escapedHost = host.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const hostRe = new RegExp(`(^|[^a-z0-9-])${escapedHost}($|[^a-z0-9-])`, "i");
    if (hostRe.test(contentLower)) return true;
  }

  const sourceClean = item.source ? stripUntrusted(item.source).toLowerCase() : "";
  if (sourceClean && !GENERIC_SOURCE_WORDS.has(sourceClean)) {
    if (sourceClean.startsWith("@") && sourceClean.length >= 3) {
      const escaped = sourceClean.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const handleRe = new RegExp(`(^|[^a-z0-9_.])${escaped}($|[^a-z0-9_.])`, "i");
      if (handleRe.test(contentLower)) return true;
    } else if (sourceClean.length >= 4 && contentLower.includes(sourceClean)) {
      return true;
    }
  }

  return false;
}

function extractUrlsFromContent(content: string): Array<{ title: string; url: string }> {
  const out: Array<{ title: string; url: string }> = [];
  const seen = new Set<string>();
  const add = (rawUrl: string, title?: string) => {
    const cleaned = rawUrl.replace(/[.,;:!?]+$/, "");
    const href = safeHref(cleaned);
    if (!href) return;
    const key = normalizeUrlKey(href);
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ title: (title || "").trim(), url: href });
  };

  for (const m of content.matchAll(MD_LINK_RE)) {
    add(m[2], m[1]);
  }
  for (const m of content.matchAll(BARE_URL_RE)) {
    add(m[0]);
  }
  return out;
}

export function collectUsedSources(
  content: string,
  nodes: ChatTraceNode[] = [],
  referencedPosts?: ChatReferencedPost[],
): ChatTraceLink[] {
  const contentClean = stripUntrusted(content || "");
  const contentLower = contentClean.toLowerCase();
  if (!contentLower) return [];

  const webAndIgLinks: ChatTraceLink[] = [];
  const seenKeys = new Set<string>();
  const traceLinkByUrlKey = new Map<string, ChatTraceLink>();
  const explicitUrls = extractUrlsFromContent(contentClean);
  const contentUrlKeys = new Set(explicitUrls.map((u) => normalizeUrlKey(u.url)));

  const pushUnique = (item: ChatTraceLink) => {
    const href = safeHref(item.url);
    if (!href) return;
    const key = normalizeUrlKey(href);
    if (seenKeys.has(key)) return;
    seenKeys.add(key);
    webAndIgLinks.push({
      ...item,
      title: stripUntrusted(item.title),
      source: item.source ? stripUntrusted(item.source) : undefined,
      meta: item.meta ? stripUntrusted(item.meta) : undefined,
      url: href,
    });
  };

  for (const node of nodes) {
    if (node.links) {
      for (const link of node.links) {
        if (link.kind === "project" || link.kind === "collection") continue;
        const href = safeHref(link.url);
        if (!href) continue;
        traceLinkByUrlKey.set(normalizeUrlKey(href), { ...link, url: href });
        if (isLinkUsedInContent(link, contentLower, contentUrlKeys)) {
          pushUnique(link);
        }
      }
    }

    if (!node.links || node.links.length === 0) {
      if (node.lines) {
        for (const rawLine of node.lines) {
          const line = stripUntrusted(rawLine);
          if (/^Sumber:\s*https?:\/\//i.test(line)) {
            const url = line.replace(/^Sumber:\s*/i, "").trim();
            const legacyItem: ChatTraceLink = {
              title: resolveLegacyTitle(node.detail, url),
              url,
              source: domainOf(url) || "Web",
              kind: /instagram\.com/i.test(url) ? "ig" : "web",
            };
            traceLinkByUrlKey.set(normalizeUrlKey(url), legacyItem);
            if (isLinkUsedInContent(legacyItem, contentLower, contentUrlKeys)) {
              pushUnique(legacyItem);
            }
          }
        }
      }
    }
  }

  for (const exp of explicitUrls) {
    const key = normalizeUrlKey(exp.url);
    const matched = traceLinkByUrlKey.get(key);
    if (matched) {
      pushUnique(matched);
    } else {
      pushUnique({
        title: exp.title || domainOf(exp.url) || exp.url,
        url: exp.url,
        source: domainOf(exp.url) || "Web",
        kind: /instagram\.com/i.test(exp.url) ? "ig" : "web",
      });
    }
  }

  if (referencedPosts && referencedPosts.length > 0) {
    for (const post of referencedPosts) {
      if (!post.permalink) continue;
      pushUnique({
        title: post.title || `Post ${post.code}`,
        url: post.permalink,
        source: post.accountLabel || "@surabaya",
        kind: "ig",
        meta: `${post.mediaType} · ${post.likes.toLocaleString("id-ID")} suka`,
        thumb: post.thumb || undefined,
      });
    }
  }

  return webAndIgLinks;
}

export function hasResponseInspector(message: ChatMessage, isStreaming = false): boolean {
  if (message.role !== "assistant" || isStreaming) return false;
  return collectUsedSources(message.content, message.trace ?? [], message.referencedPosts).length > 0;
}

export function SourceFavicon({
  url,
  kind,
  className = "h-4 w-4",
}: {
  url: string;
  kind?: ChatTraceLink["kind"];
  className?: string;
}) {
  const fav = faviconUrlOf(url);
  const [failed, setFailed] = useState(false);
  const [prevFav, setPrevFav] = useState(fav);
  if (fav !== prevFav) {
    setPrevFav(fav);
    setFailed(false);
  }
  if (fav && !failed) {
    return (
      <img
        src={fav}
        alt=""
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`${className} shrink-0 rounded-full object-contain`}
      />
    );
  }
  if (kind === "ig") return <Instagram className={`${className} shrink-0 text-[#BE2930]`} aria-hidden="true" />;
  return <Globe className={`${className} shrink-0 text-[#5C5752]`} aria-hidden="true" />;
}

function RightThumbnail({ item }: { item: ChatTraceLink }) {
  const directThumb = safeThumbUrl(item.thumb);
  const fallbackFavicon = faviconUrlOf(item.url);
  const [thumbFailed, setThumbFailed] = useState(false);
  const [faviconFailed, setFaviconFailed] = useState(false);
  const [prevThumb, setPrevThumb] = useState(directThumb);
  const [prevFav, setPrevFav] = useState(fallbackFavicon);

  if (directThumb !== prevThumb) {
    setPrevThumb(directThumb);
    setThumbFailed(false);
  }
  if (fallbackFavicon !== prevFav) {
    setPrevFav(fallbackFavicon);
    setFaviconFailed(false);
  }

  if (directThumb && !thumbFailed) {
    return (
      <div className="relative h-16 w-[88px] shrink-0 overflow-hidden rounded-lg border border-[#EAE6E0] bg-[#F2EFEA]">
        <img
          src={directThumb}
          alt={item.title}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setThumbFailed(true)}
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
        />
        {item.kind === "ig" ? (
          <span className="absolute bottom-1 right-1 inline-flex h-4 w-4 items-center justify-center rounded bg-[#141414]/80 text-white">
            <Instagram className="h-2.5 w-2.5" aria-hidden="true" />
          </span>
        ) : null}
      </div>
    );
  }

  return (
    <div className="flex h-16 w-[88px] shrink-0 items-center justify-center rounded-lg border border-[#EAE6E0] bg-[#F7F5F2] text-[#5C5752]">
      {fallbackFavicon && !faviconFailed ? (
        <img
          src={fallbackFavicon}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFaviconFailed(true)}
          className="h-7 w-7 rounded-md object-contain"
        />
      ) : item.kind === "ig" ? (
        <Instagram className="h-5 w-5 text-[#BE2930]" aria-hidden="true" />
      ) : (
        <Globe className="h-5 w-5 text-[#8E877E]" aria-hidden="true" />
      )}
    </div>
  );
}

/**
 * Horizontal rich source card strip shown at the top of an assistant reply
 * when >= 2 used sources have direct thumbnails.
 */
export function InlineSourceCarousel({ sources }: { sources: ChatTraceLink[] }) {
  const withThumbs = sources.filter((s) => Boolean(safeThumbUrl(s.thumb)));
  if (withThumbs.length < 2) return null;
  return (
    <div className="ai-dark-scroll -mx-1 mb-3 flex gap-2.5 overflow-x-auto px-1 pb-1.5">
      {withThumbs.slice(0, 6).map((item) => {
        const thumb = safeThumbUrl(item.thumb)!;
        const sourceText = item.source || domainOf(item.url);
        return (
          <a
            key={item.url}
            href={item.url}
            target="_blank"
            rel="noopener noreferrer"
            className="group flex w-[176px] shrink-0 flex-col overflow-hidden rounded-xl border border-[#EAE6E0] bg-[#FCFBF9] transition-colors hover:border-[#BE2930]/45 hover:bg-white"
          >
            <div className="relative h-24 w-full overflow-hidden bg-[#F2EFEA]">
              <img
                src={thumb}
                alt={item.title}
                loading="lazy"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
              />
              {item.kind === "ig" ? (
                <span className="absolute bottom-1.5 right-1.5 inline-flex h-5 w-5 items-center justify-center rounded-md bg-[#141414]/80 text-white">
                  <Instagram className="h-3 w-3" aria-hidden="true" />
                </span>
              ) : null}
            </div>
            <div className="flex flex-1 flex-col gap-1 p-2.5">
              <p className="line-clamp-2 text-[11.5px] font-semibold leading-snug text-[#141414] group-hover:text-[#8E1E24]">
                {item.title}
              </p>
              <div className="mt-auto flex items-center gap-1.5 pt-1 text-[10px] text-[#5C5752]">
                <SourceFavicon url={item.url} kind={item.kind} className="h-3.5 w-3.5" />
                <span className="truncate">{sourceText}</span>
              </div>
            </div>
          </a>
        );
      })}
    </div>
  );
}

/**
 * Right-side separated Sources panel matching the 2-panel composition.
 */
export function ResponseSourcesPanel({
  sources,
  onClose,
}: {
  sources: ChatTraceLink[];
  onClose?: () => void;
}) {
  const [showAll, setShowAll] = useState(false);
  if (sources.length === 0) return null;

  const visible = showAll ? sources : sources.slice(0, 3);
  const hasMore = sources.length > 3;

  return (
    <aside
      aria-label="Sumber yang dipakai respon AI"
      className="ai-panel-in flex w-full flex-col rounded-2xl border border-[#EAE6E0] bg-white p-3.5 shadow-[0_2px_12px_-4px_rgba(20,20,20,0.06)]"
    >
      <div className="mb-3 flex items-center justify-between gap-2 px-0.5">
        <div className="flex items-center gap-2">
          <h3 className="text-[12px] font-semibold tracking-tight text-[#141414]">
            Sumber
          </h3>
          <span className="rounded-full border border-[#EAE6E0] bg-[#F7F5F2] px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-[#5C5752]">
            {sources.length}
          </span>
        </div>
        {onClose ? (
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup sumber respon ini"
            title="Tutup sumber"
            className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-[#8E877E] transition-colors hover:bg-[#F2EFEA] hover:text-[#141414]"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      <ul className="flex flex-col divide-y divide-[#F0ECE6]">
        {visible.map((item) => {
          const host = domainOf(item.url);
          const sourceLabel =
            item.source && item.source !== host ? `${item.source} · ${host}` : host || item.source;
          return (
            <li key={item.url} className="py-2.5 first:pt-0 last:pb-0">
              <a
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
                className="group block rounded-xl p-1.5 -mx-1.5 transition-colors hover:bg-[#F7F5F2]"
              >
                {/* Header: Favicon + source · domain + external icon */}
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-1.5">
                    <SourceFavicon url={item.url} kind={item.kind} className="h-4 w-4" />
                    <span className="truncate text-[10.5px] font-medium text-[#5C5752]">
                      {sourceLabel}
                    </span>
                  </span>
                  <ExternalLink
                    className="h-3 w-3 shrink-0 text-[#8E877E] opacity-70 transition-all duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[#BE2930] group-hover:opacity-100"
                    aria-hidden="true"
                  />
                </div>

                {/* Body: title/meta left + thumbnail right */}
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 text-[12.5px] font-semibold leading-snug text-[#141414] [overflow-wrap:anywhere] group-hover:text-[#8E1E24]">
                      {item.title}
                    </p>
                    <p className="mt-1 line-clamp-2 text-[10.5px] leading-snug text-[#8E877E]">
                      {item.meta || host}
                    </p>
                  </div>
                  <RightThumbnail item={item} />
                </div>
              </a>
            </li>
          );
        })}
      </ul>

      {hasMore ? (
        <button
          type="button"
          onClick={() => setShowAll((v) => !v)}
          className="mt-3 inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-full border border-[#EAE6E0] bg-[#F7F5F2] py-1.5 text-[11.5px] font-semibold text-[#141414] transition-colors hover:border-[#BE2930]/40 hover:bg-[#FCECEC] hover:text-[#8E1E24]"
        >
          {showAll ? (
            <>
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Ringkas</span>
            </>
          ) : (
            <>
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Lihat semua ({sources.length})</span>
            </>
          )}
        </button>
      ) : null}
    </aside>
  );
}

export function SourcesReopenPill({
  sources,
  onOpen,
}: {
  sources: ChatTraceLink[];
  onOpen: () => void;
}) {
  if (sources.length === 0) return null;
  const first = sources[0];
  return (
    <button
      type="button"
      onClick={onOpen}
      className="ai-btn-press inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#EAE6E0] bg-white px-2.5 py-0.5 text-[10.5px] font-medium text-[#5C5752] hover:border-[#BE2930]/40 hover:bg-[#FCECEC] hover:text-[#8E1E24]"
    >
      <Link2 className="h-3 w-3 text-[#BE2930]" aria-hidden="true" />
      <span className="max-w-[120px] truncate">{first.source || domainOf(first.url)}</span>
      {sources.length > 1 ? (
        <span className="tabular-nums text-[#8E877E]">+{sources.length - 1}</span>
      ) : null}
      <span className="text-[#8E877E]">· Lihat</span>
    </button>
  );
}
