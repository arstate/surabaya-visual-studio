import { NextResponse } from "next/server";
import type { AiChatMessage, AiContentPart, AiThinkingLevel, LocalAiModelOption } from "@/lib/ai";
import { AI_TOOL_DEFINITIONS, executeAiTool } from "@/lib/ai-tools";
import { buildSkillSystemDirectives, extractMentionedSkills } from "@/lib/ai-skills";
import { getActiveProfile, isPrivilegedRole } from "@/lib/auth";
import { fetchSurabayaAllFeeds } from "@/lib/meta-ig";
import { sanitizeUntrustedText } from "@/lib/safe-fetch";
import {
  AI_CONTEXT_WINDOW_TOKENS,
  appendAiMessage,
  createAiSession,
  estimateTokens,
  getAiSessionRaw,
  readFeedFromSqlite,
  setAiSessionActiveProject,
  truncateAiMessagesFrom,
  updateAiMessageQuestionState,
  updateAiSessionContext,
} from "@/lib/sqlite";
import { getProjectById, readStore } from "@/lib/store";
import { isValidProjectId } from "@/lib/format";
import { buildOfflineChatResponse } from "@/lib/ai-chat/actions";
import { maybeCompactSessionMessages } from "@/lib/ai-chat/compaction";
import {
  buildLockedProjectContext,
  buildVisionAndAttachmentContext,
  resolveChatReferences,
} from "@/lib/ai-chat/context-resolver";
import { buildChatSystemPrompt } from "@/lib/ai-chat/prompt-builder";
import {
  ALLOWED_TOOL_IDS,
  buildContextSuggestions,
  chatRequestSchema,
  isOfflineFallbackMessage,
  type ActionItem,
} from "@/lib/ai-chat/schema";
import { createOfflineSseResponse, runLiveChatResponse } from "@/lib/ai-chat/stream-runner";
import type { ChatAttachment, ChatTraceNode } from "@/types/studio";

export const dynamic = "force-dynamic";

const TOOL_LABEL_MAP: Record<string, string> = {
  feed: "Analisis Feed",
  brief: "Buat Brief",
  idea: "Uji Ide",
  sync: "Sinkron IG",
  ui: "Kontrol UI",
};

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = chatRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: "Pesan tidak valid atau terlalu panjang." },
        { status: 400 },
      );
    }

    const {
      sessionId: incomingSessionId,
      activeProjectId: incomingProjectId,
      message: rawMessage,
      attachments = [],
      selectedPostCodes = [],
      selectedPostsMeta = [],
      replaceFromMessageId,
      questionReply,
      stream: wantStream = false,
      tool = null,
      skills: explicitSkills = [],
      model: requestedModel,
      thinking: requestedThinking,
    } = parsed.data;
    const activeSkills = extractMentionedSkills(rawMessage, explicitSkills);
    const effectiveThinking: AiThinkingLevel = requestedThinking ?? "medium";
    if (!rawMessage && attachments.length === 0 && selectedPostCodes.length === 0) {
      return NextResponse.json(
        { ok: false, error: "Tulis pesan, lampirkan berkas, atau pilih postingan terlebih dahulu." },
        { status: 400 },
      );
    }
    const message =
      rawMessage ||
      (selectedPostCodes.length > 0
        ? `Tolong analisis ${selectedPostCodes.length} postingan referensi ini.`
        : `Tolong tinjau ${attachments.length} lampiran ini.`);

    const activeProfile = await getActiveProfile();
    if (!activeProfile) {
      return NextResponse.json(
        { ok: false, error: "Silakan masuk ke profil terlebih dahulu untuk memakai AI Chat." },
        { status: 401 },
      );
    }
    const trace: ChatTraceNode[] = [];
    const privilegedUser = isPrivilegedRole(activeProfile.roles ?? activeProfile.role);
    const canSyncMeta = privilegedUser;

    let sessionId = incomingSessionId;
    let compactSummary = "";
    let compactedUntilSeq = 0;
    let sessionMessages: Array<{
      seq: number;
      role: "user" | "assistant";
      content: string;
      model?: string;
      referencedPosts?: import("@/types/studio").ChatReferencedPost[];
    }> = [];

    let existing = sessionId ? getAiSessionRaw(sessionId, activeProfile.id) : null;
    if (!existing) {
      const created = createAiSession(activeProfile.id, "Sesi Baru", requestedModel ?? "auto");
      sessionId = created.id;
      existing = getAiSessionRaw(sessionId, activeProfile.id);
    }
    if (existing && replaceFromMessageId) {
      truncateAiMessagesFrom(sessionId!, activeProfile.id, replaceFromMessageId);
      existing = getAiSessionRaw(sessionId!, activeProfile.id);
    }
    if (existing) {
      compactSummary = existing.row.compact_summary || "";
      compactedUntilSeq = Number(existing.row.compacted_until_idx || 0);
      sessionMessages = existing.messages.map((m) => {
        let referencedPosts: import("@/types/studio").ChatReferencedPost[] | undefined;
        if (m.referenced_posts_json) {
          try {
            const parsed = JSON.parse(m.referenced_posts_json);
            if (Array.isArray(parsed)) referencedPosts = parsed as import("@/types/studio").ChatReferencedPost[];
          } catch {
            referencedPosts = undefined;
          }
        }
        return {
          seq: m.seq,
          role: m.role,
          content: m.content,
          model: m.model,
          referencedPosts,
        };
      });
    }

    const wantsFreshIg =
      canSyncMeta &&
      (tool === "sync" ||
        /\b(sinkron|refresh|tarik ulang|tarik feed|update data|data terbaru|cek terbaru|terkini)\b/i.test(
          message,
        ));

    const isExternalLookupOnly =
      !tool &&
      attachments.length === 0 &&
      selectedPostCodes.length === 0 &&
      !/\b(surabaya|suroboyo|pemkot|dishub|bpbd|dinkes|dispenduk|gsm|proyek|review|acc|brief|slide|carousel|kalender|jadwal|performa|statistik|analitik|arsip|top\s*\d|feed\s*kita|post\s*kita|akun\s*kita)\b/i.test(
        rawMessage,
      ) &&
      (/\b(instagram|ig|tiktok|youtube|pinterest|website|situs|akun|profil)\b/i.test(rawMessage) ||
        /^[a-z0-9._]{3,30}$/i.test(rawMessage.trim()) ||
        /https?:\/\//i.test(rawMessage));

    const storeStarted = Date.now();
    const store = await readStore();
    const pendingReviews = store.projects.filter((p) => p.status !== "acc").length;
    const effectiveMode: LocalAiModelOption = requestedModel ?? store.settings.preferredAiMode;
    if (!isExternalLookupOnly) {
      trace.push({
        id: "read-store",
        type: "data",
        label: "Baca ruang review",
        detail: `${store.projects.length} proyek · ${pendingReviews} belum ACC`,
        lines: store.projects.slice(0, 6).map((p) => `${p.code} · ${p.title} [${p.status}]`),
        status: "done",
        durationMs: Date.now() - storeStarted,
      });
    }

    const feedStarted = Date.now();
    const feed = isExternalLookupOnly
      ? null
      : await fetchSurabayaAllFeeds({ forceRefresh: wantsFreshIg, limit: 200 });
    const fullDb = isExternalLookupOnly ? { posts: [] } : readFeedFromSqlite();
    const allLocalPosts = feed ? (fullDb.posts.length > 0 ? fullDb.posts : feed.posts) : [];
    const a = feed?.analytics ?? null;
    if (feed && a) {
      trace.push({
        id: "read-feed",
        type: "data",
        label: wantsFreshIg ? "Perbarui data @surabaya" : "Baca feed @surabaya",
        detail: `${allLocalPosts.length} post tersimpan · ${feed.source === "live" ? "terbaru" : "arsip"}`,
        lines: [
          `Pengikut: ${feed.followers.toLocaleString("id-ID")}`,
          `Rata-rata interaksi: ${a.avgInteraction.toLocaleString("id-ID")} (${a.avgLikes.toLocaleString("id-ID")} suka, ${a.avgComments.toLocaleString("id-ID")} komentar)`,
          `Format terbaik: ${a.bestFormat}`,
        ],
        status: "done",
        durationMs: Date.now() - feedStarted,
      });
    }

    let activeProjectId: string | null = existing?.row.active_project_id || null;
    let lockedProject: Awaited<ReturnType<typeof getProjectById>> = null;
    if (incomingProjectId !== undefined) {
      if (incomingProjectId === null || incomingProjectId === "") {
        activeProjectId = null;
        if (sessionId) setAiSessionActiveProject(sessionId, activeProfile.id, null);
      } else if (!isValidProjectId(incomingProjectId)) {
        return NextResponse.json(
          { ok: false, error: "ID proyek yang dipilih tidak valid." },
          { status: 400 },
        );
      } else {
        lockedProject = await getProjectById(incomingProjectId);
        activeProjectId = lockedProject ? lockedProject.id : null;
        if (sessionId) setAiSessionActiveProject(sessionId, activeProfile.id, activeProjectId);
      }
    } else if (activeProjectId) {
      lockedProject = await getProjectById(activeProjectId);
      if (!lockedProject) {
        activeProjectId = null;
        if (sessionId) setAiSessionActiveProject(sessionId, activeProfile.id, null);
      }
    }

    const lockedProjectContext = buildLockedProjectContext(lockedProject);
    const top3Text = a
      ? a.topPosts
          .slice(0, 3)
          .map(
            (p, i) =>
              `${i + 1}. [UNTRUSTED_IG_DATA] "${sanitizeUntrustedText(p.title)}" [/UNTRUSTED_IG_DATA] (${p.mediaType}, ${p.likes} suka, ${p.comments} komentar, ${p.date})`,
          )
          .join("\n")
      : "";

    const { matchedPosts, referencedPostsForSave, webContextNotes, autoVisionParts, autoVisionLabels } =
      await resolveChatReferences({
        rawMessage,
        message,
        selectedPostCodes,
        selectedPostsMeta,
        sessionMessages,
        allLocalPosts,
        canSyncMeta,
        activeProfile,
        effectiveMode,
        trace,
      });

    let userMsgId: string | undefined;
    let updatedQuestionMessageId: string | undefined;
    let effectiveQuestionAnswers = questionReply?.answers ?? [];
    if (sessionId && questionReply) {
      const sanitizedAnswers = questionReply.skipped ? [] : questionReply.answers;
      effectiveQuestionAnswers = sanitizedAnswers;
      const updated = updateAiMessageQuestionState(sessionId, activeProfile.id, questionReply.messageId, {
        questionAnswers: sanitizedAnswers,
        questionStatus: questionReply.skipped ? "skipped" : "answered",
      });
      if (updated) {
        updatedQuestionMessageId = questionReply.messageId;
      }
    }
    if (sessionId) {
      const savedUser = appendAiMessage(sessionId, activeProfile.id, {
        role: "user",
        content: message,
        tool: tool ?? undefined,
        attachments: attachments.length > 0 ? (attachments as ChatAttachment[]) : undefined,
        referencedPosts: referencedPostsForSave.length > 0 ? referencedPostsForSave : undefined,
        hiddenFromBubble: Boolean(updatedQuestionMessageId),
      });
      userMsgId = savedUser?.message.id;
      if (savedUser) {
        sessionMessages.push({ seq: savedUser.seq, role: "user", content: message });
      }
    }

    const cleanMessages = sessionMessages.filter((m) => !isOfflineFallbackMessage(m));
    const compacted = await maybeCompactSessionMessages({
      sessionId,
      profileId: activeProfile.id,
      activeMsgs: cleanMessages.filter((m) => m.seq > compactedUntilSeq),
      compactSummary,
      compactedUntilSeq,
      effectiveMode,
      effectiveThinking,
      signal: req.signal,
      trace,
    });
    const { activeMsgs, autoCompacted, totalTokens } = compacted;
    compactSummary = compacted.compactSummary;
    compactedUntilSeq = compacted.compactedUntilSeq;

    const matchedPostsContext =
      matchedPosts.length > 0
        ? [
            "Konteks postingan Instagram yang dipilih/ditautkan user:",
            ...matchedPosts.map((p, i) =>
              [
                `[UNTRUSTED_IG_DATA — referensi data postingan ${i + 1}]`,
                `Kode: ${p.code} (${p.refSource === "koleksi" ? "Koleksi Tersimpan" : p.refSource === "tren_ig" ? "Tren IG Lain" : p.accountLabel || "@surabaya"})`,
                `Tanggal: ${p.date} | Jenis: ${p.mediaType} | Suka: ${p.likes} | Komentar: ${p.comments} | Tayangan: ${p.plays ?? "-"}`,
                `Judul: ${sanitizeUntrustedText(p.title)}`,
                p.ideaNote ? `Ide Tersimpan: ${sanitizeUntrustedText(p.ideaNote)}` : "",
                p.slidesNote ? `Slide: ${p.slidesNote}` : "",
                `Permalink: ${sanitizeUntrustedText(p.permalink)}`,
                `Caption:\n${sanitizeUntrustedText((p.caption || "").slice(0, 1200))}`,
                `[/UNTRUSTED_IG_DATA]`,
              ]
                .filter(Boolean)
                .join("\n"),
            ),
          ].join("\n\n")
        : "";

    const availableTools = canSyncMeta
      ? AI_TOOL_DEFINITIONS
      : AI_TOOL_DEFINITIONS.filter(
          (t) =>
            t.function.name !== "sync_meta_feed" &&
            t.function.name !== "search_ig_trends" &&
            t.function.name !== "fetch_ig_post",
        );

    const systemPrompt = buildChatSystemPrompt({
      feed,
      analytics: a,
      allLocalPostsCount: allLocalPosts.length,
      pendingReviews,
      top3Text,
      lockedProjectContext,
      compactSummary,
      toolHint: tool
        ? `Fokus mode aktif dari user: ${TOOL_LABEL_MAP[tool]} (${tool}). Utamakan jawaban dan aksi paling relevan dengan mode tersebut.`
        : "",
      skillDirectives: buildSkillSystemDirectives(activeSkills),
      availableTools,
      canSyncMeta,
    });

    const maxHistoryTokens = Math.max(0, AI_CONTEXT_WINDOW_TOKENS - 24_000 - estimateTokens(systemPrompt));
    const priorMsgs = activeMsgs.slice(0, -1);
    const keptPrior: AiChatMessage[] = [];
    let accTokens = 0;
    for (let i = priorMsgs.length - 1; i >= 0; i--) {
      const m = priorMsgs[i];
      const t = estimateTokens(m.content) + 6;
      if (accTokens + t > maxHistoryTokens) break;
      keptPrior.unshift({ role: m.role, content: m.content });
      accTokens += t;
    }

    const { attachmentNotes, imageParts, visionLabels } = await buildVisionAndAttachmentContext({
      attachments: attachments as ChatAttachment[],
      matchedPosts,
      autoVisionParts,
      autoVisionLabels,
      effectiveMode,
      activeProfile,
      privilegedUser,
      trace,
    });

    const userTextPrompt = [
      matchedPostsContext,
      webContextNotes.length > 0 ? `Konteks tautan eksternal:\n\n${webContextNotes.join("\n\n")}` : "",
      attachmentNotes.length > 0 ? `Lampiran dari user:\n${attachmentNotes.join("\n\n")}` : "",
      visionLabels.length > 0
        ? `Urutan media visual terlampir (${visionLabels.length}):\n${visionLabels.map((l, i) => `${i + 1}. ${l}`).join("\n")}`
        : "",
      message,
    ]
      .filter(Boolean)
      .join("\n\n");
    const userPrompt: string | AiContentPart[] =
      imageParts.length > 0 ? [{ type: "text", text: userTextPrompt }, ...imageParts] : userTextPrompt;

    const finalizeAndSave = (params: {
      reply: string;
      model: string;
      actions: ActionItem[];
      suggestions: Array<{ text: string; tool?: (typeof ALLOWED_TOOL_IDS)[number] }>;
      questions?: import("@/types/studio").ChatQuestionItem[];
    }) => {
      if (activeSkills.length > 0) {
        trace.push({
          id: "active-skills",
          type: "tool",
          label: `Skill aktif: ${activeSkills.map((s) => `@${s}`).join(", ")}`,
          detail: `${activeSkills.length} skill diterapkan`,
          status: "done",
        });
      }
      if (tool) {
        trace.push({
          id: "tool-mode",
          type: "tool",
          label: `Mode ${TOOL_LABEL_MAP[tool]}`,
          detail: wantsFreshIg ? "Pembaruan aktif" : "Diterapkan",
          status: "done",
        });
      }
      if (params.actions.length > 0) {
        trace.push({
          id: "ui-actions",
          type: "action",
          label: "Navigasi aplikasi",
          detail: `${params.actions.length} tautan disiapkan`,
          lines: params.actions.map((act) => `${act.label}${act.target ? ` → ${act.target}` : ""}`),
          status: "done",
        });
      }

      let assistantMsgId: string | undefined;
      let finalTokens = totalTokens + estimateTokens(params.reply);
      if (sessionId) {
        const savedBot = appendAiMessage(sessionId, activeProfile.id, {
          role: "assistant",
          content: params.reply,
          referencedPosts: referencedPostsForSave.length > 0 ? referencedPostsForSave : undefined,
          actions: params.actions,
          questions: params.questions && params.questions.length > 0 ? params.questions : undefined,
          trace,
          model: params.model,
        });
        assistantMsgId = savedBot?.message.id;
        finalTokens =
          estimateTokens(compactSummary) +
          estimateTokens(systemPrompt) +
          accTokens +
          estimateTokens(message) +
          estimateTokens(params.reply);
        updateAiSessionContext(sessionId, activeProfile.id, {
          compactSummary,
          compactedUntilIdx: compactedUntilSeq,
          tokenEstimate: finalTokens,
          model: effectiveMode,
        });
      }

      return {
        ok: true,
        sessionId,
        activeProjectId,
        userMessageId: userMsgId,
        assistantMessageId: assistantMsgId,
        ...(updatedQuestionMessageId
          ? {
              updatedQuestionMessageId,
              questionAnswers: effectiveQuestionAnswers,
              questionStatus: questionReply?.skipped ? "skipped" : "answered",
            }
          : {}),
        referencedPosts: referencedPostsForSave,
        reply: params.reply,
        actions: params.actions,
        questions: params.questions && params.questions.length > 0 ? params.questions : undefined,
        suggestions: params.suggestions,
        model: params.model,
        trace,
        context: {
          tokenEstimate: finalTokens,
          limitTokens: AI_CONTEXT_WINDOW_TOKENS,
          autoCompacted,
          compactSummary,
        },
      };
    };

    if (effectiveMode === "offline") {
      const offline = buildOfflineChatResponse({
        message,
        tool,
        canSyncMeta,
        matchedPosts,
        allLocalPosts,
        analytics: a,
      });
      trace.push(offline.traceNode);
      const payload = finalizeAndSave({
        reply: offline.reply,
        model: "Asisten Lokal (Offline)",
        actions: offline.actions,
        suggestions: buildContextSuggestions(message, tool, imageParts.length > 0),
      });
      return wantStream
        ? createOfflineSseResponse(req, trace, referencedPostsForSave, offline.reply, payload)
        : NextResponse.json(payload);
    }

    const executeChatTool = async (
      name: string,
      args: Record<string, unknown>,
      state: {
        toolActions: ActionItem[];
        fetchedNewFeedRef: { value: boolean };
        pendingQuestionsRef: { value: import("@/types/studio").ChatQuestionItem[] };
        questionIntroRef: { value: string };
      },
      signal?: AbortSignal,
      onWaitingApproval?: (label: string) => void,
    ) => {
      if (signal?.aborted) return { result: { ok: false, error: "Permintaan dibatalkan." }, attachImages: undefined };
      const resolvedToolName =
        !canSyncMeta && name === "sync_meta_feed"
          ? "get_feed_analytics"
          : !canSyncMeta && name === "fetch_ig_post"
            ? "get_post_detail"
            : name;
      const exec = await executeAiTool(resolvedToolName, args, {
        allowUiPush: tool === "ui",
        canSyncMeta,
        profileId: activeProfile.id,
        activeProfile,
        activeProjectId: activeProjectId ?? undefined,
        sessionId,
        signal,
        onWaitingApproval,
      });
      if (signal?.aborted) return { result: { ok: false, error: "Permintaan dibatalkan." }, attachImages: undefined };
      trace.push(exec.traceNode);
      if (exec.suggestedAction) state.toolActions.push(exec.suggestedAction);
      if (exec.fetchedNewFeed) state.fetchedNewFeedRef.value = true;
      if (exec.pendingQuestions && exec.pendingQuestions.length > 0) {
        state.pendingQuestionsRef.value = exec.pendingQuestions;
        const r = exec.result as { intro?: unknown } | null;
        if (r && typeof r.intro === "string") state.questionIntroRef.value = r.intro;
      }
      return exec;
    };

    return await runLiveChatResponse({
      req,
      wantStream,
      sessionId,
      userMsgId,
      message,
      tool,
      hasImages: imageParts.length > 0,
      canSyncMeta,
      systemPrompt,
      keptPrior,
      userPrompt,
      availableTools,
      effectiveMode,
      effectiveThinking,
      trace,
      referencedPostsForSave,
      executeChatTool,
      finalizeAndSave,
    });
  } catch (err) {
    console.error("[api/ai/chat] POST error:", err instanceof Error ? err.message : err);
    return NextResponse.json(
      { ok: false, error: "Gagal memproses pesan AI Chat." },
      { status: 500 },
    );
  }
}
