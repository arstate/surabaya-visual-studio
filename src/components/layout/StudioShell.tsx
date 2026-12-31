"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Menu } from "lucide-react";
import { Sidebar, NAV_ITEMS } from "@/components/layout/Sidebar";
import { SettingsModal } from "@/components/ui/SettingsModal";
import { ProfileLoginGate } from "@/components/auth/ProfileLoginGate";
import { BerandaView } from "@/components/modules/BerandaView";
import { PerformaFeedView } from "@/components/modules/PerformaFeedView";
import { UjiDrafView } from "@/components/modules/UjiDrafView";
import { PanduanView } from "@/components/modules/PanduanView";
import { RadarView } from "@/components/modules/RadarView";
import { ReviewListView } from "@/components/modules/ReviewListView";
import { AiChatView } from "@/components/modules/AiChatView";
import { ProfileView } from "@/components/modules/ProfileView";
import { formatUserRoles } from "@/lib/roles";
import { isValidProjectId } from "@/lib/format";
import type {
  ArchivePost,
  FeedSyncPayload,
  LiveIgPayload,
  PublicUserProfile,
  RadarIssue,
  ReviewProject,
  StudioModule,
  StudioSettings,
  StudioUiCommand,
} from "@/types/studio";

const VALID_MODULES = new Set<StudioModule>([...NAV_ITEMS.map((n) => n.id), "brief", "profil"]);
const VALID_PROJECT_TABS = new Set(["brief", "moodboard", "storyboard", "final"]);

const BROWSER_FEED_CACHE_KEY = "svs_feed_cache_v1";
const BROWSER_FEED_TTL_MS = 6 * 60 * 60 * 1000;

function readBrowserFeedCache(): FeedSyncPayload | null {
  try {
    const raw = window.localStorage.getItem(BROWSER_FEED_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { savedAt: number; payload: FeedSyncPayload };
    if (!parsed?.payload?.posts?.length) return null;
    if (Date.now() - parsed.savedAt > BROWSER_FEED_TTL_MS) return null;
    return parsed.payload;
  } catch {
    return null;
  }
}

function writeBrowserFeedCache(payload: FeedSyncPayload): void {
  try {
    window.localStorage.setItem(
      BROWSER_FEED_CACHE_KEY,
      JSON.stringify({ savedAt: Date.now(), payload }),
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function StudioShell({
  initialTab = "beranda",
  initialProjects,
  initialSettings,
  initialActiveProfile,
  initialProfiles,
  archivePosts,
  radarIssues,
  initialRadarMeta,
  initialAiStatus,
}: {
  initialTab?: StudioModule;
  initialProjects: ReviewProject[];
  initialSettings: StudioSettings;
  initialActiveProfile: PublicUserProfile | null;
  initialProfiles: PublicUserProfile[];
  archivePosts: ArchivePost[];
  radarIssues: RadarIssue[];
  initialRadarMeta?: { source: "live" | "cache" | "seed"; fetchedAt: string };
  initialAiStatus: { online: boolean; models: string[] };
}) {
  const router = useRouter();
  const [active, setActive] = useState<StudioModule>(initialTab);
  const [activeProfile, setActiveProfile] = useState<PublicUserProfile | null>(initialActiveProfile);
  const [allProfiles, setAllProfiles] = useState<PublicUserProfile[]>(initialProfiles);
  const [projects, setProjects] = useState<ReviewProject[]>(initialProjects);
  const [settings, setSettings] = useState<StudioSettings>(initialSettings);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [briefIdeaSeed, setBriefIdeaSeed] = useState<string>("");
  const [liveIg, setLiveIg] = useState<LiveIgPayload | null>(null);
  const [loadingIg, setLoadingIg] = useState(false);
  const [feedData, setFeedData] = useState<FeedSyncPayload | null>(null);
  const [loadingFeed, setLoadingFeed] = useState(false);
  const [draftSeed] = useState<{
    headline: string;
    subheadline: string;
    caption: string;
    format: "4:5" | "9:16";
    score?: number;
  } | null>(null);

  const loadFeedData = useCallback(async (forceRefresh = false) => {
    if (!forceRefresh) {
      const local = readBrowserFeedCache();
      if (local && Array.isArray(local.monthStatuses)) {
        setFeedData({ ...local, source: "cache" });
        return;
      }
    }
    setLoadingFeed(true);
    try {
      const res = await fetch(`/api/meta-feed?limit=200${forceRefresh ? "&refresh=1" : ""}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const data = (await res.json()) as FeedSyncPayload;
        setFeedData(data);
        writeBrowserFeedCache(data);
      }
    } catch {
      // UI keeps fallback
    } finally {
      setLoadingFeed(false);
    }
  }, []);

  const reloadFeedFromSqlite = useCallback(async () => {
    try {
      const res = await fetch("/api/meta-feed?limit=200", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as FeedSyncPayload;
        setFeedData(data);
        writeBrowserFeedCache(data);
      }
    } catch {
      // Ignore transient error
    }
  }, []);

  const reloadProjects = useCallback(async () => {
    try {
      const res = await fetch("/api/reviews", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as { ok?: boolean; projects?: ReviewProject[] };
        if (data.ok && Array.isArray(data.projects)) {
          setProjects(data.projects);
        }
      }
    } catch {
      // Ignore transient error
    }
  }, []);

  const loadLiveIg = useCallback(async () => {
    setLoadingIg(true);
    try {
      const res = await fetch("/api/meta-ig", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as LiveIgPayload;
        setLiveIg(data);
      }
    } catch {
      // Fallback already shown in UI
    } finally {
      setLoadingIg(false);
    }
  }, []);

  useEffect(() => {
    const syncFromUrl = () => {
      const param = new URLSearchParams(window.location.search).get("tab") as StudioModule | null;
      if (param && VALID_MODULES.has(param)) {
        setActive(param);
      }
    };
    syncFromUrl();
    window.addEventListener("popstate", syncFromUrl);
    return () => window.removeEventListener("popstate", syncFromUrl);
  }, []);

  const navigate = useCallback((mod: StudioModule) => {
    setActive(mod);
    const url = new URL(window.location.href);
    if (mod === "beranda") {
      url.searchParams.delete("tab");
    } else {
      url.searchParams.set("tab", mod);
    }
    window.history.replaceState({}, "", url.toString());
  }, []);

  const executeUiAction = useCallback(
    (action: { type: StudioUiCommand["action"]; target?: StudioModule; payload?: string }) => {
      if (action.type === "navigate" && action.target && VALID_MODULES.has(action.target)) {
        if (action.target === "review" && action.payload) {
          const rawPayload = action.payload.trim().replace(/^\/review\//i, "");
          const [rawId, rawQuery = ""] = rawPayload.split("?");
          if (isValidProjectId(rawId)) {
            const tabParam = new URLSearchParams(rawQuery).get("tab") ?? "";
            const suffix = VALID_PROJECT_TABS.has(tabParam) ? `?tab=${tabParam}` : "";
            router.push(`/review/${encodeURIComponent(rawId)}${suffix}`);
            return;
          }
        }
        navigate(action.target);
      } else if (action.type === "open_settings") {
        setSettingsOpen(true);
      } else if (action.type === "close_settings") {
        setSettingsOpen(false);
      } else if (action.type === "seed_brief") {
        if (action.payload) setBriefIdeaSeed(action.payload);
        navigate("brief");
      } else if (action.type === "sync_feed") {
        void loadFeedData(true);
        void loadLiveIg();
      }
    },
    [loadFeedData, loadLiveIg, navigate, router],
  );

  useEffect(() => {
    void loadLiveIg();
    void loadFeedData(false);
  }, [loadFeedData, loadLiveIg]);

  // External ui-control polling disabled from auto-hijacking active tabs on load.
  // Explicit user actions in AI Chat call executeUiAction directly.

  const currentNav =
    active === "profil"
      ? { id: "profil" as const, label: "Profil & Aktivitas", short: "Profil" }
      : active === "brief"
        ? { id: "review" as const, label: "Proyek", short: "Proyek" }
        : (NAV_ITEMS.find((n) => n.id === active) ?? NAV_ITEMS[0]);
  const pendingReviewCount = projects.filter((p) => p.status !== "acc").length;

  const pageSubtitle: Record<StudioModule, string> = {
    beranda: `Halo ${activeProfile?.name.split(" ")[0] ?? "Tim"} — ringkasan produksi, kepatuhan visual, dan antrean persetujuan @surabaya.`,
    performa: "Ringkasan performa unggahan, arsip @surabaya, dan ekspor laporan.",
    brief: "Buat proyek baru dari ide atau rilis pers lalu susun brief dokumen di dalam proyek.",
    uji: "Periksa batas area aman Feed 4:5 dan Reels 9:16, kepadatan kata, dan pratinjau visual.",
    panduan: "Acuan resmi 6 logo SVG, 7 warna identitas, tipografi, dan catatan koreksi GSM v1.0.",
    radar: "Pantau berita lokal non-politik dan uji kelayakan ide berbasis arsip @surabaya.",
    review: "Satu tempat untuk Brief, Moodboard, Storyboard, review revisi, dan ACC sebelum unduh final.",
    chat: "Tanya analisis data feed, uji ide, atau navigasi aplikasi lewat percakapan.",
    profil: "Kelola foto profil 1:1, peran tim, PIN opsional, dan riwayat komentar/ACC Anda.",
  };

  const handleCreatedProject = (proj: ReviewProject) => {
    setProjects((prev) => [proj, ...prev.filter((p) => p.id !== proj.id)]);
  };

  const handleSendIdeaToBrief = (idea: string) => {
    setBriefIdeaSeed(idea);
    navigate("brief");
  };

  const handleProfileUpdated = useCallback((next: PublicUserProfile) => {
    setActiveProfile(next);
    setAllProfiles((prev) => prev.map((p) => (p.id === next.id ? next : p)));
    setProjects((prev) =>
      prev.map((proj) => ({
        ...proj,
        pic: proj.picId === next.id ? next.name : proj.pic,
        approvedBy: proj.approvedById === next.id ? next.name : proj.approvedBy,
        approvedByAvatar: proj.approvedById === next.id ? next.avatarPath : proj.approvedByAvatar,
        comments: proj.comments.map((c) =>
          c.authorId === next.id
            ? {
                ...c,
                author: next.name,
                authorRole: formatUserRoles(next.roles ?? next.role),
                authorAvatar: next.avatarPath,
              }
            : c,
        ),
      })),
    );
  }, []);

  const handleLogout = useCallback(async () => {
    await fetch("/api/auth/session", { method: "DELETE" });
    setActiveProfile(null);
  }, []);

  const handleSwitchAccount = useCallback(async (target: PublicUserProfile) => {
    if (target.hasPin) {
      await fetch("/api/auth/session", { method: "DELETE" });
      setActiveProfile(null);
      return;
    }
    const res = await fetch("/api/auth/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ profileId: target.id }),
    });
    if (res.ok) {
      const json = (await res.json()) as { ok: boolean; profile?: PublicUserProfile };
      if (json.ok && json.profile) {
        setActiveProfile(json.profile);
      }
    }
  }, []);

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

  return (
    <div className="min-h-screen w-full bg-[#F2EFEA] p-2 sm:p-3 lg:h-dvh lg:min-h-0 lg:overflow-hidden lg:p-4">
      <div className="flex w-full gap-3 lg:h-full lg:min-h-0 lg:gap-4">
        <Sidebar
          active={active}
          profile={activeProfile}
          onSelect={navigate}
          onOpenSettings={() => setSettingsOpen(true)}
          pendingReviewCount={pendingReviewCount}
          mobileOpen={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
        />

        <main
          className={
            active === "chat"
              ? "flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-[24px] border border-[#EAE6E0] bg-[#FCFBF9] h-[calc(100dvh-16px)] sm:h-[calc(100dvh-24px)] lg:h-full lg:[contain:layout_size]"
              : "flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-[24px] border border-[#EAE6E0] bg-white lg:h-full lg:[contain:layout_size]"
          }
        >
          {/* Top Header */}
          {active === "chat" ? null : (
            <header className="sticky top-0 z-20 flex shrink-0 items-start justify-between gap-2.5 rounded-t-[24px] border-b border-[#EAE6E0] bg-white px-4 pb-3.5 pt-3.5 sm:items-center sm:gap-3 sm:px-6 sm:pt-4">
              <div className="flex min-w-0 flex-1 items-start gap-2.5 sm:items-center sm:gap-3">
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(true)}
                  aria-label="Buka menu navigasi"
                  className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#EAE6E0] bg-[#F7F5F2] text-[#141414] lg:hidden cursor-pointer"
                >
                  <Menu className="h-4 w-4" />
                </button>
                <div className="min-w-0">
                  <h1 className="truncate text-lg font-bold tracking-tight text-[#141414] sm:text-2xl">
                    {currentNav.label}
                  </h1>
                  <p className="mt-0.5 text-xs text-[#5C5752]">{pageSubtitle[active]}</p>
                </div>
              </div>
            </header>
          )}

          {/* Module Body */}
          <div
            className={
              active === "chat"
                ? "flex min-h-0 flex-1 flex-col overflow-hidden"
                : "scrollbar-thin min-h-0 flex-1 p-4 pb-24 sm:p-6 sm:pt-5 lg:overflow-y-auto lg:pb-6"
            }
          >
            {active === "beranda" ? (
              <BerandaView
                projects={projects}
                profiles={allProfiles}
                liveIg={liveIg}
                loadingIg={loadingIg}
                onRefreshIg={() => void loadLiveIg()}
                onNavigate={navigate}
              />
            ) : active === "performa" ? (
              <PerformaFeedView
                feed={feedData}
                loading={loadingFeed}
                onSync={(force) => void loadFeedData(force)}
                onReloadSqlite={() => void reloadFeedFromSqlite()}
              />
            ) : active === "brief" ? (
              <ReviewListView
                projects={projects}
                activeProfile={activeProfile}
                profiles={allProfiles}
                onCreated={handleCreatedProject}
                initialCreateOpen
                initialSeedText={briefIdeaSeed || undefined}
                onClearSeed={() => setBriefIdeaSeed("")}
              />
            ) : active === "uji" ? (
              <UjiDrafView
                forbiddenWords={settings.forbiddenWords}
                activeProfile={activeProfile}
                initialSeed={draftSeed}
                onCreatedReview={handleCreatedProject}
              />
            ) : active === "panduan" ? (
              <PanduanView />
            ) : active === "radar" ? (
              <RadarView
                archivePosts={feedData?.posts ?? archivePosts}
                radarIssues={radarIssues}
                projects={projects}
                initialRadarMeta={initialRadarMeta}
                onSendIdeaToBrief={handleSendIdeaToBrief}
              />
            ) : active === "chat" ? (
              <AiChatView
                onExecuteAction={executeUiAction}
                onOpenMobileMenu={() => setMobileMenuOpen(true)}
                onProjectsChanged={() => void reloadProjects()}
                feedCount={feedData?.analytics.totalPosts ?? archivePosts.length}
              />
            ) : active === "profil" ? (
              <ProfileView
                profile={activeProfile}
                allProfiles={allProfiles}
                projects={projects}
                onProfileUpdated={handleProfileUpdated}
                onSwitchAccount={(t) => void handleSwitchAccount(t)}
                onLogout={() => void handleLogout()}
              />
            ) : (
              <ReviewListView
                projects={projects}
                activeProfile={activeProfile}
                profiles={allProfiles}
                onCreated={handleCreatedProject}
              />
            )}
          </div>
        </main>
      </div>

      {/* Mobile Quick Bottom Nav */}
      <nav
        aria-label="Navigasi cepat mobile"
        className="fixed inset-x-2 bottom-2 z-40 flex items-center justify-around gap-0.5 overflow-hidden rounded-2xl border border-[#EAE6E0] bg-[#111111] px-1 py-1.5 text-white shadow-[0_8px_28px_rgba(20,20,20,0.22)] lg:hidden [@media(max-height:520px)]:bottom-1 [@media(max-height:520px)]:py-1"
      >
        {(["beranda", "chat", "radar", "review", "performa"] as StudioModule[]).map((id) => {
          const item = NAV_ITEMS.find((n) => n.id === id);
          if (!item) return null;
          const Icon = item.icon;
          const isActive = active === item.id || (item.id === "review" && active === "brief");
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => navigate(item.id)}
              aria-current={isActive ? "page" : undefined}
              className={`relative flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-xl px-0.5 py-1.5 text-[10px] font-medium transition-colors cursor-pointer ${
                isActive ? "bg-[#BE2930] text-white font-semibold" : "text-[#CFC9BF] hover:text-white"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="max-w-full truncate leading-tight">{item.short}</span>
              {item.id === "review" && pendingReviewCount > 0 ? (
                <span className="absolute right-1 top-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#F6BA42] px-1 font-mono text-[9px] font-bold text-[#141414] tabular-nums">
                  {pendingReviewCount}
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        aiOnline={initialAiStatus.online}
        aiModels={initialAiStatus.models}
        onSaved={setSettings}
      />
    </div>
  );
}
