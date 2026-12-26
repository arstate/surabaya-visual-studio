import { notFound, redirect } from "next/navigation";
import { getProjectById, readStore } from "@/lib/store";
import { getActiveProfile } from "@/lib/auth";
import { listMoodboardItems, listProfiles, listStoryboardScenes } from "@/lib/sqlite";
import { checkAiHealth } from "@/lib/ai";
import { ReviewDetailClient } from "@/components/modules/ReviewDetailClient";

export const dynamic = "force-dynamic";

export default async function ReviewDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const [{ id }, sp, activeProfile, store, aiStatus] = await Promise.all([
    params,
    searchParams,
    getActiveProfile(),
    readStore(),
    checkAiHealth(),
  ]);
  if (!activeProfile) {
    redirect("/?tab=review");
  }
  const project = await getProjectById(id);
  if (!project) {
    notFound();
  }
  const hydratedProject = {
    ...project,
    moodboard: listMoodboardItems(id),
    storyboard: listStoryboardScenes(id),
  };
  const validTabs = new Set(["brief", "moodboard", "storyboard", "final"]);
  const initialTab =
    sp.tab && validTabs.has(sp.tab)
      ? (sp.tab as "brief" | "moodboard" | "storyboard" | "final")
      : undefined;
  const initialProfiles = activeProfile ? listProfiles() : [];
  const pendingReviewCount = store.projects.filter((p) => p.status !== "acc").length;
  return (
    <ReviewDetailClient
      initialProject={hydratedProject}
      initialActiveProfile={activeProfile}
      initialProfiles={initialProfiles}
      initialSettings={store.settings}
      initialAiStatus={aiStatus}
      pendingReviewCount={pendingReviewCount}
      initialTab={initialTab}
    />
  );
}
