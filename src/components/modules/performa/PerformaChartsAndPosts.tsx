"use client";

import { useRef, useState } from "react";
import {
  BarChart3,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Film,
  Images,
  LayoutGrid,
  Link2,
  Loader2,
  Search,
  SlidersHorizontal,
  TrendingUp,
} from "lucide-react";
import { formatIdNumber, formatShortDateId, safeExternalUrl } from "@/lib/format";
import { PostThumbCard } from "./PerformaWidgets";
import type { computeFeedAnalytics } from "@/lib/feed-analytics";
type FeedAnalytics = ReturnType<typeof computeFeedAnalytics>;

export function PerformaKpiGrid({
  analytics,
  bestDay,
  isAllPeriod,
  periodLabel,
}: {
  analytics: FeedAnalytics | null | undefined;
  bestDay: FeedAnalytics["byDayOfWeek"][number] | null;
  isAllPeriod: boolean;
  periodLabel: string;
}) {
  return (
    <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <div className="card-warm p-4">
        <p className="text-[11px] font-medium text-[#5C5752]">
          Rata-rata Interaksi / Post
        </p>
        <p className="mt-1 font-mono text-2xl font-bold text-[#141414] tabular-nums">
          {analytics ? formatIdNumber(analytics.avgInteraction) : "-"}
        </p>
        <p className="mt-1 text-[11px] text-[#5C5752]">
          {analytics
            ? `${formatIdNumber(analytics.avgLikes)} suka · ${formatIdNumber(analytics.avgComments)} komen`
            : "Menunggu data"}
        </p>
      </div>

      <div className="card-warm p-4">
        <p className="text-[11px] font-medium text-[#5C5752]">Rasio Interaksi / Pengikut</p>
        <p className="mt-1 font-mono text-2xl font-bold text-[#BE2930] tabular-nums">
          {analytics?.avgEngagementRatePct !== null && analytics?.avgEngagementRatePct !== undefined
            ? `${analytics.avgEngagementRatePct.toFixed(3).replace(".", ",")}%`
            : "-"}
        </p>
        <p className="mt-1 text-[11px] text-[#5C5752]">
          Total {analytics ? formatIdNumber(analytics.totalLikes + analytics.totalComments) : "-"} interaksi pada periode ini
        </p>
      </div>

      <div className="card-warm p-4">
        <p className="text-[11px] font-medium text-[#5C5752]">Format Paling Kuat</p>
        <p className="mt-1 text-2xl font-bold text-[#141414]">
          {analytics?.bestFormat ?? "-"}
        </p>
        <p className="mt-1 text-[11px] text-[#5C5752]">
          {isAllPeriod
            ? "Rata-rata tertinggi semua data"
            : `Rata-rata tertinggi ${periodLabel}`}
        </p>
      </div>

      <div className="card-warm p-4">
        <p className="text-[11px] font-medium text-[#5C5752]">Hari Posting Terbaik</p>
        <p className="mt-1 text-2xl font-bold text-[#141414]">
          {bestDay && bestDay.count > 0 ? bestDay.day : "-"}
        </p>
        <p className="mt-1 text-[11px] text-[#5C5752]">
          {bestDay && bestDay.count > 0
            ? `Rata-rata ${formatIdNumber(bestDay.avgInteraction)} interaksi (${bestDay.count} post)`
            : "Belum cukup data"}
        </p>
      </div>
    </section>
  );
}
import type { ArchivePost } from "@/types/studio";

export function PerformaChartsAndPosts({
  analytics,
  maxFormatAvg,
  monthlySeries,
  maxMonthAvg,
  maxDayAvg,
  bestDay,
  isAllPeriod,
  effFrom,
  effTo,
  periodLabel,
  posts,
  feedPosts,
  reelPosts,
  topFeedPosts,
  topReelPosts,
  filteredPosts,
  filterType,
  query,
  sortBy,
  showAll,
  onApplyAll,
  onApplySingleMonth,
  onFilterTypeChange,
  onGroupTabChange,
  onQueryChange,
  onToggleSortBy,
  onToggleShowAll,
  onInspectPost,
  onInspectLink,
  linkLoading,
  linkError,
}: {
  analytics: FeedAnalytics | null | undefined;
  maxFormatAvg: number;
  monthlySeries: FeedAnalytics["byMonth"];
  maxMonthAvg: number;
  maxDayAvg: number;
  bestDay: FeedAnalytics["byDayOfWeek"][number] | null;
  isAllPeriod: boolean;
  effFrom: string;
  effTo: string;
  periodLabel: string;
  posts: ArchivePost[];
  feedPosts: ArchivePost[];
  reelPosts: ArchivePost[];
  topFeedPosts: ArchivePost[];
  topReelPosts: ArchivePost[];
  filteredPosts: ArchivePost[];
  filterType: "semua" | "carousel" | "photo" | "reel";
  query: string;
  sortBy: "terbaru" | "interaksi" | "suka" | "komentar";
  showAll: boolean;
  onApplyAll: () => void;
  onApplySingleMonth: (month: string) => void;
  onFilterTypeChange: (val: "semua" | "carousel" | "photo" | "reel") => void;
  onGroupTabChange: (val: "semua" | "feed" | "reels") => void;
  onQueryChange: (val: string) => void;
  onToggleSortBy: () => void;
  onToggleShowAll: () => void;
  onInspectPost: (post: ArchivePost) => void;
  onInspectLink: (rawUrl: string) => void;
  linkLoading: boolean;
  linkError: string;
}) {
  const [galleryMode, setGalleryMode] = useState<"slider" | "grid">("slider");
  const [galleryLimit, setGalleryLimit] = useState(24);
  const [linkInput, setLinkInput] = useState("");
  const sliderRef = useRef<HTMLDivElement>(null);

  const scrollSlider = (dir: -1 | 1) => {
    if (!sliderRef.current) return;
    sliderRef.current.scrollBy({ left: dir * 640, behavior: "smooth" });
  };
  return (
    <>
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="card-warm p-5">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-[#BE2930]" />
            <h3 className="text-sm font-bold text-[#141414]">Performa per Format</h3>
          </div>
          <div className="mt-4 space-y-3">
            {(analytics?.byFormat ?? []).map((f) => {
              const pct = Math.max(4, Math.round((f.avgInteraction / maxFormatAvg) * 100));
              return (
                <div key={f.format}>
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#141414]">
                      {f.label} <span className="font-normal text-[#5C5752]">({f.count})</span>
                    </span>
                    <span className="font-mono font-bold text-[#141414] tabular-nums">
                      {formatIdNumber(f.avgInteraction)}
                    </span>
                  </div>
                  <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-[#F2EFEA]">
                    <div
                      className="h-full rounded-full bg-[#BE2930] transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <p className="mt-1 text-[10px] text-[#5C5752]">
                    {formatIdNumber(f.avgLikes)} suka · {formatIdNumber(f.avgComments)} komentar
                  </p>
                </div>
              );
            })}
          </div>
        </div>

        <div className="card-warm p-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-[#6DA06F]" />
              <h3 className="text-sm font-bold text-[#141414]">Tren Rata-rata Bulanan</h3>
            </div>
            <span className="text-[10px] text-[#5C5752]">Klik bar untuk filter</span>
          </div>
          <div className="mt-4 space-y-2">
            {monthlySeries.map((m) => {
              const pct = Math.max(4, Math.round((m.avgInteraction / maxMonthAvg) * 100));
              const isInRange = !isAllPeriod && m.month >= effFrom && m.month <= effTo;
              return (
                <button
                  key={m.month}
                  type="button"
                  onClick={() =>
                    !isAllPeriod && effFrom === m.month && effTo === m.month
                      ? onApplyAll()
                      : onApplySingleMonth(m.month)
                  }
                  className={`flex w-full items-center gap-2.5 rounded-lg px-1.5 py-1 text-xs transition-colors cursor-pointer ${
                    isInRange ? "bg-[#FCECEC]" : "hover:bg-[#F7F5F2]"
                  }`}
                >
                  <span
                    className={`w-16 shrink-0 text-left font-mono text-[11px] ${
                      isInRange ? "font-bold text-[#BE2930]" : "text-[#5C5752]"
                    }`}
                  >
                    {m.month}
                  </span>
                  <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-[#F2EFEA]">
                    <div
                      className={`h-full rounded-full transition-all ${
                        isInRange ? "bg-[#BE2930]" : "bg-[#6DA06F]"
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <span className="w-14 shrink-0 text-right font-mono text-[11px] font-semibold text-[#141414] tabular-nums">
                    {formatIdNumber(m.avgInteraction)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="card-warm p-5">
          <h3 className="text-sm font-bold text-[#141414]">Performa per Hari</h3>
          <p className="mt-0.5 text-[11px] text-[#5C5752]">
            Rata-rata suka + komentar berdasarkan hari unggah.
          </p>
          <div className="mt-4 flex h-[168px] items-end justify-between gap-2">
            {(analytics?.byDayOfWeek ?? []).map((d) => {
              const heightPct =
                d.count > 0 ? Math.max(10, Math.round((d.avgInteraction / maxDayAvg) * 100)) : 4;
              const isBest = bestDay && d.day === bestDay.day && d.count > 0;
              return (
                <div key={d.day} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
                  <span className="font-mono text-[9px] text-[#5C5752] tabular-nums">
                    {d.count > 0 ? formatIdNumber(d.avgInteraction) : "-"}
                  </span>
                  <div
                    className={`w-full rounded-t-lg transition-all ${
                      isBest ? "bg-[#BE2930]" : "bg-[#F6BA42]"
                    }`}
                    style={{ height: `${heightPct}%` }}
                  />
                  <span className="text-[10px] font-semibold text-[#141414]">{d.day}</span>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <section className="card-warm space-y-6 p-5">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Images className="h-4 w-4 text-[#BE2930]" />
              <h3 className="text-sm font-bold text-[#141414]">
                Feed Teratas — Carousel &amp; Foto ({feedPosts.length} post)
              </h3>
            </div>
            <span className="text-[11px] text-[#5C5752]">Rasio asli 4:5 (1080×1350)</span>
          </div>
          {topFeedPosts.length > 0 ? (
            <div className="mt-3 grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
              {topFeedPosts.map((post) => (
                <PostThumbCard
                  key={post.code}
                  post={post}
                  aspectClass="aspect-[4/5]"
                  onInspect={onInspectPost}
                />
              ))}
            </div>
          ) : (
            <p className="mt-3 rounded-xl bg-[#F7F5F2] px-4 py-6 text-center text-xs text-[#5C5752]">
              Belum ada post Feed pada periode ini.
            </p>
          )}
        </div>

        <div className="border-t border-[#EAE6E0] pt-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Film className="h-4 w-4 text-[#BE2930]" />
              <h3 className="text-sm font-bold text-[#141414]">
                Reels Teratas — Video Vertikal ({reelPosts.length} post)
              </h3>
            </div>
            <span className="text-[11px] text-[#5C5752]">Rasio asli 9:16 (1080×1920)</span>
          </div>
          {topReelPosts.length > 0 ? (
            <div className="mt-3 grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
              {topReelPosts.map((post) => (
                <PostThumbCard
                  key={post.code}
                  post={post}
                  aspectClass="aspect-[9/16]"
                  onInspect={onInspectPost}
                />
              ))}
            </div>
          ) : (
            <p className="mt-3 rounded-xl bg-[#F7F5F2] px-4 py-6 text-center text-xs text-[#5C5752]">
              Belum ada post Reels pada periode ini.
            </p>
          )}
        </div>
      </section>

      {/* Cek Insight Link IG Bebas Akun + Galeri Slider Semua Postingan */}
      <section className="card-warm space-y-4 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-[#141414]">
              Cek Insight Postingan &amp; Galeri Semua Konten ({filteredPosts.length})
            </h3>
            <p className="mt-0.5 text-[11px] text-[#5C5752]">
              Tempel link Instagram akun mana saja (termasuk @sapawargasby) atau klik kartu di bawah untuk melihat insight ala Instagram.
            </p>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (linkInput.trim()) onInspectLink(linkInput.trim());
            }}
            className="flex w-full flex-wrap items-center gap-2 lg:w-auto"
          >
            <div className="relative min-w-[260px] flex-1 lg:w-80">
              <Link2 className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#5C5752]" />
              <input
                value={linkInput}
                onChange={(e) => setLinkInput(e.target.value)}
                placeholder="Tempel link IG (https://instagram.com/reel/...)"
                className="w-full rounded-full border border-[#EAE6E0] bg-[#F7F5F2] py-2 pl-8 pr-3 text-xs text-[#141414] focus:border-[#BE2930] focus:bg-white focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={linkLoading || !linkInput.trim()}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#BE2930] px-4 py-2 text-xs font-semibold text-white hover:bg-[#8E1E24] disabled:opacity-50 cursor-pointer"
            >
              {linkLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}
              <span>Cek Insight</span>
            </button>
          </form>
        </div>

        {linkError ? (
          <p className="rounded-xl border border-[#BE2930]/30 bg-[#FCECEC] px-3.5 py-2 text-xs font-medium text-[#8E1E24]">
            {linkError}
          </p>
        ) : null}

        {/* Filter & Slider/Grid Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EAE6E0] pt-3">
          <div className="inline-flex flex-wrap rounded-full border border-[#EAE6E0] bg-[#F7F5F2] p-0.5">
            {(
              [
                { id: "semua", label: `Semua (${posts.length})` },
                { id: "carousel", label: `Carousel (${posts.filter((p) => p.mediaType === "carousel").length})` },
                { id: "photo", label: `Foto (${posts.filter((p) => p.mediaType === "photo").length})` },
                { id: "reel", label: `Reels (${reelPosts.length})` },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  onFilterTypeChange(t.id);
                  onGroupTabChange(t.id === "reel" ? "reels" : t.id === "semua" ? "semua" : "feed");
                }}
                className={`rounded-full px-3 py-1 text-[11px] font-semibold cursor-pointer ${
                  filterType === t.id
                    ? "bg-[#BE2930] text-white"
                    : "text-[#5C5752] hover:text-[#141414]"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#5C5752]" />
              <input
                value={query}
                onChange={(e) => onQueryChange(e.target.value)}
                placeholder="Cari judul atau kode..."
                className="w-44 rounded-full border border-[#EAE6E0] bg-[#F7F5F2] py-1.5 pl-8 pr-3 text-xs text-[#141414] focus:border-[#BE2930] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="inline-flex rounded-full border border-[#EAE6E0] bg-[#F7F5F2] p-0.5">
              <button
                type="button"
                onClick={() => setGalleryMode("slider")}
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                  galleryMode === "slider" ? "bg-[#141414] text-white" : "text-[#5C5752]"
                }`}
              >
                <SlidersHorizontal className="h-3 w-3" />
                <span>Slider</span>
              </button>
              <button
                type="button"
                onClick={() => setGalleryMode("grid")}
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                  galleryMode === "grid" ? "bg-[#141414] text-white" : "text-[#5C5752]"
                }`}
              >
                <LayoutGrid className="h-3 w-3" />
                <span>Grid</span>
              </button>
            </div>

            {galleryMode === "slider" ? (
              <div className="inline-flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => scrollSlider(-1)}
                  aria-label="Geser kiri"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#EAE6E0] bg-white text-[#141414] hover:bg-[#F7F5F2] cursor-pointer"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => scrollSlider(1)}
                  aria-label="Geser kanan"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#EAE6E0] bg-white text-[#141414] hover:bg-[#F7F5F2] cursor-pointer"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            ) : null}
          </div>
        </div>

        {filteredPosts.length === 0 ? (
          <p className="rounded-xl bg-[#F7F5F2] px-4 py-8 text-center text-xs text-[#5C5752]">
            Tidak ada postingan yang cocok dengan filter atau kata kunci.
          </p>
        ) : galleryMode === "slider" ? (
          <div
            ref={sliderRef}
            className="flex snap-x snap-mandatory gap-3.5 overflow-x-auto pb-2"
          >
            {filteredPosts.slice(0, galleryLimit).map((post) => (
              <div key={post.code} className="w-[220px] shrink-0 snap-start sm:w-[238px]">
                <PostThumbCard
                  post={post}
                  aspectClass={post.mediaType === "reel" ? "aspect-[9/16]" : "aspect-[4/5]"}
                  onInspect={onInspectPost}
                />
              </div>
            ))}
            {filteredPosts.length > galleryLimit ? (
              <div className="flex w-[180px] shrink-0 items-center justify-center">
                <button
                  type="button"
                  onClick={() => setGalleryLimit((n) => n + 24)}
                  className="rounded-full border border-[#EAE6E0] bg-white px-4 py-2 text-xs font-semibold text-[#141414] hover:bg-[#F7F5F2] cursor-pointer"
                >
                  Muat +{Math.min(24, filteredPosts.length - galleryLimit)} lagi
                </button>
              </div>
            ) : null}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4">
              {filteredPosts.slice(0, galleryLimit).map((post) => (
                <PostThumbCard
                  key={post.code}
                  post={post}
                  aspectClass={post.mediaType === "reel" ? "aspect-[9/16]" : "aspect-[4/5]"}
                  onInspect={onInspectPost}
                />
              ))}
            </div>
            {filteredPosts.length > galleryLimit ? (
              <div className="text-center">
                <button
                  type="button"
                  onClick={() => setGalleryLimit((n) => n + 24)}
                  className="rounded-full border border-[#EAE6E0] bg-white px-4 py-1.5 text-xs font-semibold text-[#141414] hover:bg-[#F7F5F2] cursor-pointer"
                >
                  Muat lebih banyak ({filteredPosts.length - galleryLimit} tersisa)
                </button>
              </div>
            ) : null}
          </div>
        )}
      </section>

      <section className="card-warm p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-[#141414]">
              Semua Konten Masuk ({filteredPosts.length})
            </h3>
            <p className="text-[11px] text-[#5C5752]">
              {isAllPeriod
                ? "Menampilkan semua bulan di arsip."
                : `Menampilkan periode ${periodLabel}.`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-full border border-[#EAE6E0] bg-[#F7F5F2] p-0.5">
              {(
                [
                  { id: "semua", label: `Semua (${posts.length})` },
                  { id: "carousel", label: `Carousel (${posts.filter((p) => p.mediaType === "carousel").length})` },
                  { id: "photo", label: `Foto (${posts.filter((p) => p.mediaType === "photo").length})` },
                  { id: "reel", label: `Reels (${reelPosts.length})` },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    onFilterTypeChange(t.id);
                    onGroupTabChange(t.id === "reel" ? "reels" : t.id === "semua" ? "semua" : "feed");
                  }}
                  className={`rounded-full px-3 py-1 text-[11px] font-semibold cursor-pointer ${
                    filterType === t.id
                      ? "bg-[#BE2930] text-white"
                      : "text-[#5C5752] hover:text-[#141414]"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#5C5752]" />
              <input
                value={query}
                onChange={(e) => onQueryChange(e.target.value)}
                placeholder="Cari caption atau kode..."
                className="w-48 rounded-full border border-[#EAE6E0] bg-[#F7F5F2] py-1.5 pl-8 pr-3 text-xs text-[#141414] focus:border-[#BE2930] focus:bg-white focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={onToggleSortBy}
              className="rounded-full border border-[#EAE6E0] bg-[#F7F5F2] px-3 py-1 text-[11px] font-semibold text-[#141414] hover:bg-[#EAE6E0] cursor-pointer"
            >
              Urut: {sortBy}
            </button>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto rounded-xl border border-[#EAE6E0]">
          <table className="w-full min-w-[820px] text-left text-xs">
            <thead className="bg-[#F7F5F2] text-[11px] font-semibold text-[#5C5752]">
              <tr>
                <th className="px-3.5 py-2.5">Tanggal</th>
                <th className="px-3.5 py-2.5">Jenis</th>
                <th className="px-3.5 py-2.5">Sumber</th>
                <th className="px-3.5 py-2.5">Judul / Baris Pertama</th>
                <th className="px-3.5 py-2.5 text-right">Suka</th>
                <th className="px-3.5 py-2.5 text-right">Komentar</th>
                <th className="px-3.5 py-2.5 text-right">Interaksi</th>
                <th className="px-3.5 py-2.5 text-right">Tayangan</th>
                <th className="px-3.5 py-2.5 text-right">Tautan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAE6E0]">
              {(showAll ? filteredPosts : filteredPosts.slice(0, 25)).map((post) => (
                <tr
                  key={post.code}
                  onClick={() => onInspectPost(post)}
                  className="hover:bg-[#F7F5F2]/80 cursor-pointer"
                >
                  <td className="whitespace-nowrap px-3.5 py-2.5 font-mono text-[11px] text-[#5C5752]">
                    {formatShortDateId(post.date)}
                  </td>
                  <td className="px-3.5 py-2.5">
                    <span className="rounded-full bg-[#EEF9F4] px-2 py-0.5 text-[10px] font-semibold capitalize text-[#141414]">
                      {post.mediaType}
                    </span>
                  </td>
                  <td className="px-3.5 py-2.5">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        post.source === "live"
                          ? "bg-[#EEF9F4] text-[#141414]"
                          : "bg-[#F7F5F2] text-[#5C5752]"
                      }`}
                    >
                      {post.source === "live" ? "Meta API" : "Arsip"}
                    </span>
                  </td>
                  <td className="max-w-[340px] px-3.5 py-2.5 leading-snug font-medium text-[#141414]">
                    {post.title}
                  </td>
                  <td className="px-3.5 py-2.5 text-right font-mono tabular-nums">
                    {formatIdNumber(post.likes)}
                  </td>
                  <td className="px-3.5 py-2.5 text-right font-mono tabular-nums">
                    {formatIdNumber(post.comments)}
                  </td>
                  <td className="px-3.5 py-2.5 text-right font-mono font-bold text-[#141414] tabular-nums">
                    {formatIdNumber(post.likes + post.comments)}
                  </td>
                  <td className="px-3.5 py-2.5 text-right font-mono text-[#5C5752] tabular-nums">
                    {post.plays !== null && post.plays !== undefined
                      ? formatIdNumber(post.plays)
                      : "-"}
                  </td>
                  <td className="px-3.5 py-2.5 text-right">
                    {safeExternalUrl(post.permalink) ? (
                      <a
                        href={safeExternalUrl(post.permalink) ?? "#"}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-[#8E1E24] hover:underline"
                      >
                        <span>IG</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    ) : (
                      <span className="text-[#5C5752]">-</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {filteredPosts.length > 25 ? (
          <div className="mt-3 text-center">
            <button
              type="button"
              onClick={onToggleShowAll}
              className="rounded-full border border-[#EAE6E0] bg-white px-4 py-1.5 text-xs font-semibold text-[#141414] hover:bg-[#F7F5F2] cursor-pointer"
            >
              {showAll
                ? "Tampilkan 25 terbaru"
                : `Tampilkan semua ${filteredPosts.length} post`}
            </button>
          </div>
        ) : null}
      </section>
    </>
  );
}
