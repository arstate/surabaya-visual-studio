"use client";

import {
  Check,
  ChevronDown,
  CornerDownLeft,
  FileSpreadsheet,
  FileText,
  LayoutGrid,
  Loader2,
  Paperclip,
  Settings2,
  X,
} from "lucide-react";
import { PostPickerPopover } from "@/components/ui/PostPickerPopover";
import {
  ACCEPTED_FILE_TYPES,
  CHAT_TOOLS,
  MODEL_OPTIONS,
  QUICK_PROMPTS,
  THINKING_META,
  fileExtLabel,
  formatBytes,
  type ChatToolDef,
  type ModelOption,
  type PendingAttachment,
  type ThinkingLevel,
  type ToolId,
} from "./chat-config";
import type { ArchivePost } from "@/types/studio";

export function ChatComposer({
  input,
  isEmpty,
  loading,
  typingMsgId,
  canSend,
  activeTool,
  selectedToolId,
  selectedModel,
  selectedThinking,
  activeModelMeta,
  availableThinkingLevels,
  selectedPosts,
  pendingAttachments,
  uploadNotice,
  postPickerOpen,
  toolMenuOpen,
  modelMenuOpen,
  textareaRef,
  fileInputRef,
  toolMenuRef,
  modelMenuRef,
  onInputChange,
  onAdjustHeight,
  onComposerPaste,
  onFilesSelected,
  onRemovePendingAttachment,
  onOpenImage,
  onSelectedPostsChange,
  onSetPostPickerOpen,
  onSetToolMenuOpen,
  onSetModelMenuOpen,
  onSelectTool,
  onSelectModel,
  onSelectThinking,
  onSendMessage,
  onStopRequest,
}: {
  input: string;
  isEmpty: boolean;
  loading: boolean;
  typingMsgId: string | null;
  canSend: boolean;
  activeTool: ChatToolDef | undefined;
  selectedToolId: ToolId | null;
  selectedModel: ModelOption;
  selectedThinking: ThinkingLevel;
  activeModelMeta: { id: ModelOption; label: string; short: string };
  availableThinkingLevels: ThinkingLevel[];
  selectedPosts: ArchivePost[];
  pendingAttachments: PendingAttachment[];
  uploadNotice: string;
  postPickerOpen: boolean;
  toolMenuOpen: boolean;
  modelMenuOpen: boolean;
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  toolMenuRef: React.RefObject<HTMLDivElement | null>;
  modelMenuRef: React.RefObject<HTMLDivElement | null>;
  onInputChange: (val: string) => void;
  onAdjustHeight: () => void;
  onComposerPaste: (e: React.ClipboardEvent<HTMLTextAreaElement>) => void;
  onFilesSelected: (files: FileList) => void;
  onRemovePendingAttachment: (localId: string) => void;
  onOpenImage: (img: { url: string; name: string }) => void;
  onSelectedPostsChange: (updater: (prev: ArchivePost[]) => ArchivePost[]) => void;
  onSetPostPickerOpen: (val: boolean | ((v: boolean) => boolean)) => void;
  onSetToolMenuOpen: (val: boolean | ((v: boolean) => boolean)) => void;
  onSetModelMenuOpen: (val: boolean | ((v: boolean) => boolean)) => void;
  onSelectTool: (id: ToolId | null) => void;
  onSelectModel: (id: ModelOption) => void;
  onSelectThinking: (lvl: ThinkingLevel) => void;
  onSendMessage: (text?: string, tool?: ToolId | null) => void;
  onStopRequest: () => void;
}) {
  return (
    <div className="mx-auto w-full max-w-[740px]">
      <div className="ai-composer-card rounded-[22px] border border-[#2C2A26] bg-[#181715] shadow-[0_14px_40px_-22px_rgba(0,0,0,0.85)] hover:border-[#3A3732] focus-within:border-[#F6BA42]/60">
        <div
          className="flex h-8 items-center justify-between gap-2 px-4 pt-1.5 text-[11px] transition-colors duration-250"
          style={{ color: activeTool ? "#C9C3BA" : "#8E8880" }}
        >
          <span
            key={activeTool?.id ?? "default"}
            className="ai-msg-in flex min-w-0 items-center gap-2 truncate"
          >
            {activeTool ? (
              <>
                <activeTool.icon
                  className="size-3.5 shrink-0"
                  style={{ color: activeTool.color }}
                  aria-hidden="true"
                />
                <span className="truncate">{activeTool.hint}</span>
              </>
            ) : (
              <span className="truncate">
                Ketik{" "}
                <kbd className="rounded bg-white/10 px-1 font-mono text-[10px] text-[#EDE9E1]">
                  /
                </kbd>{" "}
                untuk memilih mode atau tempel link postingan IG
              </span>
            )}
          </span>
        </div>

        <div>
          {selectedPosts.length > 0 ? (
            <div className="ai-dark-scroll flex items-center gap-2 overflow-x-auto px-3.5 pb-1 pt-2.5">
              {selectedPosts.map((post) => (
                <div
                  key={post.code}
                  className="ai-msg-in flex max-w-[220px] shrink-0 items-center gap-2 rounded-xl border border-[#F6BA42]/40 bg-[#211F1B] p-1 pr-2"
                >
                  {post.thumb ? (
                    <img
                      src={post.thumb}
                      alt={post.title}
                      className="h-9 w-9 shrink-0 rounded-lg object-cover"
                    />
                  ) : (
                    <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#2A2723] text-[9px] font-bold text-[#9E988F]">
                      IG
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[11px] font-semibold leading-tight text-[#F4F1EC]">
                      {post.title}
                    </p>
                    <p className="truncate text-[9.5px] text-[#9E988F]">
                      {post.mediaType === "reel" ? "Reels" : post.mediaType === "carousel" ? "Carousel" : "Foto"} · {post.likes.toLocaleString("id-ID")} suka
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label={`Hapus konteks ${post.title}`}
                    onClick={() => onSelectedPostsChange((prev) => prev.filter((p) => p.code !== post.code))}
                    className="ai-btn-press inline-flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#9E988F] hover:bg-white/10 hover:text-white"
                  >
                    <X className="size-3" />
                  </button>
                </div>
              ))}
            </div>
          ) : null}

          {pendingAttachments.length > 0 ? (
            <div className="ai-dark-scroll flex items-start gap-2.5 overflow-x-auto px-3.5 pb-1.5 pt-3.5">
              {pendingAttachments.map((att) => {
                const isImg = att.kind === "image" && (att.previewUrl || att.uploaded?.url);
                const ext = fileExtLabel(att.name, att.mime);
                return (
                  <div
                    key={att.localId}
                    className={`ai-msg-in group relative shrink-0 ${
                      isImg
                        ? "h-16 w-16 rounded-xl border bg-[#1E1C19]"
                        : "flex h-16 w-[184px] items-center gap-2.5 rounded-xl border bg-[#1E1C19] px-2.5 pr-7"
                    } ${att.error ? "border-[#BE2930]/80" : "border-[#36322C]"}`}
                  >
                    {isImg ? (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenImage({
                            url: att.uploaded?.url ?? att.previewUrl!,
                            name: att.name,
                          })
                        }
                        aria-label={`Pratinjau ${att.name}`}
                        className="block h-full w-full cursor-pointer overflow-hidden rounded-[11px]"
                      >
                        <img
                          src={att.previewUrl ?? att.uploaded?.url}
                          alt={att.name}
                          className="h-full w-full object-cover"
                        />
                      </button>
                    ) : (
                      <>
                        <span
                          className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-[10px] font-bold ${
                            att.kind === "pdf"
                              ? "bg-[#BE2930]/20 text-[#EF844F]"
                              : ext === "CSV" || ext === "XLSX"
                                ? "bg-[#6DA06F]/20 text-[#B6E9D2]"
                                : "bg-[#F6BA42]/15 text-[#F6BA42]"
                          }`}
                        >
                          {ext === "CSV" || ext === "XLSX" ? (
                            <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
                          ) : (
                            <FileText className="h-4 w-4" aria-hidden="true" />
                          )}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[11.5px] font-semibold leading-tight text-[#F4F1EC]">
                            {att.name}
                          </p>
                          <p
                            className={`mt-0.5 truncate text-[10px] ${
                              att.error ? "text-[#EF844F]" : "text-[#8F8A82]"
                            }`}
                          >
                            {att.error
                              ? att.error
                              : att.uploading
                                ? "Mengunggah…"
                                : `${ext} · ${formatBytes(att.sizeBytes)}`}
                          </p>
                        </div>
                      </>
                    )}

                    {isImg && att.uploading ? (
                      <span className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-[11px] bg-black/55">
                        <Loader2 className="h-4 w-4 animate-spin text-[#F6BA42]" />
                      </span>
                    ) : null}
                    {isImg && att.error ? (
                      <span
                        title={att.error}
                        className="pointer-events-none absolute inset-x-1 bottom-1 truncate rounded-md bg-[#BE2930]/95 px-1 py-0.5 text-center text-[9px] font-semibold text-white"
                      >
                        Gagal
                      </span>
                    ) : null}

                    <button
                      type="button"
                      onClick={() => onRemovePendingAttachment(att.localId)}
                      aria-label={`Hapus ${att.name}`}
                      className="ai-btn-press absolute right-1 top-1 z-10 inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded-full border border-white/15 bg-[#141414]/90 text-[#F4F1EC] shadow-md backdrop-blur-xs hover:border-[#BE2930] hover:bg-[#BE2930] hover:text-white"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          ) : null}

          {uploadNotice ? (
            <p className="px-3.5 pt-2 text-[11px] font-medium text-[#EF844F]">{uploadNotice}</p>
          ) : null}

          <textarea
            ref={textareaRef}
            rows={1}
            value={input}
            onPaste={onComposerPaste}
            onChange={(e) => {
              onInputChange(e.target.value);
              onAdjustHeight();
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                onSendMessage();
              } else if (e.key === "/" && input === "") {
                e.preventDefault();
                onSetToolMenuOpen(true);
                onSetModelMenuOpen(false);
              } else if (e.key === "Backspace" && input === "" && selectedToolId) {
                e.preventDefault();
                onSelectTool(null);
              }
            }}
            placeholder={activeTool?.placeholder ?? "Tanya @surabaya atau tempel gambar..."}
            style={activeTool ? { caretColor: activeTool.color } : undefined}
            className="ai-dark-scroll ai-textarea-smooth block min-h-[48px] max-h-[180px] w-full resize-none overflow-y-hidden bg-transparent px-4 pb-1 pt-2.5 text-[14px] leading-relaxed text-[#F4F1EC] placeholder:text-[#7D776F] focus:outline-none sm:min-h-[50px] [@media(pointer:coarse)]:text-base"
          />

          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept={ACCEPTED_FILE_TYPES}
            className="hidden"
            onChange={(e) => {
              if (e.target.files) onFilesSelected(e.target.files);
              e.target.value = "";
            }}
          />

          <div className="flex flex-wrap items-center gap-1.5 px-3 pb-3 pt-1">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="Lampirkan gambar atau dokumen (maks 10 MB)"
              aria-label="Lampirkan berkas atau gambar"
              className="ai-btn-press inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[#1F1E1C] text-[#C9C3BA] ring-1 ring-[#312E29] hover:bg-white/8 hover:text-white hover:ring-[#4A463F]"
            >
              <Paperclip className="size-3.5" aria-hidden="true" />
            </button>

            <div className="relative">
              <button
                type="button"
                aria-expanded={postPickerOpen}
                onClick={() => {
                  onSetPostPickerOpen((v) => !v);
                  onSetToolMenuOpen(false);
                  onSetModelMenuOpen(false);
                }}
                title="Pilih postingan @surabaya sebagai konteks"
                aria-label="Pilih postingan @surabaya"
                className={`ai-btn-press inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-[11.5px] font-medium ring-1 ${
                  selectedPosts.length > 0 || postPickerOpen
                    ? "bg-[#F6BA42]/14 text-[#F6BA42] ring-[#F6BA42]/50"
                    : "bg-[#1F1E1C] text-[#E5E0D7] ring-[#312E29] hover:bg-white/6 hover:ring-[#4A463F]"
                }`}
              >
                <LayoutGrid className="size-3.5 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">Postingan</span>
                {selectedPosts.length > 0 ? (
                  <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#F6BA42] px-1 text-[10px] font-bold text-[#141414]">
                    {selectedPosts.length}
                  </span>
                ) : null}
              </button>
              <PostPickerPopover
                open={postPickerOpen}
                onClose={() => onSetPostPickerOpen(false)}
                selectedCodes={selectedPosts.map((p) => p.code)}
                onChangeSelected={(posts) => onSelectedPostsChange(() => posts)}
              />
            </div>

            <div ref={toolMenuRef} className="relative">
              <div className="flex items-center rounded-full bg-[#1F1E1C] ring-1 ring-[#312E29] transition-colors duration-200 hover:ring-[#4A463F]">
                <button
                  type="button"
                  aria-expanded={toolMenuOpen}
                  aria-haspopup="menu"
                  onClick={() => {
                    onSetToolMenuOpen((v) => !v);
                    onSetModelMenuOpen(false);
                    onSetPostPickerOpen(false);
                  }}
                  className="ai-btn-press inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-[11.5px] font-medium text-[#E5E0D7] hover:bg-white/6"
                >
                  {activeTool ? (
                    <activeTool.icon
                      key={activeTool.id}
                      className="ai-icon-pop size-3.5 shrink-0"
                      style={{ color: activeTool.color }}
                      aria-hidden="true"
                    />
                  ) : (
                    <Settings2 className="size-3.5 shrink-0 text-[#9E988F]" aria-hidden="true" />
                  )}
                  <span className="max-w-[92px] truncate sm:max-w-none">
                    {activeTool?.label ?? "Mode"}
                  </span>
                  <ChevronDown
                    className={`size-3 shrink-0 text-[#8F8A82] transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                      toolMenuOpen ? "rotate-180" : ""
                    }`}
                  />
                </button>
                {activeTool ? (
                  <button
                    type="button"
                    aria-label={`Hapus mode ${activeTool.label}`}
                    onClick={() => {
                      onSelectTool(null);
                      textareaRef.current?.focus();
                    }}
                    className="ai-btn-press ai-icon-pop mr-1 inline-flex size-5 cursor-pointer items-center justify-center rounded-full text-[#9E988F] hover:bg-white/10 hover:text-white"
                  >
                    <X className="size-3" />
                  </button>
                ) : null}
              </div>

              {toolMenuOpen ? (
                <div
                  role="menu"
                  aria-label="Pilih mode asisten"
                  className="ai-popover-up absolute bottom-10 left-0 z-40 w-[268px] rounded-2xl border border-[#3D3933] bg-[#161513] p-1.5 text-[#F4F1EC] shadow-[0_22px_50px_-10px_rgba(0,0,0,0.9)] ring-1 ring-white/5"
                >
                  <div className="flex items-center justify-between px-2 pb-1 pt-1 text-[10.5px] text-[#8F8A82]">
                    <span>Mode Asisten</span>
                    <span>ESC tutup</span>
                  </div>
                  {CHAT_TOOLS.map((item) => {
                    const Icon = item.icon;
                    const isSelected = item.id === selectedToolId;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          onSelectTool(isSelected ? null : item.id);
                          onSetToolMenuOpen(false);
                          textareaRef.current?.focus();
                        }}
                        className={`ai-btn-press flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-2 py-2 text-left ${
                          isSelected ? "bg-white/10" : "hover:bg-white/6"
                        }`}
                      >
                        <span
                          className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg bg-[#252320] transition-transform duration-150"
                          style={{ color: item.color }}
                        >
                          <Icon className="size-3.5" aria-hidden="true" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-xs font-semibold text-[#F4F1EC]">
                            {item.label}
                          </span>
                          <span className="block truncate text-[10.5px] text-[#9E988F]">
                            {item.hint}
                          </span>
                        </span>
                        {isSelected ? (
                          <Check className="ai-icon-pop size-3.5 shrink-0 text-[#F6BA42]" />
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>

            <div className="min-w-0 flex-1" />

            <div ref={modelMenuRef} className="relative">
              <button
                type="button"
                aria-expanded={modelMenuOpen}
                aria-haspopup="menu"
                onClick={() => {
                  onSetModelMenuOpen((v) => !v);
                  onSetToolMenuOpen(false);
                  onSetPostPickerOpen(false);
                }}
                className="ai-btn-press inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-[11.5px] font-medium text-[#C9C3BA] hover:bg-white/8 hover:text-white"
              >
                <span className="sm:hidden">{activeModelMeta.short}</span>
                <span className="hidden sm:inline">{activeModelMeta.label}</span>
                {selectedModel !== "offline" ? (
                  <span className="rounded bg-white/10 px-1.5 py-0.5 text-[9.5px] font-semibold uppercase tracking-wide text-[#F6BA42]">
                    {THINKING_META[selectedThinking].short}
                  </span>
                ) : null}
                <ChevronDown
                  className={`size-3 shrink-0 opacity-70 transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                    modelMenuOpen ? "rotate-180" : ""
                  }`}
                />
              </button>

              {modelMenuOpen ? (
                <>
                  <button
                    type="button"
                    aria-label="Tutup menu model"
                    onClick={() => onSetModelMenuOpen(false)}
                    className="fixed inset-0 z-30 cursor-default bg-black/45 md:hidden"
                  />
                  <div
                    role="menu"
                    aria-label="Pilih model dan tingkat berpikir"
                    className="ai-popover-up-right max-md:fixed max-md:inset-x-3 max-md:bottom-24 max-md:z-40 max-md:flex max-md:flex-col-reverse max-md:items-stretch max-md:gap-2 md:absolute md:bottom-10 md:right-0 md:z-40"
                  >
                    <div className="w-full rounded-2xl border border-[#3D3933] bg-[#161513] p-2 shadow-[0_22px_50px_-10px_rgba(0,0,0,0.9)] ring-1 ring-white/5 md:w-[212px]">
                      <p className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[#8F8A82]">
                        Model
                      </p>
                      <div className="space-y-0.5">
                        {MODEL_OPTIONS.map((opt) => {
                          const active = opt.id === selectedModel;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                onSelectModel(opt.id);
                                textareaRef.current?.focus();
                              }}
                              className={`ai-btn-press flex h-8 w-full cursor-pointer items-center justify-between rounded-xl px-2.5 text-xs ${
                                active
                                  ? "bg-white/10 font-semibold text-[#F4F1EC]"
                                  : "text-[#B5AFA5] hover:bg-white/6 hover:text-white"
                              }`}
                            >
                              <span className="truncate">{opt.label}</span>
                              {active ? (
                                <Check className="ai-icon-pop size-3.5 shrink-0 text-[#F6BA42]" />
                              ) : null}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {availableThinkingLevels.length > 0 ? (
                      <div
                        key={selectedModel}
                        className="ai-popover-up-right w-full rounded-2xl border border-[#3D3933] bg-[#161513] p-2 shadow-[0_22px_50px_-10px_rgba(0,0,0,0.9)] ring-1 ring-white/5 md:absolute md:bottom-0 md:left-[calc(100%+8px)] md:w-[148px]"
                      >
                        <div className="mb-1 flex items-center justify-between px-2">
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#8F8A82]">
                            Thinking
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-1 md:flex-col md:gap-0 md:space-y-0.5">
                          {availableThinkingLevels.map((lvl) => {
                            const isSel = selectedThinking === lvl;
                            return (
                              <button
                                key={lvl}
                                type="button"
                                onClick={() => onSelectThinking(lvl)}
                                className={`ai-btn-press flex h-8 cursor-pointer items-center justify-between rounded-xl px-2.5 text-[11px] whitespace-nowrap md:w-full ${
                                  isSel
                                    ? "bg-[#F6BA42]/16 font-semibold text-[#F6BA42]"
                                    : "text-[#B5AFA5] hover:bg-white/6 hover:text-[#F4F1EC]"
                                }`}
                              >
                                <span>{THINKING_META[lvl].label}</span>
                                {isSel ? (
                                  <Check className="ai-icon-pop ml-1.5 hidden size-3.5 shrink-0 text-[#F6BA42] md:block" />
                                ) : null}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ) : null}
                  </div>
                </>
              ) : null}
            </div>

            <button
              type="button"
              disabled={!loading && !typingMsgId && !canSend}
              onClick={() => (loading || typingMsgId ? onStopRequest() : onSendMessage())}
              aria-label={loading || typingMsgId ? "Hentikan proses" : "Kirim pesan"}
              className={`ai-btn-press inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-full px-3 text-xs font-semibold ${
                loading || typingMsgId
                  ? "cursor-pointer bg-[#BE2930] text-white shadow-[0_0_16px_-4px_rgba(190,41,48,0.65)] hover:bg-[#8E1E24]"
                  : canSend
                    ? "cursor-pointer bg-[#F6BA42] text-[#141414] shadow-[0_0_18px_-6px_rgba(246,186,66,0.7)] hover:bg-[#F7C760]"
                    : "cursor-not-allowed bg-[#252320] text-[#6E6961]"
              }`}
            >
              {loading || typingMsgId ? (
                <span key="stop" className="ai-icon-pop inline-flex items-center gap-1.5">
                  <span className="max-sm:hidden">Stop</span>
                  <span
                    aria-hidden="true"
                    className="size-2 rounded-[2px] bg-white"
                    style={{ animation: "agent-stop-breathe 1.6s ease-in-out infinite" }}
                  />
                </span>
              ) : (
                <span key="send" className="ai-icon-pop inline-flex items-center gap-1.5">
                  <span className="max-sm:hidden">Kirim</span>
                  <CornerDownLeft className="size-3.5" />
                </span>
              )}
            </button>
          </div>
        </div>
      </div>

      {isEmpty ? (
        <div className="mt-3.5 flex flex-wrap justify-center gap-2">
          {QUICK_PROMPTS.map((q, idx) => (
            <button
              key={q.text}
              type="button"
              style={{ animationDelay: `${140 + idx * 65}ms` }}
              onClick={() => onSendMessage(q.text, q.tool ?? null)}
              className="ai-btn-press ai-pill-in cursor-pointer rounded-full border border-[#2F2C28] bg-[#1A1917] px-3.5 py-1.5 text-[11.5px] font-medium whitespace-nowrap text-[#C9C3BA] hover:-translate-y-px hover:border-[#F6BA42]/50 hover:bg-[#23211E] hover:text-white"
            >
              {q.text}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
