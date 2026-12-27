"use client";

import { useEffect, useState } from "react";
import {
  ArrowRight,
  ExternalLink,
  Flame,
  Loader2,
  RefreshCw,
  Search,
  Sparkles,
} from "lucide-react";
import { formatIdNumber, formatShortDateId, safeExternalUrl } from "@/lib/format";
import type { IgRefAccountPreset, IgRefPost } from "@/lib/ig-references";

const FALLBACK_PRESETS: IgRefAccountPreset[] = [
  { username: "lovesuroboyo", label: "@lovesuroboyo", category: "Komunitas & Wisata" },
  { username: "aslisuroboyo", label: "@aslisuroboyo", category: "Komunitas & Wisata" },
  { username: "ini_surabaya", label: "@ini_surabaya", category: "Komunitas & Wisata" },
  { username: "disbudporaparsby", label: "@disbudporaparsby", category: "Kota & OPD" },
  { username: "dishubsurabaya", label: "@dishubsurabaya", category: "Kota & OPD" },
  { username: "eventsurabaya", label: "@eventsurabaya", category: "Kuliner & Event" },
  { username: "surabayafoodies", label: "@surabayafoodies", category: "Kuliner & Event" },
];

export function IgReferenceSection({
  onUseAsIdea,
  onSendToBrief,
}: {
  onUseAsIdea: (ideaText: string) => void;
  onSendToBrief: (ideaText: string) => void;
}) {
  const [selectedUser, setSelectedUser] = useState<string>(""); // "" = Otomatis gabung tren Surabaya
  const [customUser, setCustomUser] = useState<string>("");
  const [query, setQuery] = useState<string>("");
  const [sort, setSort] = useState<"trending" | "latest">("trending");
  const [loading, setLoading] = useState<boolean>(false);
  const [presets, setPresets] = useState<IgRefAccountPreset[]>(FALLBACK_PRESETS);
  const [posts, setPosts] = useState<IgRefPost[]>([]);
  const [source, setSource] = useState<"live" | "cache" | "fallback">("live");
  const [warning, setWarning] = useState<string>("");
  const [hasLoaded, setHasLoaded] = useState<boolean>(false);

  const loadRefs = async (opts?: {
    username?: string;
    q?: string;
    sortMode?: "trending" | "latest";
    refresh?: boolean;
  }) => {
    setLoading(true);
    setWarning("");
    try {
      const targetUser = (opts?.username ?? (customUser.trim() || selectedUser)).trim();
      const targetQuery = (opts?.q ?? query).trim();
      const targetSort = opts?.sortMode ?? sort;

      const qs = new URLSearchParams();
      if (targetUser) qs.set("username", targetUser);
      if (targetQuery) qs.set("q", targetQuery);
      qs.set("sort", targetSort);
      if (opts?.refresh) qs.set("refresh", "1");

      const res = await fetch(`/api/radar/ig-references?${qs.toString()}`, {
        cache: "no-store",
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        source?: "live" | "cache" | "fallback";
        posts?: IgRefPost[];
        presets?: IgRefAccountPreset[];
        warning?: string;
        error?: string;
      };
      if (!res.ok) {
        setWarning(json.error || "Gagal mengambil referensi Instagram.");
        return;
      }
      if (Array.isArray(json.presets) && json.presets.length > 0) setPresets(json.presets);
      if (Array.isArray(json.posts)) setPosts(json.posts);
      if (json.source) setSource(json.source);
      if (json.warning) setWarning(json.warning);
      setHasLoaded(true);
    } catch {
      setWarning("Koneksi terputus saat mengambil referensi Instagram.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!hasLoaded) {
      void loadRefs({ username: "", q: "", sortMode: "trending" });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const buildIdeaPrompt = (post: IgRefPost) => {
    const cleanTitle = post.title.replace(/\s+/g, " ").trim();
    const formatHint =
      post.mediaType === "reel"
        ? "Reels 9:16"
        : post.mediaType === "carousel"
          ? "Carousel 4:5"
          : "Poster 4:5";
    return `Adaptasi ${formatHint} untuk @surabaya terinspirasi dari ${post.accountLabel}: ${cleanTitle} (Referensi: ${post.permalink})`;
  };

  return (
    <section className="card-warm p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-bold text-[#141414]">Referensi Konten Instagram</h2>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                source === "live"
                  ? "bg-[#EEF9F4] text-[#141414]"
                  : "bg-[#FEF6E4] text-[#8B420F]"
              }`}
            >
              {source === "live" ? "Live Instagram" : "Cache 2 Jam"}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-[#5C5752]">
            Mode Otomatis merangkum konten paling ramai dari akun publik Surabaya, atau pilih akun / kata kunci tertentu.
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setSort("trending");
              void loadRefs({ sortMode: "trending" });
            }}
            className={`inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-[11px] font-semibold cursor-pointer ${
              sort === "trending"
                ? "border-[#141414] bg-[#141414] text-white"
                : "border-[#EAE6E0] bg-white text-[#5C5752] hover:text-[#141414]"
            }`}
          >
            <Flame className="h-3 w-3 text-[#F6BA42]" />
            <span>Paling Ramai</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setSort("latest");
              void loadRefs({ sortMode: "latest" });
            }}
            className={`rounded-full border px-3 py-1.5 text-[11px] font-semibold cursor-pointer ${
              sort === "latest"
                ? "border-[#141414] bg-[#141414] text-white"
                : "border-[#EAE6E0] bg-white text-[#5C5752] hover:text-[#141414]"
            }`}
          >
            Terbaru
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadRefs({ refresh: true })}
            className="inline-flex items-center gap-1 rounded-full border border-[#EAE6E0] bg-white px-3 py-1.5 text-[11px] font-semibold text-[#141414] hover:bg-[#F7F5F2] disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} />
            <span>Segarkan</span>
          </button>
        </div>
      </div>

      {/* Preset Account Chips (Automatic multi-account mode + specific presets) */}
      <div className="flex flex-wrap items-center gap-1.5 border-t border-[#EAE6E0] pt-3">
        <button
          type="button"
          onClick={() => {
            setSelectedUser("");
            setCustomUser("");
            void loadRefs({ username: "" });
          }}
          className={`rounded-full border px-3 py-1 text-[11px] font-semibold cursor-pointer ${
            selectedUser === "" && !customUser.trim()
              ? "border-[#BE2930] bg-[#FCECEC] text-[#8E1E24]"
              : "border-[#EAE6E0] bg-[#F7F5F2] text-[#141414] hover:bg-white"
          }`}
        >
          Otomatis Tren Surabaya
        </button>
        {presets.map((p) => {
          const active = selectedUser === p.username && !customUser.trim();
          return (
            <button
              key={p.username}
              type="button"
              onClick={() => {
                setSelectedUser(p.username);
                setCustomUser("");
                void loadRefs({ username: p.username });
              }}
              className={`rounded-full border px-3 py-1 text-[11px] font-semibold cursor-pointer ${
                active
                  ? "border-[#BE2930] bg-[#FCECEC] text-[#8E1E24]"
                  : "border-[#EAE6E0] bg-white text-[#5C5752] hover:border-[#141414]/30 hover:text-[#141414]"
              }`}
            >
              {p.label}
            </button>
          );
        })}
      </div>

      {/* Filter Bar: Optional @username + Keyword */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void loadRefs();
        }}
        className="grid grid-cols-1 gap-2 sm:grid-cols-[220px_minmax(0,1fr)_auto]"
      >
        <input
          value={customUser}
          onChange={(e) => setCustomUser(e.target.value)}
          placeholder="Opsional: @username IG lain..."
          className="rounded-full border border-[#EAE6E0] bg-[#F7F5F2] px-3.5 py-2 text-xs text-[#141414] focus:border-[#BE2930] focus:bg-white focus:outline-none"
        />
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#5C5752]" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter kata kunci (mis: kota lama, kuliner, taman, event)..."
            className="w-full rounded-full border border-[#EAE6E0] bg-[#F7F5F2] py-2 pl-8 pr-3 text-xs text-[#141414] focus:border-[#BE2930] focus:bg-white focus:outline-none"
          />
        </div>
        <button
          type="submit"
          disabled={loading}
          className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[#141414] px-4 py-2 text-xs font-semibold text-white hover:bg-[#333333] disabled:opacity-60 cursor-pointer"
        >
          {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}
          <span>Cari Referensi</span>
        </button>
      </form>

      {warning ? (
        <p className="rounded-xl border border-[#F6BA42]/60 bg-[#FEF6E4] px-3.5 py-2 text-xs font-medium text-[#8B420F]">
          {warning}
        </p>
      ) : null}

      {loading && posts.length === 0 ? (
        <div className="flex items-center justify-center gap-2 rounded-2xl border border-dashed border-[#EAE6E0] bg-[#F7F5F2] py-12 text-xs text-[#5C5752]">
          <Loader2 className="h-4 w-4 animate-spin text-[#BE2930]" />
          <span>Mengambil referensi konten Instagram...</span>
        </div>
      ) : posts.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#EAE6E0] bg-[#F7F5F2] py-10 text-center text-xs text-[#5C5752]">
          Tidak ada konten yang cocok dengan kata kunci atau akun ini. Coba kosongkan kata kunci atau pilih mode Otomatis.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3">
          {posts.map((post) => {
            const safeLink = safeExternalUrl(post.permalink);
            const ideaPrompt = buildIdeaPrompt(post);
            const typeBadge =
              post.mediaType === "reel"
                ? "REELS"
                : post.mediaType === "carousel"
                  ? "CAROUSEL"
                  : "FOTO";
            return (
              <article
                key={`${post.username}-${post.code}`}
                className="flex flex-col justify-between rounded-2xl border border-[#EAE6E0] bg-[#FCFBF9] p-4"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-full bg-[#141414] px-2.5 py-0.5 text-[10px] font-bold text-white">
                      {post.accountLabel}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <span className="rounded bg-[#EAE6E0] px-1.5 py-0.5 font-mono text-[9.5px] font-bold text-[#141414]">
                        {typeBadge}
                      </span>
                      <span className="font-mono text-[10px] text-[#5C5752]">
                        {formatShortDateId(post.date)}
                      </span>
                    </div>
                  </div>

                  <h3 className="line-clamp-2 text-xs font-bold leading-snug text-[#141414]">
                    {post.title}
                  </h3>
                  <p className="line-clamp-3 text-[11px] leading-relaxed text-[#5C5752]">
                    {post.caption || post.title}
                  </p>
                </div>

                <div className="mt-3 space-y-2.5 border-t border-[#EAE6E0] pt-2.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-mono font-semibold text-[#141414] tabular-nums">
                      {formatIdNumber(post.likes)} suka · {formatIdNumber(post.comments)} komen
                    </span>
                    {safeLink ? (
                      <a
                        href={safeLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-[#8E1E24] hover:underline"
                      >
                        <span>Lihat IG</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => onUseAsIdea(ideaPrompt)}
                      className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-full border border-[#EAE6E0] bg-white px-3 py-1.5 text-[11px] font-semibold text-[#141414] hover:border-[#BE2930]/40 hover:bg-[#FCECEC]"
                    >
                      <Sparkles className="h-3 w-3 text-[#BE2930]" />
                      <span>Jadikan Ide</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onSendToBrief(ideaPrompt)}
                      className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-full bg-[#141414] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#333333]"
                    >
                      <span>Ke Brief</span>
                      <ArrowRight className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
