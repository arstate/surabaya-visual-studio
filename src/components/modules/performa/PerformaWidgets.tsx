"use client";

import { useEffect, useRef, useState } from "react";
import { Calendar, ChevronDown, ExternalLink, Eye, Heart, MessageCircle } from "lucide-react";
import { formatIdNumber, formatShortDateId, safeExternalUrl } from "@/lib/format";
import type { ArchivePost } from "@/types/studio";

export function MonthDropdown({
  label,
  value,
  options,
  onChange,
  align = "left",
}: {
  label?: string;
  value: string;
  options: Array<{ key: string; label: string; badge?: string }>;
  onChange: (val: string) => void;
  align?: "left" | "right";
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const active = options.find((o) => o.key === value);

  return (
    <div ref={ref} className="relative">
      {label ? (
        <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-[#5C5752]">
          {label}
        </span>
      ) : null}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="listbox"
        className="inline-flex h-10 w-full min-w-[160px] items-center justify-between gap-2 rounded-full border border-[#EAE6E0] bg-white px-3.5 text-xs font-semibold text-[#141414] hover:border-[#BE2930]/50 cursor-pointer"
      >
        <span className="inline-flex items-center gap-1.5 truncate">
          <Calendar className="h-3.5 w-3.5 shrink-0 text-[#BE2930]" />
          <span className="truncate">{active?.label ?? value}</span>
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-[#5C5752] transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>
      {open ? (
        <div
          role="listbox"
          className={`absolute ${align === "right" ? "right-0" : "left-0"} z-40 mt-2 w-56 rounded-2xl border border-[#EAE6E0] bg-white p-1.5 shadow-[0_12px_32px_rgba(20,20,20,0.12)]`}
        >
          <div className="max-h-60 overflow-y-auto">
            {options.map((o) => (
              <button
                key={o.key}
                type="button"
                role="option"
                aria-selected={o.key === value}
                onClick={() => {
                  onChange(o.key);
                  setOpen(false);
                }}
                className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-medium cursor-pointer ${
                  o.key === value
                    ? "bg-[#BE2930] font-semibold text-white"
                    : "text-[#141414] hover:bg-[#F7F5F2]"
                }`}
              >
                <span>{o.label}</span>
                {o.badge ? (
                  <span className="font-mono text-[10px] opacity-80 tabular-nums">{o.badge}</span>
                ) : null}
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function PostThumbCard({
  post,
  aspectClass,
  onInspect,
}: {
  post: ArchivePost;
  aspectClass: string;
  onInspect?: (post: ArchivePost) => void;
}) {
  const [imgState, setImgState] = useState<"loading" | "loaded" | "failed">(
    post.thumb ? "loading" : "failed",
  );
  const imgRef = useRef<HTMLImageElement>(null);
  const href = safeExternalUrl(post.permalink);
  const typeLabel =
    post.mediaType === "reel"
      ? "Reels 9:16"
      : post.mediaType === "carousel"
        ? "Carousel 4:5"
        : "Foto 4:5";

  useEffect(() => {
    if (!post.thumb) {
      setImgState("failed");
      return;
    }
    if (imgRef.current?.complete && imgRef.current.naturalWidth > 0) {
      setImgState("loaded");
      return;
    }
    setImgState("loading");
    const timer = setTimeout(() => {
      setImgState((prev) => (prev === "loaded" ? "loaded" : "failed"));
    }, 10000);
    return () => clearTimeout(timer);
  }, [post.thumb]);

  return (
    <div
      onClick={() => onInspect?.(post)}
      role={onInspect ? "button" : undefined}
      tabIndex={onInspect ? 0 : undefined}
      onKeyDown={(e) => {
        if (onInspect && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          onInspect(post);
        }
      }}
      className={`flex flex-col overflow-hidden rounded-2xl border border-[#EAE6E0] bg-[#F7F5F2] ${
        onInspect ? "cursor-pointer transition-all hover:border-[#BE2930]/50 hover:shadow-md" : ""
      }`}
    >
      <div className={`relative ${aspectClass} w-full overflow-hidden bg-[#1F1D1A]`}>
        {imgState !== "loaded" ? (
          <div className="absolute inset-0 flex h-full w-full flex-col items-center justify-center gap-2 px-4 text-center text-white/80">
            <img
              src="/assets/logos/09_monogram_B_white.svg"
              alt=""
              className="h-9 w-9 object-contain opacity-65"
            />
            <span className="text-[10px] font-medium">
              {imgState === "failed" ? "Pratinjau tidak tersedia" : "Memuat pratinjau..."}
            </span>
          </div>
        ) : null}
        {post.thumb && imgState !== "failed" ? (
          <img
            ref={imgRef}
            src={post.thumb}
            alt={post.title}
            onLoad={() => setImgState("loaded")}
            onError={() => setImgState("failed")}
            className={`relative z-10 h-full w-full object-cover ${
              imgState === "loaded" ? "opacity-100" : "opacity-0"
            }`}
          />
        ) : null}
      </div>
      <div className="flex flex-1 flex-col p-3">
        <div className="flex items-center justify-between gap-2 text-[10px] text-[#5C5752]">
          <span>{formatShortDateId(post.date)}</span>
          <span className="rounded-full bg-white px-2 py-0.5 font-semibold text-[#141414]">
            {typeLabel}
          </span>
        </div>
        <p className="mt-1.5 line-clamp-2 text-xs font-bold leading-snug text-[#141414]">
          {post.title}
        </p>
        <div className="mt-auto flex flex-wrap items-center justify-between gap-1.5 pt-3 text-[11px] text-[#5C5752]">
          <span className="inline-flex flex-wrap items-center gap-2 font-mono tabular-nums">
            <span className="inline-flex items-center gap-1">
              <Heart className="h-3 w-3 text-[#BE2930]" />
              {formatIdNumber(post.likes)}
            </span>
            <span className="inline-flex items-center gap-1">
              <MessageCircle className="h-3 w-3" />
              {formatIdNumber(post.comments)}
            </span>
            {post.plays !== null && post.plays !== undefined ? (
              <span className="inline-flex items-center gap-1 text-[#141414]">
                <Eye className="h-3 w-3 text-[#6DA06F]" />
                {formatIdNumber(post.plays)}
              </span>
            ) : null}
          </span>
          {href ? (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="inline-flex items-center gap-1 font-semibold text-[#8E1E24] hover:underline"
            >
              <span>IG</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          ) : null}
        </div>
      </div>
    </div>
  );
}
