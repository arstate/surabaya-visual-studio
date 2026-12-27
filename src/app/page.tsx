import { checkAiHealth } from "@/lib/ai";
import { getArchivePosts, readStore } from "@/lib/store";
import { fetchRadarIssues } from "@/lib/radar-rss";
import { getActiveProfile } from "@/lib/auth";
import { listAllProjectBoards, listProfiles } from "@/lib/sqlite";
import { StudioShell } from "@/components/layout/StudioShell";
import type { StudioModule } from "@/types/studio";

export const dynamic = "force-dynamic";

const ALLOWED_TABS = new Set<StudioModule>([
  "beranda",
  "performa",
  "brief",
  "uji",
  "panduan",
  "radar",
  "review",
  "chat",
  "profil",
]);

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const [{ tab }, store, aiStatus, radar, activeProfile] = await Promise.all([
    searchParams,
    readStore(),
    checkAiHealth(),
    fetchRadarIssues(),
    getActiveProfile(),
  ]);
  const initialProfiles = activeProfile ? listProfiles() : [];
  const initialProjects = (() => {
    if (!activeProfile) return [];
    const { moodboardByProject, storyboardByProject } = listAllProjectBoards();
    return store.projects.map((p) => ({
      ...p,
      moodboard: p.moodboard ?? moodboardByProject.get(p.id) ?? [],
      storyboard: p.storyboard ?? storyboardByProject.get(p.id) ?? [],
    }));
  })();
  const initialTab: StudioModule =
    tab && ALLOWED_TABS.has(tab as StudioModule) ? (tab as StudioModule) : "beranda";
  const archivePosts = getArchivePosts();

  return (
    <StudioShell
      initialTab={initialTab}
      initialProjects={initialProjects}
      initialSettings={
        activeProfile
          ? store.settings
          : { forbiddenWords: [], preferredAiMode: "auto", defaultPic: "", defaultOpd: "" }
      }
      initialActiveProfile={activeProfile}
      initialProfiles={initialProfiles}
      archivePosts={archivePosts}
      radarIssues={radar.issues}
      initialRadarMeta={{ source: radar.source, fetchedAt: radar.fetchedAt }}
      initialAiStatus={aiStatus}
    />
  );
}
