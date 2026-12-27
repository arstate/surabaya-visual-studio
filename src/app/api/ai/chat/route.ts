import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  askLocalAiText,
  askLocalAiWithTools,
  type AiContentPart,
  type AiThinkingLevel,
  type LocalAiModelOption,
} from "@/lib/ai";
import {
  AI_TOOL_DEFINITIONS,
  executeAiTool,
  extractAllIgShortcodes,
  extractIgShortcode,
} from "@/lib/ai-tools";
import {
  buildSkillSystemDirectives,
  extractMentionedSkills,
} from "@/lib/ai-skills";
import { getActiveProfile, isPrivilegedRole } from "@/lib/auth";
import { fetchIgReferencePosts, isAllowedInstagramMediaUrl } from "@/lib/ig-references";
import { fetchSurabayaAllFeeds } from "@/lib/meta-ig";
import { buildLocalIdeaTest } from "@/lib/heuristics";
import {
  AI_COMPACT_TRIGGER_TOKENS,
  AI_CONTEXT_WINDOW_TOKENS,
  appendAiMessage,
  createAiSession,
  estimateTokens,
  getAiAttachmentOwner,
  getAiSessionRaw,
  listSavedReferences,
  truncateAiMessagesFrom,
  updateAiSessionContext,
} from "@/lib/sqlite";
import { readStore } from "@/lib/store";
import { ALLOWED_MODULES, pushUiCommand } from "@/lib/ui-control";
import type {
  ArchivePost,
  ChatAttachment,
  ChatReferencedPost,
  ChatTraceNode,
  StudioModule,
  StudioUiCommand,
} from "@/types/studio";

export const dynamic = "force-dynamic";

const ALLOWED_TOOL_IDS = ["feed", "brief", "idea", "sync", "ui"] as const;
const AI_ATTACH_ROOT = path.join(process.cwd(), "data", "ai-attachments");

const attachmentSchema = z.object({
  id: z.string().trim().min(1).max(80),
  name: z.string().trim().min(1).max(160),
  mime: z.string().trim().min(1).max(120),
  sizeBytes: z.number().int().min(0).max(12 * 1024 * 1024),
  kind: z.enum(["image", "text", "pdf", "file"]),
  url: z
    .string()
    .trim()
    .regex(/^\/api\/ai\/attachments\/att_[a-z0-9_]+\.(png|jpg|webp|gif|pdf|txt|md|csv|json|docx|xlsx|pptx)$/i),
  excerpt: z.string().max(4200).optional(),
});

const referencedPostHintSchema = z.object({
  code: z.string().trim().min(1).max(120),
  source: z.enum(["surabaya", "koleksi", "tren_ig"]).optional(),
  title: z.string().max(240).optional(),
  thumb: z.string().max(800).optional(),
  mediaType: z.enum(["reel", "carousel", "photo"]).optional(),
  permalink: z.string().max(400).optional(),
  likes: z.number().int().min(0).optional(),
  comments: z.number().int().min(0).optional(),
  accountLabel: z.string().max(80).optional(),
});

const schema = z.object({
  sessionId: z.string().trim().min(1).max(80).optional(),
  message: z.string().trim().max(4000).default(""),
  attachments: z.array(attachmentSchema).max(6).optional(),
  selectedPostCodes: z.array(z.string().trim().min(2).max(200)).max(12).optional(),
  selectedPostsMeta: z.array(referencedPostHintSchema).max(12).optional(),
  replaceFromMessageId: z.string().trim().min(1).max(80).optional(),
  stream: z.boolean().optional(),
  tool: z.enum(ALLOWED_TOOL_IDS).nullable().optional(),
  skills: z.array(z.string().trim().min(1).max(40)).max(3).optional(),
  model: z.enum(["auto", "gemini-4-hydrogen", "gemini-helium", "gemini-3.8-flash", "offline"]).optional(),
  thinking: z.enum(["minimal", "low", "medium", "high", "extra_high"]).optional(),
});

interface AiChatOutput {
  reply: string;
  thought?: string;
  suggestions?: Array<{
    text: string;
    tool?: (typeof ALLOWED_TOOL_IDS)[number];
  }>;
  actions?: Array<{
    type: StudioUiCommand["action"];
    target?: StudioModule;
    payload?: string;
    label: string;
  }>;
}

function detectLocalActions(
  message: string,
): Array<{ type: StudioUiCommand["action"]; target?: StudioModule; payload?: string; label: string }> {
  const m = message.toLowerCase();
  const actions: Array<{ type: StudioUiCommand["action"]; target?: StudioModule; payload?: string; label: string }> = [];

  if (/\b(performa|analitik|statistik|semua feed|cek feed|grafik|engagement)\b/.test(m)) {
    actions.push({ type: "navigate", target: "performa", label: "Buka Performa Feed" });
  } else if (/\b(brief|carousel|buat slide|bikin slide|susun slide)\b/.test(m)) {
    actions.push({
      type: "seed_brief",
      target: "brief",
      payload: message.length > 24 ? message : undefined,
      label: "Buat Proyek Baru",
    });
  } else if (/\b(uji draf|cek draf|area aman|safe.?zone|reels)\b/.test(m)) {
    actions.push({ type: "navigate", target: "uji", label: "Buka Uji Draf" });
  } else if (/\b(panduan|logo|warna|palet|arsip)\b/.test(m)) {
    actions.push({ type: "navigate", target: "panduan", label: "Buka Panduan & Arsip" });
  } else if (/\b(radar|uji ide|tren|hook)\b/.test(m)) {
    actions.push({ type: "navigate", target: "radar", label: "Buka Radar & Uji Ide" });
  } else if (/\b(review|persetujuan|acc|komentar|revisi)\b/.test(m)) {
    actions.push({ type: "navigate", target: "review", label: "Buka Proyek" });
  } else if (/\b(beranda|home|dashboard|ringkasan)\b/.test(m)) {
    actions.push({ type: "navigate", target: "beranda", label: "Buka Beranda" });
  } else if (/\b(pengaturan|settings|kata terlarang)\b/.test(m)) {
    actions.push({ type: "open_settings", label: "Buka Pengaturan" });
  }

  if (/\b(sinkron|refresh feed|tarik feed|tarik ulang)\b/.test(m)) {
    actions.push({ type: "sync_feed", label: "Sinkronkan Feed @surabaya" });
  }

  return actions;
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: "Pesan tidak valid atau terlalu panjang." },
        { status: 400 },
      );
    }

    const {
      sessionId: incomingSessionId,
      message: rawMessage,
      attachments = [],
      selectedPostCodes = [],
      selectedPostsMeta = [],
      replaceFromMessageId,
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

    // Resolve or create persistent SQLite AI session for active profile
    let sessionId = incomingSessionId;
    let compactSummary = "";
    let compactedUntilSeq = 0;
    let sessionMessages: Array<{ seq: number; role: "user" | "assistant"; content: string }> = [];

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
      sessionMessages = existing.messages.map((m) => ({
        seq: m.seq,
        role: m.role,
        content: m.content,
      }));
    }

    const toolLabelMap: Record<string, string> = {
      feed: "Analisis Feed",
      brief: "Buat Brief",
      idea: "Uji Ide",
      sync: "Sinkron IG",
      ui: "Kontrol UI",
    };
    // Only allow Meta Graph API refresh when explicitly requested by privileged role
    const canSyncMeta = isPrivilegedRole(activeProfile.roles ?? activeProfile.role);
    const wantsFreshIg =
      canSyncMeta &&
      (tool === "sync" ||
        /\b(sinkron|refresh|tarik ulang|tarik feed|update data|data terbaru|cek terbaru|terkini)\b/i.test(
          message,
        ));

    const storeStarted = Date.now();
    const store = await readStore();
    const pendingReviews = store.projects.filter((p) => p.status !== "acc").length;
    const effectiveMode: LocalAiModelOption = requestedModel ?? store.settings.preferredAiMode;
    trace.push({
      id: "read-store",
      type: "data",
      label: "Baca ruang review",
      detail: `${store.projects.length} proyek · ${pendingReviews} belum ACC`,
      lines: store.projects.slice(0, 6).map((p) => `${p.code} · ${p.title} [${p.status}]`),
      status: "done",
      durationMs: Date.now() - storeStarted,
    });

    const feedStarted = Date.now();
    const feed = await fetchSurabayaAllFeeds({ forceRefresh: wantsFreshIg, limit: 200 });
    const a = feed.analytics;
    trace.push({
      id: "read-feed",
      type: "data",
      label: wantsFreshIg ? "Perbarui data @surabaya" : "Baca feed @surabaya",
      detail: `${a.totalPosts} unggahan · ${feed.source === "live" ? "terbaru" : "arsip"}`,
      lines: [
        `Pengikut: ${feed.followers.toLocaleString("id-ID")}`,
        `Rata-rata interaksi: ${a.avgInteraction.toLocaleString("id-ID")} (${a.avgLikes.toLocaleString("id-ID")} suka, ${a.avgComments.toLocaleString("id-ID")} komentar)`,
        `Format terbaik: ${a.bestFormat}`,
        `Post live Meta: ${a.livePostsCount} · arsip lokal: ${a.archivePostsCount}`,
      ],
      status: "done",
      durationMs: Date.now() - feedStarted,
    });

    const top3Text = a.topPosts
      .slice(0, 3)
      .map(
        (p, i) =>
          `${i + 1}. "${p.title}" (${p.mediaType}, ${p.likes} suka, ${p.comments} komentar, ${p.date})`,
      )
      .join("\n");

    // Resolve selected/pasted Instagram post codes across 3 sources: @surabaya feed, Koleksi Tersimpan, Tren IG Lain
    const requestedCodes = new Set<string>();
    for (const raw of selectedPostCodes) {
      const sc = extractIgShortcode(raw) ?? raw.trim();
      if (sc) requestedCodes.add(sc.toLowerCase());
    }
    for (const sc of extractAllIgShortcodes(rawMessage)) {
      requestedCodes.add(sc.toLowerCase());
    }

    const metaHintByCode = new Map<string, (typeof selectedPostsMeta)[number]>();
    for (const mh of selectedPostsMeta) {
      const sc = extractIgShortcode(mh.code) ?? mh.code.trim();
      metaHintByCode.set(sc.toLowerCase(), mh);
    }

    type ResolvedContextPost = ArchivePost & {
      refSource: "surabaya" | "koleksi" | "tren_ig";
      accountLabel?: string;
      ideaNote?: string;
      slidesNote?: string;
    };
    const matchedPosts: ResolvedContextPost[] = [];
    const seenMatched = new Set<string>();

    if (requestedCodes.size > 0) {
      // 1) @surabaya feed
      for (const p of feed.posts) {
        const key = p.code.toLowerCase();
        if (seenMatched.has(key)) continue;
        const hitByCode = requestedCodes.has(key);
        const hitByUrl = Array.from(requestedCodes).some(
          (rc) => rc.length >= 6 && p.permalink.toLowerCase().includes(rc),
        );
        if (hitByCode || hitByUrl) {
          seenMatched.add(key);
          matchedPosts.push({ ...p, refSource: "surabaya", accountLabel: "@surabaya" });
        }
      }

      // 2) Koleksi Tersimpan (ref-* or saved shortcode)
      if (seenMatched.size < requestedCodes.size) {
        const savedAll = listSavedReferences();
        for (const item of savedAll) {
          const key = item.id.toLowerCase();
          const sc = extractIgShortcode(item.permalink)?.toLowerCase() ?? "";
          const hit =
            requestedCodes.has(key) ||
            (sc && requestedCodes.has(sc)) ||
            Array.from(requestedCodes).some((rc) => rc.length >= 6 && item.permalink.toLowerCase().includes(rc));
          if (!hit) continue;
          const dedupeKey = requestedCodes.has(key) ? key : sc || key;
          if (seenMatched.has(dedupeKey)) continue;
          seenMatched.add(dedupeKey);
          const proxiedThumb = item.thumbUrl
            ? `/api/radar/ig-references/media?url=${encodeURIComponent(item.thumbUrl)}`
            : "";
          matchedPosts.push({
            code: item.id,
            date: item.createdAt.slice(0, 10),
            mediaType: item.mediaType,
            title: item.title,
            caption: item.caption,
            likes: item.likes,
            comments: item.comments,
            plays: null,
            thumb: proxiedThumb,
            full: item.mediaUrl || proxiedThumb,
            permalink: item.permalink,
            source: "archive",
            refSource: "koleksi",
            accountLabel: item.sourceAccount || item.collectionName,
            ideaNote: item.ideaJson ? item.ideaJson.slice(0, 600) : undefined,
            slidesNote:
              Array.isArray(item.slides) && item.slides.length > 0
                ? `${item.slides.length} slide tersedia`
                : undefined,
          });
        }
      }

      // 3) Tren IG Lain
      if (seenMatched.size < requestedCodes.size) {
        try {
          const trendData = await fetchIgReferencePosts({ sort: "trending" });
          for (const tp of trendData.posts) {
            const key = tp.code.toLowerCase();
            if (seenMatched.has(key)) continue;
            const hit =
              requestedCodes.has(key) ||
              Array.from(requestedCodes).some((rc) => rc.length >= 6 && tp.permalink.toLowerCase().includes(rc));
            if (!hit) continue;
            seenMatched.add(key);
            const proxiedThumb = tp.thumb
              ? `/api/radar/ig-references/media?url=${encodeURIComponent(tp.thumb)}`
              : "";
            matchedPosts.push({
              ...tp,
              thumb: proxiedThumb,
              full: tp.full || proxiedThumb,
              refSource: "tren_ig",
              accountLabel: tp.accountLabel,
            });
          }
        } catch {
          // Ignore external trend fetch failure
        }
      }

      // 4) Fallback to client-supplied metadata hint for custom searched usernames
      for (const rc of requestedCodes) {
        if (seenMatched.has(rc)) continue;
        const mh = metaHintByCode.get(rc);
        if (!mh) continue;
        seenMatched.add(rc);
        matchedPosts.push({
          code: mh.code,
          date: new Date().toISOString().slice(0, 10),
          mediaType: mh.mediaType ?? "photo",
          title: mh.title || `Postingan ${mh.code}`,
          caption: "",
          likes: mh.likes ?? 0,
          comments: mh.comments ?? 0,
          plays: null,
          thumb: mh.thumb ?? "",
          full: mh.thumb ?? "",
          permalink: mh.permalink ?? "",
          source: "archive",
          refSource: mh.source ?? "tren_ig",
          accountLabel: mh.accountLabel,
        });
      }

      trace.push({
        id: "read-posts",
        type: "data",
        label: "Baca konteks postingan",
        detail: `${matchedPosts.length} dari ${requestedCodes.size} kode cocok`,
        lines:
          matchedPosts.length > 0
            ? matchedPosts
                .slice(0, 6)
                .map((p) => `${p.accountLabel || "@surabaya"} · ${p.code} · ${p.title.slice(0, 52)}`)
            : [`Kode belum ditemukan di ${feed.posts.length} post lokal maupun koleksi.`],
        status: matchedPosts.length > 0 ? "done" : "error",
      });
    }

    const referencedPostsForSave: ChatReferencedPost[] = matchedPosts.slice(0, 12).map((p) => ({
      code: p.code,
      source: p.refSource,
      title: p.title,
      thumb: p.thumb || p.full || "",
      mediaType: p.mediaType === "reel" || p.mediaType === "carousel" ? p.mediaType : "photo",
      permalink: p.permalink || "",
      likes: p.likes || 0,
      comments: p.comments || 0,
      accountLabel: p.accountLabel,
    }));

    // Save user message into SQLite AFTER resolving referencedPosts
    let userMsgId: string | undefined;
    if (sessionId) {
      const savedUser = appendAiMessage(sessionId, activeProfile.id, {
        role: "user",
        content: message,
        tool: tool ?? undefined,
        attachments: attachments.length > 0 ? (attachments as ChatAttachment[]) : undefined,
        referencedPosts: referencedPostsForSave.length > 0 ? referencedPostsForSave : undefined,
      });
      userMsgId = savedUser?.message.id;
      if (savedUser) {
        sessionMessages.push({ seq: savedUser.seq, role: "user", content: message });
      }
    }

    // Build active context window (target 256k, auto-compact at >= 180k)
    let activeMsgs = sessionMessages.filter((m) => m.seq > compactedUntilSeq);
    let autoCompacted = false;
    let totalTokens =
      estimateTokens(compactSummary) +
      activeMsgs.reduce((acc, m) => acc + estimateTokens(m.content), 0);

    if (sessionId && totalTokens >= AI_COMPACT_TRIGGER_TOKENS && activeMsgs.length > 8) {
      const compactStarted = Date.now();
      const keepRecent = 8;
      const toCompact = activeMsgs.slice(0, -keepRecent);
      const recent = activeMsgs.slice(-keepRecent);
      const transcript = toCompact
        .map((m) => `${m.role === "user" ? "User" : "Asisten"}: ${m.content.slice(0, 2000)}`)
        .join("\n");

      const aiSummary = await askLocalAiText(
        [
          {
            role: "system",
            content:
              "Ringkas riwayat percakapan ini menjadi poin konteks padat (maks 200 kata, Bahasa Indonesia). Pertahankan angka, keputusan, topik konten @surabaya, dan preferensi user.",
          },
          {
            role: "user",
            content: `${compactSummary ? `Ringkasan sebelumnya:\n${compactSummary}\n\n` : ""}Pesan tambahan:\n${transcript}`,
          },
        ],
        effectiveMode === "offline" ? "offline" : "auto",
      );

      compactSummary = aiSummary?.text
        ? aiSummary.text.trim()
        : [
            compactSummary.slice(0, 400),
            ...toCompact
              .slice(-16)
              .map((m) => `- ${m.role === "user" ? "U" : "A"}: ${m.content.replace(/\s+/g, " ").slice(0, 120)}`),
          ]
            .filter(Boolean)
            .join("\n")
            .slice(0, 1800);

      compactedUntilSeq = toCompact[toCompact.length - 1].seq;
      activeMsgs = recent;
      totalTokens =
        estimateTokens(compactSummary) +
        activeMsgs.reduce((acc, m) => acc + estimateTokens(m.content), 0);
      autoCompacted = true;

      trace.push({
        id: "auto-compact",
        type: "tool",
        label: "Ringkas riwayat",
        detail: `${toCompact.length} pesan lama diringkas`,
        lines: [`${toCompact.length} pesan lama diringkas agar percakapan tetap ringan.`],
        status: "done",
        durationMs: Date.now() - compactStarted,
      });
    }

    const matchedPostsContext =
      matchedPosts.length > 0
        ? [
            "Konteks postingan Instagram yang dipilih/ditautkan user:",
            ...matchedPosts.map(
              (p, i) =>
                `Post ${i + 1} [${p.code}] (${p.refSource === "koleksi" ? "Koleksi Tersimpan" : p.refSource === "tren_ig" ? "Tren IG Lain" : "@surabaya"}${p.accountLabel ? ` · ${p.accountLabel}` : ""}):\n` +
                `- Tanggal: ${p.date}\n` +
                `- Jenis: ${p.mediaType}\n` +
                `- Judul: ${p.title}\n` +
                `- Suka: ${p.likes} | Komentar: ${p.comments} | Tayangan: ${p.plays}\n` +
                (p.ideaNote ? `- Ide Tersimpan: ${p.ideaNote}\n` : "") +
                (p.slidesNote ? `- Slide: ${p.slidesNote}\n` : "") +
                `- Permalink: ${p.permalink}\n` +
                `- Caption: """${(p.caption || "").slice(0, 1200)}"""`,
            ),
          ].join("\n\n")
        : "";
    const toolHint = tool
      ? `Fokus mode aktif dari user: ${toolLabelMap[tool]} (${tool}). Utamakan jawaban dan action yang paling relevan dengan mode tersebut.`
      : "";
    const skillDirectives = await buildSkillSystemDirectives(activeSkills);

    // Only auto-push UI commands when the user explicitly asked to switch/open/sync/seed
    const explicitUiIntent =
      tool === "ui" ||
      (tool === "sync" && canSyncMeta) ||
      /\b(pindah ke|buka halaman|bukakan halaman|tampilkan halaman|arahkan ke|ke halaman|bawa ke|tarik ulang|tarik feed|sinkronkan feed|buatkan brief|bikin brief|kirim ke brief)\b/i.test(
        rawMessage,
      );

    const availableTools = canSyncMeta
      ? AI_TOOL_DEFINITIONS
      : AI_TOOL_DEFINITIONS.filter((t) => t.function.name !== "sync_meta_feed");

    const systemPrompt = [
      "Anda asisten redaksi lokal Surabaya Visual Studio untuk akun resmi @surabaya (Bidang IKP Diskominfo Surabaya).",
      "Jawab dalam Bahasa Indonesia yang santai, jelas, ringkas, dan tidak bertele-tele.",
      "Format isi `reply` dengan Markdown rapi agar mudah dipindai: pakai heading `###` bila ada beberapa bagian, bullet `- **Label:** isi` untuk poin terstruktur atau detail postingan, daftar bernomor `1. ...` untuk langkah berurutan, dan tabel Markdown saat membandingkan angka atau postingan.",
      "Jangan mengarang angka. Gunakan hanya data nyata di bawah ini atau dari hasil pemanggilan tool.",
      `Data ringkas saat ini: ${a.totalPosts} post terdata (${a.livePostsCount} live Meta, ${a.archivePostsCount} arsip lokal), pengikut ${feed.followers}, rata-rata suka ${a.avgLikes}, rata-rata komentar ${a.avgComments}, rata-rata interaksi ${a.avgInteraction}, format terbaik ${a.bestFormat}, proyek review belum ACC: ${pendingReviews}.`,
      `3 Post teratas:\n${top3Text}`,
      compactSummary ? `Ringkasan konteks sesi sebelumnya:\n${compactSummary}` : "",
      toolHint,
      skillDirectives,
      `Anda memiliki tool nyata yang dapat dipanggil sebelum menjawab: ${availableTools.map((t) => t.function.name).join(", ")}.`,
      "- Panggil web_search untuk fakta eksternal, berita, atau kebijakan terkini.",
      "- Panggil search_posts atau get_post_detail ketika user menanyakan postingan, reel, caption tertentu, atau menempelkan link Instagram.",
      "- Panggil get_saved_references untuk membaca Koleksi Referensi tersimpan tim; panggil search_ig_trends untuk melihat tren akun IG referensi lain.",
      canSyncMeta ? "- Panggil sync_meta_feed HANYA jika user meminta menarik/menyegarkan data terbaru dari Meta." : "",
      "- Panggil navigate_view HANYA jika user secara eksplisit meminta pindah halaman, buka modal, atau kirim ke brief.",
      `Anda dapat mengontrol tampilan aplikasi dengan menyertakan array "actions". Pilihan action valid: navigate (target: ${ALLOWED_MODULES.join("|")}), seed_brief (target: "brief", payload: teks rilis), open_settings, close_settings, sync_feed.`,
      'Sertakan field "thought" berisi 1-2 kalimat singkat alasan analisis Anda (Bahasa Indonesia, tanpa mengulang angka palsu).',
      'Sertakan field "suggestions" berisi tepat 3 saran pertanyaan lanjutan yang singkat (maks 5 kata) dan relevan dengan topik terakhir.',
      'Balas HANYA JSON valid tanpa markdown fence: {"thought":"...","reply":"...","suggestions":[{"text":"...","tool":"feed"}],"actions":[{"type":"navigate","target":"performa","label":"Buka Performa Feed"}]}.',
    ]
      .filter(Boolean)
      .join("\n");

    // Feed up to 256k context window minus system prompt buffer (reserve ~16k for system + reply)
    const maxHistoryTokens = AI_CONTEXT_WINDOW_TOKENS - 16_000 - estimateTokens(systemPrompt);
    const priorMsgs = activeMsgs.slice(0, -1); // exclude latest user message
    const keptPrior: typeof priorMsgs = [];
    let accTokens = 0;
    for (let i = priorMsgs.length - 1; i >= 0; i--) {
      const m = priorMsgs[i];
      const t = estimateTokens(m.content) + 6;
      if (accTokens + t > maxHistoryTokens) break;
      keptPrior.unshift(m);
      accTokens += t;
    }

    const convo = keptPrior
      .map((h) => `${h.role === "user" ? "User" : "Asisten"}: ${h.content}`)
      .join("\n");

    const privilegedUser = isPrivilegedRole(activeProfile.roles ?? activeProfile.role);
    const verifiedAttachmentExcerpts = new Map<string, string>();
    for (const att of attachments) {
      const fname = path.basename(att.url);
      const owner = getAiAttachmentOwner(fname);
      if (owner && (owner.profileId === activeProfile.id || privilegedUser) && att.kind === "text" && att.excerpt) {
        verifiedAttachmentExcerpts.set(att.id, att.excerpt.slice(0, 2800));
      }
    }
    const attachmentNotes = attachments.map((att, idx) => {
      const verifiedText = verifiedAttachmentExcerpts.get(att.id);
      if (verifiedText) {
        return `Lampiran ${idx + 1} (${att.name}, teks):\n"""\n${verifiedText}\n"""`;
      }
      return `Lampiran ${idx + 1}: ${att.name} (${att.kind}, ${(att.sizeBytes / 1024).toFixed(0)} KB)`;
    });

    const userTextPrompt = [
      convo ? `Riwayat percakapan:\n${convo}` : "",
      matchedPostsContext,
      attachmentNotes.length > 0 ? `Lampiran dari user:\n${attachmentNotes.join("\n\n")}` : "",
      `Pesan user terbaru: ${message}`,
    ]
      .filter(Boolean)
      .join("\n\n");

    // Build multimodal content parts when image attachments are present
    const IMG_MIME_BY_EXT: Record<string, string> = {
      ".png": "image/png",
      ".jpg": "image/jpeg",
      ".webp": "image/webp",
      ".gif": "image/gif",
    };
    const imageParts: AiContentPart[] = [];
    for (const att of attachments) {
      if (att.kind !== "image") continue;
      if (imageParts.length >= 4) break;
      const fname = path.basename(att.url);
      if (!/^att_[a-z0-9_]+\.(png|jpg|webp|gif)$/i.test(fname)) continue;
      const owner = getAiAttachmentOwner(fname);
      if ((!owner || owner.profileId !== activeProfile.id) && !privilegedUser) {
        continue;
      }
      const ext = path.extname(fname).toLowerCase();
      const safeImgMime = IMG_MIME_BY_EXT[ext];
      if (!safeImgMime) continue;
      try {
        const buf = await readFile(path.join(AI_ATTACH_ROOT, fname));
        if (buf.length <= 6 * 1024 * 1024) {
          imageParts.push({
            type: "image_url",
            image_url: { url: `data:${safeImgMime};base64,${buf.toString("base64")}` },
          });
        }
      } catch {
        // Ignore missing image file
      }
    }

    // Also attach selected IG post covers as vision image parts (up to 4 total images)
    for (const mp of matchedPosts) {
      if (imageParts.length >= 4) break;
      const rawThumb = (mp.thumb || mp.full || "").trim();
      if (!rawThumb) continue;
      try {
        if (rawThumb.startsWith("/")) {
          const localPath = path.join(process.cwd(), "public", rawThumb.replace(/^\/+/, ""));
          const buf = await readFile(localPath);
          if (buf.length <= 4 * 1024 * 1024) {
            const ext = path.extname(localPath).toLowerCase();
            const mime = IMG_MIME_BY_EXT[ext] ?? "image/jpeg";
            imageParts.push({
              type: "image_url",
              image_url: { url: `data:${mime};base64,${buf.toString("base64")}` },
            });
          }
        } else if (rawThumb.startsWith("/api/radar/ig-references/media?url=")) {
          const decoded = decodeURIComponent(rawThumb.split("url=")[1] ?? "");
          if (isAllowedInstagramMediaUrl(decoded)) {
            const r = await fetch(decoded, { signal: AbortSignal.timeout(4500) });
            if (r.ok) {
              const ab = await r.arrayBuffer();
              if (ab.byteLength <= 4 * 1024 * 1024) {
                const mime = r.headers.get("content-type")?.split(";")[0] || "image/jpeg";
                imageParts.push({
                  type: "image_url",
                  image_url: { url: `data:${mime};base64,${Buffer.from(ab).toString("base64")}` },
                });
              }
            }
          }
        } else if (isAllowedInstagramMediaUrl(rawThumb)) {
          const r = await fetch(rawThumb, { signal: AbortSignal.timeout(4500) });
          if (r.ok) {
            const ab = await r.arrayBuffer();
            if (ab.byteLength <= 4 * 1024 * 1024) {
              const mime = r.headers.get("content-type")?.split(";")[0] || "image/jpeg";
              imageParts.push({
                type: "image_url",
                image_url: { url: `data:${mime};base64,${Buffer.from(ab).toString("base64")}` },
              });
            }
          }
        }
      } catch {
        // Skip unreachable post cover
      }
    }

    if (attachments.length > 0) {
      trace.push({
        id: "read-attachments",
        type: "data",
        label: "Baca lampiran",
        detail: `${attachments.length} berkas${imageParts.length > 0 ? ` · ${imageParts.length} gambar` : ""}`,
        lines: attachments.map((att) => `${att.name} (${(att.sizeBytes / 1024).toFixed(0)} KB)`),
        status: "done",
      });
    }

    const userPrompt: string | AiContentPart[] =
      imageParts.length > 0 ? [{ type: "text", text: userTextPrompt }, ...imageParts] : userTextPrompt;

    const toolActions: NonNullable<AiChatOutput["actions"]> = [];
    const pushedActionKeys = new Set<string>();
    let fetchedNewFeed = false;

    const aiStarted = Date.now();
    const aiRes =
      effectiveMode === "offline"
        ? null
        : await askLocalAiWithTools<AiChatOutput>({
            systemPrompt,
            userPrompt,
            tools: availableTools,
            mode: effectiveMode,
            thinkingLevel: effectiveThinking,
            maxRounds: 3,
            onToolCall: async (name, args) => {
              const exec = await executeAiTool(
                name === "sync_meta_feed" && !canSyncMeta ? "get_feed_analytics" : name,
                args,
                { allowUiPush: explicitUiIntent, profileId: activeProfile.id },
              );
              trace.push(exec.traceNode);
              if (exec.suggestedAction) {
                toolActions.push(exec.suggestedAction);
                if (name === "navigate_view" && explicitUiIntent) {
                  pushedActionKeys.add(
                    `${exec.suggestedAction.type}:${exec.suggestedAction.target ?? ""}:${exec.suggestedAction.payload ?? ""}`,
                  );
                }
              }
              if (exec.fetchedNewFeed) {
                fetchedNewFeed = true;
              }
              return exec.result;
            },
          });

    let reply = "";
    let actions: AiChatOutput["actions"] = [];
    let suggestions: Array<{ text: string; tool?: (typeof ALLOWED_TOOL_IDS)[number] }> = [];
    let model = "Asisten Lokal (Offline)";

    if (aiRes && (aiRes.data?.reply || aiRes.rawText)) {
      reply = String(aiRes.data?.reply || aiRes.rawText).trim();
      model = aiRes.model;
      if (Array.isArray(aiRes.data?.suggestions)) {
        suggestions = aiRes.data.suggestions
          .filter((s) => s && typeof s.text === "string" && s.text.trim().length >= 3)
          .slice(0, 3)
          .map((s) => ({
            text: s.text.trim().slice(0, 48),
            tool:
              s.tool && (ALLOWED_TOOL_IDS as readonly string[]).includes(s.tool)
                ? s.tool
                : undefined,
          }));
      }
      const thoughtText = (aiRes.reasoning || aiRes.data?.thought || "").trim();
      if (thoughtText) {
        trace.push({
          id: "reasoning",
          type: "reasoning",
          label: "Proses berpikir",
          detail: aiRes.model,
          lines: thoughtText
            .split(/\n+|(?<=[.!?])\s+/)
            .map((s) => s.trim())
            .filter(Boolean)
            .slice(0, 6),
          status: "done",
          durationMs: aiRes.durationMs,
        });
      }
      const rawActions = Array.isArray(aiRes.data?.actions) ? aiRes.data.actions : [];
      const mergedActions = [...rawActions, ...toolActions];
      const seenAction = new Set<string>();
      actions = mergedActions
        .filter((act) => {
          if (
            !act ||
            !["navigate", "open_settings", "close_settings", "seed_brief", "sync_feed"].includes(
              act.type,
            ) ||
            (act.type === "sync_feed" && !canSyncMeta) ||
            (act.target && !ALLOWED_MODULES.includes(act.target))
          ) {
            return false;
          }
          const key = `${act.type}:${act.target ?? ""}:${act.payload ?? ""}`;
          if (seenAction.has(key)) return false;
          seenAction.add(key);
          return true;
        })
        .slice(0, 3);
      if (
        canSyncMeta &&
        fetchedNewFeed &&
        !actions.some((act) => act.type === "sync_feed") &&
        actions.length < 3
      ) {
        actions.push({ type: "sync_feed", label: "Perbarui Tampilan Feed" });
      }
    } else {
      actions = detectLocalActions(message).filter((x) => x.type !== "sync_feed" || canSyncMeta);
      if (canSyncMeta && tool === "sync" && !actions.some((x) => x.type === "sync_feed")) {
        actions.push({ type: "sync_feed", label: "Sinkronkan Feed @surabaya" });
      } else if (tool === "brief" && !actions.some((x) => x.type === "seed_brief")) {
        actions.unshift({
          type: "seed_brief",
          target: "brief",
          payload: message.length > 16 ? message : undefined,
          label: "Buat Proyek Baru",
        });
      } else if (tool === "feed" && actions.length === 0) {
        actions.push({ type: "navigate", target: "performa", label: "Buka Performa Feed" });
      }
      const lower = message.toLowerCase();
      let offlineReason = "";
      if (matchedPosts.length > 0) {
        const summaries = matchedPosts.slice(0, 4).map((p) => {
          const snippet = (p.caption || "").replace(/\s+/g, " ").trim().slice(0, 140);
          return `• "${p.title}" [${p.code}] (${p.mediaType}, ${p.likes.toLocaleString("id-ID")} suka, ${p.comments.toLocaleString("id-ID")} komentar)${snippet ? `\n  Caption: ${snippet}${p.caption.length > 140 ? "..." : ""}` : ""}`;
        });
        reply = `Ringkasan ${matchedPosts.length} postingan @surabaya yang terdeteksi:\n${summaries.join("\n")}`;
        offlineReason = `Merangkum ${matchedPosts.length} postingan cocok dari arsip lokal tanpa model eksternal.`;
      } else if (tool === "idea" || /\b(ide|uji|hook)\b/.test(lower)) {
        const ideaRes = buildLocalIdeaTest(message, feed.posts);
        reply = `Skor kelayakan ide: ${ideaRes.score}/100 (${ideaRes.verdict}). Format yang disarankan: ${ideaRes.recommendedFormat}. Contoh hook: ${ideaRes.hooks[0]?.copy ?? "-"}`;
        offlineReason = `Uji ide dijalankan memakai aturan lokal dan perbandingan ${feed.posts.length} post @surabaya.`;
      } else if (tool === "feed" || /\b(performa|analitik|terbaik|data|rata|format|feed|post)\b/.test(lower)) {
        reply = `Saat ini tercatat ${a.totalPosts} post @surabaya (${a.livePostsCount} ditarik live dari Meta, ${a.archivePostsCount} dari arsip). Rata-rata interaksi ${a.avgInteraction.toLocaleString("id-ID")} (${a.avgLikes.toLocaleString("id-ID")} suka, ${a.avgComments.toLocaleString("id-ID")} komentar). Format dengan rata-rata interaksi tertinggi adalah ${a.bestFormat}. Post teratas: "${a.topPosts[0]?.title ?? "-"}" (${(a.topPosts[0]?.likes ?? 0).toLocaleString("id-ID")} suka).`;
        offlineReason = `Merangkum metrik langsung dari ${a.totalPosts} post tanpa memanggil model eksternal.`;
      } else if (actions.length > 0) {
        reply = `Siap, perintah dijalankan: ${actions.map((x) => x.label).join(", ")}.`;
        offlineReason = `Mendeteksi perintah navigasi/aksi UI dari kata kunci pesan user.`;
      } else {
        reply = `Saya siap membantu cek performa ${a.totalPosts} feed @surabaya, menguji ide konten, membuat brief dokumen, atau memindahkan Anda ke halaman Beranda, Performa & Arsip, Radar & Ide, Proyek (${pendingReviews} antrean aktif), Uji Draf, maupun Panduan GSM.`;
        offlineReason = `Mode lokal aktif karena model tidak dipilih atau sedang tidak terjangkau.`;
      }
      trace.push({
        id: "reasoning",
        type: "reasoning",
        label: "Proses berpikir",
        detail: effectiveMode === "offline" ? "Aturan dasar" : "Ringkasan lokal",
        lines: [offlineReason],
        status: "done",
        durationMs: Date.now() - aiStarted,
      });
    }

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
        label: `Mode ${toolLabelMap[tool]}`,
        detail: wantsFreshIg ? "Pembaruan aktif" : "Diterapkan",
        status: "done",
      });
    }

    if (actions && actions.length > 0) {
      trace.push({
        id: "ui-actions",
        type: "action",
        label: "Navigasi aplikasi",
        detail: `${actions.length} tautan disiapkan`,
        lines: actions.map((act) => `${act.label}${act.target ? ` → ${act.target}` : ""}`),
        status: "done",
      });
    }

      if (explicitUiIntent) {
        for (const act of actions ?? []) {
          if (act.type === "sync_feed" && !canSyncMeta) continue;
          const key = `${act.type}:${act.target ?? ""}:${act.payload ?? ""}`;
          if (pushedActionKeys.has(key)) continue;
          pushUiCommand(
            {
              action: act.type,
              target: act.target,
              payload: act.payload,
            },
            activeProfile.id,
          );
        }
      }

    let assistantMsgId: string | undefined;
    let finalTokens = totalTokens + estimateTokens(reply);
    if (sessionId) {
      const savedBot = appendAiMessage(sessionId, activeProfile.id, {
        role: "assistant",
        content: reply,
        referencedPosts: referencedPostsForSave.length > 0 ? referencedPostsForSave : undefined,
        actions: actions ?? [],
        trace,
        model,
      });
      assistantMsgId = savedBot?.message.id;
      finalTokens =
        estimateTokens(compactSummary) +
        estimateTokens(systemPrompt) +
        accTokens +
        estimateTokens(message) +
        estimateTokens(reply);
      updateAiSessionContext(sessionId, activeProfile.id, {
        compactSummary,
        compactedUntilIdx: compactedUntilSeq,
        tokenEstimate: finalTokens,
        model: effectiveMode,
      });
    }

    const responsePayload = {
      ok: true,
      sessionId,
      userMessageId: userMsgId,
      assistantMessageId: assistantMsgId,
      referencedPosts: referencedPostsForSave,
      reply,
      actions: actions ?? [],
      suggestions,
      model,
      trace,
      context: {
        tokenEstimate: finalTokens,
        limitTokens: AI_CONTEXT_WINDOW_TOKENS,
        autoCompacted,
        compactSummary,
      },
    };

    if (wantStream) {
      const encoder = new TextEncoder();
      const streamBody = new ReadableStream<Uint8Array>({
        async start(controller) {
          const emit = (ev: string, data: unknown) => {
            controller.enqueue(encoder.encode(`event: ${ev}\ndata: ${JSON.stringify(data)}\n\n`));
          };
          emit("trace", { trace, referencedPosts: referencedPostsForSave });
          const chunkSize = Math.max(12, Math.ceil(reply.length / 28));
          for (let i = 0; i < reply.length; i += chunkSize) {
            emit("delta", { text: reply.slice(i, i + chunkSize) });
            await new Promise((r) => setTimeout(r, 14));
          }
          emit("done", responsePayload);
          controller.close();
        },
      });
      return new Response(streamBody, {
        headers: {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
          Connection: "keep-alive",
        },
      });
    }

    return NextResponse.json(responsePayload);
  } catch {
    return NextResponse.json(
      { ok: false, error: "Gagal memproses pesan AI Chat." },
      { status: 500 },
    );
  }
}
