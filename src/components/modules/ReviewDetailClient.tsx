"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Film,
  ImagePlus,
  Loader2,
  Lock,
  Menu,
  MessageSquarePlus,
  RotateCcw,
  Trash2,
  Upload,
  Users,
  X,
} from "lucide-react";
import { Sidebar } from "@/components/layout/Sidebar";
import { SettingsModal } from "@/components/ui/SettingsModal";
import { StatusPill } from "@/components/ui/CopyButton";
import { CustomDropdown } from "@/components/ui/CustomDropdown";
import { ProfileAvatar } from "@/components/ui/ProfileAvatar";
import { ProjectTeamModal, buildProjectTeamMembers } from "@/components/ui/ProjectTeamModal";
import { ProfileLoginGate } from "@/components/auth/ProfileLoginGate";
import { BoardPanel } from "@/components/modules/BoardPanel";
import { BriefDocEditor } from "@/components/modules/BriefDocEditor";
import { PROJECT_KIND_META, inferProjectKind } from "@/lib/brief-doc";
import {
  SlideCanvas,
  downloadSlideAsPng,
  downloadSlideAsSvg,
} from "@/components/slides/SlideCanvas";
import { formatShortDateId, formatTimeWib, safeExternalUrl } from "@/lib/format";
import { formatUserRoles, hasRole, isPrivilegedUserRole } from "@/lib/roles";
import type {
  MoodboardItem,
  PublicUserProfile,
  ReviewMediaAsset,
  ReviewProject,
  StoryboardScene,
  StudioModule,
  StudioSettings,
} from "@/types/studio";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function ReviewDetailClient({
  initialProject,
  initialActiveProfile,
  initialProfiles,
  initialSettings,
  initialAiStatus,
  pendingReviewCount = 0,
  initialTab,
}: {
  initialProject: ReviewProject;
  initialActiveProfile: PublicUserProfile | null;
  initialProfiles: PublicUserProfile[];
  initialSettings: StudioSettings;
  initialAiStatus: { online: boolean; models: string[] };
  pendingReviewCount?: number;
  initialTab?: "brief" | "moodboard" | "storyboard" | "final";
}) {
  const router = useRouter();
  const [activeProfile, setActiveProfile] = useState<PublicUserProfile | null>(initialActiveProfile);
  const [allProfiles, setAllProfiles] = useState<PublicUserProfile[]>(initialProfiles);
  const [settings, setSettings] = useState<StudioSettings>(initialSettings);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [teamModalOpen, setTeamModalOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [project, setProject] = useState<ReviewProject>(initialProject);
  const [slideIdx, setSlideIdx] = useState(0);
  const [selectedVersion, setSelectedVersion] = useState<number>(
    initialProject.versions[initialProject.versions.length - 1]?.version ?? 1,
  );
  const [commentText, setCommentText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [versionNote, setVersionNote] = useState("");
  const [savingVersion, setSavingVersion] = useState(false);
  const [showSafeZone, setShowSafeZone] = useState(false);
  const [designApp, setDesignApp] = useState(initialProject.designApp || "Figma");
  const [designLink, setDesignLink] = useState(initialProject.designLink || "");
  const [designNotes, setDesignNotes] = useState(initialProject.designNotes || "");
  const [savingDesign, setSavingDesign] = useState(false);
  const [editingCaption, setEditingCaption] = useState(false);
  const [captionDraft, setCaptionDraft] = useState(initialProject.caption || "");
  const [savingCaption, setSavingCaption] = useState(false);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [confirmDeleteAssetId, setConfirmDeleteAssetId] = useState<string | null>(null);
  const [dragOverMedia, setDragOverMedia] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");
  const [detailTab, setDetailTab] = useState<"brief" | "moodboard" | "storyboard" | "final">(
    initialTab ?? (initialProject.briefDoc ? "brief" : "final"),
  );
  const [captionExpanded, setCaptionExpanded] = useState(false);
  const touchStartXRef = useRef<number | null>(null);
  const [moodboard, setMoodboard] = useState<MoodboardItem[]>(initialProject.moodboard ?? []);
  const [storyboard, setStoryboard] = useState<StoryboardScene[]>(initialProject.storyboard ?? []);
  const [briefDirty, setBriefDirty] = useState(false);
  const flashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const kindMeta = PROJECT_KIND_META[inferProjectKind(project)];

  useEffect(() => {
    return () => {
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    };
  }, []);

  const handleAuthError = (status: number, fallback: string) => {
    if (status === 401) return "Sesi berakhir. Silakan masuk ulang untuk melanjutkan.";
    if (status === 403) return "Peran akun Anda tidak memiliki izin melakukan tindakan ini.";
    return fallback;
  };

  const handleUploadMediaFiles = async (fileList: FileList | File[] | null, opts?: { replace?: boolean }) => {
    const files = fileList ? Array.from(fileList) : [];
    if (files.length === 0) return;
    setUploadingMedia(true);
    setError("");
    try {
      const fd = new FormData();
      fd.append("version", String(activeVersionObj?.version ?? project.currentVersion));
      if (opts?.replace) fd.append("replace", "1");
      for (const f of files) fd.append("files", f);
      const res = await fetch(`/api/reviews/${project.id}/media`, {
        method: "POST",
        body: fd,
      });
      if (res.status === 401 || res.status === 403) {
        throw new Error(handleAuthError(res.status, "Gagal mengunggah media."));
      }
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || "Gagal mengunggah media.");
      setProject(json.project);
      if (hasRealMedia && !opts?.replace) {
        const nextLen =
          json.project.versions.find(
            (v: { version: number; media?: ReviewMediaAsset[] }) =>
              v.version === (activeVersionObj?.version ?? project.currentVersion),
          )?.media?.length ?? 0;
        setSlideIdx(Math.max(0, nextLen - 1));
      } else {
        setSlideIdx(0);
      }
      flash(
        json.uploaded?.some((u: ReviewMediaAsset) => u.kind === "video")
          ? `${json.uploaded.length} media (termasuk video motion) berhasil diunggah.`
          : `${json.uploaded?.length ?? files.length} slide desain asli berhasil diunggah.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal mengunggah file media.");
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleDeleteMediaAsset = async (asset: ReviewMediaAsset) => {
    setUploadingMedia(true);
    setError("");
    try {
      const v = activeVersionObj?.version ?? project.currentVersion;
      const res = await fetch(
        `/api/reviews/${project.id}/media?assetId=${encodeURIComponent(asset.id)}&version=${v}`,
        { method: "DELETE" },
      );
      if (res.status === 401 || res.status === 403) {
        throw new Error(handleAuthError(res.status, "Gagal menghapus media."));
      }
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || "Gagal menghapus media.");
      setProject(json.project);
      setConfirmDeleteAssetId(null);
      setSlideIdx(0);
      flash("File media dihapus.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menghapus file media.");
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleSaveDesignSource = async () => {
    setSavingDesign(true);
    setError("");
    try {
      const res = await fetch(`/api/reviews/${project.id}/design`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          designApp: designApp.trim(),
          designLink: designLink.trim(),
          designNotes: designNotes.trim(),
        }),
      });
      if (res.status === 401 || res.status === 403) {
        throw new Error(handleAuthError(res.status, "Gagal menyimpan tautan desain."));
      }
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "Gagal menyimpan tautan desain.");
      }
      setProject(json.project);
      flash("Tautan sumber desain tersimpan.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan lampiran desain.");
    } finally {
      setSavingDesign(false);
    }
  };

  const activeVersionObj =
    project.versions.find((v) => v.version === selectedVersion) ??
    project.versions[project.versions.length - 1];
  const mediaAssets: ReviewMediaAsset[] = activeVersionObj?.media ?? [];
  const hasRealMedia = mediaAssets.length > 0;
  const isSingleVideo = hasRealMedia && mediaAssets.length === 1 && mediaAssets[0].kind === "video";
  const videoAsset = isSingleVideo ? mediaAssets[0] : null;
  const slides = activeVersionObj?.slides ?? [];
  const totalStageCount = hasRealMedia ? mediaAssets.length : slides.length;
  const safeSlideIdx = Math.min(slideIdx, Math.max(0, totalStageCount - 1));
  const activeMediaAsset = hasRealMedia ? mediaAssets[safeSlideIdx] ?? null : null;
  const activeImageAsset = activeMediaAsset?.kind === "image" ? activeMediaAsset : null;
  const activeVideoSlide = activeMediaAsset?.kind === "video" ? activeMediaAsset : null;
  const activeSlide = slides[Math.min(safeSlideIdx, Math.max(0, slides.length - 1))] ?? slides[0];
  const isApproved = project.status === "acc";
  const isSelfProject = Boolean(project.picId && activeProfile?.id && project.picId === activeProfile.id);
  const isPrivilegedUser = isPrivilegedUserRole(activeProfile?.roles ?? activeProfile?.role);
  const hasReviewerRole = hasRole(activeProfile?.roles ?? activeProfile?.role, "Reviewer / Atasan");
  const canEditCaption = true;
  const canApprove = hasReviewerRole && !isSelfProject;
  const canRevoke = true;
  const canRequestRevisi = true;
  const headerPct = project.format === "9:16" ? 15.625 : 10;
  const bottomPct = project.format === "9:16" ? 27.08 : 10;
  const igStageCaption = (project.caption || "").trim();
  const isLongCaption = igStageCaption.length > 140 || igStageCaption.split("\n").length > 3;
  const slideCommentCounts = mediaAssets.map(
    (_, idx) =>
      project.comments.filter((c) => c.slideNumber === idx + 1 && c.status === "terbuka").length,
  );
  const goPrevSlide = () => {
    setConfirmDeleteAssetId(null);
    setSlideIdx((i) => Math.max(0, i - 1));
  };
  const goNextSlide = () => {
    setConfirmDeleteAssetId(null);
    setSlideIdx((i) => Math.min(Math.max(0, totalStageCount - 1), i + 1));
  };

  useEffect(() => {
    if (detailTab !== "final" || videoAsset || totalStageCount <= 1) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        setConfirmDeleteAssetId(null);
        setSlideIdx((i) => Math.max(0, i - 1));
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        setConfirmDeleteAssetId(null);
        setSlideIdx((i) => Math.min(Math.max(0, totalStageCount - 1), i + 1));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [detailTab, videoAsset, totalStageCount]);

  const flash = (msg: string) => {
    if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    setFeedback(msg);
    flashTimerRef.current = setTimeout(() => setFeedback(""), 2600);
  };

  const switchDetailTab = (next: "brief" | "moodboard" | "storyboard" | "final") => {
    if (next === detailTab) return;
    if (detailTab === "brief" && briefDirty) {
      const ok = window.confirm("Perubahan brief belum disimpan. Tinggalkan tab Brief?");
      if (!ok) return;
      setBriefDirty(false);
    }
    setDetailTab(next);
  };

  const handleSaveCaption = async () => {
    if (!canEditCaption) return;
    setSavingCaption(true);
    setError("");
    try {
      const res = await fetch(`/api/reviews/${project.id}/brief`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ caption: captionDraft.trim() }),
      });
      if (res.status === 401 || res.status === 403) {
        throw new Error(handleAuthError(res.status, "Gagal menyimpan caption."));
      }
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "Gagal menyimpan caption.");
      }
      setProject((prev) => ({ ...prev, ...json.project }));
      setEditingCaption(false);
      flash("Caption pendamping tersimpan.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan caption.");
    } finally {
      setSavingCaption(false);
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProfile) return;
    if (commentText.trim().length < 2) {
      setError("Isi komentar minimal 2 karakter.");
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch(`/api/reviews/${project.id}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slideNumber: safeSlideIdx + 1,
          text: commentText.trim(),
        }),
      });
      if (res.status === 401 || res.status === 403) {
        throw new Error(handleAuthError(res.status, "Gagal menyimpan komentar."));
      }
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || "Gagal menyimpan komentar.");
      setProject(json.project);
      setCommentText("");
      flash("Catatan revisi ditambahkan.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan komentar.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleComment = async (commentId: string, nextStatus: "terbuka" | "selesai") => {
    try {
      const res = await fetch(`/api/reviews/${project.id}/comments`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ commentId, status: nextStatus }),
      });
      if (res.status === 401 || res.status === 403) {
        throw new Error(handleAuthError(res.status, "Gagal memperbarui status."));
      }
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || "Gagal memperbarui status.");
      setProject(json.project);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memperbarui komentar.");
    }
  };

  const handleDecision = async (action: "acc" | "revisi") => {
    if (!activeProfile) return;
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch(`/api/reviews/${project.id}/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
        }),
      });
      if (res.status === 401 || res.status === 403) {
        throw new Error(handleAuthError(res.status, "Gagal menyimpan keputusan."));
      }
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || "Gagal menyimpan keputusan.");
      setProject(json.project);
      flash(action === "acc" ? "Proyek resmi di-ACC. Tombol unduh aktif." : "Status dikembalikan ke revisi.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan keputusan.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveVersion = async () => {
    if (versionNote.trim().length < 2) {
      setError("Tulis catatan singkat perubahan versi.");
      return;
    }
    setSavingVersion(true);
    setError("");
    try {
      const res = await fetch(`/api/reviews/${project.id}/versions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ note: versionNote.trim() }),
      });
      if (res.status === 401 || res.status === 403) {
        throw new Error(handleAuthError(res.status, "Gagal membuat versi."));
      }
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || "Gagal membuat versi.");
      setProject(json.project);
      setSelectedVersion(json.project.currentVersion);
      setVersionNote("");
      flash(`Versi v${json.project.currentVersion} tersimpan.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan versi.");
    } finally {
      setSavingVersion(false);
    }
  };

  if (!activeProfile) {
    return (
      <ProfileLoginGate
        profiles={allProfiles}
        onAuthenticated={(prof, nextList) => {
          setActiveProfile(prof);
          setAllProfiles(nextList);
        }}
      />
    );
  }

  const teamMembers = buildProjectTeamMembers(project, allProfiles);

  const handleSidebarSelect = (mod: StudioModule) => {
    router.push(mod === "beranda" ? "/" : `/?tab=${mod}`);
  };

  return (
    <div className="min-h-screen w-full bg-[#F2EFEA] p-2 sm:p-3 lg:h-dvh lg:min-h-0 lg:overflow-hidden lg:p-4">
      <div className="flex w-full gap-3 lg:h-full lg:min-h-0 lg:gap-4">
        <Sidebar
          active="review"
          profile={activeProfile}
          onSelect={handleSidebarSelect}
          onOpenSettings={() => setSettingsOpen(true)}
          pendingReviewCount={pendingReviewCount}
          mobileOpen={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
        />

        <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-[24px] border border-[#EAE6E0] bg-white">
        {/* Top bar */}
        <header className="sticky top-0 z-20 flex shrink-0 flex-wrap items-center justify-between gap-3 rounded-t-[24px] border-b border-[#EAE6E0] bg-white/95 px-4 py-3.5 backdrop-blur-sm sm:px-6 sm:py-4">
          <div className="flex items-center gap-2.5 min-w-0 sm:gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Buka menu navigasi"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#EAE6E0] bg-[#F7F5F2] text-[#141414] lg:hidden cursor-pointer"
            >
              <Menu className="h-4 w-4" />
            </button>
            <Link
              href="/?tab=review"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#EAE6E0] bg-[#F7F5F2] text-[#141414] hover:bg-[#EAE6E0]"
              aria-label="Kembali ke Proyek"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="truncate text-lg font-bold text-[#141414] sm:text-xl">
                  {project.title}
                </h1>
                <span className="rounded-full bg-[#141414] px-2.5 py-0.5 font-mono text-[10px] font-semibold tracking-wider text-white">
                  {kindMeta.shortBadge}
                </span>
                <StatusPill status={project.status} />
                <span className="rounded-full bg-[#F7F5F2] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#5C5752]">
                  v{project.currentVersion}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-[#5C5752]">
                {project.formatLabel} · PIC {project.pic} · {project.opd} · Diperbarui{" "}
                {formatShortDateId(project.updatedAt)}
              </p>
            </div>
          </div>

          <div className="flex flex-col items-end gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setTeamModalOpen(true)}
                className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-[#EAE6E0] bg-[#F7F5F2] py-1.5 pl-2 pr-3.5 text-xs font-semibold text-[#141414] transition-colors hover:border-[#141414]/30 hover:bg-white"
              >
                <span className="flex -space-x-1.5">
                  {teamMembers.slice(0, 3).map((m) => (
                    <ProfileAvatar
                      key={m.id}
                      name={m.name}
                      src={m.avatarPath}
                      size="xs"
                      className="rounded-full ring-2 ring-white"
                    />
                  ))}
                </span>
                <Users className="h-3.5 w-3.5 text-[#5C5752]" />
                <span>Tim ({teamMembers.length})</span>
              </button>

              {isApproved ? (
                videoAsset ? (
                  <a
                    href={`${videoAsset.url}?download=1&name=${encodeURIComponent(videoAsset.filename)}`}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#6DA06F] px-4 py-2 text-xs font-semibold text-[#141414] hover:bg-[#5D8E5F]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Unduh Video Reels</span>
                  </a>
                ) : activeVideoSlide ? (
                  <a
                    href={`${activeVideoSlide.url}?download=1&name=${encodeURIComponent(activeVideoSlide.filename)}`}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#6DA06F] px-4 py-2 text-xs font-semibold text-[#141414] hover:bg-[#5D8E5F]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Unduh Slide {String(safeSlideIdx + 1).padStart(2, "0")} (MP4)</span>
                  </a>
                ) : activeImageAsset ? (
                  <a
                    href={`${activeImageAsset.url}?download=1&name=${encodeURIComponent(activeImageAsset.filename)}`}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#6DA06F] px-4 py-2 text-xs font-semibold text-[#141414] hover:bg-[#5D8E5F]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Unduh Slide {String(safeSlideIdx + 1).padStart(2, "0")}</span>
                  </a>
                ) : activeSlide ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        downloadSlideAsPng(activeSlide, project.format).catch(() =>
                          setError("Gagal mengunduh PNG slide. Coba ulangi."),
                        );
                      }}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#6DA06F] px-3.5 py-2 text-xs font-semibold text-[#141414] hover:bg-[#5D8E5F] cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Unduh PNG</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadSlideAsSvg(activeSlide, project.format)}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#141414] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#333333] cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Unduh SVG</span>
                    </button>
                  </>
                ) : null
              ) : (
                <button
                  type="button"
                  disabled
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#EAE6E0] bg-[#F7F5F2] px-4 py-2 text-xs font-semibold text-[#5C5752] cursor-not-allowed"
                >
                  <Lock className="h-3.5 w-3.5" />
                  <span>Unduh Terkunci</span>
                </button>
              )}
            </div>
            <p className="flex items-center justify-center gap-1.5 text-center text-[10px] font-medium text-[#5C5752] pr-1">
              {isApproved ? (
                <>
                  <ProfileAvatar
                    name={project.approvedBy || "Tim IKP"}
                    src={project.approvedByAvatar}
                    size="xs"
                  />
                  <span>Disetujui {project.approvedBy || "Tim IKP"}</span>
                </>
              ) : (
                "Aktif setelah ACC"
              )}
            </p>
          </div>
        </header>

        <div className="scrollbar-thin min-h-0 flex-1 p-4 pt-4 sm:p-6 sm:pt-4 lg:overflow-y-auto">
        {feedback ? (
          <div className="mt-4 rounded-xl border border-[#6DA06F]/40 bg-[#ECF4EC] px-4 py-2.5 text-xs font-semibold text-[#141414]">
            {feedback}
          </div>
        ) : null}
        {error ? (
          <div className="mt-4 flex items-center justify-between gap-2 rounded-xl border border-[#BE2930]/40 bg-[#FCECEC] px-4 py-2.5 text-xs font-semibold text-[#8E1E24]">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setError("")}
              aria-label="Tutup pesan galat"
              className="shrink-0 rounded-md p-0.5 hover:bg-[#BE2930]/15 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : null}

        {/* Left-to-right production stepper: 01 Brief -> 02 Moodboard -> 03 Storyboard -> 04 Proyek Final */}
        <div
          role="tablist"
          aria-label="Tahap produksi proyek"
          className="mt-2 flex flex-nowrap items-center gap-1 overflow-x-auto rounded-2xl border border-[#EAE6E0] bg-[#F7F5F2] p-1.5 sm:gap-1.5"
        >
          {(
            [
              { id: "brief", step: "01", label: "Brief", count: project.briefDoc?.sections.length ?? 0 },
              { id: "moodboard", step: "02", label: "Moodboard", count: moodboard.length },
              { id: "storyboard", step: "03", label: "Storyboard", count: storyboard.length },
              { id: "final", step: "04", label: "Proyek Final", count: project.comments.length },
            ] as const
          ).map((t, idx) => {
            const active = detailTab === t.id;
            return (
              <div key={t.id} className="flex shrink-0 items-center gap-1.5">
                {idx > 0 ? (
                  <ChevronRight className="hidden h-3.5 w-3.5 shrink-0 text-[#B5AEA4] sm:block" />
                ) : null}
                <button
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => switchDetailTab(t.id)}
                  className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer sm:gap-2 sm:px-3.5 sm:py-2 ${
                    active
                      ? "bg-[#141414] text-white shadow-sm"
                      : "text-[#5C5752] hover:bg-white hover:text-[#141414]"
                  }`}
                >
                  <span
                    className={`font-mono text-[10px] font-bold ${
                      active ? "text-[#F6BA42]" : "text-[#8F8A82]"
                    }`}
                  >
                    {t.step}
                  </span>
                  <span>{t.label}</span>
                  {t.count > 0 ? (
                    <span
                      className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${
                        active ? "bg-white/20 text-white" : "bg-[#EAE6E0] text-[#5C5752]"
                      }`}
                    >
                      {t.count}
                    </span>
                  ) : null}
                </button>
              </div>
            );
          })}
        </div>

        {detailTab === "brief" ? (
          <BriefDocEditor
            project={project}
            activeProfile={activeProfile}
            forbiddenWords={settings.forbiddenWords}
            onProjectSaved={(updated) => setProject((prev) => ({ ...prev, ...updated }))}
            onMoodboardSynced={(items) => setMoodboard(items)}
            onStoryboardSynced={(scenes) => setStoryboard(scenes)}
            onDirtyChange={setBriefDirty}
            onFeedback={flash}
            onError={setError}
          />
        ) : detailTab === "moodboard" || detailTab === "storyboard" ? (
          <BoardPanel
            mode={detailTab}
            project={project}
            activeProfile={activeProfile}
            moodboard={moodboard}
            storyboard={storyboard}
            onMoodboardChange={setMoodboard}
            onStoryboardChange={setStoryboard}
            onFeedback={flash}
            onError={setError}
          />
        ) : (
        <div className="mt-5 grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)]">
          {/* Left: Real uploaded media viewer (or SlideCanvas fallback) + uploader */}
          <div className="min-w-0 space-y-4">
            <div className="card-warm overflow-hidden p-0">
              {/* Top IG-style bar: account + counter + file badge + safe-zone */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EAE6E0] px-4 py-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <ProfileAvatar name={project.pic || "surabaya"} size="xs" />
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-[#141414]">
                      surabaya
                      <span className="ml-1.5 font-normal text-[#5C5752]">
                        · {videoAsset
                          ? "Reels"
                          : hasRealMedia && activeMediaAsset
                            ? activeMediaAsset.kind === "video"
                              ? "Motion"
                              : "Feed"
                            : "Draf"}
                      </span>
                    </p>
                    <p className="truncate text-[10.5px] text-[#5C5752]">
                      {videoAsset
                        ? videoAsset.filename
                        : hasRealMedia && activeMediaAsset
                          ? activeMediaAsset.filename
                          : `Slide ${String(safeSlideIdx + 1).padStart(2, "0")} dari ${String(slides.length).padStart(2, "0")}`}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {videoAsset ? (
                    <span className="rounded-full bg-[#EEF9F4] border border-[#6DA06F]/40 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#141414]">
                      {videoAsset.previewSizeBytes
                        ? `Preview ${formatBytes(videoAsset.previewSizeBytes)} · HD ${formatBytes(videoAsset.sizeBytes)}`
                        : formatBytes(videoAsset.sizeBytes)}
                    </span>
                  ) : hasRealMedia && activeVideoSlide ? (
                    <span className="rounded-full bg-[#EEF9F4] border border-[#6DA06F]/40 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#141414]">
                      {activeVideoSlide.previewSizeBytes
                        ? `Motion · ${formatBytes(activeVideoSlide.previewSizeBytes)} / HD ${formatBytes(activeVideoSlide.sizeBytes)}`
                        : `Motion · ${formatBytes(activeVideoSlide.sizeBytes)}`}
                    </span>
                  ) : hasRealMedia && activeImageAsset ? (
                    <span className="rounded-full bg-[#EEF9F4] border border-[#6DA06F]/40 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#141414]">
                      {formatBytes(activeImageAsset.sizeBytes)}
                    </span>
                  ) : (
                    <span className="rounded-full bg-[#FEF6E4] border border-[#F6BA42]/60 px-2 py-0.5 text-[10px] font-semibold text-[#8B420F]">
                      Pratinjau Teks
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowSafeZone((v) => !v)}
                    className={`rounded-full border px-2.5 py-1 text-[10.5px] font-semibold cursor-pointer ${
                      showSafeZone
                        ? "border-[#6DA06F] bg-[#ECF4EC] text-[#141414]"
                        : "border-[#EAE6E0] bg-white text-[#5C5752]"
                    }`}
                  >
                    Safe-Zone {showSafeZone ? "Aktif" : "Mati"}
                  </button>
                </div>
              </div>

              {/* Full-width Instagram-like media stage (no thumbnail grid) */}
              {videoAsset ? (
                <div className="bg-[#111111]">
                  <div className="relative mx-auto w-full max-w-[420px] aspect-[9/16] bg-black">
                    <video
                      key={videoAsset.id}
                      src={videoAsset.previewUrl || videoAsset.url}
                      controls
                      playsInline
                      preload="metadata"
                      className="h-full w-full object-contain bg-black"
                    />
                    {showSafeZone ? (
                      <div className="pointer-events-none absolute inset-0 z-20">
                        <div
                          className="absolute inset-x-0 top-0 border-b border-dashed border-[#BE2930]/90 bg-[#BE2930]/15"
                          style={{ height: "15.625%" }}
                        >
                          <span className="absolute right-2 top-1.5 rounded bg-[#141414]/85 px-1.5 py-0.5 font-mono text-[8.5px] text-white">
                            Header Y:0–300
                          </span>
                        </div>
                        <div
                          className="absolute inset-x-2 border border-dashed border-[#6DA06F]"
                          style={{ top: "15.625%", bottom: "27.08%" }}
                        >
                          <span className="absolute right-1.5 top-1.5 rounded bg-[#6DA06F] px-1.5 py-0.5 font-mono text-[8px] font-semibold text-[#141414]">
                            Aman Y:300–1400
                          </span>
                        </div>
                        <div
                          className="absolute inset-x-0 bottom-0 border-t border-dashed border-[#BE2930]/90 bg-[#BE2930]/15"
                          style={{ height: "27.08%" }}
                        >
                          <span className="absolute right-2 top-1.5 rounded bg-[#141414]/85 px-1.5 py-0.5 font-mono text-[8.5px] text-white">
                            UI Reels Y:1400–1920
                          </span>
                        </div>
                      </div>
                    ) : null}
                  </div>
                </div>
              ) : (
                <div
                  className="relative w-full select-none bg-[#141414]"
                  onTouchStart={(e) => {
                    touchStartXRef.current = e.touches[0]?.clientX ?? null;
                  }}
                  onTouchEnd={(e) => {
                    if (touchStartXRef.current === null || totalStageCount <= 1) return;
                    const endX = e.changedTouches[0]?.clientX ?? touchStartXRef.current;
                    const dx = endX - touchStartXRef.current;
                    touchStartXRef.current = null;
                    if (Math.abs(dx) < 42) return;
                    if (dx < 0) goNextSlide();
                    else goPrevSlide();
                  }}
                >
                  <div
                    className={`relative mx-auto w-full overflow-hidden ${
                      project.format === "9:16" ? "max-w-[420px] aspect-[9/16]" : "aspect-[4/5]"
                    }`}
                  >
                    {activeMediaAsset ? (
                      <>
                        {activeVideoSlide ? (
                          <video
                            key={activeVideoSlide.id}
                            src={activeVideoSlide.previewUrl || activeVideoSlide.url}
                            controls
                            autoPlay
                            loop
                            muted
                            playsInline
                            preload="metadata"
                            className="h-full w-full object-contain bg-black"
                          />
                        ) : (
                          <img
                            src={activeMediaAsset.url}
                            alt={activeMediaAsset.filename}
                            draggable={false}
                            className="h-full w-full object-contain bg-[#141414]"
                          />
                        )}
                      </>
                    ) : activeSlide ? (
                      <div className="flex h-full w-full items-center justify-center bg-[#F7F5F2] p-4">
                        <div className="w-full max-w-[380px]">
                          <SlideCanvas
                            slide={activeSlide}
                            format={project.format}
                            showSafeZone={showSafeZone}
                          />
                        </div>
                      </div>
                    ) : null}

                    {/* Top-left slide counter pill (Instagram style 4/12) */}
                    {totalStageCount > 1 ? (
                      <span className="pointer-events-none absolute left-3 top-3 z-20 rounded-full bg-[#141414]/75 px-2.5 py-1 font-mono text-[11px] font-semibold text-white backdrop-blur-sm tabular-nums">
                        {safeSlideIdx + 1}/{totalStageCount}
                      </span>
                    ) : null}

                    {/* Top-right compact actions for active slide */}
                    {activeMediaAsset ? (
                      confirmDeleteAssetId === activeMediaAsset.id ? (
                        <div className="absolute right-3 top-3 z-30 flex items-center gap-1 rounded-full bg-[#141414]/90 p-1 text-white shadow">
                          <button
                            type="button"
                            disabled={uploadingMedia}
                            onClick={() => void handleDeleteMediaAsset(activeMediaAsset)}
                            className="rounded-full bg-[#BE2930] px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-[#8E1E24] cursor-pointer"
                          >
                            Hapus
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteAssetId(null)}
                            className="rounded-full bg-white/15 px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-white/25 cursor-pointer"
                          >
                            Batal
                          </button>
                        </div>
                      ) : (
                        <div className="absolute right-3 top-3 z-30 flex items-center gap-1.5">
                          <a
                            href={`${activeMediaAsset.url}?download=1&name=${encodeURIComponent(activeMediaAsset.filename)}`}
                            title="Unduh HD asli"
                            aria-label="Unduh slide HD asli"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#141414]/70 text-white backdrop-blur-sm transition-colors hover:bg-[#6DA06F]"
                          >
                            <Download className="h-3.5 w-3.5" />
                          </a>
                          <button
                            type="button"
                            disabled={uploadingMedia}
                            onClick={() => setConfirmDeleteAssetId(activeMediaAsset.id)}
                            aria-label="Hapus slide ini"
                            title="Hapus slide ini"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#141414]/70 text-white backdrop-blur-sm transition-colors hover:bg-[#BE2930] cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )
                    ) : null}

                    {/* Left / Right overlay chevrons (Instagram carousel arrows) */}
                    {totalStageCount > 1 && safeSlideIdx > 0 ? (
                      <button
                        type="button"
                        onClick={goPrevSlide}
                        aria-label="Slide sebelumnya"
                        className="absolute left-3 top-1/2 z-20 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-[#141414] shadow-md transition hover:bg-white cursor-pointer"
                      >
                        <ChevronLeft className="h-5 w-5" />
                      </button>
                    ) : null}
                    {totalStageCount > 1 && safeSlideIdx < totalStageCount - 1 ? (
                      <button
                        type="button"
                        onClick={goNextSlide}
                        aria-label="Slide berikutnya"
                        className="absolute right-3 top-1/2 z-20 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-[#141414] shadow-md transition hover:bg-white cursor-pointer"
                      >
                        <ChevronRight className="h-5 w-5" />
                      </button>
                    ) : null}

                    {/* Safe-zone overlay for uploaded media */}
                    {activeMediaAsset && showSafeZone ? (
                      <div className="pointer-events-none absolute inset-0 z-20">
                        <div
                          className="absolute inset-x-0 top-0 border-b border-dashed border-[#BE2930]/90 bg-[#BE2930]/15"
                          style={{ height: `${headerPct}%` }}
                        >
                          <span className="absolute left-2 top-1 rounded bg-[#141414]/85 px-1.5 py-0.5 font-mono text-[8.5px] text-white">
                            {project.format === "9:16" ? "Header Y:0–300" : "Header Y:0–135"}
                          </span>
                        </div>
                        <div
                          className="absolute inset-x-2 border border-dashed border-[#6DA06F]"
                          style={{ top: `${headerPct}%`, bottom: `${bottomPct}%` }}
                        >
                          <span className="absolute right-1.5 top-1 rounded bg-[#6DA06F] px-1.5 py-0.5 font-mono text-[8px] font-semibold text-[#141414]">
                            {project.format === "9:16" ? "Aman Y:300–1400" : "Aman 1080×1080"}
                          </span>
                        </div>
                        <div
                          className="absolute inset-x-0 bottom-0 border-t border-dashed border-[#BE2930]/90 bg-[#BE2930]/15"
                          style={{ height: `${bottomPct}%` }}
                        >
                          <span className="absolute left-2 bottom-1 rounded bg-[#141414]/85 px-1.5 py-0.5 font-mono text-[8.5px] text-white">
                            {project.format === "9:16" ? "UI Y:1400–1920" : "Footer Y:1215–1350"}
                          </span>
                        </div>
                      </div>
                    ) : null}
                  </div>
                </div>
              )}

              {/* Bottom bar: pagination dots (carousel) + compact video actions + inline IG caption */}
              <div className="space-y-3 border-t border-[#EAE6E0] px-4 py-3.5">
                {!videoAsset && totalStageCount > 1 ? (
                  <div className="flex items-center justify-center gap-1.5" role="tablist" aria-label="Pilih slide">
                    {Array.from({ length: totalStageCount }).map((_, idx) => {
                      const active = idx === safeSlideIdx;
                      const openCount = hasRealMedia
                        ? slideCommentCounts[idx] ?? 0
                        : project.comments.filter((c) => c.slideNumber === idx + 1 && c.status === "terbuka").length;
                      return (
                        <button
                          key={idx}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          aria-label={`Slide ${idx + 1}${openCount > 0 ? `, ${openCount} catatan terbuka` : ""}`}
                          onClick={() => {
                            setConfirmDeleteAssetId(null);
                            setSlideIdx(idx);
                          }}
                          className={`relative rounded-full transition-all cursor-pointer ${
                            active
                              ? "h-2 w-5 bg-[#BE2930]"
                              : openCount > 0
                                ? "h-2 w-2 bg-[#F6BA42] hover:bg-[#BE2930]"
                                : "h-1.5 w-1.5 bg-[#D4CFC7] hover:bg-[#8F8A82]"
                          }`}
                        />
                      );
                    })}
                  </div>
                ) : null}

                {videoAsset ? (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <a
                        href={`${videoAsset.url}?download=1&name=${encodeURIComponent(videoAsset.filename)}`}
                        className="inline-flex items-center gap-1 rounded-full bg-[#141414] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#333333]"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>Unduh HD ({formatBytes(videoAsset.sizeBytes)})</span>
                      </a>
                      <a
                        href={videoAsset.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-full border border-[#EAE6E0] bg-white px-3 py-1.5 text-[11px] font-semibold text-[#141414] hover:border-[#BE2930]"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        <span>Putar HD</span>
                      </a>
                    </div>
                    {confirmDeleteAssetId === videoAsset.id ? (
                      <span className="inline-flex items-center gap-1.5 text-[11px]">
                        <span className="font-semibold text-[#8E1E24]">Hapus video?</span>
                        <button
                          type="button"
                          disabled={uploadingMedia}
                          onClick={() => void handleDeleteMediaAsset(videoAsset)}
                          className="rounded-full bg-[#BE2930] px-2.5 py-0.5 text-[10px] font-semibold text-white hover:bg-[#8E1E24] disabled:opacity-50 cursor-pointer"
                        >
                          Ya, Hapus
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteAssetId(null)}
                          className="rounded-full border border-[#EAE6E0] bg-white px-2.5 py-0.5 text-[10px] font-semibold text-[#141414] hover:bg-[#F7F5F2] cursor-pointer"
                        >
                          Batal
                        </button>
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={uploadingMedia}
                        onClick={() => setConfirmDeleteAssetId(videoAsset.id)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#8E1E24] hover:underline disabled:opacity-50 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Hapus Video</span>
                      </button>
                    )}
                  </div>
                ) : activeVideoSlide ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#5C5752]">
                    <span>Slide {safeSlideIdx + 1} berupa motion video MP4</span>
                    <a
                      href={`${activeVideoSlide.url}?download=1&name=${encodeURIComponent(activeVideoSlide.filename)}`}
                      className="inline-flex items-center gap-1 font-semibold text-[#141414] hover:text-[#BE2930]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Unduh Motion HD ({formatBytes(activeVideoSlide.sizeBytes)})</span>
                    </a>
                  </div>
                ) : null}

                {/* Inline Instagram-style caption directly under the post */}
                <div className="pt-0.5">
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-[#141414]">Caption</span>
                    {canEditCaption && !editingCaption ? (
                      <button
                        type="button"
                        onClick={() => {
                          setCaptionDraft(project.caption || "");
                          setEditingCaption(true);
                        }}
                        className="rounded-full border border-[#EAE6E0] bg-white px-2.5 py-0.5 text-[10.5px] font-semibold text-[#141414] hover:bg-[#F7F5F2] cursor-pointer"
                      >
                        Edit
                      </button>
                    ) : !canEditCaption ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#F7F5F2] px-2 py-0.5 text-[10px] font-medium text-[#5C5752]">
                        <Lock className="h-2.5 w-2.5" />
                        <span>
                          {isApproved
                            ? "Terkunci (ACC)"
                            : `Milik ${project.pic || "PIC lain"}`}
                        </span>
                      </span>
                    ) : null}
                  </div>
                  {editingCaption ? (
                    <div className="space-y-2">
                      <textarea
                        rows={6}
                        maxLength={2200}
                        value={captionDraft}
                        onChange={(e) => setCaptionDraft(e.target.value)}
                        placeholder="Tulis caption pendamping unggahan..."
                        className="w-full rounded-xl border border-[#EAE6E0] bg-[#F7F5F2] p-3 text-xs leading-relaxed text-[#141414] focus:border-[#BE2930] focus:bg-white focus:outline-none"
                      />
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[10px] text-[#5C5752]">
                          {captionDraft.length}/2200 karakter
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={savingCaption}
                            onClick={() => {
                              setCaptionDraft(project.caption || "");
                              setEditingCaption(false);
                            }}
                            className="rounded-full border border-[#EAE6E0] bg-white px-3 py-1 text-[11px] font-semibold text-[#5C5752] hover:bg-[#F7F5F2] disabled:opacity-50 cursor-pointer"
                          >
                            Batal
                          </button>
                          <button
                            type="button"
                            disabled={savingCaption}
                            onClick={() => void handleSaveCaption()}
                            className="inline-flex items-center gap-1.5 rounded-full bg-[#BE2930] px-3.5 py-1 text-[11px] font-bold text-white hover:bg-[#8E1E24] disabled:opacity-50 cursor-pointer"
                          >
                            {savingCaption ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
                            <span>{savingCaption ? "Menyimpan..." : "Simpan"}</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="text-xs leading-relaxed text-[#141414]">
                      <p
                        className={`whitespace-pre-line ${
                          !captionExpanded && isLongCaption ? "line-clamp-3" : ""
                        }`}
                      >
                        <span className="mr-1.5 font-bold">surabaya</span>
                        {igStageCaption || "Belum ada caption pendamping."}
                      </p>
                      {isLongCaption ? (
                        <button
                          type="button"
                          onClick={() => setCaptionExpanded((v) => !v)}
                          className="mt-1 text-[11px] font-semibold text-[#5C5752] hover:text-[#141414] cursor-pointer"
                        >
                          {captionExpanded ? "ringkas" : "selengkapnya"}
                        </button>
                      ) : null}
                    </div>
                  )}
                </div>

                {/* Direct Real Media Upload Dropzone (minimal footer inside card) */}
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOverMedia(true);
                  }}
                  onDragLeave={() => setDragOverMedia(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragOverMedia(false);
                    void handleUploadMediaFiles(e.dataTransfer.files);
                  }}
                  className={`rounded-xl border border-dashed p-3 transition-colors ${
                    dragOverMedia
                      ? "border-[#BE2930] bg-[#FCECEC]/60"
                      : "border-[#EAE6E0] bg-[#FCFBF9]"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2.5">
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 text-[11px] font-bold text-[#141414]">
                        <Upload className="h-3.5 w-3.5 text-[#BE2930]" />
                        <span>Unggah Media (v{activeVersionObj?.version})</span>
                      </p>
                      <p className="mt-0.5 text-[10.5px] text-[#5C5752]">
                        Gambar PNG/JPG/WebP (maks 20 MB) atau video MP4/WebM/MOV (maks 250 MB, preview otomatis ringan).
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[#141414] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#333333]">
                        {uploadingMedia ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <ImagePlus className="h-3.5 w-3.5" />
                        )}
                        <span>{hasRealMedia && !videoAsset ? "Tambah Slide" : "Pilih Gambar"}</span>
                        <input
                          type="file"
                          multiple
                          accept="image/png,image/jpeg,image/webp"
                          disabled={uploadingMedia}
                          className="sr-only"
                          onChange={(e) => {
                            void handleUploadMediaFiles(e.target.files);
                            e.target.value = "";
                          }}
                        />
                      </label>
                      <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[#BE2930] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#8E1E24]">
                        {uploadingMedia ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Film className="h-3.5 w-3.5" />
                        )}
                        <span>{videoAsset ? "Ganti Video" : "Tambah Video"}</span>
                        <input
                          type="file"
                          accept="video/mp4,video/webm,video/quicktime"
                          disabled={uploadingMedia}
                          className="sr-only"
                          onChange={(e) => {
                            void handleUploadMediaFiles(e.target.files, videoAsset ? { replace: true } : undefined);
                            e.target.value = "";
                          }}
                        />
                      </label>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="card-warm p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-[#141414]">Lampiran Desain & Sumber File</h2>
                  <p className="text-[11px] text-[#5C5752]">
                    Unggah pratinjau ekspor desain dan simpan tautan kerja (Figma, Canva, Drive, dll).
                  </p>
                </div>
                {safeExternalUrl(project.designLink) ? (
                  <a
                    href={safeExternalUrl(project.designLink) ?? "#"}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-full border border-[#BE2930]/35 bg-[#FCECEC] px-3 py-1 text-[11px] font-semibold text-[#8E1E24] hover:bg-[#BE2930] hover:text-white"
                  >
                    <span>Buka {project.designApp || "File"}</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                ) : null}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <CustomDropdown
                  label="Aplikasi Desain"
                  value={designApp}
                  onChange={setDesignApp}
                  options={[
                    { value: "Figma", label: "Figma" },
                    { value: "Canva", label: "Canva" },
                    { value: "Adobe Photoshop", label: "Adobe Photoshop" },
                    { value: "Adobe Illustrator", label: "Adobe Illustrator" },
                    { value: "CapCut / Premiere", label: "CapCut / Premiere" },
                    { value: "Lainnya", label: "Lainnya" },
                  ]}
                />
                <label className="block">
                  <span className="mb-1 block text-xs font-semibold text-[#141414]">Tautan File / Figma</span>
                  <input
                    type="url"
                    value={designLink}
                    onChange={(e) => setDesignLink(e.target.value)}
                    placeholder="https://www.figma.com/design/..."
                    className="w-full rounded-xl border border-[#EAE6E0] bg-[#F7F5F2] px-3 py-2 text-xs text-[#141414] focus:border-[#BE2930] focus:bg-white focus:outline-none"
                  />
                </label>
              </div>

              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-[#141414]">Catatan File Desain</span>
                <textarea
                  rows={2}
                  value={designNotes}
                  onChange={(e) => setDesignNotes(e.target.value)}
                  placeholder="Mis. Frame 01–05, font Helvetica / Georgia, foto mentah dari liputan..."
                  className="w-full rounded-xl border border-[#EAE6E0] bg-[#F7F5F2] p-3 text-xs text-[#141414] focus:border-[#BE2930] focus:bg-white focus:outline-none"
                />
              </label>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] text-[#5C5752]">
                  Untuk slide gambar &amp; video Reels, gunakan area unggah di panel atas agar langsung tampil di panggung preview.
                </p>

                <button
                  type="button"
                  disabled={savingDesign}
                  onClick={() => void handleSaveDesignSource()}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#141414] px-4 py-2 text-xs font-semibold text-white hover:bg-[#333333] disabled:opacity-60 cursor-pointer"
                >
                  <span>{savingDesign ? "Menyimpan..." : "Simpan Tautan Desain"}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Right: Approval box + Comments + Version History */}
          <div className="min-w-0 space-y-4 lg:sticky lg:top-4">
            <div className="card-warm p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold text-[#141414]">Keputusan Penilai</h2>
                  <p className="mt-0.5 text-xs text-[#5C5752]">
                    Tercatat atas nama profil aktif sebelum unduhan dibuka.
                  </p>
                </div>
                <Link
                  href="/?tab=profil"
                  className="shrink-0 text-[11px] font-semibold text-[#8E1E24] hover:underline"
                >
                  Ganti Akun / Profil
                </Link>
              </div>
              <div className="mt-3 flex items-center justify-between gap-2.5 rounded-xl border border-[#EAE6E0] bg-[#F7F5F2] p-2.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <ProfileAvatar name={activeProfile.name} src={activeProfile.avatarPath} size="sm" />
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-[#141414]">{activeProfile.name}</p>
                    <p className="truncate text-[10.5px] text-[#5C5752]">{formatUserRoles(activeProfile.roles ?? activeProfile.role)}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await fetch("/api/auth/session", { method: "DELETE" });
                    setActiveProfile(null);
                  }}
                  className="shrink-0 rounded-full border border-[#EAE6E0] bg-white px-2.5 py-1 text-[10.5px] font-semibold text-[#141414] hover:border-[#BE2930]/50 cursor-pointer"
                >
                  Ganti Akun
                </button>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={submitting || !canApprove}
                  onClick={() => void handleDecision("acc")}
                  title={
                    canApprove
                      ? "Setujui dan buka unduhan file asli"
                      : isSelfProject
                        ? "Pembuat proyek tidak dapat memberi ACC untuk karyanya sendiri"
                        : "Ganti ke profil Reviewer / Atasan untuk memberi ACC akhir"
                  }
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-[#6DA06F] px-4 py-2.5 text-xs font-bold text-[#141414] hover:bg-[#5D8E5F] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>
                    {canApprove
                      ? "ACC & Buka Unduhan"
                      : isSelfProject
                        ? "ACC (Tidak Bisa Sendiri)"
                        : "ACC (Khusus Reviewer)"}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={submitting || !canRequestRevisi}
                  title={
                    isApproved && !canRevoke
                      ? "Draf sudah ACC; hanya Admin IKP atau Reviewer / Atasan yang dapat membuka ulang revisi"
                      : !canRequestRevisi
                        ? "Hanya PIC proyek, Admin IKP, atau Reviewer yang dapat meminta revisi"
                        : "Kembalikan status proyek ke Perlu Revisi"
                  }
                  onClick={() => void handleDecision("revisi")}
                  className="inline-flex items-center justify-center gap-1.5 rounded-full border border-[#EAE6E0] bg-white px-4 py-2.5 text-xs font-semibold text-[#141414] hover:bg-[#F7F5F2] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Minta Revisi</span>
                </button>
              </div>
              {!canApprove ? (
                <p className="mt-2 text-[11px] font-medium text-[#8B420F]">
                  {isSelfProject && hasReviewerRole ? (
                    <>Anda pembuat proyek ini, sehingga ACC akhir wajib diberikan oleh Reviewer / Atasan lain.</>
                  ) : (
                    <>
                      Peran aktif: <strong>{formatUserRoles(activeProfile.roles ?? activeProfile.role)}</strong>. Tombol ACC akhir
                      {isApproved && !canRevoke ? " dan revisi pasca-ACC" : ""} hanya untuk{" "}
                      <strong>Reviewer / Atasan</strong>.
                    </>
                  )}
                </p>
              ) : null}
            </div>

            <div className="card-warm p-5">
              <h2 className="text-sm font-bold text-[#141414]">
                Catatan Revisi ({project.comments.length})
              </h2>

              <form onSubmit={handleAddComment} className="mt-3 space-y-2.5">
                <textarea
                  rows={2}
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  placeholder={`Tulis catatan untuk Slide ${String(safeSlideIdx + 1).padStart(2, "0")}...`}
                  className="w-full rounded-xl border border-[#EAE6E0] bg-[#F7F5F2] p-3 text-xs text-[#141414] focus:border-[#BE2930] focus:bg-white focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#BE2930] px-4 py-2 text-xs font-semibold text-white hover:bg-[#8E1E24] cursor-pointer"
                >
                  <MessageSquarePlus className="h-3.5 w-3.5" />
                  <span>Kirim Catatan Slide {String(safeSlideIdx + 1).padStart(2, "0")}</span>
                </button>
              </form>

              <div className="mt-4 space-y-2.5">
                {project.comments.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-[#EAE6E0] bg-[#F7F5F2] p-4 text-center text-xs text-[#5C5752]">
                    Belum ada catatan revisi.
                  </p>
                ) : (
                  project.comments.map((c) => {
                    const commentVersion =
                      [...project.versions]
                        .sort((a, b) => a.version - b.version)
                        .filter((v) => v.createdAt <= c.createdAt)
                        .pop()?.version ?? project.versions[0]?.version ?? 1;
                    return (
                    <div
                      key={c.id}
                      className="rounded-xl border border-[#EAE6E0] bg-[#F7F5F2] p-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <ProfileAvatar name={c.author} src={c.authorAvatar} size="xs" />
                          <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#8E1E24] border border-[#EAE6E0]">
                            S{String(c.slideNumber).padStart(2, "0")}
                          </span>
                          <span className="rounded bg-[#EAE6E0] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#5C5752]">
                            v{commentVersion}
                          </span>
                          <span className="truncate text-xs font-bold text-[#141414]">{c.author}</span>
                          {c.authorRole ? (
                            <span className="hidden rounded-full bg-white px-2 py-0.5 text-[9.5px] font-medium text-[#5C5752] border border-[#EAE6E0] sm:inline-block">
                              {c.authorRole}
                            </span>
                          ) : null}
                          <span className="text-[10px] text-[#5C5752]">
                            {formatTimeWib(c.createdAt)}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            void handleToggleComment(
                              c.id,
                              c.status === "terbuka" ? "selesai" : "terbuka",
                            )
                          }
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold cursor-pointer ${
                            c.status === "selesai"
                              ? "bg-[#ECF4EC] text-[#141414]"
                              : "bg-[#FEF6E4] text-[#8B420F]"
                          }`}
                        >
                          {c.status === "selesai" ? "Selesai" : "Tandai Selesai"}
                        </button>
                      </div>
                      <p className="mt-1.5 text-xs leading-relaxed text-[#141414]">{c.text}</p>
                    </div>
                    );
                  })
                )}
              </div>
            </div>

            <div className="card-warm p-5">
              <h2 className="text-sm font-bold text-[#141414]">
                Riwayat Versi ({project.versions.length})
              </h2>
              <div className="mt-3 space-y-2">
                {[...project.versions].reverse().map((v) => {
                  const isSelected = v.version === activeVersionObj?.version;
                  return (
                    <button
                      key={v.version}
                      type="button"
                      onClick={() => {
                        setSelectedVersion(v.version);
                        setSlideIdx(0);
                      }}
                      className={`block w-full rounded-xl border px-3.5 py-2.5 text-left text-xs transition-colors cursor-pointer ${
                        isSelected
                          ? "border-[#BE2930] bg-[#FCECEC]"
                          : "border-[#EAE6E0] bg-[#F7F5F2] hover:bg-white"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-[#141414]">
                          v{v.version} · {v.label}
                        </span>
                        <span className="font-mono text-[10px] text-[#5C5752]">
                          {formatShortDateId(v.createdAt)}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-[#5C5752]">
                        {v.note}
                        {v.media && v.media.length > 0
                          ? ` · ${v.media[0].kind === "video" ? "1 Video Reels" : `${v.media.length} Slide Gambar`}`
                          : ""}
                      </p>
                    </button>
                  );
                })}
              </div>
              <div className="mt-3 flex gap-2">
                <input
                  value={versionNote}
                  onChange={(e) => setVersionNote(e.target.value)}
                  placeholder="Catatan versi revisi baru..."
                  className="flex-1 rounded-full border border-[#EAE6E0] bg-[#F7F5F2] px-3.5 py-2 text-xs text-[#141414] focus:border-[#BE2930] focus:bg-white focus:outline-none"
                />
                <button
                  type="button"
                  disabled={savingVersion}
                  onClick={() => void handleSaveVersion()}
                  className="shrink-0 rounded-full bg-[#141414] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#333333] cursor-pointer"
                >
                  Simpan Versi
                </button>
              </div>
            </div>
          </div>
        </div>
        )}
        </div>
        </main>
      </div>

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        aiOnline={initialAiStatus.online}
        aiModels={initialAiStatus.models}
        onSaved={setSettings}
      />

      <ProjectTeamModal
        open={teamModalOpen}
        onClose={() => setTeamModalOpen(false)}
        project={project}
        profiles={allProfiles}
      />
    </div>
  );
}
