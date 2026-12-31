"use client";

import { memo, useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import {
  ArrowDown,
  ArrowRight,
  Check,
  Copy,
  ExternalLink,
  FileText,
  Film,
  Heart,
  Image as ImageIcon,
  Layers,
  MessageCircle,
  Minimize2,
  Pencil,
  RotateCcw,
} from "lucide-react";
import { AiThinkingTrace, extractTraceMediaLinks } from "@/components/ui/AiThinkingTrace";
import { AiMessageMarkdown } from "@/components/ui/AiMessageMarkdown";
import { QuestionResultCard } from "./QuestionResultCard";
import { fileExtLabel, formatBytes, getFollowUpSuggestions, type ToolId } from "./chat-config";
import {
  collectUsedSources,
  InlineSourceCarousel,
  ResponseSourcesPanel,
  SourcesReopenPill,
} from "./ResponseInspectorCards";
import type {
  ChatMessage,
  ChatReferencedPost,
  ChatTraceNode,
  StudioModule,
  StudioUiCommand,
} from "@/types/studio";

export interface StreamTextStore {
  get: () => string;
  subscribe: (listener: () => void) => () => void;
}

const StreamingAssistantBody = memo(function StreamingAssistantBody({
  store,
  liveStatusLabel,
}: {
  store: StreamTextStore;
  liveStatusLabel: string;
}) {
  const text = useSyncExternalStore(store.subscribe, store.get, store.get);

  if (text.trim().length === 0) {
    return (
      <div className="flex min-h-[28px] items-center gap-2 py-0.5 text-xs text-[#5C5752]">
        <span className="flex items-center gap-1" aria-hidden="true">
          <span className="ai-dot-pulse inline-block h-1.5 w-1.5 rounded-full bg-[#BE2930]" />
          <span
            className="ai-dot-pulse inline-block h-1.5 w-1.5 rounded-full bg-[#BE2930]"
            style={{ animationDelay: "180ms" }}
          />
          <span
            className="ai-dot-pulse inline-block h-1.5 w-1.5 rounded-full bg-[#BE2930]"
            style={{ animationDelay: "360ms" }}
          />
        </span>
        <span className="ai-working-shimmer font-medium">{liveStatusLabel}</span>
      </div>
    );
  }

  return (
    <div className="py-0.5 text-[14px] leading-[1.72] text-[#1E1C1A] [overflow-wrap:anywhere]">
      <AiMessageMarkdown content={text} streaming />
    </div>
  );
});

const ReferencedPostsStrip = memo(function ReferencedPostsStrip({
  posts,
  variant,
}: {
  posts: ChatReferencedPost[];
  variant: "user" | "assistant";
}) {
  const [broken, setBroken] = useState<Record<string, boolean>>({});
  if (!posts || posts.length === 0) return null;

  return (
    <div
      className={
        variant === "user"
          ? "mb-2.5 flex flex-wrap gap-2"
          : "mt-3 border-t border-[#EAE6E0] pt-2.5"
      }
    >
      {variant === "assistant" ? (
        <p className="mb-2 text-[10.5px] font-semibold uppercase tracking-wide text-[#5C5752]">
          Sumber Referensi IG
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {posts.map((post) => {
          const isUser = variant === "user";
          const Icon =
            post.mediaType === "reel"
              ? Film
              : post.mediaType === "carousel"
                ? Layers
                : ImageIcon;
          const aspect = post.mediaType === "reel" ? "9 / 14" : "4 / 5";
          const hasImg = Boolean(post.thumb) && !broken[post.code];
          const sourceLabel =
            post.accountLabel ||
            (post.source === "koleksi"
              ? "Koleksi"
              : post.source === "tren_ig"
                ? "Tren IG"
                : "@surabaya");

          const safeHref =
            post.permalink && /^https?:\/\//i.test(post.permalink.trim())
              ? post.permalink.trim()
              : "";
          const cardContent = (
            <div
              className={`group flex w-[178px] shrink-0 items-center gap-2.5 overflow-hidden rounded-xl border p-1.5 text-left transition-colors ${
                isUser
                  ? "border-white/25 bg-white/12 text-white hover:bg-white/20"
                  : "border-[#EAE6E0] bg-[#FCFBF9] text-[#141414] hover:border-[#BE2930]/40"
              }`}
            >
              <div
                className={`relative w-11 shrink-0 overflow-hidden rounded-lg ${
                  isUser ? "bg-[#8E1E24]" : "bg-[#EAE6E0]"
                }`}
                style={{ aspectRatio: aspect }}
              >
                {hasImg ? (
                  <img
                    src={post.thumb}
                    alt={post.title}
                    loading="lazy"
                    onError={() => setBroken((prev) => ({ ...prev, [post.code]: true }))}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center">
                    <Icon className="h-4 w-4 opacity-70" />
                  </div>
                )}
                <span className="absolute bottom-1 left-1 inline-flex h-4 w-4 items-center justify-center rounded bg-[#141414]/80 text-white">
                  <Icon className="h-2.5 w-2.5" />
                </span>
              </div>

              <div className="min-w-0 flex-1">
                <p
                  className={`truncate text-[9.5px] font-semibold ${
                    isUser ? "text-white/80" : "text-[#8E1E24]"
                  }`}
                >
                  {sourceLabel}
                </p>
                <p className="line-clamp-2 text-[11px] font-semibold leading-snug">
                  {post.title || `Post ${post.code}`}
                </p>
                <div
                  className={`mt-1 flex items-center gap-2 text-[9.5px] tabular-nums ${
                    isUser ? "text-white/75" : "text-[#5C5752]"
                  }`}
                >
                  <span className="inline-flex items-center gap-0.5">
                    <Heart className="h-2.5 w-2.5" />
                    {post.likes.toLocaleString("id-ID")}
                  </span>
                  <span className="inline-flex items-center gap-0.5">
                    <MessageCircle className="h-2.5 w-2.5" />
                    {post.comments.toLocaleString("id-ID")}
                  </span>
                  {safeHref ? <ExternalLink className="ml-auto h-2.5 w-2.5 opacity-70" /> : null}
                </div>
              </div>
            </div>
          );

          return safeHref ? (
            <a
              key={`${variant}-${post.code}`}
              href={safeHref}
              target="_blank"
              rel="noopener noreferrer"
              className="ai-btn-press block"
            >
              {cardContent}
            </a>
          ) : (
            <div key={`${variant}-${post.code}`}>{cardContent}</div>
          );
        })}
      </div>
    </div>
  );
});

interface MessageRowProps {
  message: ChatMessage;
  isStreamingThis: boolean;
  alignLeft: boolean;
  streamStore?: StreamTextStore;
  isLastAssistant: boolean;
  isLongOffscreen: boolean;
  prevUser?: ChatMessage;
  followUpPool: Array<{ text: string; tool?: ToolId }>;
  livePhase: 0 | 1 | 2 | 3;
  liveNodes: ChatTraceNode[];
  loading: boolean;
  isSourcesDismissed: boolean;
  onDismissSources: (id: string) => void;
  onReopenSources: (id: string) => void;
  onOpenImage: (img: { url: string; name: string }) => void;
  onExecuteAction: (action: {
    type: StudioUiCommand["action"];
    target?: StudioModule;
    payload?: string;
  }) => void;
  onSendMessage: (text: string, tool?: ToolId | null) => void;
  onRegenerateLast: () => void;
  onEditAndResend: (messageId: string, newContent: string) => void;
  copiedId: string | null;
  onCopy: (id: string, text: string) => void;
  editingMsgId: string | null;
  editDraft: string;
  onStartEdit: (id: string, text: string) => void;
  onChangeEditDraft: (val: string) => void;
  onCancelEdit: () => void;
  onSubmitEdit: (id: string, val: string) => void;
}

const ChatMessageRow = memo(function ChatMessageRow({
  message: m,
  isStreamingThis,
  alignLeft,
  streamStore,
  isLastAssistant,
  isLongOffscreen,
  prevUser,
  followUpPool,
  livePhase,
  liveNodes,
  loading,
  isSourcesDismissed,
  onDismissSources,
  onReopenSources,
  onOpenImage,
  onExecuteAction,
  onSendMessage,
  onRegenerateLast,
  copiedId,
  onCopy,
  editingMsgId,
  editDraft,
  onStartEdit,
  onChangeEditDraft,
  onCancelEdit,
  onSubmitEdit,
}: MessageRowProps) {
  const followUps = useMemo(() => {
    if (!isLastAssistant || m.model === "error") return [];
    if (followUpPool.length > 0) return followUpPool;
    return getFollowUpSuggestions(prevUser?.content ?? "", m.content, prevUser?.tool);
  }, [isLastAssistant, m.model, m.content, followUpPool, prevUser?.content, prevUser?.tool]);

  const timeStr = useMemo(() => {
    if (!m.createdAt) return "";
    return new Date(m.createdAt).toLocaleTimeString("id-ID", {
      hour: "2-digit",
      minute: "2-digit",
    });
  }, [m.createdAt]);

  const runningTraceNode = isStreamingThis
    ? [...(m.trace ?? [])].reverse().find((n) => n.status === "running")
    : undefined;

  const streamingStatusLabel = runningTraceNode
    ? runningTraceNode.label.endsWith("…")
      ? runningTraceNode.label
      : `${runningTraceNode.label}…`
    : livePhase === 0
      ? "Membaca konteks @surabaya…"
      : livePhase === 1
        ? "Memeriksa alat & tautan…"
        : livePhase === 2
          ? "Sedang berpikir…"
          : "Menyiapkan jawaban…";

  const usedSources = useMemo(() => {
    if (m.role !== "assistant" || isStreamingThis) return [];
    const nodes = m.trace && m.trace.length > 0 ? m.trace : [];
    return collectUsedSources(m.content, nodes, m.referencedPosts);
  }, [m.role, m.content, m.trace, m.referencedPosts, isStreamingThis]);

  const hasSources = usedSources.length > 0;
  const showRightCard = hasSources && !isSourcesDismissed;
  const isEditing = editingMsgId === m.id;
  const generatedMedia = useMemo(() => {
    if (m.role !== "assistant" || !m.trace || m.trace.length === 0) return [];
    const seen = new Set<string>();
    const out: Array<{ url: string; title: string; meta?: string }> = [];
    for (const node of m.trace) {
      if (node.type !== "tool") continue;
      for (const item of extractTraceMediaLinks(node.links)) {
        if (!item.url.startsWith("/api/media/") || seen.has(item.url)) continue;
        seen.add(item.url);
        out.push(item);
        if (out.length >= 40) return out;
      }
    }
    return out;
  }, [m.role, m.trace]);

  const rowClasses = `group/msg mx-auto flex w-full ${
    !isStreamingThis ? "ai-msg-settled" : ""
  } ${isLongOffscreen ? "ai-msg-offscreen" : ""} ${
    alignLeft
      ? m.role === "user"
        ? "ai-user-msg-in max-w-[740px] xl:max-w-[1096px]"
        : showRightCard
          ? "max-w-[740px] flex-col gap-3 xl:max-w-[1096px] xl:flex-row xl:items-start xl:gap-6"
          : "max-w-[740px] flex-col xl:max-w-[1096px]"
      : m.role === "user"
        ? "ai-user-msg-in max-w-[740px] justify-end"
        : "max-w-[740px] flex-col"
  }`;

  const bodyBlock = (
    <div
      className={
        m.role === "user"
          ? "max-w-[85%] sm:max-w-[72%]"
          : showRightCard || alignLeft
            ? "min-w-0 w-full flex-1 space-y-2 xl:max-w-[740px]"
            : "min-w-0 w-full space-y-2"
      }
    >
        {m.role === "assistant" && (isStreamingThis || (m.trace && m.trace.length > 0)) ? (
          <AiThinkingTrace
            nodes={m.trace && m.trace.length > 0 ? m.trace : liveNodes}
            isWorking={isStreamingThis}
            onOpenImage={onOpenImage}
          />
        ) : null}

        {m.role === "assistant" && generatedMedia.length > 0 ? (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {generatedMedia.map((img) => (
              <button
                key={img.url}
                type="button"
                onClick={() => onOpenImage({ url: img.url, name: img.title })}
                aria-label={`Buka gambar ${img.title}`}
                className="group relative aspect-[4/5] w-full cursor-pointer overflow-hidden rounded-xl border border-[#EAE6E0] bg-[#F7F5F2] text-left focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#BE2930]/60"
              >
                <img
                  src={img.url}
                  alt={img.title}
                  loading="lazy"
                  className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                />
                <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent px-2.5 pb-2 pt-6">
                  <span className="truncate block text-[11px] font-medium leading-tight text-white">
                    {img.title}
                  </span>
                </span>
              </button>
            ))}
          </div>
        ) : null}

        {isStreamingThis && streamStore ? (
          <StreamingAssistantBody store={streamStore} liveStatusLabel={streamingStatusLabel} />
        ) : (
          <div
            className={
              m.role === "user"
                ? "rounded-[16px_16px_4px_16px] bg-[#BE2930] px-4 py-2.5 text-[13.5px] leading-relaxed text-white [overflow-wrap:anywhere]"
                : m.model === "error"
                  ? "rounded-xl border border-[#BE2930]/35 bg-[#FCECEC]/75 px-4 py-3 text-[13.5px] leading-relaxed text-[#7A1B20] [overflow-wrap:anywhere]"
                  : "py-0.5 text-[14px] leading-[1.72] text-[#1E1C1A] [overflow-wrap:anywhere]"
            }
          >
            {m.role === "user" && m.referencedPosts && m.referencedPosts.length > 0 ? (
              <ReferencedPostsStrip posts={m.referencedPosts} variant="user" />
            ) : null}

            {m.attachments && m.attachments.length > 0 ? (
              <div className="mb-2.5 flex flex-wrap gap-2">
                {m.attachments.map((att) =>
                  att.kind === "image" ? (
                    <button
                      key={att.id}
                      type="button"
                      onClick={() => onOpenImage({ url: att.url, name: att.name })}
                      aria-label={`Buka gambar ${att.name}`}
                      className="ai-btn-press block h-24 w-24 cursor-pointer overflow-hidden rounded-xl border border-white/25 bg-[#8E1E24] sm:h-28 sm:w-28"
                    >
                      <img
                        src={att.url}
                        alt={att.name}
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                    </button>
                  ) : (
                    <a
                      key={att.id}
                      href={`${att.url}?download=1&name=${encodeURIComponent(att.name)}`}
                      className="ai-btn-press flex max-w-[220px] items-center gap-2 rounded-xl border border-white/25 bg-white/12 px-2.5 py-2 text-left text-white hover:bg-white/20"
                    >
                      <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/15">
                        <FileText className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[11.5px] font-semibold leading-tight">
                          {att.name}
                        </span>
                        <span className="mt-0.5 block text-[10px] text-white/75">
                          {fileExtLabel(att.name, att.mime)} · {formatBytes(att.sizeBytes)}
                        </span>
                      </span>
                    </a>
                  ),
                )}
              </div>
            ) : null}

            {m.role === "assistant" && hasSources ? (
              <div className="mb-3">
                <InlineSourceCarousel sources={usedSources} />
              </div>
            ) : null}

            {m.role === "assistant" ? (
              <AiMessageMarkdown content={m.content} streaming={false} />
            ) : isEditing ? (
              <form
                className="space-y-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  const clean = editDraft.trim();
                  if (!clean) return;
                  onSubmitEdit(m.id, clean);
                }}
              >
                <textarea
                  rows={2}
                  autoFocus
                  value={editDraft}
                  onChange={(e) => onChangeEditDraft(e.target.value)}
                  className="w-full rounded-lg border border-white/30 bg-white/15 px-2.5 py-1.5 text-[13px] text-white placeholder:text-white/60 focus:outline-none"
                />
                <div className="flex justify-end gap-1.5 text-[11px]">
                  <button
                    type="button"
                    onClick={onCancelEdit}
                    className="cursor-pointer rounded-lg bg-white/15 px-2.5 py-1 font-medium text-white hover:bg-white/25"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    className="cursor-pointer rounded-lg bg-white px-2.5 py-1 font-semibold text-[#8E1E24]"
                  >
                    Kirim Ulang
                  </button>
                </div>
              </form>
            ) : (
              <p className="whitespace-pre-line">{m.content}</p>
            )}

            {m.role === "assistant" &&
            m.referencedPosts &&
            m.referencedPosts.length > 0 &&
            !isStreamingThis ? (
              <ReferencedPostsStrip posts={m.referencedPosts} variant="assistant" />
            ) : null}

            {m.role === "assistant" && m.questionStatus && !isStreamingThis ? (
              <QuestionResultCard
                answers={m.questionAnswers}
                status={m.questionStatus}
              />
            ) : null}

            {m.actions && m.actions.length > 0 && !isStreamingThis ? (
              <div className="mt-3.5 flex flex-wrap gap-1.5 border-t border-[#EAE6E0] pt-3">
                {m.actions.map((act, idx) => (
                  <button
                    key={`${act.type}-${act.target ?? ""}-${idx}`}
                    type="button"
                    onClick={() =>
                      onExecuteAction({
                        type: act.type,
                        target: act.target,
                        payload: act.payload,
                      })
                    }
                    className="group ai-btn-press inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#EAE6E0] bg-[#F7F5F2] px-3 py-1 text-[11.5px] font-semibold text-[#141414] hover:border-[#BE2930]/45 hover:bg-[#FCECEC] hover:text-[#8E1E24]"
                  >
                    <span>{act.label}</span>
                    <ArrowRight className="h-3 w-3 transition-transform duration-200 group-hover:translate-x-0.5" />
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        )}

        {/* Metadata + quick actions row */}
        {!isStreamingThis ? (
          <div
            className={`mt-1 flex items-center gap-2 text-[10.5px] text-[#8E877E] ${
              m.role === "user" ? "justify-end" : "justify-start"
            }`}
          >
            {timeStr ? <span className="tabular-nums">{timeStr}</span> : null}
            {hasSources && isSourcesDismissed ? (
              <SourcesReopenPill sources={usedSources} onOpen={() => onReopenSources(m.id)} />
            ) : null}
            {m.role === "assistant" && m.model && m.model !== "error" ? (
              <span className="rounded border border-[#EAE6E0] bg-[#F7F5F2] px-1.5 py-0.5 text-[9.5px] font-medium text-[#5C5752]">
                {m.model}
              </span>
            ) : null}
            {m.role === "assistant" && m.model === "error" ? (
              <span className="rounded border border-[#BE2930]/35 bg-[#FCECEC] px-1.5 py-0.5 text-[9.5px] font-semibold text-[#8E1E24]">
                Gagal
              </span>
            ) : null}
            <button
              type="button"
              onClick={() => onCopy(m.id, m.content)}
              className="inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 text-[#5C5752] hover:bg-[#F2EFEA] hover:text-[#141414]"
              aria-label="Salin pesan"
            >
              {copiedId === m.id ? (
                <Check className="h-3 w-3 text-[#2E7D32]" />
              ) : (
                <Copy className="h-3 w-3" />
              )}
              <span>{copiedId === m.id ? "Tersalin" : "Salin"}</span>
            </button>
            {m.role === "user" && !loading ? (
              <button
                type="button"
                onClick={() => onStartEdit(m.id, m.content)}
                className="inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 text-[#5C5752] hover:bg-[#F2EFEA] hover:text-[#141414]"
              >
                <Pencil className="h-3 w-3" />
                <span>Edit</span>
              </button>
            ) : null}
            {isLastAssistant ? (
              <button
                type="button"
                onClick={onRegenerateLast}
                className={`inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 ${
                  m.model === "error"
                    ? "border border-[#BE2930]/35 bg-[#FCECEC] font-semibold text-[#8E1E24] hover:bg-[#F9DADA]"
                    : "text-[#5C5752] hover:bg-[#F2EFEA] hover:text-[#141414]"
                }`}
              >
                <RotateCcw className="h-3 w-3" />
                <span>{m.model === "error" ? "Coba Lagi" : "Ulangi"}</span>
              </button>
            ) : null}
          </div>
        ) : null}

        {followUps.length > 0 ? (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {followUps.map((f, fIdx) => (
              <button
                key={f.text}
                type="button"
                onClick={() => onSendMessage(f.text, f.tool ?? null)}
                style={{ animationDelay: `${60 + fIdx * 45}ms` }}
                className="ai-msg-in ai-btn-press inline-flex cursor-pointer items-center gap-1 rounded-full border border-[#EAE6E0] bg-white px-2.5 py-1 text-[11px] font-medium text-[#5C5752] hover:border-[#BE2930]/45 hover:bg-[#FCECEC] hover:text-[#8E1E24]"
              >
                <span>{f.text}</span>
              </button>
            ))}
          </div>
        ) : null}
    </div>
  );

  return (
    <div className={rowClasses}>
      {m.role === "user" ? (
        <div className={alignLeft ? "flex w-full justify-end xl:max-w-[740px]" : "flex w-full justify-end"}>
          {bodyBlock}
        </div>
      ) : (
        bodyBlock
      )}

      {showRightCard ? (
        <div className="w-full min-w-0 xl:sticky xl:top-2 xl:w-[332px] xl:shrink-0 xl:self-start">
          <ResponseSourcesPanel
            sources={usedSources}
            onClose={() => onDismissSources(m.id)}
          />
        </div>
      ) : null}
    </div>
  );
});

const EMPTY_NODES: ChatTraceNode[] = [];
const EMPTY_FOLLOWUPS: Array<{ text: string; tool?: ToolId }> = [];

export function ChatConversationStream({
  messages,
  compactSummary,
  loading,
  streamingMsgId,
  streamStore,
  followUpPool,
  livePhase,
  liveNodes,
  scrollRef,
  streamContentRef,
  endRef,
  showJumpBottom,
  onScroll,
  onJumpBottom,
  onOpenImage,
  onExecuteAction,
  onSendMessage,
  onRegenerateLast,
  onEditAndResend,
  onVisibleSourcesChange,
}: {
  messages: ChatMessage[];
  compactSummary: string;
  loading: boolean;
  streamingMsgId: string | null;
  streamStore: StreamTextStore;
  followUpPool: Array<{ text: string; tool?: ToolId }>;
  livePhase: 0 | 1 | 2 | 3;
  liveNodes: ChatTraceNode[];
  scrollRef: React.RefObject<HTMLDivElement | null>;
  streamContentRef: React.RefObject<HTMLDivElement | null>;
  endRef: React.RefObject<HTMLDivElement | null>;
  showJumpBottom: boolean;
  onScroll: () => void;
  onJumpBottom: () => void;
  onOpenImage: (img: { url: string; name: string }) => void;
  onExecuteAction: (action: {
    type: StudioUiCommand["action"];
    target?: StudioModule;
    payload?: string;
  }) => void;
  onSendMessage: (text: string, tool?: ToolId | null) => void;
  onRegenerateLast: () => void;
  onEditAndResend: (messageId: string, newContent: string) => void;
  onVisibleSourcesChange?: (visible: boolean) => void;
}) {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const [dismissedSourcesIds, setDismissedSourcesIds] = useState<Record<string, boolean>>({});

  // Memoize visibility check so it doesn't recompute collectUsedSources unnecessarily.
  const anyRightCardVisible = useMemo(() => {
    return messages.some((m) => {
      if (m.role !== "assistant" || streamingMsgId === m.id) return false;
      if (dismissedSourcesIds[m.id]) return false;
      const nodes = m.trace && m.trace.length > 0 ? m.trace : EMPTY_NODES;
      return collectUsedSources(m.content, nodes, m.referencedPosts).length > 0;
    });
  }, [messages, streamingMsgId, dismissedSourcesIds]);

  useEffect(() => {
    onVisibleSourcesChange?.(anyRightCardVisible);
  }, [anyRightCardVisible, onVisibleSourcesChange]);

  const handleCopy = useCallback(async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1500);
    } catch {
      // ignore
    }
  }, []);

  const handleDismissSources = useCallback((id: string) => {
    setDismissedSourcesIds((prev) => ({ ...prev, [id]: true }));
  }, []);

  const handleReopenSources = useCallback((id: string) => {
    setDismissedSourcesIds((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }, []);

  const handleStartEdit = useCallback((id: string, text: string) => {
    setEditingMsgId(id);
    setEditDraft(text);
  }, []);

  const handleCancelEdit = useCallback(() => {
    setEditingMsgId(null);
  }, []);

  const handleSubmitEdit = useCallback(
    (id: string, val: string) => {
      setEditingMsgId(null);
      onEditAndResend(id, val);
    },
    [onEditAndResend],
  );

  const totalMessages = messages.length;
  const offscreenCutoff = totalMessages > 20 ? totalMessages - 10 : -1;

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div
        ref={scrollRef}
        onScroll={onScroll}
        className="ai-dark-scroll relative flex-1 overflow-y-auto [scrollbar-gutter:stable] px-4 pb-16 pt-6 sm:px-10 sm:pb-12 [@media(max-height:520px)]:px-3 [@media(max-height:520px)]:pb-6 [@media(max-height:520px)]:pt-3 [overflow-anchor:none]"
      >
        <div
          ref={streamContentRef}
          className="mx-auto flex w-full max-w-[1096px] flex-col gap-6"
        >
          {compactSummary ? (
            <div
              className={`ai-msg-in ai-msg-settled mx-auto w-full ${
                anyRightCardVisible ? "max-w-[740px] xl:max-w-[1096px]" : "max-w-[740px]"
              }`}
            >
              <div className="w-full max-w-[740px] rounded-xl border border-[#EAE6E0] bg-white px-3.5 py-2.5 text-[11.5px] leading-relaxed text-[#5C5752]">
                <p className="mb-1 flex items-center gap-1.5 text-[10.5px] font-semibold text-[#8E1E24]">
                  <Minimize2 className="h-3 w-3" />
                  <span>Ringkasan percakapan sebelumnya</span>
                </p>
                <p className="whitespace-pre-line">{compactSummary}</p>
              </div>
            </div>
          ) : null}

          {messages.map((m, msgIdx) => {
            if (m.role === "user" && m.hiddenFromBubble) return null;
            const isStreamingThis = streamingMsgId === m.id;
            const isLastAssistant =
              !loading &&
              !streamingMsgId &&
              m.role === "assistant" &&
              msgIdx === totalMessages - 1;
            const prevUser =
              msgIdx > 0 && messages[msgIdx - 1].role === "user"
                ? messages[msgIdx - 1]
                : undefined;

            return (
              <ChatMessageRow
                key={m.id}
                message={m}
                isStreamingThis={isStreamingThis}
                alignLeft={anyRightCardVisible}
                streamStore={isStreamingThis ? streamStore : undefined}
                isLastAssistant={isLastAssistant}
                isLongOffscreen={msgIdx < offscreenCutoff}
                prevUser={isLastAssistant ? prevUser : undefined}
                followUpPool={isLastAssistant ? followUpPool : EMPTY_FOLLOWUPS}
                livePhase={isStreamingThis ? livePhase : 0}
                liveNodes={isStreamingThis ? liveNodes : EMPTY_NODES}
                loading={loading}
                isSourcesDismissed={Boolean(dismissedSourcesIds[m.id])}
                onDismissSources={handleDismissSources}
                onReopenSources={handleReopenSources}
                onOpenImage={onOpenImage}
                onExecuteAction={onExecuteAction}
                onSendMessage={onSendMessage}
                onRegenerateLast={onRegenerateLast}
                onEditAndResend={onEditAndResend}
                copiedId={copiedId === m.id ? m.id : null}
                onCopy={handleCopy}
                editingMsgId={editingMsgId === m.id ? m.id : null}
                editDraft={editingMsgId === m.id ? editDraft : ""}
                onStartEdit={handleStartEdit}
                onChangeEditDraft={setEditDraft}
                onCancelEdit={handleCancelEdit}
                onSubmitEdit={handleSubmitEdit}
              />
            );
          })}

          {loading && !streamingMsgId ? (
            <div
              className={`ai-bot-msg-in mx-auto flex w-full flex-col ${
                anyRightCardVisible ? "max-w-[740px] xl:max-w-[1096px]" : "max-w-[740px]"
              }`}
            >
              <div className="min-w-0 w-full max-w-[740px] space-y-2">
                <AiThinkingTrace nodes={liveNodes} isWorking />
                <div className="flex items-center gap-2 py-0.5 text-xs text-[#5C5752]">
                  <span className="flex items-center gap-1" aria-hidden="true">
                    <span className="ai-dot-pulse inline-block h-1.5 w-1.5 rounded-full bg-[#BE2930]" />
                    <span
                      className="ai-dot-pulse inline-block h-1.5 w-1.5 rounded-full bg-[#BE2930]"
                      style={{ animationDelay: "180ms" }}
                    />
                    <span
                      className="ai-dot-pulse inline-block h-1.5 w-1.5 rounded-full bg-[#BE2930]"
                      style={{ animationDelay: "360ms" }}
                    />
                  </span>
                  <span className="ai-working-shimmer font-medium">
                    {livePhase === 0
                      ? "Membaca data @surabaya…"
                      : livePhase === 1
                        ? "Memeriksa alat & konteks…"
                        : livePhase === 2
                          ? "Sedang berpikir…"
                          : "Merapikan jawaban akhir…"}
                  </span>
                </div>
              </div>
            </div>
          ) : null}

          <div ref={endRef} />
        </div>
      </div>

      {showJumpBottom ? (
        <button
          type="button"
          onClick={onJumpBottom}
          aria-label="Lompat ke pesan terbaru"
          className="ai-btn-press absolute bottom-3 left-1/2 z-20 flex -translate-x-1/2 cursor-pointer items-center gap-1.5 rounded-full border border-[#EAE6E0] bg-white px-3 py-1.5 text-[11px] font-semibold text-[#141414] shadow-md hover:border-[#BE2930]/40 hover:text-[#BE2930]"
        >
          <ArrowDown className="h-3.5 w-3.5" />
          <span>Ke bawah</span>
        </button>
      ) : null}
    </div>
  );
}
