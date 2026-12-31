import type { ArchivePost, ChatMessage, ChatSessionSummary } from "@/types/studio";

export function buildReferencedPostHints(posts: ArchivePost[]) {
  return posts.map((p) => ({
    code: p.code,
    source: (p.code.startsWith("ref-") ? "koleksi" : p.title.includes("·") ? "tren_ig" : "surabaya") as
      | "surabaya"
      | "koleksi"
      | "tren_ig",
    title: p.title,
    thumb: p.thumb || p.full || "",
    mediaType: (p.mediaType === "reel" || p.mediaType === "carousel" ? p.mediaType : "photo") as
      | "reel"
      | "carousel"
      | "photo",
    permalink: p.permalink || "",
    likes: p.likes || 0,
    comments: p.comments || 0,
  }));
}

export function exportChatSessionMarkdown(
  messages: ChatMessage[],
  activeSession?: ChatSessionSummary,
): void {
  if (messages.length === 0) return;
  const title = activeSession?.title || "Percakapan Surabaya Studio";
  const lines = [
    `# ${title}`,
    `Diekspor: ${new Date().toLocaleString("id-ID")}`,
    "",
    ...messages.map((m) => {
      const who = m.role === "user" ? "## User" : `## Asisten${m.model ? ` (${m.model})` : ""}`;
      const refs = m.referencedPosts?.length
        ? `\n> Referensi: ${m.referencedPosts.map((r) => `${r.accountLabel || "@surabaya"} - ${r.title}`).join(" | ")}\n`
        : "";
      return `${who}\n${refs}\n${m.content}\n`;
    }),
  ].join("\n");
  const blob = new Blob([lines], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 48) || "ai-chat"}.md`;
  a.click();
  URL.revokeObjectURL(url);
}

export function referencedPostsToArchive(
  posts?: ChatMessage["referencedPosts"],
): ArchivePost[] | undefined {
  return posts?.map((rp) => ({
    code: rp.code,
    date: "",
    mediaType: rp.mediaType,
    title: rp.title,
    caption: "",
    likes: rp.likes,
    comments: rp.comments,
    plays: null,
    thumb: rp.thumb,
    full: rp.thumb,
    permalink: rp.permalink,
    source: "archive",
  }));
}

export function buildLiveTraceNodes(params: {
  activeTool?: { id: string; label: string };
  feedCount: number;
  livePhase: 0 | 1 | 2 | 3;
  selectedPostsCount: number;
  modelLabel: string;
  selectedModel: string;
  thinkingLabel?: string;
}) {
  const { activeTool, feedCount, livePhase, selectedPostsCount, modelLabel, selectedModel, thinkingLabel } =
    params;
  return [
    {
      id: "live-data",
      type: "data" as const,
      label: activeTool?.id === "sync" ? "Memperbarui data @surabaya" : "Membaca data @surabaya",
      detail: `${feedCount} unggahan`,
      status: (livePhase >= 1 ? "done" : "running") as "done" | "running",
    },
    ...(livePhase >= 1
      ? [
          {
            id: "live-tool",
            type: "tool" as const,
            label: activeTool ? `Memeriksa mode ${activeTool.label}` : "Memeriksa alat & konteks",
            detail: selectedPostsCount > 0 ? `${selectedPostsCount} postingan` : "Otomatis",
            status: (livePhase >= 2 ? "done" : "running") as "done" | "running",
          },
        ]
      : []),
    ...(livePhase >= 2
      ? [
          {
            id: "live-think",
            type: "reasoning" as const,
            label: livePhase >= 3 ? "Merapikan jawaban akhir" : "Menganalisis & berpikir",
            detail:
              modelLabel + (thinkingLabel ? ` · ${thinkingLabel}` : ""),
            lines: [
              livePhase >= 3
                ? "Menyusun poin terstruktur dan tautan aksi sesuai data terbaru…"
                : "Menghubungkan data feed, panduan visual, dan pertanyaan kamu…",
            ],
            status: "running" as const,
          },
        ]
      : []),
  ];
}

export function consumeSseChatStream(
  body: ReadableStream<Uint8Array>,
  handlers: {
    onTrace: (trace: NonNullable<ChatMessage["trace"]>, referencedPosts?: ChatMessage["referencedPosts"]) => void;
    onDelta: (text: string) => void;
    onToolProgress?: (ev: {
      phase: "start" | "done" | "model_switch";
      toolName?: string;
      callId?: string;
      ok?: boolean;
      durationMs?: number;
      model?: string;
    }) => void;
    onQuestionPrompt?: (ev: {
      questions: NonNullable<ChatMessage["questions"]>;
      intro?: string;
    }) => void;
    onError?: (err: Record<string, unknown>) => void;
  },
): Promise<{ finalData: Record<string, unknown> | null; errorData: Record<string, unknown> | null }> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finalData: Record<string, unknown> | null = null;
  let errorData: Record<string, unknown> | null = null;

  const processFrame = (frame: string) => {
    const lines = frame.split(/\r?\n/);
    let eventName = "message";
    const dataParts: string[] = [];
    for (const line of lines) {
      if (line.startsWith("event:")) eventName = line.slice(6).trim();
      else if (line.startsWith("data:")) dataParts.push(line.slice(5).trim());
    }
    const dataStr = dataParts.join("\n");
    if (!dataStr) return;
    try {
      const payload = JSON.parse(dataStr) as Record<string, unknown>;
      if (eventName === "trace" && Array.isArray(payload.trace)) {
        handlers.onTrace(
          payload.trace as NonNullable<ChatMessage["trace"]>,
          Array.isArray(payload.referencedPosts)
            ? (payload.referencedPosts as ChatMessage["referencedPosts"])
            : undefined,
        );
      } else if (eventName === "delta") {
        const t = typeof payload.text === "string" ? payload.text : "";
        if (t) handlers.onDelta(t);
      } else if (eventName === "tool_progress") {
        handlers.onToolProgress?.({
          phase:
            payload.phase === "start" || payload.phase === "done" || payload.phase === "model_switch"
              ? payload.phase
              : "start",
          toolName: typeof payload.toolName === "string" ? payload.toolName : undefined,
          callId: typeof payload.callId === "string" ? payload.callId : undefined,
          ok: typeof payload.ok === "boolean" ? payload.ok : undefined,
          durationMs: typeof payload.durationMs === "number" ? payload.durationMs : undefined,
          model: typeof payload.model === "string" ? payload.model : undefined,
        });
      } else if (eventName === "question_prompt" && Array.isArray(payload.questions)) {
        handlers.onQuestionPrompt?.({
          questions: payload.questions as NonNullable<ChatMessage["questions"]>,
          intro: typeof payload.intro === "string" ? payload.intro : undefined,
        });
      } else if (eventName === "error") {
        errorData = payload;
        handlers.onError?.(payload);
      } else if (eventName === "done") {
        finalData = payload;
      }
    } catch {
      // ignore malformed chunk
    }
  };

  return (async () => {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const frames = buffer.split(/\r?\n\r?\n/);
      buffer = frames.pop() ?? "";
      for (const frame of frames) processFrame(frame);
    }
    buffer += decoder.decode();
    if (buffer.trim()) processFrame(buffer);
    return { finalData, errorData };
  })();
}
