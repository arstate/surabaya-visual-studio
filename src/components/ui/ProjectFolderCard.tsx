"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Clapperboard, FileText, Film, Image as ImageIcon, Layers, LayoutGrid } from "lucide-react";
import { AvatarStack } from "@/components/ui/CopyButton";
import { PROJECT_KIND_META, inferProjectKind } from "@/lib/brief-doc";
import { formatShortDateId } from "@/lib/format";
import type { ReviewProject } from "@/types/studio";

type FolderTile = {
  id: string;
  label: string;
  sub: string;
  bg: string;
  ink: string;
  src?: string;
  videoSrc?: string;
  w: number;
  h: number;
  previewText?: string;
  previewTitle?: string;
  paletteHexes?: string[];
  icon: "brief" | "moodboard" | "storyboard" | "final" | "video";
};

const STATUS_META: Record<
  ReviewProject["status"],
  {
    label: string;
    accent: string;
    badgeBg: string;
    badgeInk: string;
    glow: string;
    backBorder: string;
    frontBorder: string;
  }
> = {
  acc: {
    label: "ACC",
    accent: "#6DA06F",
    badgeBg: "#ECF4EC",
    badgeInk: "#1E4D2B",
    glow: "rgba(109, 160, 111, 0.16)",
    backBorder: "rgba(109, 160, 111, 0.30)",
    frontBorder: "rgba(109, 160, 111, 0.40)",
  },
  menunggu: {
    label: "Menunggu",
    accent: "#F6BA42",
    badgeBg: "#FEF6E4",
    badgeInk: "#8B420F",
    glow: "rgba(246, 186, 66, 0.18)",
    backBorder: "rgba(246, 186, 66, 0.36)",
    frontBorder: "rgba(246, 186, 66, 0.48)",
  },
  revisi: {
    label: "Revisi",
    accent: "#EF844F",
    badgeBg: "#FDEFE8",
    badgeInk: "#8E1E24",
    glow: "rgba(239, 132, 79, 0.16)",
    backBorder: "rgba(239, 132, 79, 0.34)",
    frontBorder: "rgba(190, 41, 48, 0.35)",
  },
};

export function ProjectFolderCard({
  project,
  profiles,
}: {
  project: ReviewProject;
  profiles?: Array<{ name: string; avatarUrl?: string }>;
}) {
  const [hover, setHover] = useState(false);
  const [hi, setHi] = useState<number | null>(null);
  const [broken, setBroken] = useState<Record<string, boolean>>({});
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    setBroken({});
  }, [project.id]);

  useEffect(() => {
    setReduced(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }, []);

  const status = STATUS_META[project.status];
  const kind = inferProjectKind(project);
  const kindMeta = PROJECT_KIND_META[kind];

  const briefSections = project.briefDoc?.sections ?? [];
  const briefCount = briefSections.length;
  const briefPreviewTitle = briefSections[0]?.title || project.title;
  const firstBriefHtml = briefSections.find((s) => s.html?.trim())?.html ?? "";
  const briefPreviewText =
    firstBriefHtml.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim() ||
    project.briefDoc?.summary?.trim() ||
    "";
  const moodboard = project.moodboard ?? [];
  const storyboard = project.storyboard ?? [];
  const latestMedia = project.versions?.[project.versions.length - 1]?.media ?? [];
  const firstMbImg = moodboard.find((m) => m.kind === "image" && m.url)?.url;
  const mbHexes = moodboard
    .filter((m) => m.kind === "palette" && m.hex)
    .map((m) => m.hex!)
    .slice(0, 4);
  const firstMbHex = mbHexes[0];
  const firstSbPdf = storyboard.find((s) => s.kind === "pdf" || /\.pdf(\?|$)/i.test(s.frameUrl ?? ""));
  const firstSbImg = storyboard.find(
    (s) => s.frameUrl && s.kind !== "pdf" && !/\.pdf(\?|$)/i.test(s.frameUrl),
  )?.frameUrl;
  const firstSbScene = storyboard.find((s) => s.kind !== "pdf") ?? storyboard[0];
  const sbSceneCount = storyboard.filter((s) => s.kind !== "pdf").length;
  const finalThumb = latestMedia[0];
  const isVerticalVideo = finalThumb?.kind === "video" || kind === "reels";
  const finalImgSrc =
    finalThumb?.kind === "image"
      ? finalThumb.url
      : finalThumb?.previewUrl && !/\.(mp4|mov|webm|m4v)(\?|$)/i.test(finalThumb.previewUrl)
        ? finalThumb.previewUrl
        : undefined;
  const finalVideoSrc =
    finalThumb?.kind === "video"
      ? finalThumb.previewUrl && /\.(mp4|mov|webm|m4v)(\?|$)/i.test(finalThumb.previewUrl)
        ? finalThumb.previewUrl
        : finalThumb.url
      : undefined;

  const tiles: FolderTile[] = [
    {
      id: "brief",
      label: "Brief",
      sub: briefCount > 0 ? `${briefCount} bagian` : "Kosong",
      bg: briefCount > 0 ? "#FFFDF9" : "#ECE7E0",
      ink: "#141414",
      w: 72,
      h: 96,
      previewTitle: briefPreviewTitle,
      previewText: briefPreviewText,
      icon: "brief",
    },
    {
      id: "moodboard",
      label: "Moodboard",
      sub: moodboard.length > 0 ? `${moodboard.length} item` : "Kosong",
      bg: firstMbHex || (moodboard.length > 0 ? "#B6E9D2" : "#ECE7E0"),
      ink: "#141414",
      src: firstMbImg,
      paletteHexes: mbHexes,
      w: 82,
      h: 82,
      icon: "moodboard",
    },
    {
      id: "storyboard",
      label: "Storyboard",
      sub:
        sbSceneCount > 0
          ? `${sbSceneCount} scene`
          : firstSbPdf
            ? "PDF"
            : "Kosong",
      bg: storyboard.length > 0 ? "#FFFFFF" : "#ECE7E0",
      ink: "#141414",
      src: firstSbPdf ? undefined : firstSbImg,
      previewTitle: firstSbPdf?.title || firstSbScene?.title || "Storyboard",
      previewText: firstSbScene?.visual || firstSbScene?.voiceover || firstSbPdf?.visual || "",
      w: 72,
      h: 96,
      icon: "storyboard",
    },
    {
      id: "final",
      label: "Konten Final",
      sub:
        finalThumb?.kind === "video"
          ? "Video"
          : finalThumb
            ? `${latestMedia.length} slide`
            : "Belum ada",
      bg: finalThumb ? "#141414" : "#E5E0D8",
      ink: finalThumb ? "#FFFFFF" : "#5C5752",
      src: finalImgSrc,
      videoSrc: finalVideoSrc,
      w: isVerticalVideo ? 60 : 76,
      h: isVerticalVideo ? 102 : 94,
      icon: finalThumb?.kind === "video" ? "video" : "final",
    },
  ];

  const renderIcon = (icon: FolderTile["icon"], cls: string) => {
    if (icon === "brief") return <FileText className={cls} />;
    if (icon === "moodboard") return <LayoutGrid className={cls} />;
    if (icon === "storyboard") return <Clapperboard className={cls} />;
    if (icon === "video") return <Film className={cls} />;
    return kind === "carousel" ? <Layers className={cls} /> : <ImageIcon className={cls} />;
  };

  const n = tiles.length;
  const spread = hover ? 64 : 36;
  const rotStep = 20 / (n - 1);

  return (
    <Link
      href={`/review/${project.id}`}
      onPointerEnter={(e) => e.pointerType === "mouse" && setHover(true)}
      onPointerLeave={() => {
        setHover(false);
        setHi(null);
      }}
      className="group relative isolate block h-[264px] w-full select-none outline-none focus-visible:rounded-3xl focus-visible:ring-2 focus-visible:ring-[#BE2930]"
      style={{
        zIndex: hover ? 20 : 1,
        transform: hover && !reduced ? "translateY(-4px)" : "none",
        transition: reduced ? "none" : "transform 0.35s cubic-bezier(.2,.8,.2,1)",
      }}
    >
      {/* Subtle warm status glow */}
      <div
        className="pointer-events-none absolute inset-x-4 top-8 -z-10 h-[170px] rounded-full blur-[22px] transition-opacity duration-300"
        style={{ background: status.glow, opacity: hover ? 1 : 0.7 }}
      />

      {/* Back folder plate (tab on right) */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 top-[14px]">
        <div
          className="absolute right-0 top-0 flex h-[28px] items-center rounded-t-[14px] border border-b-0 bg-[#EFEBE4] px-3 font-mono text-[9.5px] font-bold tracking-wider text-[#5C5752]"
          style={{ borderColor: status.backBorder }}
        >
          {kindMeta.shortBadge}
        </div>
        <div
          className="absolute inset-x-0 bottom-0 top-[18px] rounded-[20px] rounded-tr-none border bg-[#F5F1EB]"
          style={{ borderColor: status.backBorder }}
        />
      </div>

      {/* Fanned 4 stage tiles (tucked inside folder at rest, peek out on hover) */}
      <div className="pointer-events-none absolute inset-0 z-[5]" aria-hidden="true">
        {tiles.map((tile, i) => {
          const k = i - (n - 1) / 2;
          const x = k * spread;
          const baseLift = hover ? -32 : 2;
          const y = k * k * (hover ? 5 : 2) + baseLift;
          const rot = k * rotStep * (hover ? 1.15 : 0.45);
          const isHi = hi === i;
          return (
            <div
              key={tile.id}
              onPointerEnter={(e) => {
                if (e.pointerType === "mouse") setHi(i);
              }}
              onPointerLeave={() => setHi((prev) => (prev === i ? null : prev))}
              className="pointer-events-auto absolute left-1/2 top-[78px] rounded-[14px]"
              style={{
                width: `${tile.w}px`,
                height: `${tile.h}px`,
                marginLeft: `${-tile.w / 2}px`,
                zIndex: isHi ? 10 : i + 1,
                transform: `translate3d(${x}px, ${isHi && !reduced ? y - 14 : y}px, 0) rotate(${isHi ? 0 : rot}deg) scale(${isHi && !reduced ? 1.08 : 1})`,
                transition: reduced ? "none" : "transform 0.38s cubic-bezier(.2,.8,.2,1)",
              }}
            >
              <div
                className="relative flex h-full w-full flex-col overflow-hidden rounded-[14px] border border-[#EAE6E0] shadow-[0_10px_22px_-10px_rgba(20,20,20,0.26)]"
                style={{ backgroundColor: tile.bg, color: tile.ink }}
              >
                {tile.videoSrc && !broken[tile.id] ? (
                  <>
                    <video
                      src={`${tile.videoSrc}#t=0.5`}
                      muted
                      playsInline
                      preload="metadata"
                      onError={() => setBroken((prev) => ({ ...prev, [tile.id]: true }))}
                      className="h-full w-full object-cover"
                    />
                    <span className="absolute bottom-1 right-1 inline-flex items-center gap-0.5 rounded bg-[#141414]/80 px-1 py-0.5 text-[8px] font-bold text-white">
                      <Film className="h-2.5 w-2.5" />
                    </span>
                  </>
                ) : tile.src && !broken[tile.id] ? (
                  <img
                    src={tile.src}
                    alt=""
                    draggable={false}
                    onError={() => setBroken((prev) => ({ ...prev, [tile.id]: true }))}
                    className="h-full w-full object-cover"
                  />
                ) : tile.id === "brief" && tile.previewText ? (
                  <div className="flex h-full w-full flex-col justify-between p-2 text-left">
                    <div>
                      <span className="inline-block rounded bg-[#FEF6E4] px-1 py-0.5 font-mono text-[7px] font-bold uppercase tracking-wider text-[#8E1E24]">
                        BRIEF
                      </span>
                      <p className="mt-1 line-clamp-2 text-[8px] font-bold leading-tight text-[#141414]">
                        {tile.previewTitle}
                      </p>
                      <p className="mt-1 line-clamp-3 text-[7px] leading-snug text-[#5C5752]">
                        {tile.previewText}
                      </p>
                    </div>
                    <span className="font-mono text-[7px] font-semibold text-[#8E877E]">
                      {tile.sub}
                    </span>
                  </div>
                ) : tile.id === "storyboard" && (tile.previewText || storyboard.length > 0) ? (
                  <div className="flex h-full w-full flex-col justify-between p-2 text-left">
                    <div>
                      <div className="flex items-center justify-between gap-1">
                        <span className="inline-block rounded bg-[#BE2930] px-1 py-0.5 font-mono text-[7px] font-bold uppercase tracking-wider text-white">
                          PDF
                        </span>
                        <span className="font-mono text-[7px] font-semibold text-[#5C5752]">
                          {tile.sub}
                        </span>
                      </div>
                      <p className="mt-1.5 line-clamp-2 text-[8px] font-bold leading-tight text-[#141414]">
                        {tile.previewTitle}
                      </p>
                      {tile.previewText ? (
                        <p className="mt-1 line-clamp-3 text-[7px] leading-snug text-[#5C5752]">
                          {tile.previewText}
                        </p>
                      ) : null}
                    </div>
                    <div className="space-y-0.5">
                      <div className="h-0.5 w-full rounded bg-[#EAE6E0]" />
                      <div className="h-0.5 w-2/3 rounded bg-[#EAE6E0]" />
                    </div>
                  </div>
                ) : tile.id === "moodboard" && tile.paletteHexes && tile.paletteHexes.length > 0 ? (
                  <div className="grid h-full w-full grid-cols-2 grid-rows-2">
                    {Array.from({ length: 4 }).map((_, idx) => (
                      <div
                        key={idx}
                        style={{
                          backgroundColor:
                            tile.paletteHexes![idx % tile.paletteHexes!.length],
                        }}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center gap-1 px-1 text-center">
                    {renderIcon(tile.icon, "h-4 w-4")}
                    <span className="font-mono text-[8.5px] font-bold leading-none opacity-90">
                      {tile.sub}
                    </span>
                  </div>
                )}
              </div>
              {isHi ? (
                <span className="pointer-events-none absolute bottom-full left-1/2 mb-1.5 -translate-x-1/2 whitespace-nowrap rounded-full bg-[#141414] px-2 py-0.5 text-[9.5px] font-semibold text-white shadow">
                  {tile.label} · {tile.sub}
                </span>
              ) : null}
            </div>
          );
        })}
      </div>

      {/* Frosted warm glass front pocket (tab on left) */}
      <div
        className="relative z-10 mt-[118px] h-[146px]"
        style={{
          transform: hover && !reduced ? "translateY(4px)" : "none",
          transition: reduced ? "none" : "transform 0.35s cubic-bezier(.2,.8,.2,1)",
        }}
      >
        {/* Left folder tab */}
        <div
          className="flex h-[20px] w-[46%] items-center gap-1.5 rounded-t-[14px] border border-b-0 bg-white/88 px-3 backdrop-blur-md"
          style={{ borderColor: status.frontBorder }}
        >
          <span
            className="h-1.5 w-1.5 shrink-0 rounded-full"
            style={{ backgroundColor: status.accent }}
          />
          <span className="truncate font-mono text-[9.5px] font-bold uppercase tracking-wider text-[#5C5752]">
            {project.code} · v{project.currentVersion}
          </span>
        </div>

        {/* Pocket body */}
        <div
          className="flex h-[126px] flex-col justify-between rounded-[20px] rounded-tl-none border bg-white/88 p-4 shadow-[0_10px_28px_-14px_rgba(20,20,20,0.16)] backdrop-blur-md"
          style={{ borderColor: status.frontBorder }}
        >
          <div>
            <h3 className="line-clamp-2 text-[14.5px] font-bold leading-snug text-[#141414] transition-colors group-hover:text-[#BE2930]">
              {project.title}
            </h3>
            <p className="mt-1 truncate text-[11px] font-medium text-[#5C5752]">
              {project.opd} · {formatShortDateId(project.dueDate)}
            </p>
          </div>

          <div className="flex items-center justify-between gap-2 pt-2">
            <div className="flex min-w-0 items-center gap-1.5">
              <span
                className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold"
                style={{ backgroundColor: status.badgeBg, color: status.badgeInk }}
              >
                {status.label}
              </span>
              <span className="shrink-0 rounded-full border border-[#EAE6E0] bg-[#F7F5F2] px-2 py-0.5 font-mono text-[10px] font-bold text-[#141414] tabular-nums">
                {Math.round(project.score)}%
              </span>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <AvatarStack initials={project.collaborators} profiles={profiles} />
            </div>
          </div>
        </div>
      </div>
    </Link>
  );
}
