"use client";

import { useEffect, useState } from "react";
import {
  ArrowRight,
  Bookmark,
  Check,
  Eye,
  Film,
  Flame,
  FolderPlus,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Zap,
} from "lucide-react";
import { ConfirmDeleteModal } from "@/components/ui/ConfirmDeleteModal";
import { formatIdNumber, formatShortDateId } from "@/lib/format";
import type { IgRefAccountPreset, IgRefPost, IgRefTopicCategory } from "@/lib/ig-references";
import type { CustomIgAccount, SavedCollection, SavedReferenceItem } from "@/lib/db/saved-refs";
import type { FreshIdeaItem } from "@/app/api/radar/fresh-idea/route";
import type { ReviewProject } from "@/types/studio";
import { IgReferencePreviewModal, proxyIgMediaUrl } from "./IgReferencePreviewModal";
import { SaveReferenceModal } from "./SaveReferenceModal";

const DEFAULT_CATEGORIES: Array<{ id: IgRefTopicCategory; label: string }> = [
  { id: "semua", label: "Semua Topik" },
  { id: "kota", label: "Kota & Pelayanan" },
  { id: "wisata", label: "Wisata & Heritage" },
  { id: "transportasi", label: "Transportasi & Lalin" },
  { id: "kuliner", label: "Kuliner & UMKM" },
  { id: "event", label: "Event & Pemuda" },
  { id: "edukasi", label: "Edukasi & Lingkungan" },
];

export function IgReferenceSection({
  projects = [],
  onUseAsIdea,
  onSendToBrief,
}: {
  projects?: ReviewProject[];
  onUseAsIdea: (ideaText: string) => void;
  onSendToBrief: (ideaText: string) => void;
}) {
  const [viewMode, setViewMode] = useState<"jelajah" | "koleksi">("jelajah");
  const [categories, setCategories] = useState(DEFAULT_CATEGORIES);
  const [selectedCat, setSelectedCat] = useState<IgRefTopicCategory>("semua");
  const [presets, setPresets] = useState<IgRefAccountPreset[]>([]);
  const [customAccounts, setCustomAccounts] = useState<CustomIgAccount[]>([]);
  const [selectedUser, setSelectedUser] = useState<string>("");
  const [customUser, setCustomUser] = useState<string>("");
  const [query, setQuery] = useState<string>("");
  const [sort, setSort] = useState<"trending" | "latest">("trending");
  const [loading, setLoading] = useState<boolean>(false);
  const [posts, setPosts] = useState<IgRefPost[]>([]);
  const [source, setSource] = useState<"live" | "cache" | "fallback">("live");
  const [warning, setWarning] = useState<string>("");
  const [hasLoaded, setHasLoaded] = useState<boolean>(false);

  // Preview + Save Modal + Saved Collections + Fresh Idea
  const [previewPost, setPreviewPost] = useState<IgRefPost | null>(null);
  const [saveTargetPost, setSaveTargetPost] = useState<IgRefPost | null>(null);
  const [collections, setCollections] = useState<SavedCollection[]>([]);
  const [savedItems, setSavedItems] = useState<SavedReferenceItem[]>([]);
  const [activeColFilter, setActiveColFilter] = useState<string>("semua");
  const [newColName, setNewColName] = useState("");
  const [savingAccount, setSavingAccount] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{ type: "item" | "collection"; id: string; label: string } | null>(null);

  const [freshLoading, setFreshLoading] = useState(false);
  const [freshIdeas, setFreshIdeas] = useState<FreshIdeaItem[]>([]);
  const [freshNotice, setFreshNotice] = useState("");

  const loadSaved = async (colId?: string) => {
    try {
      const qs = colId && colId !== "semua" ? `?collectionId=${encodeURIComponent(colId)}` : "";
      const res = await fetch(`/api/radar/saved${qs}`, { cache: "no-store" });
      if (!res.ok) return;
      const json = (await res.json()) as {
        ok?: boolean;
        collections?: SavedCollection[];
        items?: SavedReferenceItem[];
      };
      if (Array.isArray(json.collections)) setCollections(json.collections);
      if (Array.isArray(json.items)) setSavedItems(json.items);
    } catch {
      // ignore transient error
    }
  };

  const loadRefs = async (opts?: {
    username?: string;
    q?: string;
    category?: IgRefTopicCategory;
    sortMode?: "trending" | "latest";
    refresh?: boolean;
  }) => {
    setLoading(true);
    setWarning("");
    try {
      const targetUser = (opts?.username ?? (customUser.trim() || selectedUser)).trim();
      const targetQuery = (opts?.q ?? query).trim();
      const targetCat = opts?.category ?? selectedCat;
      const targetSort = opts?.sortMode ?? sort;

      const qs = new URLSearchParams();
      if (targetUser) qs.set("username", targetUser);
      if (targetQuery) qs.set("q", targetQuery);
      qs.set("category", targetCat);
      qs.set("sort", targetSort);
      if (opts?.refresh) qs.set("refresh", "1");

      const res = await fetch(`/api/radar/ig-references?${qs.toString()}`, { cache: "no-store" });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        source?: "live" | "cache" | "fallback";
        posts?: IgRefPost[];
        categories?: Array<{ id: IgRefTopicCategory; label: string }>;
        presets?: IgRefAccountPreset[];
        customAccounts?: CustomIgAccount[];
        warning?: string;
        error?: string;
      };
      if (!res.ok) {
        setWarning(json.error || "Gagal mengambil referensi Instagram.");
        return;
      }
      if (Array.isArray(json.categories) && json.categories.length > 0) setCategories(json.categories);
      if (Array.isArray(json.presets)) setPresets(json.presets);
      if (Array.isArray(json.customAccounts)) setCustomAccounts(json.customAccounts);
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
      void loadRefs({ username: "", q: "", category: "semua", sortMode: "trending" });
      void loadSaved();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSaveCustomAccount = async (uname: string) => {
    const clean = uname.trim().replace(/^@+/, "");
    if (clean.length < 2) return;
    setSavingAccount(true);
    try {
      const res = await fetch("/api/radar/ig-references", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: clean }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        customAccounts?: CustomIgAccount[];
      };
      if (res.ok && json.ok && Array.isArray(json.customAccounts)) {
        setCustomAccounts(json.customAccounts);
      }
    } finally {
      setSavingAccount(false);
    }
  };

  const handleCreateCollection = async (name: string): Promise<SavedCollection | null> => {
    const res = await fetch("/api/radar/saved", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "create_collection", name }),
    });
    const json = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      collection?: SavedCollection;
      collections?: SavedCollection[];
    };
    if (res.ok && json.ok) {
      if (Array.isArray(json.collections)) setCollections(json.collections);
      return json.collection ?? null;
    }
    return null;
  };

  const handleSavePostToCollection = async (collectionId: string, post: IgRefPost) => {
    const res = await fetch("/api/radar/saved", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "save_item",
        collectionId,
        kind: "ig_post",
        title: post.title,
        caption: post.caption,
        sourceAccount: post.accountLabel,
        mediaType: post.mediaType,
        aspectRatio: post.aspectRatio,
        thumbUrl: post.thumb,
        mediaUrl: post.full,
        slides: post.slides,
        permalink: post.permalink,
        likes: post.likes,
        comments: post.comments,
      }),
    });
    if (res.ok) {
      await loadSaved(activeColFilter);
    }
  };

  const handleSavePostToProjectMoodboard = async (projectId: string, post: IgRefPost): Promise<boolean> => {
    const imgUrl = post.full || post.thumb || post.permalink;
    const isHttpImg = /^https?:\/\//i.test(imgUrl);
    const res = await fetch(`/api/reviews/${encodeURIComponent(projectId)}/board`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        board: "moodboard",
        kind: isHttpImg ? "image" : "link",
        title: `${post.accountLabel}: ${post.title}`.slice(0, 120),
        url: isHttpImg ? imgUrl : post.permalink,
        note: (post.caption || post.permalink || "").slice(0, 800),
      }),
    });
    return res.ok;
  };

  const handleSaveFreshIdea = async (idea: FreshIdeaItem) => {
    const targetCol = collections[0]?.id || "col-ide-reels";
    const res = await fetch("/api/radar/saved", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "save_item",
        collectionId: targetCol,
        kind: "fresh_idea",
        title: idea.title,
        caption: `Hook: ${idea.hook}\nAngle: ${idea.angle}\nCTA: ${idea.cta}`,
        sourceAccount: "@surabaya",
        mediaType: idea.format.includes("Reels") ? "reel" : idea.format.includes("Carousel") ? "carousel" : "photo",
        aspectRatio: idea.format.includes("Reels") ? "9:16" : "4:5",
        ideaJson: JSON.stringify(idea),
      }),
    });
    if (res.ok) {
      setFreshNotice(`Ide "${idea.title}" tersimpan ke Koleksi.`);
      await loadSaved(activeColFilter);
    }
  };

  const handleGenerateFreshIdeas = async (targetPosts?: IgRefPost[]) => {
    const pool = targetPosts && targetPosts.length > 0 ? targetPosts : posts.slice(0, 4);
    if (pool.length === 0) return;
    setFreshLoading(true);
    setFreshNotice("");
    try {
      const res = await fetch("/api/radar/fresh-idea", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          topic: query.trim() || undefined,
          references: pool.map((p) => ({
            accountLabel: p.accountLabel,
            title: p.title,
            caption: p.caption,
            mediaType: p.mediaType,
          })),
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        ideas?: FreshIdeaItem[];
      };
      if (res.ok && json.ok && Array.isArray(json.ideas)) {
        setFreshIdeas(json.ideas);
      }
    } finally {
      setFreshLoading(false);
    }
  };

  const visiblePresets =
    selectedCat === "semua" ? presets.slice(0, 8) : presets.filter((p) => p.category === selectedCat);

  const visibleSaved =
    activeColFilter === "semua"
      ? savedItems
      : savedItems.filter((i) => i.collectionId === activeColFilter);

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
            Tarik referensi dari puluhan akun publik sesuai topik, lihat slide/video live, unduh ZIP/MP4, lalu racik Fresh Idea.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="inline-flex rounded-full border border-[#EAE6E0] bg-[#F7F5F2] p-0.5">
            <button
              type="button"
              onClick={() => setViewMode("jelajah")}
              className={`rounded-full px-3 py-1 text-[11px] font-semibold cursor-pointer ${
                viewMode === "jelajah" ? "bg-[#141414] text-white" : "text-[#5C5752] hover:text-[#141414]"
              }`}
            >
              Jelajah Tren
            </button>
            <button
              type="button"
              onClick={() => {
                setViewMode("koleksi");
                void loadSaved(activeColFilter);
              }}
              className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-semibold cursor-pointer ${
                viewMode === "koleksi" ? "bg-[#141414] text-white" : "text-[#5C5752] hover:text-[#141414]"
              }`}
            >
              <Bookmark className="h-3 w-3" />
              <span>Koleksi ({savedItems.length})</span>
            </button>
          </div>

          {viewMode === "jelajah" ? (
            <button
              type="button"
              disabled={freshLoading || posts.length === 0}
              onClick={() => void handleGenerateFreshIdeas()}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#F6BA42] bg-[#FEF6E4] px-3.5 py-1.5 text-[11px] font-semibold text-[#141414] hover:bg-[#FDEBC2] disabled:opacity-50 cursor-pointer"
            >
              {freshLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin text-[#BE2930]" /> : <Zap className="h-3.5 w-3.5 text-[#BE2930]" />}
              <span>Generate Fresh Idea</span>
            </button>
          ) : null}
        </div>
      </div>

      {viewMode === "koleksi" ? (
        <div className="space-y-4 border-t border-[#EAE6E0] pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setActiveColFilter("semua")}
                className={`rounded-full border px-3 py-1 text-[11px] font-semibold cursor-pointer ${
                  activeColFilter === "semua"
                    ? "border-[#141414] bg-[#141414] text-white"
                    : "border-[#EAE6E0] bg-white text-[#5C5752]"
                }`}
              >
                Semua ({savedItems.length})
              </button>
              {collections.map((c) => (
                <div key={c.id} className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setActiveColFilter(c.id)}
                    className={`rounded-full border px-3 py-1 text-[11px] font-semibold cursor-pointer ${
                      activeColFilter === c.id
                        ? "border-[#BE2930] bg-[#FCECEC] text-[#8E1E24]"
                        : "border-[#EAE6E0] bg-white text-[#5C5752]"
                    }`}
                  >
                    {c.name} ({c.itemCount})
                  </button>
                  {!c.id.startsWith("col-referensi") && !c.id.startsWith("col-ide") ? (
                    <button
                      type="button"
                      onClick={() => setDeleteTarget({ type: "collection", id: c.id, label: c.name })}
                      aria-label={`Hapus kelompok ${c.name}`}
                      className="rounded-full p-1 text-[#5C5752] hover:bg-[#FCECEC] hover:text-[#8E1E24] cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  ) : null}
                </div>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (newColName.trim().length < 2) return;
                void handleCreateCollection(newColName.trim()).then(() => setNewColName(""));
              }}
              className="flex items-center gap-1.5"
            >
              <input
                value={newColName}
                onChange={(e) => setNewColName(e.target.value)}
                placeholder="Nama kelompok baru..."
                className="rounded-full border border-[#EAE6E0] bg-[#F7F5F2] px-3 py-1.5 text-[11px] text-[#141414] focus:border-[#BE2930] focus:bg-white focus:outline-none"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-full bg-[#141414] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#333333] cursor-pointer"
              >
                <FolderPlus className="h-3 w-3" />
                <span>Buat</span>
              </button>
            </form>
          </div>

          {visibleSaved.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#EAE6E0] bg-[#F7F5F2] py-10 text-center text-xs text-[#5C5752]">
              Belum ada referensi atau Fresh Idea tersimpan di kelompok ini.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3">
              {visibleSaved.map((item) => (
                <article
                  key={item.id}
                  className="flex flex-col justify-between rounded-2xl border border-[#EAE6E0] bg-[#FCFBF9] p-4"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded-full bg-[#141414] px-2.5 py-0.5 text-[10px] font-bold text-white">
                        {item.kind === "fresh_idea" ? "FRESH IDEA" : item.sourceAccount}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span className="rounded bg-[#EAE6E0] px-1.5 py-0.5 text-[9.5px] font-semibold text-[#141414]">
                          {item.collectionName}
                        </span>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget({ type: "item", id: item.id, label: item.title })}
                          aria-label={`Hapus ${item.title}`}
                          className="rounded p-1 text-[#5C5752] hover:bg-[#FCECEC] hover:text-[#8E1E24] cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {item.thumbUrl ? (
                      <div
                        className={`overflow-hidden rounded-xl border border-[#EAE6E0] bg-[#141414] ${
                          item.aspectRatio === "9:16" ? "aspect-[9/16] max-h-56" : "aspect-[4/5] max-h-56"
                        }`}
                      >
                        <img
                          src={proxyIgMediaUrl(item.thumbUrl)}
                          alt={item.title}
                          className="h-full w-full object-cover"
                          loading="lazy"
                        />
                      </div>
                    ) : null}

                    <h3 className="text-xs font-bold leading-snug text-[#141414]">{item.title}</h3>
                    <p className="line-clamp-3 whitespace-pre-line text-[11px] leading-relaxed text-[#5C5752]">
                      {item.caption}
                    </p>
                  </div>

                  <div className="mt-3 flex gap-1.5 border-t border-[#EAE6E0] pt-2.5">
                    <button
                      type="button"
                      onClick={() => onUseAsIdea(`${item.title} — ${item.caption.slice(0, 180)}`)}
                      className="inline-flex flex-1 items-center justify-center gap-1 rounded-full border border-[#EAE6E0] bg-white px-3 py-1.5 text-[11px] font-semibold text-[#141414] hover:border-[#BE2930]/40 cursor-pointer"
                    >
                      <Zap className="h-3 w-3 text-[#BE2930]" />
                      <span>Uji Ide</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onSendToBrief(`${item.title}\n\n${item.caption}`)}
                      className="inline-flex flex-1 items-center justify-center gap-1 rounded-full bg-[#141414] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#333333] cursor-pointer"
                    >
                      <span>Ke Brief</span>
                      <ArrowRight className="h-3 w-3" />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Topic Category Tabs */}
          <div className="flex flex-wrap items-center gap-1.5 border-t border-[#EAE6E0] pt-3">
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  setSelectedCat(cat.id);
                  setSelectedUser("");
                  setCustomUser("");
                  void loadRefs({ category: cat.id, username: "" });
                }}
                className={`rounded-full border px-3 py-1 text-[11px] font-semibold cursor-pointer ${
                  selectedCat === cat.id && !selectedUser && !customUser.trim()
                    ? "border-[#141414] bg-[#141414] text-white"
                    : "border-[#EAE6E0] bg-[#F7F5F2] text-[#5C5752] hover:text-[#141414]"
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          {/* Account Chips (Contextual Presets + Saved Custom Accounts) */}
          <div className="flex flex-wrap items-center gap-1.5">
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
                  : "border-[#EAE6E0] bg-white text-[#5C5752] hover:text-[#141414]"
              }`}
            >
              Otomatis Multi-Akun
            </button>
            {visiblePresets.map((p) => (
              <button
                key={p.username}
                type="button"
                onClick={() => {
                  setSelectedUser(p.username);
                  setCustomUser("");
                  void loadRefs({ username: p.username });
                }}
                className={`rounded-full border px-3 py-1 text-[11px] font-semibold cursor-pointer ${
                  selectedUser === p.username && !customUser.trim()
                    ? "border-[#BE2930] bg-[#FCECEC] text-[#8E1E24]"
                    : "border-[#EAE6E0] bg-white text-[#5C5752] hover:text-[#141414]"
                }`}
              >
                {p.label}
              </button>
            ))}
            {customAccounts.map((ca) => (
              <button
                key={ca.username}
                type="button"
                onClick={() => {
                  setSelectedUser(ca.username);
                  setCustomUser("");
                  void loadRefs({ username: ca.username });
                }}
                className={`rounded-full border px-3 py-1 text-[11px] font-semibold cursor-pointer ${
                  selectedUser === ca.username && !customUser.trim()
                    ? "border-[#BE2930] bg-[#FCECEC] text-[#8E1E24]"
                    : "border-[#6DA06F]/50 bg-[#EEF9F4] text-[#141414]"
                }`}
              >
                {ca.label}
              </button>
            ))}
          </div>

          {/* Search & Sort Controls */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void loadRefs();
            }}
            className="grid grid-cols-1 gap-2 sm:grid-cols-[240px_minmax(0,1fr)_auto_auto]"
          >
            <div className="flex gap-1">
              <input
                value={customUser}
                onChange={(e) => setCustomUser(e.target.value)}
                placeholder="Ketik @username IG mana saja..."
                className="min-w-0 flex-1 rounded-full border border-[#EAE6E0] bg-[#F7F5F2] px-3.5 py-2 text-xs text-[#141414] focus:border-[#BE2930] focus:bg-white focus:outline-none"
              />
              {customUser.trim().length >= 2 ? (
                <button
                  type="button"
                  disabled={savingAccount}
                  onClick={() => void handleSaveCustomAccount(customUser)}
                  title="Simpan akun ini ke favorit tim"
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#6DA06F]/50 bg-[#EEF9F4] text-[#141414] hover:bg-[#DCF3E7] cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </div>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#5C5752]" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Kata kunci topik (mis: kota lama, banjir, kuliner, bus)..."
                className="w-full rounded-full border border-[#EAE6E0] bg-[#F7F5F2] py-2 pl-8 pr-3 text-xs text-[#141414] focus:border-[#BE2930] focus:bg-white focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[#141414] px-4 py-2 text-xs font-semibold text-white hover:bg-[#333333] disabled:opacity-60 cursor-pointer"
            >
              {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}
              <span>Cari</span>
            </button>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setSort("trending");
                  void loadRefs({ sortMode: "trending" });
                }}
                className={`inline-flex items-center gap-1 rounded-full border px-3 py-2 text-[11px] font-semibold cursor-pointer ${
                  sort === "trending" ? "border-[#141414] bg-[#141414] text-white" : "border-[#EAE6E0] bg-white text-[#5C5752]"
                }`}
              >
                <Flame className="h-3 w-3 text-[#F6BA42]" />
                <span>Ramai</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setSort("latest");
                  void loadRefs({ sortMode: "latest" });
                }}
                className={`rounded-full border px-3 py-2 text-[11px] font-semibold cursor-pointer ${
                  sort === "latest" ? "border-[#141414] bg-[#141414] text-white" : "border-[#EAE6E0] bg-white text-[#5C5752]"
                }`}
              >
                Terbaru
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={() => void loadRefs({ refresh: true })}
                aria-label="Segarkan referensi"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#EAE6E0] bg-white text-[#141414] hover:bg-[#F7F5F2] disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              </button>
            </div>
          </form>

          {/* Fresh Ideas Generated Panel */}
          {freshIdeas.length > 0 ? (
            <div className="rounded-2xl border border-[#F6BA42]/60 bg-[#FEF6E4]/65 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Zap className="h-4 w-4 text-[#BE2930]" />
                  <h3 className="text-xs font-bold text-[#141414]">Fresh Idea Hasil Racikan AI</h3>
                </div>
                {freshNotice ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1E4D2B]">
                    <Check className="h-3.5 w-3.5" />
                    <span>{freshNotice}</span>
                  </span>
                ) : null}
              </div>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                {freshIdeas.map((idea) => (
                  <div key={idea.id} className="flex flex-col justify-between rounded-xl border border-[#EAE6E0] bg-white p-3.5 space-y-2.5">
                    <div className="space-y-1.5">
                      <span className="rounded bg-[#141414] px-2 py-0.5 font-mono text-[9.5px] font-bold text-white">
                        {idea.format}
                      </span>
                      <h4 className="text-xs font-bold text-[#141414]">{idea.title}</h4>
                      <p className="text-[11px] text-[#5C5752]"><strong className="text-[#141414]">Hook:</strong> {idea.hook}</p>
                      <p className="text-[11px] text-[#5C5752]"><strong className="text-[#141414]">Angle:</strong> {idea.angle}</p>
                    </div>
                    <div className="flex flex-wrap gap-1.5 border-t border-[#EAE6E0] pt-2">
                      <button
                        type="button"
                        onClick={() => void handleSaveFreshIdea(idea)}
                        className="inline-flex items-center gap-1 rounded-full border border-[#EAE6E0] bg-[#F7F5F2] px-2.5 py-1 text-[10.5px] font-semibold text-[#141414] hover:bg-white cursor-pointer"
                      >
                        <Bookmark className="h-3 w-3 text-[#BE2930]" />
                        <span>Simpan</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onUseAsIdea(idea.briefSeed)}
                        className="inline-flex items-center gap-1 rounded-full border border-[#EAE6E0] bg-white px-2.5 py-1 text-[10.5px] font-semibold text-[#141414] hover:border-[#BE2930]/40 cursor-pointer"
                      >
                        <span>Uji Ide</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onSendToBrief(idea.briefSeed)}
                        className="inline-flex items-center gap-1 rounded-full bg-[#141414] px-2.5 py-1 text-[10.5px] font-semibold text-white cursor-pointer"
                      >
                        <span>Brief</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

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
              Tidak ada konten yang cocok. Coba ubah kata kunci atau pilih kategori lain.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {posts.map((post) => {
                const thumbSrc = proxyIgMediaUrl(post.thumb || post.full);
                const slideCount = post.slides?.length || 1;
                const isSaved = savedItems.some(
                  (item) =>
                    item.kind === "ig_post" &&
                    ((post.permalink && item.permalink === post.permalink) ||
                      (item.title === post.title && item.sourceAccount === post.accountLabel)),
                );
                return (
                  <article
                    key={`${post.username}-${post.code}`}
                    className="flex flex-col justify-between overflow-hidden rounded-2xl border border-[#EAE6E0] bg-[#FCFBF9]"
                  >
                    <div>
                      {/* Native Aspect-Ratio Thumbnail */}
                      <button
                        type="button"
                        onClick={() => setPreviewPost(post)}
                        className={`group relative block w-full overflow-hidden bg-[#141414] cursor-pointer ${
                          post.aspectRatio === "9:16" ? "aspect-[9/16]" : "aspect-[4/5]"
                        }`}
                      >
                        {thumbSrc ? (
                          <img
                            src={thumbSrc}
                            alt={post.title}
                            loading="lazy"
                            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                          />
                        ) : null}
                        <span className="absolute left-2.5 top-2.5 rounded-full bg-black/75 px-2.5 py-0.5 text-[10px] font-bold text-white">
                          {post.accountLabel}
                        </span>
                        <span className="absolute right-2.5 top-2.5 inline-flex items-center gap-1 rounded-full bg-black/75 px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                          {post.mediaType === "reel" ? (
                            <Film className="h-3 w-3 text-[#F6BA42]" />
                          ) : slideCount > 1 ? (
                            <Layers className="h-3 w-3 text-[#F6BA42]" />
                          ) : null}
                          <span>
                            {post.mediaType === "reel"
                              ? "REELS"
                              : slideCount > 1
                                ? `${slideCount} SLIDE`
                                : "FOTO"}
                          </span>
                        </span>
                        <span className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-1.5 bg-black/65 py-2 text-[11px] font-semibold text-white opacity-0 transition-opacity group-hover:opacity-100">
                          <Eye className="h-3.5 w-3.5" />
                          <span>Lihat Konten Live</span>
                        </span>
                      </button>

                      <div className="p-3.5 space-y-1.5">
                        <div className="flex items-center justify-between text-[10.5px] font-mono text-[#5C5752]">
                          <span>{formatShortDateId(post.date)}</span>
                          <span className="font-semibold text-[#141414]">
                            {formatIdNumber(post.likes)} suka · {formatIdNumber(post.comments)} komen
                          </span>
                        </div>
                        <h3 className="line-clamp-2 text-xs font-bold leading-snug text-[#141414]">
                          {post.title}
                        </h3>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 border-t border-[#EAE6E0] p-3 pt-2.5">
                      <button
                        type="button"
                        onClick={() => setPreviewPost(post)}
                        className="inline-flex flex-1 items-center justify-center gap-1 rounded-full bg-[#141414] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#333333] cursor-pointer"
                      >
                        <Eye className="h-3 w-3" />
                        <span>Lihat &amp; Unduh</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setSaveTargetPost(post)}
                        aria-label="Simpan referensi ini"
                        title={isSaved ? "Sudah tersimpan — klik untuk simpan ke kelompok/proyek lain" : "Simpan ke Koleksi atau Moodboard Proyek"}
                        className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border cursor-pointer ${
                          isSaved
                            ? "border-[#BE2930] bg-[#FCECEC] text-[#BE2930]"
                            : "border-[#EAE6E0] bg-white text-[#141414] hover:border-[#BE2930]/50 hover:bg-[#FCECEC]/50 hover:text-[#BE2930]"
                        }`}
                      >
                        <Bookmark className={`h-3.5 w-3.5 ${isSaved ? "fill-current" : ""}`} />
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}

      <IgReferencePreviewModal
        post={previewPost}
        collections={collections}
        onClose={() => setPreviewPost(null)}
        onSaveToCollection={handleSavePostToCollection}
        onCreateCollection={handleCreateCollection}
        onGenerateFreshIdea={(p) => void handleGenerateFreshIdeas([p])}
        onSendToBrief={onSendToBrief}
      />

      <SaveReferenceModal
        post={saveTargetPost}
        collections={collections}
        projects={projects}
        onClose={() => setSaveTargetPost(null)}
        onSaveToCollection={handleSavePostToCollection}
        onCreateCollection={handleCreateCollection}
        onSaveToProjectMoodboard={handleSavePostToProjectMoodboard}
      />

      <ConfirmDeleteModal
        open={Boolean(deleteTarget)}
        title={deleteTarget?.type === "collection" ? "Hapus Kelompok Koleksi?" : "Hapus Item Koleksi?"}
        description={
          deleteTarget
            ? `"${deleteTarget.label}" akan dihapus permanen dari Koleksi Tersimpan.`
            : ""
        }
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          const qs =
            deleteTarget.type === "collection"
              ? `collectionId=${encodeURIComponent(deleteTarget.id)}`
              : `itemId=${encodeURIComponent(deleteTarget.id)}`;
          await fetch(`/api/radar/saved?${qs}`, { method: "DELETE" });
          setDeleteTarget(null);
          await loadSaved(activeColFilter);
        }}
      />
    </section>
  );
}
