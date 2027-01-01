"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ChevronRight,
  Download,
  Loader2,
  Lock,
  Menu,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { Sidebar } from "@/components/layout/Sidebar";
import { SettingsModal } from "@/components/ui/SettingsModal";
import { StatusPill } from "@/components/ui/CopyButton";
import { ProfileAvatar } from "@/components/ui/ProfileAvatar";
import { ProjectTeamModal, buildProjectTeamMembers } from "@/components/ui/ProjectTeamModal";
import { ProfileLoginGate } from "@/components/auth/ProfileLoginGate";
import { BoardPanel } from "@/components/modules/BoardPanel";
import { BriefDocEditor } from "@/components/modules/BriefDocEditor";
import { ReviewMediaStage } from "@/components/modules/review/ReviewMediaStage";
import { ReviewSidebarPanel } from "@/components/modules/review/ReviewSidebarPanel";
import { PROJECT_KIND_META, inferProjectKind } from "@/lib/brief-doc";
import {
  downloadSlideAsPng,
  downloadSlideAsSvg,
} from "@/components/slides/SlideCanvas";
import { formatShortDateId } from "@/lib/format";
import { hasRole, isPrivilegedUserRole } from "@/lib/roles";
import type {
  MoodboardItem,
  PublicUserProfile,
  ReviewMediaAsset,
  ReviewProject,
  StoryboardScene,
  StudioModule,
  StudioSettings,
} from "@/types/studio";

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
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deletingProject, setDeletingProject] = useState(false);
  const [deleteError, setDeleteError] = useState("");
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
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");
  const [detailTab, setDetailTab] = useState<"brief" | "moodboard" | "storyboard" | "final">(
    initialTab ?? (initialProject.briefDoc ? "brief" : "final"),
  );
  const [moodboard, setMoodboard] = useState<MoodboardItem[]>(initialProject.moodboard ?? []);
  const [storyboard, setStoryboard] = useState<StoryboardScene[]>(initialProject.storyboard ?? []);
  const [briefDirty, setBriefDirty] = useState(false);
  const flashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const kindMeta = PROJECT_KIND_META[inferProjectKind(project)];

  useEffect(() => {
    setDesignApp(project.designApp || "Figma");
    setDesignLink(project.designLink || "");
    setDesignNotes(project.designNotes || "");
    setCaptionDraft(project.caption || "");
  }, [project.id, project.designApp, project.designLink, project.designNotes, project.caption]);

  useEffect(() => {
    return () => {
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!deleteModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !deletingProject) setDeleteModalOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [deleteModalOpen, deletingProject]);

  const handleDeleteProject = async () => {
    setDeletingProject(true);
    setDeleteError("");
    try {
      const res = await fetch(`/api/reviews/${project.id}`, { method: "DELETE" });
      if (res.status === 401 || res.status === 403) {
        throw new Error(handleAuthError(res.status, "Gagal menghapus proyek."));
      }
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "Gagal menghapus proyek.");
      }
      setDeleteModalOpen(false);
      router.push(`/?tab=review&deleted=${encodeURIComponent(project.title)}`);
      router.refresh();
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Gagal menghapus proyek.");
      setDeletingProject(false);
    }
  };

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
  const canEditCaption = !isApproved && (isSelfProject || isPrivilegedUser);
  const canApprove = hasReviewerRole && !isSelfProject;
  const canRevoke = isPrivilegedUser;
  const canRequestRevisi = !isApproved ? (hasReviewerRole || isSelfProject) : isPrivilegedUser;
  const headerPct = project.format === "9:16" ? 15.625 : 10;
  const bottomPct = project.format === "9:16" ? 27.08 : 10;
  const igStageCaption = (project.caption || "").trim();
  const isLongCaption = igStageCaption.length > 140 || igStageCaption.split("\n").length > 3;
  const slideCommentCounts = mediaAssets.map(
    (_, idx) =>
      project.comments.filter((c) => c.slideNumber === idx + 1 && c.status === "terbuka").length,
  );
  const goPrevSlide = () => {
    setSlideIdx((i) => Math.max(0, i - 1));
  };
  const goNextSlide = () => {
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
        setSlideIdx((i) => Math.max(0, i - 1));
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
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
    if (typeof window !== "undefined") {
      try {
        const url = new URL(window.location.href);
        url.searchParams.set("tab", next);
        window.history.replaceState(null, "", url.pathname + url.search + url.hash);
      } catch {
        // ignore history error
      }
    }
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

  const handleReplyComment = async (parentCommentId: string, text: string) => {
    if (!activeProfile) return false;
    const clean = text.trim();
    if (clean.length < 2) {
      setError("Isi balasan minimal 2 karakter.");
      return false;
    }
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch(`/api/reviews/${project.id}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          parentCommentId,
          text: clean,
        }),
      });
      if (res.status === 401 || res.status === 403) {
        throw new Error(handleAuthError(res.status, "Gagal mengirim balasan."));
      }
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || "Gagal mengirim balasan.");
      setProject(json.project);
      flash("Balasan ditambahkan.");
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal mengirim balasan.");
      return false;
    } finally {
      setSubmitting(false);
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

        <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-[24px] border border-[#EAE6E0] bg-white lg:[contain:layout_size]">
        {/* Top bar */}
        <header className="sticky top-0 z-20 flex shrink-0 flex-wrap items-center justify-between gap-2.5 rounded-t-[24px] border-b border-[#EAE6E0] bg-white px-4 py-3 sm:px-6 sm:py-3">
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

        {/* Pinned production stepper: 01 Brief -> 02 Moodboard -> 03 Storyboard -> 04 Proyek Final */}
        <div className="shrink-0 border-b border-[#EAE6E0] bg-white px-4 py-2 sm:px-6">
          <div
            role="tablist"
            aria-label="Tahap produksi proyek"
            className="scrollbar-none flex flex-nowrap items-center gap-1 overflow-x-auto rounded-2xl border border-[#EAE6E0] bg-[#F7F5F2] p-1 sm:gap-1.5"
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
            <button
              type="button"
              onClick={() => {
                setDeleteError("");
                setDeleteModalOpen(true);
              }}
              aria-label="Hapus proyek"
              title="Hapus proyek"
              className="ml-auto inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#EAE6E0] bg-white text-[#8E1E24] transition-colors hover:border-[#BE2930]/40 hover:bg-[#FCECEC] cursor-pointer sm:h-9 sm:w-9"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="scrollbar-thin min-h-0 flex-1 p-4 pt-3 sm:p-6 sm:pt-4 lg:overflow-y-auto">
        {feedback ? (
          <div className="mb-3 rounded-xl border border-[#6DA06F]/40 bg-[#ECF4EC] px-4 py-2.5 text-xs font-semibold text-[#141414]">
            {feedback}
          </div>
        ) : null}
        {error ? (
          <div className="mb-3 flex items-center justify-between gap-2 rounded-xl border border-[#BE2930]/40 bg-[#FCECEC] px-4 py-2.5 text-xs font-semibold text-[#8E1E24]">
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
            onProjectUpdated={(updated) => setProject((prev) => ({ ...prev, ...updated }))}
            onFeedback={flash}
            onError={setError}
          />
        ) : (
        <div className="mt-5 grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)]">
          {/* Left: Real uploaded media viewer (or SlideCanvas fallback) + uploader */}
          <ReviewMediaStage
            project={project}
            activeVersionObj={activeVersionObj}
            slides={slides}
            activeSlide={activeSlide}
            safeSlideIdx={safeSlideIdx}
            totalStageCount={totalStageCount}
            hasRealMedia={hasRealMedia}
            videoAsset={videoAsset}
            activeMediaAsset={activeMediaAsset}
            activeVideoSlide={activeVideoSlide}
            activeImageAsset={activeImageAsset}
            slideCommentCounts={slideCommentCounts}
            showSafeZone={showSafeZone}
            uploadingMedia={uploadingMedia}
            isApproved={isApproved}
            canEditCaption={canEditCaption}
            igStageCaption={igStageCaption}
            isLongCaption={isLongCaption}
            captionDraft={captionDraft}
            editingCaption={editingCaption}
            savingCaption={savingCaption}
            designApp={designApp}
            designLink={designLink}
            designNotes={designNotes}
            savingDesign={savingDesign}
            onToggleSafeZone={() => setShowSafeZone((v) => !v)}
            onSelectSlide={setSlideIdx}
            onPrevSlide={goPrevSlide}
            onNextSlide={goNextSlide}
            onUploadMediaFiles={handleUploadMediaFiles}
            onDeleteMediaAsset={handleDeleteMediaAsset}
            onCaptionDraftChange={setCaptionDraft}
            onSetEditingCaption={setEditingCaption}
            onSaveCaption={handleSaveCaption}
            onDesignAppChange={setDesignApp}
            onDesignLinkChange={setDesignLink}
            onDesignNotesChange={setDesignNotes}
            onSaveDesignSource={handleSaveDesignSource}
          />

          {/* Right: Approval box + Comments + Version History */}
          <ReviewSidebarPanel
            project={project}
            activeProfile={activeProfile}
            activeVersionObj={activeVersionObj}
            safeSlideIdx={safeSlideIdx}
            isApproved={isApproved}
            isSelfProject={isSelfProject}
            hasReviewerRole={hasReviewerRole}
            canApprove={canApprove}
            canRevoke={canRevoke}
            canRequestRevisi={canRequestRevisi}
            submitting={submitting}
            commentText={commentText}
            versionNote={versionNote}
            savingVersion={savingVersion}
            onCommentTextChange={setCommentText}
            onVersionNoteChange={setVersionNote}
            onDecision={handleDecision}
            onAddComment={handleAddComment}
            onReplyComment={handleReplyComment}
            onToggleComment={handleToggleComment}
            onSelectVersion={(v) => {
              setSelectedVersion(v);
              setSlideIdx(0);
            }}
            onSaveVersion={handleSaveVersion}
            onSwitchAccount={async () => {
              await fetch("/api/auth/session", { method: "DELETE" });
              setActiveProfile(null);
            }}
          />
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

      {deleteModalOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-project-title"
          onClick={() => {
            if (!deletingProject) setDeleteModalOpen(false);
          }}
          className="ai-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-[#141414]/50 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="ai-modal-in w-full max-w-md rounded-[24px] border border-[#EAE6E0] bg-white p-5 shadow-xl"
          >
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FCECEC] text-[#BE2930]">
                <Trash2 className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h2 id="delete-project-title" className="text-sm font-bold text-[#141414]">
                  Hapus proyek ini?
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-[#5C5752]">
                  Proyek <strong className="text-[#141414]">{project.title}</strong> beserta seluruh Brief, Moodboard, Storyboard, komentar, dan file media terunggah akan dihapus permanen.
                </p>
              </div>
            </div>

            {deleteError ? (
              <p className="mt-3 rounded-xl border border-[#BE2930]/30 bg-[#FCECEC] px-3 py-2 text-xs font-medium text-[#8E1E24]">
                {deleteError}
              </p>
            ) : null}

            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={deletingProject}
                onClick={() => setDeleteModalOpen(false)}
                className="rounded-full border border-[#EAE6E0] bg-[#F7F5F2] px-4 py-2 text-xs font-semibold text-[#141414] hover:bg-[#EAE6E0] disabled:opacity-50 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deletingProject}
                onClick={handleDeleteProject}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#BE2930] px-4 py-2 text-xs font-semibold text-white hover:bg-[#8E1E24] disabled:opacity-60 cursor-pointer"
              >
                {deletingProject ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                <span>{deletingProject ? "Menghapus..." : "Ya, Hapus Proyek"}</span>
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
