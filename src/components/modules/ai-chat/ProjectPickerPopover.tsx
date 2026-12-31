"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, FolderKanban, Loader2, RefreshCw, Search, X } from "lucide-react";

export interface ProjectPickerItem {
  id: string;
  code: string;
  title: string;
  formatLabel: string;
  status: string;
}

export function ProjectPickerPopover({
  selectedProjectId,
  onSelectProject,
  disabled,
}: {
  selectedProjectId: string | null;
  onSelectProject: (project: ProjectPickerItem | null) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [projects, setProjects] = useState<ProjectPickerItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [fetchError, setFetchError] = useState("");
  const [query, setQuery] = useState("");
  const [portalPos, setPortalPos] = useState<{
    left: number;
    bottom: number;
    width: number;
    maxHeight: number;
  } | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const portalRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const selected = projects.find((p) => p.id === selectedProjectId) ?? null;

  const fetchProjects = async () => {
    setLoading(true);
    setFetchError("");
    try {
      const res = await fetch("/api/reviews", { cache: "no-store" });
      if (!res.ok) {
        setFetchError(
          res.status === 401 ? "Sesi habis. Masuk ulang dulu." : "Gagal memuat daftar proyek.",
        );
        return;
      }
      const json = (await res.json()) as {
        ok?: boolean;
        projects?: Array<{
          id: string;
          code: string;
          title: string;
          formatLabel: string;
          status: string;
        }>;
      };
      if (json.ok && Array.isArray(json.projects)) {
        setProjects(
          json.projects.map((p) => ({
            id: p.id,
            code: p.code,
            title: p.title,
            formatLabel: p.formatLabel,
            status: p.status,
          })),
        );
        setLoaded(true);
      } else {
        setFetchError("Format data proyek tidak valid.");
      }
    } catch {
      setFetchError("Koneksi terputus saat memuat proyek.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (selectedProjectId && !loaded && !loading) {
      void fetchProjects();
    }
  }, [selectedProjectId, loaded, loading]);

  useEffect(() => {
    if (!open) {
      setPortalPos(null);
      return;
    }
    // Always refresh when opened so newly created projects show up immediately
    void fetchProjects();

    const updatePos = () => {
      const anchor = triggerRef.current;
      if (!anchor) return;
      const rect = anchor.getBoundingClientRect();
      const width = Math.min(320, Math.max(220, window.innerWidth - 32));
      const left = Math.max(12, Math.min(rect.left, window.innerWidth - width - 12));
      const bottom = Math.max(12, window.innerHeight - rect.top + 8);
      const maxHeight = Math.max(140, Math.min(280, rect.top - 72));
      setPortalPos({ left, bottom, width, maxHeight });
    };

    updatePos();
    const timer = window.setTimeout(() => searchRef.current?.focus(), 20);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (containerRef.current?.contains(target)) return;
      if (portalRef.current?.contains(target)) return;
      setOpen(false);
    };
    window.addEventListener("resize", updatePos);
    window.addEventListener("scroll", updatePos, true);
    window.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClickOutside);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("resize", updatePos);
      window.removeEventListener("scroll", updatePos, true);
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClickOutside);
    };
  }, [open]);

  const q = query.trim().toLowerCase();
  const filtered = q
    ? projects.filter(
        (p) =>
          p.code.toLowerCase().includes(q) ||
          p.title.toLowerCase().includes(q) ||
          p.formatLabel.toLowerCase().includes(q),
      )
    : projects;

  const pillLabel = selected
    ? `${selected.code} · ${selected.title}`
    : selectedProjectId
      ? loaded
        ? "Proyek terhapus"
        : "Memuat proyek..."
      : "Pilih Proyek";

  return (
    <div ref={containerRef} className="relative mb-2 flex items-center gap-1.5">
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={`ai-btn-press inline-flex min-h-[30px] max-w-[min(320px,calc(100vw-68px))] cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
          selected
            ? "border-[#BE2930]/40 bg-[#FCECEC] text-[#8E1E24] hover:border-[#BE2930]"
            : selectedProjectId && loaded
              ? "border-[#F6BA42] bg-[#FEF6E4] text-[#8B420F]"
              : "border-[#EAE6E0] bg-white text-[#5C5752] hover:border-[#BE2930]/50 hover:text-[#141414]"
        }`}
      >
        <FolderKanban
          className={`size-3.5 shrink-0 ${selected ? "text-[#BE2930]" : "text-[#5C5752]"}`}
          aria-hidden="true"
        />
        <span className="truncate">{pillLabel}</span>
        <ChevronDown
          className={`size-3 shrink-0 transition-transform ${open ? "rotate-180" : ""}`}
          aria-hidden="true"
        />
      </button>

      {selectedProjectId ? (
        <button
          type="button"
          disabled={disabled}
          aria-label="Lepas konteks proyek"
          title="Lepas konteks proyek"
          onClick={() => {
            onSelectProject(null);
            setOpen(false);
          }}
          className="ai-btn-press inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-full border border-[#EAE6E0] bg-white text-[#5C5752] hover:border-[#BE2930]/40 hover:bg-[#FCECEC] hover:text-[#8E1E24] disabled:cursor-not-allowed disabled:opacity-50 sm:size-6"
        >
          <X className="size-3.5 sm:size-3" />
        </button>
      ) : null}

      {open && portalPos && typeof document !== "undefined"
        ? createPortal(
            <div
              ref={portalRef}
              data-composer-portal="project"
              role="listbox"
              aria-label="Daftar proyek Review"
              style={{
                position: "fixed",
                left: portalPos.left,
                bottom: portalPos.bottom,
                width: portalPos.width,
                maxHeight: portalPos.maxHeight,
              }}
              className="ai-modal-in z-50 flex flex-col overflow-hidden rounded-2xl border border-[#EAE6E0] bg-white shadow-[0_18px_40px_-18px_rgba(20,20,20,0.28)]"
            >
              <div className="flex shrink-0 items-center gap-2 border-b border-[#EAE6E0] bg-[#FCFBF9] px-3 py-2">
                <Search className="size-3.5 shrink-0 text-[#5C5752]" aria-hidden="true" />
                <input
                  ref={searchRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Cari kode atau judul proyek..."
                  className="w-full bg-transparent text-xs text-[#141414] placeholder:text-[#8E877E] focus:outline-none"
                />
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto p-1.5">
                <button
                  type="button"
                  role="option"
                  aria-selected={!selectedProjectId}
                  onClick={() => {
                    onSelectProject(null);
                    setOpen(false);
                    setQuery("");
                  }}
                  className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-[11px] transition-colors ${
                    !selectedProjectId
                      ? "bg-[#F7F5F2] font-semibold text-[#141414]"
                      : "text-[#5C5752] hover:bg-[#F7F5F2] hover:text-[#141414]"
                  }`}
                >
                  <span>Tanpa proyek (umum / bebas)</span>
                  {!selectedProjectId ? <Check className="size-3.5 shrink-0 text-[#BE2930]" /> : null}
                </button>

                {fetchError ? (
                  <div className="px-3 py-4 text-center text-[11px] text-[#8E1E24]">
                    <p>{fetchError}</p>
                    <button
                      type="button"
                      onClick={() => void fetchProjects()}
                      className="mt-2 inline-flex cursor-pointer items-center gap-1 rounded-full border border-[#BE2930]/35 bg-[#FCECEC] px-2.5 py-1 text-[10.5px] font-semibold text-[#8E1E24] hover:bg-[#BE2930] hover:text-white"
                    >
                      <RefreshCw className="size-3" />
                      <span>Coba lagi</span>
                    </button>
                  </div>
                ) : loading && projects.length === 0 ? (
                  <div className="flex items-center justify-center gap-2 px-3 py-5 text-[11px] text-[#5C5752]">
                    <Loader2 className="size-3.5 animate-spin text-[#BE2930]" />
                    <span>Memuat proyek...</span>
                  </div>
                ) : filtered.length === 0 ? (
                  <p className="px-3 py-4 text-center text-[11px] text-[#5C5752]">
                    {projects.length === 0 ? "Belum ada proyek tersimpan." : "Tidak ada proyek yang cocok."}
                  </p>
                ) : (
                  filtered.map((proj) => {
                    const isSel = proj.id === selectedProjectId;
                    return (
                      <button
                        key={proj.id}
                        type="button"
                        role="option"
                        aria-selected={isSel}
                        onClick={() => {
                          onSelectProject(proj);
                          setOpen(false);
                          setQuery("");
                        }}
                        className={`flex w-full cursor-pointer items-start justify-between gap-2 rounded-xl px-2.5 py-2 text-left transition-colors ${
                          isSel
                            ? "bg-[#FCECEC] text-[#8E1E24]"
                            : "text-[#141414] hover:bg-[#F7F5F2]"
                        }`}
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[11px] font-bold">
                            {proj.code} · {proj.title}
                          </span>
                          <span className="block truncate text-[10px] text-[#5C5752]">
                            {proj.formatLabel} · {proj.status}
                          </span>
                        </span>
                        {isSel ? <Check className="mt-0.5 size-3.5 shrink-0 text-[#BE2930]" /> : null}
                      </button>
                    );
                  })
                )}
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
