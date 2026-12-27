"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowRight, ExternalLink, Loader2, RefreshCw, Search, ShieldAlert } from "lucide-react";
import { ProgressRing } from "@/components/ui/ProgressRing";
import { StatusPill } from "@/components/ui/CopyButton";
import { IgReferenceSection } from "@/components/modules/radar/IgReferenceSection";
import { formatIdNumber, formatShortDateId, safeExternalUrl } from "@/lib/format";
import { buildLocalIdeaTest } from "@/lib/heuristics";
import type { ArchivePost, IdeaTestResult, RadarIssue, ReviewProject } from "@/types/studio";

const DEFAULT_IDEA =
  "Bikin Reels 30 detik jalur baru Suroboyo Bus ke Wisata Kota Lama Surabaya";

function SimilarPostThumb({ post }: { post: ArchivePost }) {
  const [imgState, setImgState] = useState<"loading" | "loaded" | "failed">(
    post.thumb ? "loading" : "failed",
  );
  const imgRef = useRef<HTMLImageElement>(null);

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
    }, 8000);
    return () => clearTimeout(timer);
  }, [post.thumb]);

  return (
    <div className="relative aspect-[4/5] w-20 shrink-0 overflow-hidden rounded-xl border border-[#EAE6E0] bg-[#1F1D1A]">
      {imgState !== "loaded" ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 px-1 text-center text-white/75">
          <img
            src="/assets/logos/09_monogram_B_white.svg"
            alt=""
            className="h-6 w-6 object-contain opacity-65"
          />
          <span className="text-[8px] font-medium leading-tight">
            {imgState === "failed" ? "Tidak ada pratinjau" : "Memuat..."}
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
  );
}

export function RadarView({
  archivePosts,
  radarIssues,
  projects = [],
  initialRadarMeta,
  onSendIdeaToBrief,
}: {
  archivePosts: ArchivePost[];
  radarIssues: RadarIssue[];
  projects?: ReviewProject[];
  initialRadarMeta?: { source: "live" | "cache" | "seed"; fetchedAt: string };
  onSendIdeaToBrief: (idea: string) => void;
}) {
  const [subTab, setSubTab] = useState<"ide" | "referensi" | "berita">("ide");
  const [idea, setIdea] = useState(DEFAULT_IDEA);
  const [scoredIdea, setScoredIdea] = useState(DEFAULT_IDEA);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [hideFiltered, setHideFiltered] = useState(false);
  const [issues, setIssues] = useState<RadarIssue[]>(radarIssues);
  const [radarSource, setRadarSource] = useState<"live" | "cache" | "seed">(
    initialRadarMeta?.source ?? "cache",
  );
  const [radarFetchedAt, setRadarFetchedAt] = useState<string>(initialRadarMeta?.fetchedAt ?? "");
  const [radarQuery, setRadarQuery] = useState("");
  const [radarLoading, setRadarLoading] = useState(false);
  const [result, setResult] = useState<IdeaTestResult>(() =>
    buildLocalIdeaTest(DEFAULT_IDEA, archivePosts),
  );

  const loadRadar = async (opts?: { refresh?: boolean; query?: string }) => {
    setRadarLoading(true);
    try {
      const qs = new URLSearchParams();
      if (opts?.refresh) qs.set("refresh", "1");
      if (opts?.query?.trim()) qs.set("q", opts.query.trim());
      const res = await fetch(`/api/radar${qs.toString() ? `?${qs.toString()}` : ""}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const json = (await res.json()) as {
          ok?: boolean;
          source?: "live" | "cache" | "seed";
          fetchedAt?: string;
          issues?: RadarIssue[];
        };
        if (json.ok && Array.isArray(json.issues)) {
          setIssues(json.issues);
          if (json.source) setRadarSource(json.source);
          if (json.fetchedAt) setRadarFetchedAt(json.fetchedAt);
        }
      }
    } catch {
      // Keep existing list on transient offline error
    } finally {
      setRadarLoading(false);
    }
  };

  // Sync the 3 similar posts automatically whenever real SQLite/Meta feed arrives.
  useEffect(() => {
    if (result.source === "offline") {
      setResult(buildLocalIdeaTest(idea, archivePosts));
    } else {
      const refreshed = buildLocalIdeaTest(idea, archivePosts);
      setResult((prev) => ({ ...prev, similarPosts: refreshed.similarPosts }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [archivePosts]);

  const isStale = idea.trim() !== scoredIdea.trim();

  const handleTest = async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/ai/uji-ide", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idea }),
      });
      if (res.status === 401 || res.status === 403) {
        throw new Error(
          res.status === 401
            ? "Sesi berakhir. Silakan masuk ulang untuk menguji ide."
            : "Peran akun Anda tidak diizinkan menjalankan uji ide.",
        );
      }
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || "Gagal menguji ide.");
      setResult(json.result);
      setScoredIdea(idea);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal menguji ide.");
    } finally {
      setLoading(false);
    }
  };

  const visibleIssues = hideFiltered
    ? issues.filter((i) => i.neutrality === "aman")
    : issues;

  const radarSyncLabel = radarFetchedAt
    ? new Date(radarFetchedAt).toLocaleString("id-ID", {
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "";

  return (
    <div className="space-y-4">
      <div className="inline-flex rounded-2xl border border-[#EAE6E0] bg-[#F7F5F2] p-1">
        {(
          [
            { id: "ide", label: "Uji Ide & Post Serupa" },
            { id: "referensi", label: "Referensi IG" },
            { id: "berita", label: `Radar Berita (${visibleIssues.length})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSubTab(tab.id)}
            className={`rounded-xl px-4 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              subTab === tab.id
                ? "bg-[#141414] text-white"
                : "text-[#5C5752] hover:bg-white hover:text-[#141414]"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {subTab === "ide" ? (
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.08fr)_minmax(0,1fr)]">
      {/* Left: Idea Tester + Hooks */}
      <div className="min-w-0 space-y-5">
        <section className="card-warm p-5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[#141414]">Tulis Ide Konten Mentah</h2>
              <p className="mt-0.5 text-xs text-[#5C5752]">
                Bandingkan ide dengan {archivePosts.length} arsip @surabaya dan aturan netralitas ASN.
              </p>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-[#EAE6E0] pt-3">
            <span className="text-[11px] font-medium text-[#5C5752]">Coba cepat:</span>
            {[
              "Rute baru Suroboyo Bus ke Kota Lama",
              "Jadwal layanan SIM Keliling pekan ini",
              "Tips siaga musim hujan dari BPBD",
            ].map((sample) => (
              <button
                key={sample}
                type="button"
                onClick={() => setIdea(sample)}
                className="rounded-full border border-[#EAE6E0] bg-[#F7F5F2] px-2.5 py-1 text-[11px] font-medium text-[#141414] hover:border-[#BE2930]/50 hover:bg-white cursor-pointer"
              >
                {sample}
              </button>
            ))}
          </div>

          <textarea
            rows={3}
            value={idea}
            onChange={(e) => setIdea(e.target.value)}
            placeholder="Contoh: Bikin Reels 30 detik rute baru feeder listrik FD4 menuju Kota Lama..."
            className="mt-3 w-full rounded-2xl border border-[#EAE6E0] bg-[#F7F5F2] p-3.5 text-sm leading-relaxed text-[#141414] focus:border-[#BE2930] focus:bg-white focus:outline-none"
          />

          {error ? <p className="mt-2 text-xs font-medium text-[#8E1E24]">{error}</p> : null}

          <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              disabled={loading}
              onClick={handleTest}
              className="inline-flex items-center gap-2 rounded-full bg-[#BE2930] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#8E1E24] disabled:opacity-60 cursor-pointer"
            >
              {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
              <span>{loading ? "Menilai Ide..." : "Uji Kelayakan Ide"}</span>
            </button>
            <span className="text-[11px] text-[#5C5752]">
              Rekomendasi: <strong className="text-[#141414]">{result.recommendedFormat}</strong>
            </span>
          </div>
        </section>

        {/* Verdict Row + Send to Brief aligned on the right */}
        <section className={`card-warm p-5 ${isStale ? "border-[#F6BA42]/70" : ""}`}>
          {isStale ? (
            <p className="mb-3 rounded-xl border border-[#F6BA42]/60 bg-[#FEF6E4] px-3 py-2 text-[11px] font-semibold text-[#8B420F]">
              Teks ide berubah sejak penilaian terakhir. Klik Uji Kelayakan Ide untuk memperbarui skor.
            </p>
          ) : null}
          <div className={`flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between ${isStale ? "opacity-70" : ""}`}>
            <div className="flex min-w-0 flex-1 items-center gap-3.5">
              <ProgressRing
                value={result.score}
                size={68}
                stroke={6.5}
                color={
                  isStale
                    ? "#A8A39B"
                    : result.score >= 78
                      ? "#6DA06F"
                      : result.score >= 55
                        ? "#F6BA42"
                        : "#BE2930"
                }
              />
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#5C5752]">
                  {isStale ? "Hasil Uji Ide (Perlu Uji Ulang)" : "Hasil Uji Ide"}
                </p>
                <h3 className="text-lg font-bold text-[#141414]">{result.verdict}</h3>
                <p className="mt-0.5 text-xs leading-relaxed text-[#5C5752]">
                  {result.reason}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onSendIdeaToBrief(idea)}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full bg-[#141414] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#333333] cursor-pointer"
            >
              <span>Kirim ke Brief</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
            {result.hooks.map((h) => (
              <div
                key={h.title}
                className={`rounded-2xl border p-4 ${
                  h.tone === "mint"
                    ? "border-[#B6E9D2] bg-[#EEF9F4]"
                    : "border-[#F6BA42]/50 bg-[#FEF6E4]"
                }`}
              >
                <p
                  className={`text-[11px] font-bold ${
                    h.tone === "mint" ? "text-[#141414]" : "text-[#8B420F]"
                  }`}
                >
                  {h.title}
                </p>
                <p className="mt-1.5 text-sm font-medium leading-relaxed text-[#141414]">
                  {h.copy}
                </p>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Right: 3 Similar Real @surabaya Posts with real IG thumbnails */}
      <div className="min-w-0 space-y-5">
        <section className="card-warm p-5 lg:sticky lg:top-6">
          <h3 className="text-base font-bold text-[#141414]">3 Post Serupa @surabaya</h3>
          <p className="mt-0.5 text-xs text-[#5C5752]">
            Pembanding dari {archivePosts.length} unggahan @surabaya.
          </p>

          <div className="mt-4 space-y-3.5">
            {result.similarPosts.map((post) => {
              const typeLabel =
                post.mediaType === "reel"
                  ? "REEL"
                  : post.mediaType === "carousel"
                    ? "CAROUSEL"
                    : "FOTO";
              return (
                <div
                  key={post.code}
                  className="flex gap-3.5 rounded-2xl border border-[#EAE6E0] bg-[#F7F5F2] p-3"
                >
                  <SimilarPostThumb post={post} />

                  <div className="flex min-w-0 flex-1 flex-col justify-between">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded bg-[#141414] px-1.5 py-0.5 text-[9px] font-semibold uppercase text-white">
                          {typeLabel}
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[9px] font-semibold ${
                            post.source === "live"
                              ? "bg-[#FCECEC] text-[#8E1E24]"
                              : "bg-white text-[#5C5752]"
                          }`}
                        >
                          {post.source === "live" ? "Terbaru" : "Arsip"}
                        </span>
                      </div>
                      <p className="mt-1 line-clamp-2 text-xs font-bold leading-snug text-[#141414]">
                        {post.title}
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#5C5752]">
                        {formatShortDateId(post.date)}
                      </p>
                    </div>

                    <div className="mt-2 flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-semibold text-[#141414] tabular-nums">
                        {formatIdNumber(post.likes)} suka ·{" "}
                        {post.plays !== null
                          ? `${formatIdNumber(post.plays)} tayang`
                          : `${formatIdNumber(post.comments)} komen`}
                      </span>
                      {safeExternalUrl(post.permalink) ? (
                        <a
                          href={safeExternalUrl(post.permalink) ?? "#"}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-[#8E1E24] hover:underline"
                        >
                          <span>Buka</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      ) : null}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
      ) : subTab === "referensi" ? (
        <IgReferenceSection
          projects={projects}
          onUseAsIdea={(ideaText) => {
            setIdea(ideaText);
            setSubTab("ide");
          }}
          onSendToBrief={(ideaText) => onSendIdeaToBrief(ideaText)}
        />
      ) : (
        <section className="card-warm p-5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold text-[#141414]">Radar Isu Lokal Non-Politik</h2>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    radarSource === "live"
                      ? "bg-[#EEF9F4] text-[#141414]"
                      : radarSource === "cache"
                        ? "bg-[#FEF6E4] text-[#8B420F]"
                        : "bg-[#F7F5F2] text-[#5C5752]"
                  }`}
                >
                  {radarSource === "live"
                    ? "Berita Terbaru"
                    : radarSource === "cache"
                      ? "Tersimpan (3 jam)"
                      : "Data Contoh"}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-[#5C5752]">
                Berita 7 hari terakhir (Google News, Suara Surabaya, ANTARA Jatim){radarSyncLabel ? ` · Diperbarui: ${radarSyncLabel}` : ""}. Topik politik disaring.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => void loadRadar({ refresh: true })}
                disabled={radarLoading}
                className="inline-flex items-center gap-1 rounded-full border border-[#EAE6E0] bg-white px-3 py-1.5 text-[11px] font-semibold text-[#141414] hover:bg-[#F7F5F2] disabled:opacity-60 cursor-pointer"
              >
                <RefreshCw className={`h-3 w-3 ${radarLoading ? "animate-spin" : ""}`} />
                <span>Segarkan</span>
              </button>
              <button
                type="button"
                onClick={() => setHideFiltered((v) => !v)}
                className={`rounded-full border px-3 py-1.5 text-[11px] font-semibold cursor-pointer ${
                  hideFiltered
                    ? "border-[#6DA06F] bg-[#ECF4EC] text-[#141414]"
                    : "border-[#EAE6E0] bg-white text-[#5C5752]"
                }`}
              >
                {hideFiltered ? "Aman Saja" : "Sembunyikan Disaring"}
              </button>
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void loadRadar({ query: radarQuery });
            }}
            className="mt-3 flex items-center gap-2"
          >
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#5C5752]" />
              <input
                value={radarQuery}
                onChange={(e) => setRadarQuery(e.target.value)}
                placeholder="Cari berita Surabaya (mis: banjir, tahun baru, feeder)..."
                className="w-full rounded-full border border-[#EAE6E0] bg-[#F7F5F2] py-2 pl-8 pr-3 text-xs text-[#141414] focus:border-[#BE2930] focus:bg-white focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={radarLoading}
              className="shrink-0 rounded-full bg-[#141414] px-4 py-2 text-[11px] font-semibold text-white hover:bg-[#333333] disabled:opacity-60 cursor-pointer"
            >
              Cari
            </button>
            {radarQuery.trim() ? (
              <button
                type="button"
                onClick={() => {
                  setRadarQuery("");
                  void loadRadar({ refresh: false });
                }}
                className="shrink-0 rounded-full border border-[#EAE6E0] bg-white px-3 py-2 text-[11px] font-semibold text-[#5C5752] hover:bg-[#F7F5F2] cursor-pointer"
              >
                Reset
              </button>
            ) : null}
          </form>

          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
            {visibleIssues.length === 0 ? (
              <p className="md:col-span-2 rounded-xl bg-[#F7F5F2] px-4 py-6 text-center text-xs text-[#5C5752]">
                Tidak ada berita yang cocok untuk kata kunci ini.
              </p>
            ) : null}
            {visibleIssues.map((issue) => {
              const extLink = safeExternalUrl(issue.link);
              return (
                <div
                  key={issue.id}
                  className="flex items-start justify-between gap-3 rounded-xl border border-[#EAE6E0] bg-[#F7F5F2] p-3.5"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[10px] font-semibold text-[#5C5752]">
                        {issue.category} · {formatShortDateId(issue.date)} · {issue.source}
                      </span>
                      <StatusPill status={issue.neutrality} />
                    </div>
                    <p className="mt-1 text-xs font-bold leading-snug text-[#141414]">{issue.title}</p>
                    <p className="mt-0.5 text-[11px] leading-snug text-[#5C5752]">{issue.summary}</p>
                    {extLink ? (
                      <a
                        href={extLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-1.5 inline-flex items-center gap-1 text-[10.5px] font-semibold text-[#8E1E24] hover:underline"
                      >
                        <span>Baca sumber asli</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    ) : null}
                  </div>
                  {issue.neutrality === "aman" ? (
                    <button
                      type="button"
                      onClick={() => onSendIdeaToBrief(issue.title)}
                      className="shrink-0 rounded-full border border-[#EAE6E0] bg-white px-3 py-1.5 text-[11px] font-semibold text-[#141414] hover:border-[#BE2930]/50 cursor-pointer"
                    >
                      Pakai
                    </button>
                  ) : (
                    <ShieldAlert className="h-4 w-4 shrink-0 text-[#8E1E24]" />
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
