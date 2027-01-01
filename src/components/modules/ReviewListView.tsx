"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Clapperboard,
  ExternalLink,
  FileText,
  Film,
  FolderOpen,
  Image as ImageIcon,
  LayoutGrid,
  Layers,
  List,
  Plus,
  Search,
  X,
} from "lucide-react";
import { AvatarStack, StatusPill } from "@/components/ui/CopyButton";
import { ProjectFolderCard } from "@/components/ui/ProjectFolderCard";
import { ReviewGlowCard } from "@/components/ui/ReviewGlowCard";
import { extractSeedMeta, PROJECT_KIND_META, inferProjectKind } from "@/lib/brief-doc";
import { formatShortDateId } from "@/lib/format";
import type { ProjectKind, PublicUserProfile, ReviewProject } from "@/types/studio";

const KIND_ICONS: Record<ProjectKind, typeof Layers> = {
  carousel: Layers,
  reels: Clapperboard,
  poster: ImageIcon,
  custom: FileText,
};

export function ReviewListView({
  projects,
  activeProfile,
  profiles,
  onCreated,
  initialCreateOpen = false,
  initialSeedText,
  onClearSeed,
}: {
  projects: ReviewProject[];
  activeProfile: PublicUserProfile;
  profiles?: PublicUserProfile[];
  onCreated: (proj: ReviewProject) => void;
  initialCreateOpen?: boolean;
  initialSeedText?: string;
  onClearSeed?: () => void;
}) {
  const router = useRouter();
  const [filter, setFilter] = useState<"semua" | "menunggu" | "revisi" | "acc">("semua");
  const [viewMode, setViewMode] = useState<"folder" | "grid" | "list">("folder");
  const [query, setQuery] = useState("");
  const [modalOpen, setModalOpen] = useState(initialCreateOpen);

  const [projectKind, setProjectKind] = useState<ProjectKind>("carousel");
  const [title, setTitle] = useState("");
  const [opd, setOpd] = useState(activeProfile.opd);
  const [dueDate, setDueDate] = useState(() =>
    new Date(Date.now() + 2 * 86400_000).toISOString().slice(0, 10),
  );
  const [seedText, setSeedText] = useState(initialSeedText || "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [deletedNotice, setDeletedNotice] = useState("");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const deletedTitle = params.get("deleted");
    if (!deletedTitle) return;
    setDeletedNotice(`Proyek "${deletedTitle}" berhasil dihapus.`);
    params.delete("deleted");
    const qs = params.toString();
    window.history.replaceState({}, "", qs ? `/?${qs}` : "/");
    const timer = window.setTimeout(() => setDeletedNotice(""), 5000);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    setOpd(activeProfile.opd);
  }, [activeProfile.opd]);

  useEffect(() => {
    if (initialCreateOpen) setModalOpen(true);
    if (initialSeedText) {
      setSeedText(initialSeedText);
      const meta = extractSeedMeta(initialSeedText, projectKind, "A");
      setProjectKind(meta.kind);
      if (!title && meta.title.length >= 3) {
        setTitle(meta.title);
      }
    }
  }, [initialCreateOpen, initialSeedText]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!modalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setModalOpen(false);
        onClearSeed?.();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [modalOpen, onClearSeed]);

  const filtered = projects
    .filter((p) => (filter === "semua" ? true : p.status === filter))
    .filter((p) => {
      if (!query.trim()) return true;
      const q = query.toLowerCase();
      return (
        p.title.toLowerCase().includes(q) ||
        p.pic.toLowerCase().includes(q) ||
        p.opd.toLowerCase().includes(q)
      );
    });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (title.trim().length < 3) {
      setError("Judul proyek minimal 3 karakter.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const meta = PROJECT_KIND_META[projectKind];
      const res = await fetch("/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          opd: opd.trim(),
          format: meta.format,
          projectKind,
          dueDate,
          seedText: seedText.trim() || undefined,
        }),
      });
      if (res.status === 401 || res.status === 403) {
        throw new Error(
          res.status === 401
            ? "Sesi berakhir. Silakan masuk ulang untuk membuat proyek."
            : "Peran akun Anda tidak diizinkan membuat proyek.",
        );
      }
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || "Gagal membuat proyek.");
      const created = json.project as ReviewProject;
      onCreated(created);
      onClearSeed?.();
      setModalOpen(false);
      setTitle("");
      setSeedText("");
      router.push(`/review/${created.id}?tab=brief`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal membuat proyek.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      {deletedNotice ? (
        <div
          role="status"
          className="flex items-center justify-between gap-2 rounded-xl border border-[#6DA06F]/40 bg-[#ECF4EC] px-4 py-2.5 text-xs font-semibold text-[#141414]"
        >
          <span>{deletedNotice}</span>
          <button
            type="button"
            onClick={() => setDeletedNotice("")}
            aria-label="Tutup notifikasi"
            className="shrink-0 rounded-md p-0.5 hover:bg-[#6DA06F]/20 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : null}

      {/* Interactive KPI Status Filter Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {(
          [
            { id: "semua", lbl: "Total Proyek", val: projects.length, tone: "bg-white border-[#EAE6E0]" },
            { id: "menunggu", lbl: "Menunggu ACC", val: projects.filter((p) => p.status === "menunggu").length, tone: "bg-[#FEF6E4] border-[#F6BA42]/50" },
            { id: "revisi", lbl: "Perlu Revisi", val: projects.filter((p) => p.status === "revisi").length, tone: "bg-[#FDEFE8] border-[#EF844F]/50" },
            { id: "acc", lbl: "Siap Unduh (ACC)", val: projects.filter((p) => p.status === "acc").length, tone: "bg-[#ECF4EC] border-[#6DA06F]/40" },
          ] as const
        ).map((st) => {
          const active = filter === st.id;
          return (
            <button
              key={st.id}
              type="button"
              aria-pressed={active}
              onClick={() => setFilter(st.id)}
              className={`rounded-2xl border px-4 py-3 text-left transition-all cursor-pointer ${st.tone} ${
                active ? "ring-2 ring-[#BE2930] ring-offset-1" : "hover:border-[#BE2930]/50"
              }`}
            >
              <p className="text-[11px] font-medium text-[#5C5752]">{st.lbl}</p>
              <p className="mt-0.5 font-mono text-2xl font-bold text-[#141414] tabular-nums">{st.val}</p>
            </button>
          );
        })}
      </div>

      <section className="card-warm p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#141414]">Daftar Proyek Konten</h2>
            <p className="mt-0.5 text-xs text-[#5C5752]">
              Setiap proyek berjalan berurutan: Brief → Moodboard → Storyboard → Proyek Final.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setError("");
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#BE2930] px-4 py-2 text-xs font-semibold text-white hover:bg-[#8E1E24] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Buat Proyek</span>
          </button>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#EAE6E0] pt-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-[#5C5752]">
              Menampilkan <strong className="text-[#141414]">{filtered.length}</strong> proyek
              {filter !== "semua" ? ` (${filter === "acc" ? "ACC" : filter === "menunggu" ? "Menunggu ACC" : "Perlu Revisi"})` : ""}
            </span>
            {filter !== "semua" ? (
              <button
                type="button"
                onClick={() => setFilter("semua")}
                className="rounded-full border border-[#EAE6E0] bg-[#F7F5F2] px-2.5 py-0.5 text-[10.5px] font-semibold text-[#141414] hover:bg-[#EAE6E0] cursor-pointer"
              >
                Reset
              </button>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-0 flex-1 sm:flex-initial">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#5C5752]" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cari judul, PIC, atau OPD..."
                className="w-full rounded-full border border-[#EAE6E0] bg-[#F7F5F2] py-1.5 pl-8 pr-3 text-xs text-[#141414] focus:border-[#BE2930] focus:bg-white focus:outline-none sm:w-60"
              />
            </div>

            <div
              role="group"
              aria-label="Mode tampilan proyek"
              className="inline-flex items-center rounded-full border border-[#EAE6E0] bg-[#F7F5F2] p-0.5"
            >
              <button
                type="button"
                onClick={() => setViewMode("folder")}
                aria-pressed={viewMode === "folder"}
                title="Tampilan folder"
                className={`ai-btn-press inline-flex h-7 cursor-pointer items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold ${
                  viewMode === "folder"
                    ? "bg-[#141414] text-white"
                    : "text-[#5C5752] hover:text-[#141414]"
                }`}
              >
                <FolderOpen className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Folder</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode("grid")}
                aria-pressed={viewMode === "grid"}
                title="Tampilan kartu"
                className={`ai-btn-press inline-flex h-7 cursor-pointer items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold ${
                  viewMode === "grid"
                    ? "bg-[#141414] text-white"
                    : "text-[#5C5752] hover:text-[#141414]"
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Kartu</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode("list")}
                aria-pressed={viewMode === "list"}
                title="Tampilan daftar"
                className={`ai-btn-press inline-flex h-7 cursor-pointer items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold ${
                  viewMode === "list"
                    ? "bg-[#141414] text-white"
                    : "text-[#5C5752] hover:text-[#141414]"
                }`}
              >
                <List className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Daftar</span>
              </button>
            </div>
          </div>
        </div>

        <div className="mt-4">
          {filtered.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#EAE6E0] bg-[#F7F5F2] py-10 text-center text-xs text-[#5C5752]">
              Tidak ada proyek yang cocok dengan filter aktif.
            </div>
          ) : viewMode === "folder" ? (
            <div className="grid grid-cols-1 gap-x-5 gap-y-6 pt-2 md:grid-cols-2 xl:grid-cols-3">
              {filtered.map((proj) => (
                <ProjectFolderCard key={proj.id} project={proj} profiles={profiles} />
              ))}
            </div>
          ) : viewMode === "grid" ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {filtered.map((proj) => (
                <ReviewGlowCard key={proj.id} project={proj} profiles={profiles} />
              ))}
            </div>
          ) : (
            <div className="space-y-2.5">
              {filtered.map((proj) => {
                const openComments = proj.comments.filter((c) => c.status === "terbuka").length;
                const kindMeta = PROJECT_KIND_META[inferProjectKind(proj)];
                return (
                  <Link
                    key={proj.id}
                    href={`/review/${proj.id}`}
                    className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#EAE6E0] bg-[#F7F5F2] p-4 transition-colors hover:border-[#BE2930]/50 hover:bg-white"
                  >
                    <div className="flex min-w-0 items-center gap-3.5">
                      {proj.versions?.[proj.versions.length - 1]?.media?.[0]?.kind === "image" ? (
                        <img
                          src={proj.versions[proj.versions.length - 1].media![0].url}
                          alt={proj.title}
                          className="h-11 w-11 shrink-0 rounded-xl border border-[#EAE6E0] object-cover"
                        />
                      ) : proj.versions?.[proj.versions.length - 1]?.media?.[0]?.kind === "video" ? (
                        <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#141414] text-white">
                          <Film className="h-4 w-4 text-[#F6BA42]" />
                        </span>
                      ) : (
                        <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#EAE6E0] bg-white font-mono text-xs font-bold text-[#BE2930]">
                          {proj.code}
                        </span>
                      )}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-bold text-[#141414]">{proj.title}</p>
                          <span className="rounded-full border border-[#EAE6E0] bg-white px-2 py-0.5 font-mono text-[9.5px] font-semibold text-[#5C5752]">
                            {kindMeta.shortBadge}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-[#5C5752]">
                          PIC: <strong className="text-[#141414]">{proj.pic}</strong> · {proj.opd} ·
                          Update {formatShortDateId(proj.updatedAt)} · v{proj.currentVersion}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      <AvatarStack initials={proj.collaborators} profiles={profiles} />
                      <span className="text-[11px] font-medium text-[#5C5752] tabular-nums">
                        {openComments} terbuka
                      </span>
                      <span className="font-mono text-xs font-bold text-[#141414] tabular-nums">
                        {proj.score}%
                      </span>
                      <StatusPill status={proj.status} />
                      <span className="inline-flex items-center gap-1 rounded-full border border-[#EAE6E0] bg-white px-3 py-1.5 text-[11px] font-semibold text-[#141414]">
                        <span>Buka</span>
                        <ExternalLink className="h-3 w-3" />
                      </span>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {modalOpen && typeof document !== "undefined"
        ? createPortal(
            <div
              onClick={(e) => {
                if (e.target === e.currentTarget) {
                  setModalOpen(false);
                  onClearSeed?.();
                }
              }}
              className="ai-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-[#141414]/45 p-4"
            >
          <form
            onSubmit={handleCreate}
            role="dialog"
            aria-modal="true"
            aria-label="Buat Proyek Baru"
            className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-[20px] border border-[#EAE6E0] bg-white p-6 shadow-xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-[#141414]">Buat Proyek Baru</h3>
                <p className="mt-0.5 text-xs text-[#5C5752]">
                  Pilih jenis proyek satu kali di awal, lalu langsung masuk ke lembar Brief.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setModalOpen(false);
                  onClearSeed?.();
                }}
                aria-label="Tutup modal"
                className="rounded-lg p-1 text-[#5C5752] hover:bg-[#F7F5F2] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              <div>
                <span className="mb-2 block text-xs font-semibold text-[#141414]">Jenis Proyek</span>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {(["carousel", "reels", "poster", "custom"] as ProjectKind[]).map((id) => {
                    const meta = PROJECT_KIND_META[id];
                    const Icon = KIND_ICONS[id];
                    const active = projectKind === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setProjectKind(id)}
                        className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition-colors cursor-pointer ${
                          active
                            ? "border-[#141414] bg-[#141414] text-white"
                            : "border-[#EAE6E0] bg-[#FCFBF9] text-[#141414] hover:border-[#141414]/40"
                        }`}
                      >
                        <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${active ? "text-[#F6BA42]" : "text-[#BE2930]"}`} />
                        <span className="min-w-0">
                          <span className="block text-xs font-bold">{meta.label}</span>
                          <span className={`mt-0.5 block text-[10.5px] leading-snug ${active ? "text-[#D4CFC7]" : "text-[#5C5752]"}`}>
                            {meta.desc}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-[#141414]">Judul Proyek</span>
                <input
                  required
                  autoFocus
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Contoh: Pengaturan Lalin Tugu Pahlawan"
                  className="w-full rounded-xl border border-[#EAE6E0] bg-[#F7F5F2] px-3 py-2 text-sm text-[#141414] focus:border-[#BE2930] focus:bg-white focus:outline-none"
                />
              </label>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1 block text-xs font-semibold text-[#141414]">Unit OPD / Tim</span>
                  <input
                    value={opd}
                    onChange={(e) => setOpd(e.target.value)}
                    className="w-full rounded-xl border border-[#EAE6E0] bg-[#F7F5F2] px-3 py-2 text-xs text-[#141414] focus:border-[#BE2930] focus:bg-white focus:outline-none"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs font-semibold text-[#141414]">Tenggat</span>
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full rounded-xl border border-[#EAE6E0] bg-[#F7F5F2] px-3 py-2 font-mono text-xs text-[#141414] focus:border-[#BE2930] focus:bg-white focus:outline-none"
                  />
                </label>
              </div>

              {seedText ? (
                <div className="rounded-xl border border-[#EAE6E0] bg-[#FCFBF9] p-3">
                  <span className="block text-[10.5px] font-bold text-[#5C5752]">
                    Catatan Awal (akan masuk ke Brief)
                  </span>
                  <p className="mt-1 line-clamp-3 text-[11px] leading-relaxed text-[#141414]">
                    {seedText}
                  </p>
                </div>
              ) : null}

              {error ? <p className="text-xs font-medium text-[#8E1E24]">{error}</p> : null}
            </div>

            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setModalOpen(false);
                  onClearSeed?.();
                }}
                className="rounded-full border border-[#EAE6E0] px-4 py-2 text-xs font-semibold text-[#141414] cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-full bg-[#BE2930] px-4 py-2 text-xs font-semibold text-white hover:bg-[#8E1E24] disabled:opacity-60 cursor-pointer"
              >
                {saving ? "Membuat..." : "Buat & Buka Brief"}
              </button>
            </div>
          </form>
        </div>,
            document.body,
          )
        : null}
    </div>
  );
}
