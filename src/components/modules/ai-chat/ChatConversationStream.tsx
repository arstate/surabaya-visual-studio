"use client";

import { ArrowRight, FileText, Minimize2 } from "lucide-react";
import { AiThinkingTrace } from "@/components/ui/AiThinkingTrace";
import { AiMessageMarkdown } from "@/components/ui/AiMessageMarkdown";
import { fileExtLabel, formatBytes, getFollowUpSuggestions, type ToolId } from "./chat-config";
import type { ChatMessage, ChatTraceNode, StudioModule, StudioUiCommand } from "@/types/studio";

export function ChatConversationStream({
  messages,
  compactSummary,
  loading,
  typingMsgId,
  typingProgress,
  followUpPool,
  livePhase,
  liveNodes,
  endRef,
  onOpenImage,
  onExecuteAction,
  onSendMessage,
}: {
  messages: ChatMessage[];
  compactSummary: string;
  loading: boolean;
  typingMsgId: string | null;
  typingProgress: number;
  followUpPool: Array<{ text: string; tool?: ToolId }>;
  livePhase: 0 | 1 | 2 | 3;
  liveNodes: ChatTraceNode[];
  endRef: React.RefObject<HTMLDivElement | null>;
  onOpenImage: (img: { url: string; name: string }) => void;
  onExecuteAction: (action: {
    type: StudioUiCommand["action"];
    target?: StudioModule;
    payload?: string;
  }) => void;
  onSendMessage: (text: string, tool?: ToolId | null) => void;
}) {
  return (
    <div className="ai-dark-scroll flex-1 overflow-y-auto px-4 py-6 sm:px-10">
      <div className="mx-auto flex w-full max-w-[740px] flex-col gap-6">
        {compactSummary ? (
          <div className="ai-msg-in rounded-xl border border-[#2F2C28] bg-[#1A1917] px-3.5 py-2.5 text-[11.5px] leading-relaxed text-[#B8B2A9]">
            <p className="mb-1 flex items-center gap-1.5 text-[10.5px] font-semibold text-[#F6BA42]">
              <Minimize2 className="h-3 w-3" />
              <span>Ringkasan percakapan sebelumnya</span>
            </p>
            <p className="whitespace-pre-line">{compactSummary}</p>
          </div>
        ) : null}

        {messages.map((m, msgIdx) => {
          const isLastAssistant =
            !loading &&
            typingMsgId !== m.id &&
            m.role === "assistant" &&
            msgIdx === messages.length - 1;
          const prevUser =
            msgIdx > 0 && messages[msgIdx - 1].role === "user"
              ? messages[msgIdx - 1]
              : undefined;
          const followUps = isLastAssistant
            ? followUpPool.length > 0
              ? followUpPool
              : getFollowUpSuggestions(
                  prevUser?.content ?? "",
                  m.content,
                  prevUser?.tool,
                )
            : [];

          return (
            <div
              key={m.id}
              className={`flex gap-3 ${
                m.role === "user"
                  ? "ai-user-msg-in justify-end"
                  : "ai-bot-msg-in justify-start"
              }`}
            >
              {m.role === "assistant" ? (
                <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[9px] bg-[#F6BA42] text-[10px] font-extrabold text-[#141414]">
                  AI
                </div>
              ) : null}

              <div
                className={
                  m.role === "user"
                    ? "max-w-[82%] sm:max-w-[68%]"
                    : "min-w-0 flex-1 space-y-2"
                }
              >
                {m.role === "assistant" && m.trace && m.trace.length > 0 ? (
                  <AiThinkingTrace nodes={m.trace} />
                ) : null}

                <div
                  className={
                    m.role === "user"
                      ? "rounded-[16px_16px_4px_16px] bg-[#BE2930] px-4 py-2.5 text-[13.5px] leading-relaxed text-white"
                      : "rounded-[4px_16px_16px_16px] border border-[#2C2A26] bg-[#1C1B19] px-4 py-3 text-[13.5px] leading-relaxed text-[#ECE8E0]"
                  }
                >
                  {m.attachments && m.attachments.length > 0 ? (
                    <div className="mb-2.5 flex flex-wrap gap-2">
                      {m.attachments.map((att) =>
                        att.kind === "image" ? (
                          <button
                            key={att.id}
                            type="button"
                            onClick={() => onOpenImage({ url: att.url, name: att.name })}
                            aria-label={`Buka gambar ${att.name}`}
                            className="ai-btn-press block h-24 w-24 cursor-pointer overflow-hidden rounded-xl border border-white/20 bg-black/20 sm:h-28 sm:w-28"
                          >
                            <img
                              src={att.url}
                              alt={att.name}
                              className="h-full w-full object-cover"
                            />
                          </button>
                        ) : (
                          <a
                            key={att.id}
                            href={`${att.url}?download=1&name=${encodeURIComponent(att.name)}`}
                            className="ai-btn-press flex max-w-[220px] items-center gap-2 rounded-xl border border-white/20 bg-black/20 px-2.5 py-2 text-left text-white hover:bg-black/30"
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
                  {m.role === "assistant" ? (
                    <AiMessageMarkdown
                      content={
                        typingMsgId === m.id ? m.content.slice(0, typingProgress) : m.content
                      }
                      streaming={typingMsgId === m.id}
                    />
                  ) : (
                    <p className="whitespace-pre-line">{m.content}</p>
                  )}
                  {m.actions && m.actions.length > 0 && typingMsgId !== m.id ? (
                    <div className="mt-3 flex flex-wrap gap-1.5 border-t border-[#2B2824] pt-2.5">
                      {m.actions.map((act, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() =>
                            onExecuteAction({
                              type: act.type,
                              target: act.target,
                              payload: act.payload,
                            })
                          }
                          className="group ai-btn-press inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#44403A] bg-[#26231F] px-3 py-1 text-[11.5px] font-semibold text-[#F6BA42] hover:border-[#F6BA42]/65 hover:bg-[#2F2B25]"
                        >
                          <span>{act.label}</span>
                          <ArrowRight className="h-3 w-3 transition-transform duration-200 group-hover:translate-x-0.5" />
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>

                {followUps.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {followUps.map((f, fIdx) => (
                      <button
                        key={`${m.id}-${f.text}`}
                        type="button"
                        style={{ animationDelay: `${180 + fIdx * 75}ms` }}
                        onClick={() => onSendMessage(f.text, f.tool ?? null)}
                        className="ai-btn-press ai-pill-in cursor-pointer rounded-full border border-[#2C2925] bg-[#181715] px-3 py-1 text-[11px] font-medium whitespace-nowrap text-[#B8B2A9] hover:border-[#F6BA42]/55 hover:bg-[#22201C] hover:text-[#F4F1EC]"
                      >
                        {f.text}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            </div>
          );
        })}

        {loading ? (
          <div className="ai-bot-msg-in flex justify-start gap-3">
            <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[9px] bg-[#F6BA42]/20 text-[10px] font-extrabold text-[#F6BA42]">
              AI
            </div>
            <div className="min-w-0 flex-1 space-y-2 pt-0.5">
              <AiThinkingTrace nodes={liveNodes} isWorking />
              <div className="inline-flex items-center gap-2 rounded-[4px_14px_14px_14px] border border-[#2C2A26] bg-[#1C1B19]/85 px-3.5 py-2 text-[11.5px] text-[#B8B2A9]">
                <span className="inline-flex items-center gap-1" aria-hidden="true">
                  <span className="ai-dot-pulse size-1.5 rounded-full bg-[#F6BA42]" />
                  <span
                    className="ai-dot-pulse size-1.5 rounded-full bg-[#F6BA42]"
                    style={{ animationDelay: "180ms" }}
                  />
                  <span
                    className="ai-dot-pulse size-1.5 rounded-full bg-[#F6BA42]"
                    style={{ animationDelay: "360ms" }}
                  />
                </span>
                <span>
                  {livePhase === 0
                    ? "Mengumpulkan data…"
                    : livePhase === 1
                      ? "Memeriksa alat & konteks…"
                      : livePhase === 2
                        ? "Berpikir & menganalisis…"
                        : "Mengetik jawaban…"}
                </span>
              </div>
            </div>
          </div>
        ) : null}

        <div ref={endRef} />
      </div>
    </div>
  );
}
