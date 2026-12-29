"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Bookmark,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FolderKanban,
  Globe,
  Instagram,
} from "lucide-react";
import type {
  ChatMessage,
  ChatReferencedPost,
  ChatTraceLink,
  ChatTraceNode,
  StudioModule,
  StudioUiCommand,
} from "@/types/studio";

const safeHref = (raw: string | undefined, allowInternal = false): string | null => {
  if (!raw) return null;
  const v = raw.trim();
  if (!v) return null;
  if (allowInternal && v.startsWith("/") && !v.startsWith("//") && !v.startsWith("/\\")) {
    return v;
  }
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

const domainOf = (url: string): string => {
  try {
    return new URL(url).hostname.replace(/^www\./i, "");
  } catch {
    return "";
  }
};

const faviconUrlOf = (rawUrl: string): string | null => {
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
  // If legacy detail looks hard-truncated mid-word (no trailing ellipsis/punctuation), prefer readable URL slug.
  if (d && slug && d.length >= 34 && d.length <= 65 && /[A-Za-z0-9]$/.test(d)) {
    const slugLower = slug.toLowerCase();
    const dLower = d.toLowerCase();
    if (slugLower.startsWith(dLower) && slugLower.length > dLower.length) {
      return slug;
    }
    const lastWord = d.split(/\s+/).pop() || "";
    if (lastWord.length >= 2 && slugLower.includes(lastWord.toLowerCase()) && !new RegExp(`\\b${lastWord.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(slugLower)) {
      return slug;
    }
  }
  return d || slug || domainOf(url) || url;
}

const INTERNAL_REVIEW_DETAIL_RE = /^([A-Z0-9-]+)\s*·\s*(\/review\/[A-Za-z0-9._-]+)$/;
const IG_SHORTCODE_RE = /instagram\.com\/(?:[A-Za-z0-9._-]+\/)?(?:p|reel|reels|tv)\/([A-Za-z0-9_-]{6,})/i;
const MD_LINK_RE = /\[([^\]\n]{1,120})\]\((https?:\/\/[^\s)<>]+)\)/g;
const BARE_URL_RE = /https?:\/\/[^\s)<>\]"']+/g;
const GENERIC_SOURCE_WORDS = new Set(["web", "berita", "instagram", "link bio", "jina reader", "rss", "rss radar", "sqlite", "koleksi"]);

function isLinkUsedInContent(item: ChatTraceLink, contentLower: string, contentUrlKeys: Set<string>): boolean {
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
    const href = safeHref(cleaned, false);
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

function LinkThumbnail({
  item,
  size = "md",
}: {
  item: ChatTraceLink;
  size?: "md" | "sm";
}) {
  const directThumb = safeThumbUrl(item.thumb);
  const fallbackFavicon = item.kind === "web" || item.kind === "ig" ? faviconUrlOf(item.url) : null;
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
  const boxClass = size === "md" ? "h-11 w-11 rounded-lg" : "h-9 w-9 rounded-md";

  if (directThumb && !thumbFailed) {
    return (
      <span
        className={`relative ${boxClass} shrink-0 overflow-hidden border border-[#EAE6E0] bg-[#F2EFEA]`}
      >
        <img
          src={directThumb}
          alt={item.title}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setThumbFailed(true)}
          className="h-full w-full object-cover"
        />
        {item.kind === "ig" ? (
          <span className="absolute bottom-0.5 right-0.5 inline-flex h-3.5 w-3.5 items-center justify-center rounded bg-[#141414]/80 text-white">
            <Instagram className="h-2 w-2" aria-hidden="true" />
          </span>
        ) : null}
      </span>
    );
  }

  return (
    <span
      className={`inline-flex ${boxClass} shrink-0 items-center justify-center overflow-hidden border border-[#EAE6E0] bg-[#F7F5F2] text-[#5C5752] group-hover:border-[#BE2930]/35 group-hover:text-[#BE2930]`}
    >
      {fallbackFavicon && !faviconFailed ? (
        <img
          src={fallbackFavicon}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFaviconFailed(true)}
          className="h-5 w-5 rounded-sm object-contain"
        />
      ) : item.kind === "ig" ? (
        <Instagram className="h-4 w-4" aria-hidden="true" />
      ) : item.kind === "project" ? (
        <FolderKanban className="h-4 w-4 text-[#8E1E24]" aria-hidden="true" />
      ) : item.kind === "collection" ? (
        <Bookmark className="h-4 w-4 text-[#8E1E24]" aria-hidden="true" />
      ) : (
        <Globe className="h-4 w-4" aria-hidden="true" />
      )}
    </span>
  );
}

function collectUsedInspectorData(
  content: string,
  nodes: ChatTraceNode[],
  referencedPosts: ChatReferencedPost[] | undefined,
  actions: ChatMessage["actions"],
) {
  const webAndIgLinks: ChatTraceLink[] = [];
  const projectAndCollectionLinks: ChatTraceLink[] = [];
  const seenKeys = new Set<string>();
  const traceLinkByUrlKey = new Map<string, ChatTraceLink>();

  const contentClean = stripUntrusted(content || "");
  const contentLower = contentClean.toLowerCase();
  if (!contentLower) {
    return {
      webAndIgLinks: [] as ChatTraceLink[],
      projectAndCollectionLinks: [] as ChatTraceLink[],
      actionLinks: [] as Array<{
        label: string;
        type: StudioUiCommand["action"];
        target?: StudioModule;
        payload?: string;
      }>,
    };
  }
  const explicitUrls = extractUrlsFromContent(contentClean);
  const contentUrlKeys = new Set(explicitUrls.map((u) => normalizeUrlKey(u.url)));

  const pushUnique = (list: ChatTraceLink[], item: ChatTraceLink, allowInternal: boolean) => {
    const href = safeHref(item.url, allowInternal);
    if (!href) return;
    const key = allowInternal && href.startsWith("/") ? href : normalizeUrlKey(href);
    if (seenKeys.has(key)) return;
    seenKeys.add(key);
    list.push({
      ...item,
      title: stripUntrusted(item.title),
      source: item.source ? stripUntrusted(item.source) : undefined,
      meta: item.meta ? stripUntrusted(item.meta) : undefined,
      url: href,
    });
  };

  for (const node of nodes) {
    const isMutatingAction =
      node.type === "action" &&
      (node.id.startsWith("tool-create-proj-") || node.id.startsWith("tool-save-ref-"));

    if (node.links) {
      for (const link of node.links) {
        const href = safeHref(link.url, link.kind === "project");
        if (!href) continue;

        if (link.kind === "project" || link.kind === "collection") {
          const idMatch = href.match(/^\/review\/([A-Za-z0-9._-]+)/)?.[1]?.toLowerCase();
          const mentioned =
            isMutatingAction ||
            (idMatch ? contentLower.includes(idMatch) : false) ||
            (link.source ? contentLower.includes(link.source.toLowerCase()) : false) ||
            (link.title.length >= 4 && contentLower.includes(link.title.toLowerCase()));
          if (mentioned) {
            pushUnique(projectAndCollectionLinks, link, link.kind === "project");
          }
        } else {
          traceLinkByUrlKey.set(normalizeUrlKey(href), { ...link, url: href });
          if (isLinkUsedInContent(link, contentLower, contentUrlKeys)) {
            pushUnique(webAndIgLinks, link, false);
          }
        }
      }
    }

    // Legacy fallback: parse saved URLs/projects from node.detail & node.lines when node.links is empty
    if (!node.links || node.links.length === 0) {
      const reviewMatch = node.detail?.match(INTERNAL_REVIEW_DETAIL_RE);
      if (reviewMatch && (isMutatingAction || contentLower.includes(reviewMatch[2].replace("/review/", "").toLowerCase()))) {
        pushUnique(
          projectAndCollectionLinks,
          {
            title: node.label.replace(/^Proyek dibuat:\s*/i, "").trim() || reviewMatch[2],
            url: `${reviewMatch[2]}?tab=brief`,
            source: reviewMatch[1],
            kind: "project",
            meta: node.lines?.[0],
          },
          true,
        );
      }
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
              pushUnique(webAndIgLinks, legacyItem, false);
            }
          }
        }
      }
    }
  }

  // Also include explicit URLs written directly in the AI response (enriched from trace if matched)
  for (const exp of explicitUrls) {
    const key = normalizeUrlKey(exp.url);
    const matched = traceLinkByUrlKey.get(key);
    if (matched) {
      pushUnique(webAndIgLinks, matched, false);
    } else {
      pushUnique(
        webAndIgLinks,
        {
          title: exp.title || domainOf(exp.url) || exp.url,
          url: exp.url,
          source: domainOf(exp.url) || "Web",
          kind: /instagram\.com/i.test(exp.url) ? "ig" : "web",
        },
        false,
      );
    }
  }

  // Attached/referenced posts explicitly bound to this response
  if (referencedPosts && referencedPosts.length > 0) {
    for (const post of referencedPosts) {
      if (!post.permalink) continue;
      pushUnique(
        webAndIgLinks,
        {
          title: post.title || `Post ${post.code}`,
          url: post.permalink,
          source: post.accountLabel || "@surabaya",
          kind: "ig",
          meta: `${post.mediaType} · ${post.likes.toLocaleString("id-ID")} suka`,
          thumb: post.thumb || undefined,
        },
        false,
      );
    }
  }

  const actionLinks: Array<{
    label: string;
    type: StudioUiCommand["action"];
    target?: StudioModule;
    payload?: string;
  }> = [];
  if (actions && actions.length > 0) {
    for (const act of actions) {
      if (act.target === "review" || act.target === "brief" || act.target === "radar") {
        const alreadyHasProj =
          act.target === "review" && projectAndCollectionLinks.some((l) => l.kind === "project");
        if (!alreadyHasProj) {
          actionLinks.push({
            label: act.label,
            type: act.type,
            target: act.target,
            payload: act.payload,
          });
        }
      }
    }
  }

  return { webAndIgLinks, projectAndCollectionLinks, actionLinks };
}

export function hasResponseInspector(message: ChatMessage): boolean {
  if (message.role !== "assistant") return false;
  const data = collectUsedInspectorData(
    message.content,
    message.trace ?? [],
    message.referencedPosts,
    message.actions,
  );
  return data.webAndIgLinks.length > 0;
}

export function ResponseInspectorCards({
  content,
  nodes,
  referencedPosts,
  actions,
  onExecuteAction,
}: {
  content: string;
  nodes: ChatTraceNode[];
  referencedPosts?: ChatReferencedPost[];
  actions?: ChatMessage["actions"];
  onExecuteAction: (action: {
    type: StudioUiCommand["action"];
    target?: StudioModule;
    payload?: string;
  }) => void;
}) {
  const [showAllSources, setShowAllSources] = useState(false);
  const { webAndIgLinks, projectAndCollectionLinks, actionLinks } = collectUsedInspectorData(
    content,
    nodes,
    referencedPosts,
    actions,
  );

  const visibleSources = showAllSources ? webAndIgLinks : webAndIgLinks.slice(0, 4);
  const hasMoreSources = webAndIgLinks.length > 4;
  const hasProjects = projectAndCollectionLinks.length > 0 || actionLinks.length > 0;

  if (webAndIgLinks.length === 0) return null;

  return (
    <aside
      aria-label="Sumber yang dipakai respon AI"
      className="flex w-full min-w-0 flex-col gap-2.5 xl:sticky xl:top-2 xl:w-[276px] xl:shrink-0"
    >
      {/* Sumber & Validasi — hanya yang dipakai di respon AI */}
      {webAndIgLinks.length > 0 ? (
        <section className="rounded-xl border border-[#EAE6E0] bg-white p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[#5C5752]">
              <Globe className="h-3 w-3 text-[#BE2930]" aria-hidden="true" />
              <span>Sumber Dipakai</span>
            </h3>
            <span className="rounded-full border border-[#EAE6E0] bg-[#F7F5F2] px-1.5 py-0.5 text-[9.5px] font-semibold tabular-nums text-[#5C5752]">
              {webAndIgLinks.length}
            </span>
          </div>

          <ul className="flex flex-col gap-1.5">
            {visibleSources.map((item) => {
              const sourceText = item.source || domainOf(item.url);
              return (
                <li key={item.url}>
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group flex items-start gap-2.5 rounded-lg border border-[#EAE6E0] bg-[#FCFBF9] p-2 transition-colors hover:border-[#BE2930]/45 hover:bg-[#FCECEC]/45"
                  >
                    <LinkThumbnail item={item} size="md" />
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 block text-[11.5px] font-medium leading-snug text-[#141414] [overflow-wrap:anywhere] group-hover:text-[#8E1E24]">
                        {item.title}
                      </span>
                      <span className="mt-1 flex flex-wrap items-center gap-1.5 text-[9.5px] text-[#8E877E]">
                        {sourceText ? (
                          <span className="max-w-[130px] truncate rounded bg-[#F2EFEA] px-1.5 py-0.5 font-medium text-[#5C5752]">
                            {sourceText}
                          </span>
                        ) : null}
                        {item.meta ? <span className="truncate tabular-nums">{item.meta}</span> : null}
                      </span>
                    </span>
                    <ExternalLink
                      className="mt-0.5 h-3 w-3 shrink-0 text-[#8E877E] opacity-70 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[#BE2930] group-hover:opacity-100"
                      aria-hidden="true"
                    />
                  </a>
                </li>
              );
            })}
          </ul>

          {hasMoreSources ? (
            <button
              type="button"
              onClick={() => setShowAllSources((v) => !v)}
              className="mt-2 inline-flex w-full cursor-pointer items-center justify-center gap-1 rounded-lg border border-[#EAE6E0] bg-[#FCFBF9] py-1 text-[10.5px] font-medium text-[#5C5752] hover:border-[#BE2930]/35 hover:text-[#8E1E24]"
            >
              {showAllSources ? (
                <>
                  <ChevronUp className="h-3 w-3" aria-hidden="true" />
                  <span>Ringkas sumber</span>
                </>
              ) : (
                <>
                  <ChevronDown className="h-3 w-3" aria-hidden="true" />
                  <span>Lihat {webAndIgLinks.length - 4} sumber lagi</span>
                </>
              )}
            </button>
          ) : null}
        </section>
      ) : null}

      {/* Proyek & Koleksi — hanya yang dibuat/disebut di respon AI */}
      {hasProjects ? (
        <section className="rounded-xl border border-[#EAE6E0] bg-white p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[#5C5752]">
              <FolderKanban className="h-3 w-3 text-[#BE2930]" aria-hidden="true" />
              <span>Proyek &amp; Koleksi</span>
            </h3>
            <span className="rounded-full border border-[#EAE6E0] bg-[#F7F5F2] px-1.5 py-0.5 text-[9.5px] font-semibold tabular-nums text-[#5C5752]">
              {projectAndCollectionLinks.length + actionLinks.length}
            </span>
          </div>

          <div className="flex flex-col gap-1.5">
            {projectAndCollectionLinks.map((item) => {
              const isProject = item.kind === "project";
              const isInternal = item.url.startsWith("/");
              const contentEl = (
                <>
                  <div className="flex items-start gap-2.5">
                    <LinkThumbnail item={item} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-2 text-[11.5px] font-semibold leading-snug text-[#141414] [overflow-wrap:anywhere]">
                        {item.title}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[9.5px] text-[#5C5752]">
                        {item.source ? (
                          <span className="rounded bg-[#F2EFEA] px-1.5 py-0.5 font-medium tabular-nums">
                            {item.source}
                          </span>
                        ) : null}
                        {item.meta ? <span className="truncate">{item.meta}</span> : null}
                      </div>
                    </div>
                  </div>
                  <div className="mt-2 flex items-center justify-end gap-1 text-[10.5px] font-semibold text-[#8E1E24]">
                    <span>{isProject ? "Buka Proyek" : "Buka Tautan"}</span>
                    {isInternal ? (
                      <ArrowRight className="h-3 w-3" aria-hidden="true" />
                    ) : (
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    )}
                  </div>
                </>
              );

              const cardClass =
                "block rounded-lg border border-[#EAE6E0] bg-[#FCFBF9] px-2.5 py-2 transition-colors hover:border-[#BE2930]/45 hover:bg-[#FCECEC]/45";

              return isInternal ? (
                <Link key={item.url} href={item.url} className={cardClass}>
                  {contentEl}
                </Link>
              ) : (
                <a
                  key={item.url}
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={cardClass}
                >
                  {contentEl}
                </a>
              );
            })}

            {actionLinks.map((act, idx) => (
              <button
                key={`${act.type}-${act.target ?? ""}-${idx}`}
                type="button"
                onClick={() => onExecuteAction(act)}
                className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg border border-[#EAE6E0] bg-[#FCFBF9] px-2.5 py-2 text-left text-[11.5px] font-semibold text-[#141414] transition-colors hover:border-[#BE2930]/45 hover:bg-[#FCECEC]/45 hover:text-[#8E1E24]"
              >
                <span className="truncate">{act.label}</span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#8E1E24]" aria-hidden="true" />
              </button>
            ))}
          </div>
        </section>
      ) : null}
    </aside>
  );
}
