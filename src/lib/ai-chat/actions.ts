import "server-only";
import { buildLocalIdeaTest } from "@/lib/heuristics";
import { ALLOWED_MODULES } from "@/lib/ui-control";
import type { ArchivePost, ChatTraceNode } from "@/types/studio";
import { detectLocalActions, type ActionItem } from "./schema";

export function mergeAndFilterActions(
  rawActions: ActionItem[],
  toolActions: ActionItem[],
  fetchedNewFeed: boolean,
  canSyncMeta: boolean,
): ActionItem[] {
  const seenAction = new Set<string>();
  const out: ActionItem[] = [];
  let bestSeedIdx = -1;
  for (const act of [...rawActions, ...toolActions]) {
    if (
      !act ||
      typeof act.type !== "string" ||
      !["navigate", "open_settings", "close_settings", "seed_brief", "sync_feed"].includes(act.type) ||
      (act.type === "sync_feed" && !canSyncMeta)
    ) {
      continue;
    }
    const target =
      typeof act.target === "string" && ALLOWED_MODULES.includes(act.target)
        ? act.target
        : undefined;
    if ((act.type === "navigate" || act.type === "seed_brief") && !target) continue;
    const label =
      typeof act.label === "string" && act.label.trim()
        ? act.label.trim().slice(0, 48)
        : target
          ? `Buka ${target}`
          : "Buka";
    const payload = typeof act.payload === "string" ? act.payload.slice(0, 4000) : undefined;
    if (act.type === "seed_brief") {
      if (bestSeedIdx !== -1) {
        const prevLen = out[bestSeedIdx].payload?.length ?? 0;
        const nextLen = payload?.length ?? 0;
        if (nextLen > prevLen) {
          out[bestSeedIdx] = { type: act.type, target: "brief", payload, label };
        }
        continue;
      }
      if (out.length >= 3) continue;
      bestSeedIdx = out.length;
      out.push({ type: act.type, target: "brief", payload, label });
      continue;
    }
    const key = `${act.type}:${target ?? ""}:${payload ?? ""}`;
    if (seenAction.has(key)) continue;
    seenAction.add(key);
    out.push({ type: act.type, target, payload, label });
    if (out.length >= 3) break;
  }
  if (canSyncMeta && fetchedNewFeed && !out.some((act) => act.type === "sync_feed") && out.length < 3) {
    out.push({ type: "sync_feed", label: "Perbarui Tampilan Feed" });
  }
  return out.slice(0, 3);
}

export function buildOfflineChatResponse(input: {
  message: string;
  tool: string | null;
  canSyncMeta: boolean;
  matchedPosts: ArchivePost[];
  allLocalPosts: ArchivePost[];
  analytics: { totalPosts: number; avgInteraction: number; bestFormat: string } | null;
}): { reply: string; actions: ActionItem[]; traceNode: ChatTraceNode } {
  const startedOffline = Date.now();
  const offlineActions = detectLocalActions(input.message).filter(
    (x) => x.type !== "sync_feed" || input.canSyncMeta,
  );
  const lower = input.message.toLowerCase();
  let offlineReply = "";
  let offlineReason = "";
  if (input.matchedPosts.length > 0) {
    const summaries = input.matchedPosts.slice(0, 4).map((p) => {
      const snippet = (p.caption || "").replace(/\s+/g, " ").trim().slice(0, 140);
      return `- **"${p.title}"** \`${p.code}\` (${p.mediaType}, ${p.likes.toLocaleString("id-ID")} suka, ${p.comments.toLocaleString("id-ID")} komentar)${snippet ? `\n  ${snippet}${p.caption.length > 140 ? "…" : ""}` : ""}`;
    });
    offlineReply = `Ringkasan lokal ${input.matchedPosts.length} postingan:\n\n${summaries.join("\n")}`;
    offlineReason = "Mode offline eksplisit dipilih — membaca database lokal tanpa model AI.";
  } else if (input.tool === "idea" || /\b(ide|uji|hook)\b/.test(lower)) {
    const ideaRes = buildLocalIdeaTest(input.message, input.allLocalPosts);
    offlineReply = `Skor kelayakan ide: **${ideaRes.score}/100** (${ideaRes.verdict}).\n- **Format:** ${ideaRes.recommendedFormat}\n- **Contoh hook:** ${ideaRes.hooks[0]?.copy ?? "-"}`;
    offlineReason = "Uji ide lokal berdasar arsip SQLite.";
  } else if (input.analytics && (input.tool === "feed" || /\b(performa|analitik|terbaik|data|rata|format|feed|post)\b/.test(lower))) {
    offlineReply = `Tercatat **${input.analytics.totalPosts} post** @surabaya (rata-rata interaksi **${input.analytics.avgInteraction.toLocaleString("id-ID")}**). Format terbaik: **${input.analytics.bestFormat}**.`;
    offlineReason = "Ringkasan statistik lokal tanpa model AI.";
  } else {
    offlineReply = `Mode offline aktif. Saya bisa menampilkan statistik ${input.allLocalPosts.length} post @surabaya, menguji ide lokal, atau membuka modul studio.`;
    offlineReason = "Mode offline eksplisit aktif.";
  }
  return {
    reply: offlineReply,
    actions: offlineActions,
    traceNode: {
      id: "reasoning",
      type: "reasoning",
      label: "Mode lokal (offline)",
      detail: "Aturan dasar",
      lines: [offlineReason],
      status: "done",
      durationMs: Date.now() - startedOffline,
    },
  };
}
