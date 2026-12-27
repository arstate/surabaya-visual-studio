"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Bold,
  Check,
  Eraser,
  Italic,
  List,
  ListTodo,
  Loader2,
  Plus,
  Save,
  Sparkles,
  Trash2,
} from "lucide-react";
import { CONTENT_TYPES } from "@/config/gsm";
import { CopyButton, StatusPill } from "@/components/ui/CopyButton";
import { CustomDropdown } from "@/components/ui/CustomDropdown";
import { ConfirmDeleteModal } from "@/components/ui/ConfirmDeleteModal";
import {
  BRIEF_ACCENTS,
  PROJECT_KIND_META,
  briefDocFromAiResult,
  briefDocToPlainText,
  briefDocToWaText,
  countBriefWords,
  createDefaultBriefDoc,
  getAccentStyle,
  inferProjectKind,
  sanitizeBriefHtml,
  stripHtmlToText,
} from "@/lib/brief-doc";
import { buildLocalBrief } from "@/lib/heuristics";
import { isPrivilegedUserRole } from "@/lib/roles";
import type {
  BriefAccent,
  BriefDocument,
  BriefSection,
  ContentCategory,
  MoodboardItem,
  ProjectKind,
  PublicUserProfile,
  ReviewProject,
  StoryboardScene,
} from "@/types/studio";

function isPrivileged(role?: string | string[]) {
  return isPrivilegedUserRole(role);
}

function EditableSectionBody({
  sectionId,
  initialHtml,
  disabled,
  onFocusEl,
  onHtmlChange,
}: {
  sectionId: string;
  initialHtml: string;
  disabled: boolean;
  onFocusEl: (el: HTMLDivElement | null, sectionId: string) => void;
  onHtmlChange: (html: string) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const clean = sanitizeBriefHtml(initialHtml);
    if (document.activeElement !== el && el.innerHTML !== clean) {
      el.innerHTML = clean;
    }
  }, [initialHtml, sectionId]);

  return (
    <div
      ref={ref}
      contentEditable={!disabled}
      suppressContentEditableWarning
      onFocus={() => onFocusEl(ref.current, sectionId)}
      onInput={() => {
        if (!ref.current) return;
        onHtmlChange(sanitizeBriefHtml(ref.current.innerHTML));
      }}
      onPaste={(e) => {
        if (disabled) return;
        e.preventDefault();
        const plain = e.clipboardData?.getData("text/plain") || "";
        if (!plain) return;
        document.execCommand("insertText", false, plain);
        if (ref.current) {
          onHtmlChange(sanitizeBriefHtml(ref.current.innerHTML));
        }
      }}
      onBlur={() => {
        if (!ref.current) return;
        const clean = sanitizeBriefHtml(ref.current.innerHTML);
        if (ref.current.innerHTML !== clean) ref.current.innerHTML = clean;
        onHtmlChange(clean);
      }}
      data-placeholder="Tulis isi brief di sini..."
      className={`brief-editor-body min-h-[54px] text-[13.5px] leading-[1.7] text-[#1F1D1A] focus:outline-none ${
        disabled ? "cursor-default opacity-85" : "cursor-text"
      }`}
    />
  );
}

export function BriefDocEditor({
  project,
  activeProfile,
  forbiddenWords,
  onProjectSaved,
  onMoodboardSynced,
  onStoryboardSynced,
  onDirtyChange,
  onFeedback,
  onError,
}: {
  project: ReviewProject;
  activeProfile: PublicUserProfile;
  forbiddenWords: string[];
  onProjectSaved: (updated: ReviewProject) => void;
  onMoodboardSynced: (items: MoodboardItem[]) => void;
  onStoryboardSynced: (scenes: StoryboardScene[]) => void;
  onDirtyChange?: (dirty: boolean) => void;
  onFeedback: (msg: string) => void;
  onError: (msg: string) => void;
}) {
  const kind: ProjectKind = inferProjectKind(project);
  const kindMeta = PROJECT_KIND_META[kind];
  const isOwner = Boolean(project.picId && project.picId === activeProfile.id);
  const canEdit = true;
  const isLocked = false;

  const [title, setTitle] = useState(project.title);
  const [confirmRemoveIdx, setConfirmRemoveIdx] = useState<number | null>(null);
  const [opd, setOpd] = useState(project.opd);
  const [dueDate, setDueDate] = useState(project.dueDate || "");
  const [caption, setCaption] = useState(project.caption || "");
  const [doc, setDoc] = useState<BriefDocument>(() =>
    project.briefDoc
      ? project.briefDoc
      : createDefaultBriefDoc(kind, project.title, "A"),
  );
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [aiInput, setAiInput] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [moodNote, setMoodNote] = useState("");
  const [moodLink, setMoodLink] = useState("");
  const [accentPickerId, setAccentPickerId] = useState<string | null>(null);
  const activeEditorRef = useRef<{ el: HTMLDivElement; sectionId: string } | null>(null);

  // Sync only when switching to another project ID
  useEffect(() => {
    const nextKind: ProjectKind = inferProjectKind(project);
    setTitle(project.title);
    setOpd(project.opd);
    setDueDate(project.dueDate || "");
    setCaption(project.caption || "");
    setDoc(project.briefDoc ?? createDefaultBriefDoc(nextKind, project.title, "A"));
    setDirty(false);
    onDirtyChange?.(false);
  }, [project.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  useEffect(() => {
    if (!accentPickerId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAccentPickerId(null);
    };
    const onClick = () => setAccentPickerId(null);
    window.addEventListener("keydown", onKey);
    window.addEventListener("click", onClick);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("click", onClick);
    };
  }, [accentPickerId]);

  const combinedText = useMemo(
    () =>
      [title, ...doc.sections.map((s) => `${s.title} ${stripHtmlToText(s.html)}`)]
        .join(". ")
        .trim(),
    [title, doc.sections],
  );

  const compliance = useMemo(
    () => buildLocalBrief(combinedText || title || "Brief", kindMeta.format, doc.category, forbiddenWords),
    [combinedText, title, kindMeta.format, doc.category, forbiddenWords],
  );

  const wordCount = useMemo(() => countBriefWords(doc), [doc]);
  const totalDur = useMemo(
    () => doc.sections.reduce((acc, s) => acc + Math.max(0, Number(s.durationSec || 0)), 0),
    [doc.sections],
  );

  const markDirty = () => setDirty(true);

  const updateSection = (id: string, patch: Partial<BriefSection>) => {
    setDoc((prev) => ({
      ...prev,
      sections: prev.sections.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    }));
    markDirty();
  };

  const addSection = () => {
    const nextIdx = doc.sections.length + 1;
    const label =
      kind === "reels"
        ? `SCENE ${String(nextIdx).padStart(2, "0")}`
        : kind === "carousel"
          ? `SLIDE ${String(nextIdx).padStart(2, "0")}`
          : `BAGIAN ${String(nextIdx).padStart(2, "0")}`;
    const accents: BriefAccent[] = ["red", "yellow", "mint", "orange", "green"];
    setDoc((prev) => ({
      ...prev,
      sections: [
        ...prev.sections,
        {
          id: `sec_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
          label,
          title: "Judul Bagian Baru",
          accent: accents[prev.sections.length % accents.length],
          durationSec: kind === "reels" ? 4 : undefined,
          html: "Tulis poin atau arahan untuk tim...",
        },
      ],
    }));
    markDirty();
  };

  const moveSection = (idx: number, dir: -1 | 1) => {
    const swap = idx + dir;
    if (swap < 0 || swap >= doc.sections.length) return;
    setDoc((prev) => {
      const next = [...prev.sections];
      [next[idx], next[swap]] = [next[swap], next[idx]];
      return { ...prev, sections: next };
    });
    markDirty();
  };

  const removeSection = (idx: number) => {
    if (doc.sections.length <= 1) return;
    setDoc((prev) => ({
      ...prev,
      sections: prev.sections.filter((_, i) => i !== idx),
    }));
    markDirty();
  };

  const execFmt = (cmd: "bold" | "italic" | "insertUnorderedList") => {
    if (isLocked) return;
    const target = activeEditorRef.current;
    if (target) target.el.focus();
    document.execCommand(cmd, false);
    if (target) {
      updateSection(target.sectionId, { html: sanitizeBriefHtml(target.el.innerHTML) });
    }
  };

  const insertChecklistItem = () => {
    if (isLocked) return;
    const target = activeEditorRef.current;
    if (!target) {
      onError("Klik dulu isi bagian brief untuk menyisipkan checklist.");
      return;
    }
    target.el.focus();
    document.execCommand("insertHTML", false, '<div><span data-check="0">☐ </span>Poin cek</div>');
    updateSection(target.sectionId, { html: sanitizeBriefHtml(target.el.innerHTML) });
  };

  const applyHighlight = (accent: BriefAccent | "clear") => {
    if (isLocked) return;
    const target = activeEditorRef.current;
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) {
      onError("Blok / pilih teks dulu lalu klik warna stabilo.");
      return;
    }
    const range = sel.getRangeAt(0);
    if (!target?.el || !target.el.contains(range.commonAncestorContainer)) {
      onError("Blok teks di dalam isi bagian brief sebelum memberi stabilo.");
      return;
    }
    if (accent === "clear") {
      // Unwrap <mark> nodes intersecting selection inside active section
      const root = target.el;
      const marks = Array.from(root.querySelectorAll("mark"));
      for (const m of marks) {
        if (sel.containsNode(m, true)) {
          const parent = m.parentNode;
          while (m.firstChild) parent?.insertBefore(m.firstChild, m);
          parent?.removeChild(m);
        }
      }
      sel.removeAllRanges();
      updateSection(target.sectionId, { html: sanitizeBriefHtml(root.innerHTML) });
      return;
    }

    const mark = document.createElement("mark");
    mark.setAttribute("data-hl", accent);
    try {
      mark.appendChild(range.extractContents());
      range.insertNode(mark);
      sel.removeAllRanges();
      const after = document.createRange();
      after.setStartAfter(mark);
      after.collapse(true);
      sel.addRange(after);
      updateSection(target.sectionId, { html: sanitizeBriefHtml(target.el.innerHTML) });
    } catch {
      onError("Pilih teks di dalam satu bagian yang sama.");
    }
  };

  const handleGenerateAi = async () => {
    if (aiInput.trim().length < 10) {
      onError("Tulis minimal 10 karakter rilis pers / ide singkat untuk disusun AI.");
      return;
    }
    setAiLoading(true);
    onError("");
    try {
      const res = await fetch("/api/ai/brief", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rawText: aiInput.trim(),
          format: kindMeta.format,
          contentType: doc.category,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) throw new Error(json.error || "Gagal menyusun brief AI.");
      const nextDoc = briefDocFromAiResult(json.result, kind);
      setDoc(nextDoc);
      if (json.result?.caption) setCaption(json.result.caption);
      setAiOpen(false);
      setDirty(true);
      onFeedback("Isi brief disusun otomatis. Silakan edit dan klik Simpan Brief.");
    } catch (e) {
      onError(e instanceof Error ? e.message : "Gagal menyusun brief AI.");
    } finally {
      setAiLoading(false);
    }
  };

  const handleSave = async (syncStoryboard = false) => {
    if (title.trim().length < 3) {
      onError("Judul proyek minimal 3 karakter.");
      return;
    }
    setSaving(true);
    onError("");
    try {
      const res = await fetch(`/api/reviews/${project.id}/brief`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          opd: opd.trim(),
          dueDate,
          caption: caption.trim(),
          briefDoc: doc,
          syncStoryboard,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) throw new Error(json.error || "Gagal menyimpan brief.");
      if (json.project) onProjectSaved(json.project);
      if (Array.isArray(json.storyboard)) onStoryboardSynced(json.storyboard);

      // Optional initial moodboard note/link saved to SQLite with strict error reporting
      const seedErrors: string[] = [];
      let moodAdded = 0;
      if (moodNote.trim()) {
        const mbRes = await fetch(`/api/reviews/${project.id}/board`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            board: "moodboard",
            kind: "note",
            title: "Arahan Visual dari Brief",
            note: moodNote.trim(),
          }),
        });
        const mbJson = await mbRes.json().catch(() => ({}));
        if (mbRes.ok && mbJson.ok) {
          if (Array.isArray(mbJson.moodboard)) onMoodboardSynced(mbJson.moodboard);
          setMoodNote("");
          moodAdded += 1;
        } else {
          seedErrors.push(mbJson.error || "Catatan moodboard gagal disimpan.");
        }
      }
      if (moodLink.trim()) {
        const mlRes = await fetch(`/api/reviews/${project.id}/board`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            board: "moodboard",
            kind: "link",
            title: "Referensi dari Brief",
            url: moodLink.trim(),
          }),
        });
        const mlJson = await mlRes.json().catch(() => ({}));
        if (mlRes.ok && mlJson.ok) {
          if (Array.isArray(mlJson.moodboard)) onMoodboardSynced(mlJson.moodboard);
          setMoodLink("");
          moodAdded += 1;
        } else {
          seedErrors.push(mlJson.error || "Tautan referensi gagal disimpan (wajib https:// atau http://).");
        }
      }

      setDirty(false);
      onDirtyChange?.(false);
      if (seedErrors.length > 0) {
        onError(`Brief tersimpan, namun: ${seedErrors.join(" ")}`);
      } else {
        const parts = ["Brief tersimpan"];
        if (moodAdded > 0) parts.push(`${moodAdded} item masuk ke Moodboard`);
        if (syncStoryboard) parts.push("bagian baru disinkronkan ke Storyboard");
        onFeedback(`${parts.join(" · ")}.`);
      }
    } catch (e) {
      onError(e instanceof Error ? e.message : "Gagal menyimpan brief.");
    } finally {
      setSaving(false);
    }
  };

  const waText = useMemo(
    () => briefDocToWaText(title.trim() || project.title, doc, opd, dueDate),
    [title, project.title, doc, opd, dueDate],
  );
  const plainText = useMemo(
    () => briefDocToPlainText(title.trim() || project.title, doc, caption),
    [title, project.title, doc, caption],
  );

  return (
    <div className="mt-5 grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_292px]">
      {/* Left: Clean Word/Notes Document Sheet */}
      <div className="min-w-0 overflow-hidden rounded-[20px] border border-[#EAE6E0] bg-white">
        {/* PDF-Style Document Header Band */}
        <div className="border-b-2 border-[#141414] bg-[#FCFBF9] px-5 py-4 sm:px-7">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded bg-[#141414] px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.06em] text-white">
                BRIEF {kind === "reels" ? "REELS 9:16" : kind === "poster" ? "POSTER 4:5" : "CAROUSEL 4:5"} · {project.code || project.id}
              </span>
              {dirty ? (
                <span className="rounded-full bg-[#FEF6E4] border border-[#F6BA42]/60 px-2.5 py-0.5 text-[10.5px] font-semibold text-[#8B420F]">
                  Belum disimpan
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#5C5752]">
                  <Check className="h-3.5 w-3.5 text-[#6DA06F]" />
                  Tersimpan
                </span>
              )}
            </div>
            {isLocked ? (
              <span className="rounded-full border border-[#F6BA42]/60 bg-[#FEF6E4] px-2.5 py-0.5 text-[10.5px] font-semibold text-[#8B420F]">
                {!canEdit ? "Hanya Baca (Milik PIC Lain)" : "Proyek ACC — Hanya Baca"}
              </span>
            ) : null}
          </div>

          {/* Document Title */}
          <input
            value={title}
            disabled={isLocked}
            onChange={(e) => {
              setTitle(e.target.value);
              markDirty();
            }}
            placeholder="Judul proyek..."
            className="w-full bg-transparent text-xl font-bold tracking-tight text-[#141414] focus:outline-none sm:text-2xl disabled:opacity-80"
          />

          {/* Structured PDF Metadata Row */}
          <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-[#EAE6E0] pt-2.5 font-mono text-[11px] text-[#5C5752]">
            <label className="inline-flex items-center gap-1.5">
              <span className="font-semibold text-[#141414]">Tenggat:</span>
              <input
                type="date"
                disabled={isLocked}
                value={dueDate}
                onChange={(e) => {
                  setDueDate(e.target.value);
                  markDirty();
                }}
                className="bg-transparent font-mono text-[11px] font-medium text-[#141414] focus:outline-none"
              />
            </label>
            <span className="text-[#D6CFC5]">|</span>
            <label className="inline-flex items-center gap-1.5">
              <span className="font-semibold text-[#141414]">OPD:</span>
              <input
                disabled={isLocked}
                value={opd}
                onChange={(e) => {
                  setOpd(e.target.value);
                  markDirty();
                }}
                className="w-36 bg-transparent font-sans text-[11px] font-medium text-[#141414] focus:outline-none sm:w-44"
              />
            </label>
            <span className="text-[#D6CFC5]">|</span>
            <div className="inline-flex items-center gap-1.5">
              <span className="font-semibold text-[#141414]">Kategori:</span>
              <CustomDropdown
                compact
                disabled={isLocked}
                value={doc.category}
                onChange={(val) => {
                  setDoc((prev) => ({ ...prev, category: val as ContentCategory }));
                  markDirty();
                }}
                options={CONTENT_TYPES.map((ct) => ({
                  value: ct.code,
                  label: `${ct.code} — ${ct.name}`,
                }))}
                ariaLabel="Kategori konten"
              />
            </div>
          </div>
        </div>

        <div className="px-5 py-5 sm:px-7 sm:py-6">

        {/* Minimal Word/Notes Toolbar */}
        {!isLocked ? (
          <div className="sticky top-0 z-10 mt-4 rounded-xl border border-[#EAE6E0] bg-[#FCFBF9]/95 px-2.5 py-1.5 backdrop-blur-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1 overflow-x-auto">
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    execFmt("bold");
                  }}
                  title="Tebal"
                  aria-label="Tebal"
                  className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-[#141414] hover:bg-[#EAE6E0]"
                >
                  <Bold className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    execFmt("italic");
                  }}
                  title="Miring"
                  aria-label="Miring"
                  className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-[#141414] hover:bg-[#EAE6E0]"
                >
                  <Italic className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    execFmt("insertUnorderedList");
                  }}
                  title="Daftar poin"
                  aria-label="Daftar poin"
                  className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-[#141414] hover:bg-[#EAE6E0]"
                >
                  <List className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    insertChecklistItem();
                  }}
                  title="Sisipkan checklist"
                  aria-label="Sisipkan checklist"
                  className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-[#141414] hover:bg-[#EAE6E0]"
                >
                  <ListTodo className="h-3.5 w-3.5" />
                </button>
                <span className="mx-1 h-4 w-px bg-[#DFD9D0]" />
                {BRIEF_ACCENTS.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      applyHighlight(a.id);
                    }}
                    title={`Stabilo ${a.label}`}
                    aria-label={`Stabilo ${a.label}`}
                    className="h-4 w-4 shrink-0 cursor-pointer rounded-full border border-[#141414]/18 transition-transform hover:scale-110"
                    style={{ backgroundColor: a.softBg }}
                  />
                ))}
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    applyHighlight("clear");
                  }}
                  title="Hapus stabilo"
                  aria-label="Hapus stabilo"
                  className="ml-0.5 inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-[#5C5752] hover:bg-[#EAE6E0] hover:text-[#141414]"
                >
                  <Eraser className="h-3.5 w-3.5" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => setAiOpen((v) => !v)}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[#EAE6E0] bg-white px-3 py-1 text-[11px] font-semibold text-[#141414] hover:border-[#141414]/40"
              >
                <Sparkles className="h-3 w-3 text-[#BE2930]" />
                <span>Isi dari AI</span>
              </button>
            </div>

            {aiOpen ? (
              <div className="mt-2.5 space-y-2 border-t border-[#EAE6E0] pt-2.5">
                <textarea
                  rows={3}
                  value={aiInput}
                  onChange={(e) => setAiInput(e.target.value)}
                  placeholder="Tempel teks rilis pers OPD atau ide singkat, lalu AI susun bagian brief otomatis..."
                  className="w-full rounded-lg border border-[#EAE6E0] bg-white p-2.5 text-xs text-[#141414] focus:border-[#BE2930] focus:outline-none"
                />
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setAiOpen(false)}
                    className="rounded-full border border-[#EAE6E0] bg-white px-3 py-1 text-[11px] font-semibold text-[#5C5752] cursor-pointer"
                  >
                    Tutup
                  </button>
                  <button
                    type="button"
                    disabled={aiLoading}
                    onClick={() => void handleGenerateAi()}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#141414] px-3.5 py-1 text-[11px] font-semibold text-white hover:bg-[#333333] disabled:opacity-50 cursor-pointer"
                  >
                    {aiLoading ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
                    <span>Susun Otomatis</span>
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        {/* Editable PDF-Style Structured Table Sections */}
        <div className="mt-5 overflow-hidden rounded-xl border border-[#141414]/25 bg-white">
          {doc.sections.map((sec, idx) => {
            const accent = getAccentStyle(sec.accent);
            return (
              <div
                key={sec.id}
                className="group grid grid-cols-1 border-b border-[#141414]/20 last:border-b-0 md:grid-cols-[230px_minmax(0,1fr)]"
              >
                {/* Left Column: Segment Label, Duration & Accent Bar (PDF Table Left Cell) */}
                <div
                  className="flex flex-col justify-between gap-2 border-b border-[#141414]/15 bg-[#FCFBF9] p-3.5 md:border-b-0 md:border-r md:border-[#141414]/20"
                  style={{ borderLeft: `4px solid ${accent.bar}` }}
                >
                  <div className="space-y-1.5">
                    <input
                      disabled={isLocked}
                      value={sec.label}
                      onChange={(e) => updateSection(sec.id, { label: e.target.value })}
                      className="w-full bg-transparent font-mono text-[10.5px] font-bold uppercase tracking-[0.05em] text-[#141414] focus:outline-none"
                    />
                    {kind === "reels" ? (
                      <label className="inline-flex items-center gap-1 rounded border border-[#EAE6E0] bg-white px-2 py-0.5 font-mono text-[10px] text-[#5C5752]">
                        <span>Durasi:</span>
                        <input
                          type="number"
                          min={0.5}
                          max={300}
                          step={0.5}
                          disabled={isLocked}
                          value={sec.durationSec ?? 4}
                          onChange={(e) =>
                            updateSection(sec.id, { durationSec: Number(e.target.value) || 4 })
                          }
                          className="w-9 bg-transparent text-right font-semibold text-[#141414] focus:outline-none"
                        />
                        <span>dtk</span>
                      </label>
                    ) : null}
                  </div>

                  {!isLocked ? (
                    <div className="relative flex items-center gap-1 pt-1 opacity-75 transition-opacity group-hover:opacity-100">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveSection(idx, -1)}
                        aria-label="Naikkan bagian"
                        className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded border border-[#EAE6E0] bg-white text-[#5C5752] hover:text-[#141414] disabled:opacity-30"
                      >
                        <ArrowUp className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === doc.sections.length - 1}
                        onClick={() => moveSection(idx, 1)}
                        aria-label="Turunkan bagian"
                        className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded border border-[#EAE6E0] bg-white text-[#5C5752] hover:text-[#141414] disabled:opacity-30"
                      >
                        <ArrowDown className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setAccentPickerId((cur) => (cur === sec.id ? null : sec.id));
                        }}
                        className="rounded border border-[#EAE6E0] bg-white px-1.5 py-0.5 text-[10px] font-semibold text-[#5C5752] hover:text-[#141414] cursor-pointer"
                      >
                        Warna
                      </button>
                      {accentPickerId === sec.id ? (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="absolute left-0 top-8 z-20 flex items-center gap-1.5 rounded-full border border-[#EAE6E0] bg-white px-2.5 py-1.5 shadow-sm"
                        >
                          {BRIEF_ACCENTS.map((a) => (
                            <button
                              key={a.id}
                              type="button"
                              onClick={() => {
                                updateSection(sec.id, { accent: a.id });
                                setAccentPickerId(null);
                              }}
                              aria-label={`Garis ${a.label}`}
                              className="h-3.5 w-3.5 cursor-pointer rounded-full border border-black/15"
                              style={{ backgroundColor: a.bar }}
                            />
                          ))}
                        </div>
                      ) : null}
                      {doc.sections.length > 1 ? (
                        <button
                          type="button"
                          onClick={() => setConfirmRemoveIdx(idx)}
                          aria-label="Hapus bagian"
                          className="ml-auto inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded border border-[#EAE6E0] bg-white text-[#5C5752] hover:border-[#BE2930]/40 hover:bg-[#FCECEC] hover:text-[#8E1E24]"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </div>

                {/* Right Column: Section Title + Structured Content Body */}
                <div className="min-w-0 p-4">
                  <input
                    disabled={isLocked}
                    value={sec.title}
                    onChange={(e) => updateSection(sec.id, { title: e.target.value })}
                    placeholder="Judul bagian..."
                    className="mb-1.5 w-full border-b border-[#F0ECE6] bg-transparent pb-1 text-[15px] font-bold text-[#141414] focus:border-[#BE2930] focus:outline-none"
                  />

                  <EditableSectionBody
                    sectionId={sec.id}
                    initialHtml={sec.html}
                    disabled={isLocked}
                    onFocusEl={(el, id) => {
                      if (el) activeEditorRef.current = { el, sectionId: id };
                    }}
                    onHtmlChange={(html) => updateSection(sec.id, { html })}
                  />
                </div>
              </div>
            );
          })}
        </div>

        {!isLocked ? (
          <button
            type="button"
            onClick={addSection}
            className="mt-6 flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-dashed border-[#D6CFC5] py-2.5 text-xs font-semibold text-[#5C5752] transition-colors hover:border-[#141414]/40 hover:bg-[#FCFBF9] hover:text-[#141414]"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Tambah Bagian Baru</span>
          </button>
        ) : null}

        {/* Bottom Quiet Boxes: Caption & Moodboard Seed */}
        <div className="mt-6 grid grid-cols-1 gap-3 border-t border-[#EAE6E0] pt-5 sm:grid-cols-2">
          <div className="rounded-xl border border-[#EAE6E0] bg-[#FCFBF9] p-3.5">
            <p className="text-[11px] font-bold text-[#5C5752]">Caption &amp; Hashtag</p>
            <textarea
              rows={3}
              disabled={isLocked}
              value={caption}
              onChange={(e) => {
                setCaption(e.target.value);
                markDirty();
              }}
              placeholder="Tulis caption Instagram & hashtag resmi..."
              className="mt-1.5 w-full resize-none bg-transparent text-xs leading-relaxed text-[#141414] focus:outline-none"
            />
          </div>
          <div className="rounded-xl border border-[#EAE6E0] bg-[#FCFBF9] p-3.5 space-y-2">
            <p className="text-[11px] font-bold text-[#5C5752]">Kirim Catatan Awal ke Moodboard</p>
            <textarea
              rows={2}
              disabled={isLocked}
              value={moodNote}
              onChange={(e) => setMoodNote(e.target.value)}
              placeholder="Catatan gaya visual / arahan warna (opsional)..."
              className="w-full resize-none rounded-lg border border-[#EAE6E0] bg-white p-2 text-xs text-[#141414] focus:border-[#BE2930] focus:outline-none"
            />
            <input
              type="url"
              disabled={isLocked}
              value={moodLink}
              onChange={(e) => setMoodLink(e.target.value)}
              placeholder="Tautan referensi https://... (opsional)"
              className="w-full rounded-lg border border-[#EAE6E0] bg-white px-2.5 py-1.5 text-xs text-[#141414] focus:border-[#BE2930] focus:outline-none"
            />
          </div>
        </div>
        </div>
      </div>

      {/* Right Rail: Compliance + Sync + Actions */}
      <aside className="space-y-3 xl:sticky xl:top-4">
        <div className="card-warm p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[13px] font-bold text-[#141414]">Kepatuhan 5 Poin</h3>
            <StatusPill
              status={
                compliance.overallStatus === "LOLOS"
                  ? "lolos"
                  : compliance.overallStatus === "TAHAN — ESKALASI ATASAN"
                    ? "tahan"
                    : "revisi"
              }
            />
          </div>
          <p className="mt-2 font-mono text-xl font-bold text-[#141414] tabular-nums">
            {compliance.score}
            <span className="text-xs font-medium text-[#5C5752]"> / 100</span>
          </p>
          <div className="mt-3 divide-y divide-[#F0ECE6]">
            {compliance.checks.map((c) => (
              <div key={c.key} className="flex items-center justify-between gap-2 py-2 text-xs">
                <span className="flex min-w-0 items-center gap-2">
                  <span
                    className={`h-2 w-2 shrink-0 rounded-full ${
                      c.status === "lolos"
                        ? "bg-[#6DA06F]"
                        : c.status === "tahan"
                          ? "bg-[#BE2930]"
                          : "bg-[#F6BA42]"
                    }`}
                  />
                  <span className="truncate text-[#141414]">{c.label}</span>
                </span>
                <span className="shrink-0 font-mono text-[10px] font-semibold uppercase text-[#5C5752]">
                  {c.status === "lolos" ? "OK" : c.status === "tahan" ? "TAHAN" : "CEK"}
                </span>
              </div>
            ))}
          </div>
        </div>

        <p className="text-center font-mono text-[11px] text-[#5C5752] tabular-nums">
          {doc.sections.length} Bagian
          {kind === "reels" && totalDur > 0 ? ` · Est. ${totalDur} dtk` : ""}
          {` · ${wordCount} kata`}
        </p>

        {!isLocked ? (
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave(false)}
            className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-full bg-[#BE2930] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#8E1E24] disabled:opacity-60"
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            <span>{dirty ? "Simpan Perubahan Brief" : "Simpan Brief"}</span>
          </button>
        ) : null}

        {!isLocked && kindMeta.showStoryboard ? (
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave(true)}
            className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-full border border-[#6DA06F]/50 bg-[#EEF9F4] px-4 py-2 text-[11.5px] font-semibold text-[#141414] hover:bg-[#E1F4EA] disabled:opacity-60"
          >
            <span>Simpan &amp; Tarik ke Storyboard</span>
          </button>
        ) : null}

        <div className="flex flex-col gap-2">
          <CopyButton text={waText} label="Salin Brief WA" variant="dark" className="w-full justify-center py-2.5" />
          <CopyButton text={plainText} label="Salin Teks Bersih" className="w-full justify-center py-2.5" />
        </div>
      </aside>

      <ConfirmDeleteModal
        open={confirmRemoveIdx !== null}
        title="Hapus Bagian Brief?"
        description={
          confirmRemoveIdx !== null && doc.sections[confirmRemoveIdx]
            ? `Bagian "${doc.sections[confirmRemoveIdx].title || `Bagian #${confirmRemoveIdx + 1}`}" akan dihapus dari dokumen brief.`
            : "Bagian brief yang dihapus akan hilang dari daftar."
        }
        onCancel={() => setConfirmRemoveIdx(null)}
        onConfirm={() => {
          if (confirmRemoveIdx === null) return;
          removeSection(confirmRemoveIdx);
          setConfirmRemoveIdx(null);
        }}
      />
    </div>
  );
}
