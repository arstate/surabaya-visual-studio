"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowUp,
  Check,
  ChevronDown,
  FileSpreadsheet,
  FileText,
  LayoutGrid,
  Loader2,
  Paperclip,
  Settings2,
  Terminal,
  X,
} from "lucide-react";
import { PostPickerPopover } from "@/components/ui/PostPickerPopover";
import { ProjectPickerPopover, type ProjectPickerItem } from "./ProjectPickerPopover";
import {
  ACCEPTED_FILE_TYPES,
  CHAT_SKILLS,
  CHAT_TOOLS,
  MODEL_OPTIONS,
  QUICK_PROMPTS,
  THINKING_META,
  fileExtLabel,
  formatBytes,
  type ChatToolDef,
  type ModelOption,
  type PendingAttachment,
  type SkillId,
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
  selectedSkillIds,
  selectedModel,
  selectedThinking,
  activeModelMeta,
  availableThinkingLevels,
  selectedPosts,
  activeProjectId,
  pendingAttachments,
  uploadNotice,
  postPickerOpen,
  skillMenuOpen,
  toolMenuOpen,
  modelMenuOpen,
  textareaRef,
  fileInputRef,
  skillMenuRef,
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
  onSetSkillMenuOpen,
  onSetToolMenuOpen,
  onSetModelMenuOpen,
  onToggleSkill,
  onSelectTool,
  onSelectModel,
  onSelectThinking,
  onSelectProject,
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
  selectedSkillIds: SkillId[];
  selectedModel: ModelOption;
  selectedThinking: ThinkingLevel;
  activeModelMeta: { id: ModelOption; label: string; short: string };
  availableThinkingLevels: ThinkingLevel[];
  selectedPosts: ArchivePost[];
  activeProjectId: string | null;
  pendingAttachments: PendingAttachment[];
  uploadNotice: string;
  postPickerOpen: boolean;
  skillMenuOpen: boolean;
  toolMenuOpen: boolean;
  modelMenuOpen: boolean;
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  skillMenuRef: React.RefObject<HTMLDivElement | null>;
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
  onSetSkillMenuOpen: (val: boolean | ((v: boolean) => boolean)) => void;
  onSetToolMenuOpen: (val: boolean | ((v: boolean) => boolean)) => void;
  onSetModelMenuOpen: (val: boolean | ((v: boolean) => boolean)) => void;
  onToggleSkill: (id: SkillId) => void;
  onSelectTool: (id: ToolId | null) => void;
  onSelectModel: (id: ModelOption) => void;
  onSelectThinking: (lvl: ThinkingLevel) => void;
  onSelectProject: (project: ProjectPickerItem | null) => void;
  onSendMessage: (text?: string, tool?: ToolId | null) => void;
  onStopRequest: () => void;
}) {
  const composerCardRef = useRef<HTMLDivElement>(null);
  const [menuPortalPos, setMenuPortalPos] = useState<{
    kind: "skill" | "tool" | "model";
    left: number;
    right: number;
    bottom: number;
    maxHeight: number;
  } | null>(null);

  useEffect(() => {
    const activeKind = skillMenuOpen ? "skill" : toolMenuOpen ? "tool" : modelMenuOpen ? "model" : null;
    if (!activeKind) {
      setMenuPortalPos(null);
      return;
    }

    const updatePos = () => {
      const anchor =
        activeKind === "skill"
          ? skillMenuRef.current
          : activeKind === "tool"
            ? toolMenuRef.current
            : modelMenuRef.current;
      if (!anchor) return;
      const rect = anchor.getBoundingClientRect();
      const cardRect = composerCardRef.current?.getBoundingClientRect() ?? rect;
      const menuW = activeKind === "skill" ? 290 : activeKind === "tool" ? 268 : 212;
      const left = Math.max(8, Math.min(rect.left, window.innerWidth - menuW - 8));
      const right = Math.max(8, window.innerWidth - rect.right);
      const bottom = Math.max(8, window.innerHeight - cardRect.top + 8);
      const maxHeight = Math.max(140, cardRect.top - 16);
      setMenuPortalPos({ kind: activeKind, left, right, bottom, maxHeight });
    };

    updatePos();
    window.addEventListener("resize", updatePos);
    window.addEventListener("scroll", updatePos, true);
    return () => {
      window.removeEventListener("resize", updatePos);
      window.removeEventListener("scroll", updatePos, true);
    };
  }, [skillMenuOpen, toolMenuOpen, modelMenuOpen, skillMenuRef, toolMenuRef, modelMenuRef]);

  return (
    <div className="mx-auto w-full max-w-[740px]">
      <ProjectPickerPopover
        selectedProjectId={activeProjectId}
        onSelectProject={onSelectProject}
        disabled={loading}
      />
      <div
        ref={composerCardRef}
        className="ai-composer-card rounded-[22px] border border-[#EAE6E0] bg-white shadow-[0_12px_32px_-20px_rgba(20,20,20,0.18)] hover:border-[#D6CFC5] focus-within:border-[#BE2930]/60"
      >
        <div
          className="flex h-8 items-center justify-between gap-2 px-4 pt-1.5 text-[11px] transition-colors duration-250 [@media(max-height:520px)]:hidden"
          style={{ color: activeTool ? "#141414" : "#5C5752" }}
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
                <kbd className="rounded border border-[#EAE6E0] bg-[#F7F5F2] px-1 font-mono text-[10px] text-[#141414]">
                  @
                </kbd>{" "}
                panggil skill,{" "}
                <kbd className="rounded border border-[#EAE6E0] bg-[#F7F5F2] px-1 font-mono text-[10px] text-[#141414]">
                  /
                </kbd>{" "}
                mode, atau tempel link IG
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
                  className="ai-msg-in flex max-w-[220px] shrink-0 items-center gap-2 rounded-xl border border-[#F6BA42]/60 bg-[#FEF6E4] p-1 pr-2"
                >
                  {post.thumb ? (
                    <img
                      src={post.thumb}
                      alt={post.title}
                      onError={(e) => {
                        e.currentTarget.style.display = "none";
                      }}
                      className="h-9 w-9 shrink-0 rounded-lg object-cover bg-[#EAE6E0]"
                    />
                  ) : (
                    <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#EAE6E0] text-[9px] font-bold text-[#5C5752]">
                      IG
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[11px] font-semibold leading-tight text-[#141414]">
                      {post.title}
                    </p>
                    <p className="truncate text-[9.5px] text-[#5C5752]">
                      {post.mediaType === "reel" ? "Reels" : post.mediaType === "carousel" ? "Carousel" : "Foto"} · {post.likes.toLocaleString("id-ID")} suka
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label={`Hapus konteks ${post.title}`}
                    onClick={() => onSelectedPostsChange((prev) => prev.filter((p) => p.code !== post.code))}
                    className="ai-btn-press inline-flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#5C5752] hover:bg-black/10 hover:text-[#141414]"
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
                        ? "h-16 w-16 rounded-xl border bg-[#F7F5F2]"
                        : "flex h-16 w-[184px] items-center gap-2.5 rounded-xl border bg-[#F7F5F2] px-2.5 pr-7"
                    } ${att.error ? "border-[#BE2930]/80" : "border-[#EAE6E0]"}`}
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
                              ? "bg-[#FCECEC] text-[#8E1E24]"
                              : ext === "CSV" || ext === "XLSX"
                                ? "bg-[#ECF4EC] text-[#1E4D2B]"
                                : "bg-[#FEF6E4] text-[#8B420F]"
                          }`}
                        >
                          {ext === "CSV" || ext === "XLSX" ? (
                            <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
                          ) : (
                            <FileText className="h-4 w-4" aria-hidden="true" />
                          )}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[11.5px] font-semibold leading-tight text-[#141414]">
                            {att.name}
                          </p>
                          <p
                            className={`mt-0.5 truncate text-[10px] ${
                              att.error ? "text-[#BE2930]" : "text-[#5C5752]"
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
                      <span className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-[11px] bg-white/85">
                        <Loader2 className="h-4 w-4 animate-spin text-[#BE2930]" />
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
                      className="ai-btn-press absolute right-1 top-1 z-10 inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded-full border border-[#EAE6E0] bg-white text-[#141414] shadow-md hover:border-[#BE2930] hover:bg-[#BE2930] hover:text-white"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          ) : null}

          {uploadNotice ? (
            <p className="px-3.5 pt-2 text-[11px] font-medium text-[#8E1E24]">{uploadNotice}</p>
          ) : null}

          {selectedSkillIds.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5 px-3.5 pt-2">
              {selectedSkillIds.map((sid) => {
                const sk = CHAT_SKILLS.find((x) => x.id === sid);
                if (!sk) return null;
                return (
                  <span
                    key={sid}
                    className="ai-msg-in inline-flex items-center gap-1 rounded-full border border-[#BE2930]/35 bg-[#FCECEC] px-2.5 py-0.5 text-[11px] font-semibold text-[#8E1E24]"
                  >
                    <Terminal className="h-3 w-3" />
                    <span>{sk.tag}</span>
                    <button
                      type="button"
                      aria-label={`Hapus skill ${sk.tag}`}
                      onClick={() => onToggleSkill(sid)}
                      className="ml-0.5 cursor-pointer rounded-full hover:text-[#141414]"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                );
              })}
            </div>
          ) : null}

          <textarea
            ref={textareaRef}
            rows={1}
            value={input}
            onPaste={onComposerPaste}
            onChange={(e) => {
              const val = e.target.value;
              onInputChange(val);
              onAdjustHeight();
              if (val.endsWith("@") && (val.length === 1 || /\s@$/.test(val))) {
                onSetSkillMenuOpen(true);
                onSetToolMenuOpen(false);
                onSetModelMenuOpen(false);
              }
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                onSendMessage();
              } else if (e.key === "/" && input === "") {
                e.preventDefault();
                onSetToolMenuOpen(true);
                onSetSkillMenuOpen(false);
                onSetModelMenuOpen(false);
              } else if (e.key === "Escape" && skillMenuOpen) {
                e.preventDefault();
                onSetSkillMenuOpen(false);
              } else if (e.key === "Backspace" && input === "" && selectedToolId) {
                e.preventDefault();
                onSelectTool(null);
              }
            }}
            placeholder={activeTool?.placeholder ?? "Tanya @surabaya, koleksi tersimpan, atau tempel gambar..."}
            style={activeTool ? { caretColor: activeTool.color } : undefined}
            className="ai-dark-scroll ai-textarea-smooth block min-h-[48px] max-h-[180px] w-full resize-none overflow-y-hidden bg-transparent px-4 pb-1.5 pt-2.5 text-[14px] leading-relaxed text-[#141414] placeholder:text-[#8E877E] placeholder:truncate focus:outline-none sm:min-h-[50px] [@media(pointer:coarse)]:text-base [@media(max-height:520px)]:min-h-[38px] [@media(max-height:520px)]:pt-2"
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

          <div className="flex flex-wrap items-center gap-1.5 px-3 pb-3 pt-1 [@media(max-height:520px)]:pb-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="Lampirkan gambar atau dokumen (maks 10 MB)"
              aria-label="Lampirkan berkas atau gambar"
              className="ai-btn-press inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full border border-[#EAE6E0] bg-[#F7F5F2] text-[#5C5752] hover:border-[#BE2930]/40 hover:bg-white hover:text-[#141414]"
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
                title="Pilih postingan @surabaya, Koleksi Tersimpan, atau Tren IG Lain"
                aria-label="Pilih postingan @surabaya atau referensi"
                className={`ai-btn-press inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-[11.5px] font-medium ${
                  selectedPosts.length > 0 || postPickerOpen
                    ? "border-[#F6BA42] bg-[#FEF6E4] text-[#8E1E24]"
                    : "border-[#EAE6E0] bg-[#F7F5F2] text-[#141414] hover:border-[#BE2930]/40 hover:bg-white"
                }`}
              >
                <LayoutGrid className="size-3.5 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">Konteks IG</span>
                {selectedPosts.length > 0 ? (
                  <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#BE2930] px-1 text-[10px] font-bold text-white">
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

            <div ref={skillMenuRef} className="relative">
              <button
                type="button"
                aria-expanded={skillMenuOpen}
                aria-haspopup="menu"
                onClick={() => {
                  onSetSkillMenuOpen((v) => !v);
                  onSetToolMenuOpen(false);
                  onSetModelMenuOpen(false);
                  onSetPostPickerOpen(false);
                }}
                title="Panggil skill redaksi (@humanizer, @brainstorming, dll)"
                className={`ai-btn-press inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-[11.5px] font-medium ${
                  selectedSkillIds.length > 0 || skillMenuOpen
                    ? "border-[#BE2930]/50 bg-[#FCECEC] text-[#8E1E24]"
                    : "border-[#EAE6E0] bg-[#F7F5F2] text-[#141414] hover:border-[#BE2930]/40 hover:bg-white"
                }`}
              >
                <Terminal className="size-3.5 shrink-0 text-[#BE2930]" aria-hidden="true" />
                <span className="hidden sm:inline">Skill</span>
                {selectedSkillIds.length > 0 ? (
                  <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#BE2930] px-1 text-[10px] font-bold text-white">
                    {selectedSkillIds.length}
                  </span>
                ) : null}
              </button>

              {skillMenuOpen && menuPortalPos?.kind === "skill"
                ? createPortal(
                    <div
                      role="menu"
                      aria-label="Pilih skill studio"
                      data-composer-portal="skill"
                      style={{
                        left: menuPortalPos.left,
                        bottom: menuPortalPos.bottom,
                        maxHeight: menuPortalPos.maxHeight,
                      }}
                      className="ai-popover-up ai-dark-scroll fixed z-[80] w-[290px] overflow-y-auto rounded-2xl border border-[#EAE6E0] bg-white p-1.5 text-[#141414] shadow-xl"
                    >
                      <div className="flex items-center justify-between px-2 pb-1 pt-1 text-[10.5px] text-[#5C5752]">
                        <span>Panggil Skill (@)</span>
                        <span>Maks 3 aktif</span>
                      </div>
                      {CHAT_SKILLS.map((sk) => {
                        const active = selectedSkillIds.includes(sk.id);
                        return (
                          <button
                            key={sk.id}
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              onToggleSkill(sk.id);
                              if (input.endsWith("@")) {
                                onInputChange(input.slice(0, -1));
                              }
                              onSetSkillMenuOpen(false);
                              textareaRef.current?.focus();
                            }}
                            className={`ai-btn-press flex w-full cursor-pointer items-center gap-2 rounded-xl px-2.5 py-2 text-left ${
                              active ? "bg-[#FCECEC]" : "hover:bg-[#F7F5F2]"
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <span className="shrink-0 whitespace-nowrap font-mono text-[11px] font-bold text-[#8E1E24]">
                                  {sk.tag}
                                </span>
                                <span className="truncate text-[11px] font-medium text-[#141414]">
                                  {sk.label}
                                </span>
                              </div>
                              <p className="truncate text-[10px] text-[#5C5752]">{sk.hint}</p>
                            </div>
                            {active ? (
                              <Check className="ai-icon-pop size-3.5 shrink-0 text-[#BE2930]" />
                            ) : null}
                          </button>
                        );
                      })}
                    </div>,
                    document.body,
                  )
                : null}
            </div>

            <div ref={toolMenuRef} className="relative">
              <div className="flex items-center rounded-full border border-[#EAE6E0] bg-[#F7F5F2] transition-colors duration-200 hover:border-[#BE2930]/40">
                <button
                  type="button"
                  aria-expanded={toolMenuOpen}
                  aria-haspopup="menu"
                  onClick={() => {
                    onSetToolMenuOpen((v) => !v);
                    onSetModelMenuOpen(false);
                    onSetPostPickerOpen(false);
                  }}
                  className="ai-btn-press inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-[11.5px] font-medium text-[#141414] hover:bg-white"
                >
                  {activeTool ? (
                    <activeTool.icon
                      key={activeTool.id}
                      className="ai-icon-pop size-3.5 shrink-0"
                      style={{ color: activeTool.color }}
                      aria-hidden="true"
                    />
                  ) : (
                    <Settings2 className="size-3.5 shrink-0 text-[#5C5752]" aria-hidden="true" />
                  )}
                  <span className="max-w-[92px] truncate sm:max-w-none">
                    {activeTool?.label ?? "Mode"}
                  </span>
                  <ChevronDown
                    className={`size-3 shrink-0 text-[#5C5752] transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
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
                    className="ai-btn-press ai-icon-pop mr-1 inline-flex size-5 cursor-pointer items-center justify-center rounded-full text-[#5C5752] hover:bg-black/10 hover:text-[#141414]"
                  >
                    <X className="size-3" />
                  </button>
                ) : null}
              </div>

              {toolMenuOpen && menuPortalPos?.kind === "tool"
                ? createPortal(
                    <div
                      role="menu"
                      aria-label="Pilih mode asisten"
                      data-composer-portal="tool"
                      style={{
                        left: menuPortalPos.left,
                        bottom: menuPortalPos.bottom,
                        maxHeight: menuPortalPos.maxHeight,
                      }}
                      className="ai-popover-up ai-dark-scroll fixed z-[80] w-[268px] overflow-y-auto rounded-2xl border border-[#EAE6E0] bg-white p-1.5 text-[#141414] shadow-xl"
                    >
                      <div className="flex items-center justify-between px-2 pb-1 pt-1 text-[10.5px] text-[#5C5752]">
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
                              isSelected ? "bg-[#FCECEC]" : "hover:bg-[#F7F5F2]"
                            }`}
                          >
                            <span
                              className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg bg-[#F7F5F2] transition-transform duration-150"
                              style={{ color: item.color }}
                            >
                              <Icon className="size-3.5" aria-hidden="true" />
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-xs font-semibold text-[#141414]">
                                {item.label}
                              </span>
                              <span className="block truncate text-[10.5px] text-[#5C5752]">
                                {item.hint}
                              </span>
                            </span>
                            {isSelected ? (
                              <Check className="ai-icon-pop size-3.5 shrink-0 text-[#BE2930]" />
                            ) : null}
                          </button>
                        );
                      })}
                    </div>,
                    document.body,
                  )
                : null}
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
                className="ai-btn-press inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-[11.5px] font-medium text-[#5C5752] hover:bg-[#F7F5F2] hover:text-[#141414]"
              >
                <span className="sm:hidden">{activeModelMeta.short}</span>
                <span className="hidden sm:inline">{activeModelMeta.label}</span>
                <span className="rounded bg-[#FEF6E4] px-1.5 py-0.5 text-[9.5px] font-semibold uppercase tracking-wide text-[#8E1E24]">
                  {THINKING_META[selectedThinking].short}
                </span>
                <ChevronDown
                  className={`size-3 shrink-0 opacity-70 transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                    modelMenuOpen ? "rotate-180" : ""
                  }`}
                />
              </button>

              {modelMenuOpen && menuPortalPos?.kind === "model"
                ? createPortal(
                    <>
                      <button
                        type="button"
                        aria-label="Tutup menu model"
                        data-composer-portal="model-backdrop"
                        onClick={() => onSetModelMenuOpen(false)}
                        className="fixed inset-0 z-[75] cursor-default bg-black/35 md:hidden"
                      />
                      <div
                        role="menu"
                        aria-label="Pilih model dan tingkat berpikir"
                        data-composer-portal="model"
                        style={
                          typeof window !== "undefined" && window.innerWidth >= 768
                            ? { right: menuPortalPos.right, bottom: menuPortalPos.bottom }
                            : undefined
                        }
                        className="ai-popover-up-right fixed z-[80] max-md:inset-x-3 max-md:bottom-24 max-md:flex max-md:flex-col-reverse max-md:items-stretch max-md:gap-2"
                      >
                    <div className="w-full rounded-2xl border border-[#EAE6E0] bg-white p-2 shadow-xl md:w-[212px]">
                      <p className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[#5C5752]">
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
                                  ? "bg-[#FCECEC] font-semibold text-[#8E1E24]"
                                  : "text-[#5C5752] hover:bg-[#F7F5F2] hover:text-[#141414]"
                              }`}
                            >
                              <span className="truncate">{opt.label}</span>
                              {active ? (
                                <Check className="ai-icon-pop size-3.5 shrink-0 text-[#BE2930]" />
                              ) : null}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {availableThinkingLevels.length > 0 ? (
                      <div
                        key={selectedModel}
                        className="ai-popover-up-right w-full rounded-2xl border border-[#EAE6E0] bg-white p-2 shadow-xl md:absolute md:bottom-0 md:right-[calc(100%+8px)] md:w-[148px]"
                      >
                        <div className="mb-1 flex items-center justify-between px-2">
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#5C5752]">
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
                                    ? "bg-[#FEF6E4] font-semibold text-[#8E1E24]"
                                    : "text-[#5C5752] hover:bg-[#F7F5F2] hover:text-[#141414]"
                                }`}
                              >
                                <span>{THINKING_META[lvl].label}</span>
                                {isSel ? (
                                  <Check className="ai-icon-pop ml-1.5 hidden size-3.5 shrink-0 text-[#BE2930] md:block" />
                                ) : null}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ) : null}
                  </div>
                </>,
                    document.body,
                  )
                : null}
            </div>

            <button
              type="button"
              disabled={!loading && !typingMsgId && !canSend}
              onClick={() => (loading || typingMsgId ? onStopRequest() : onSendMessage())}
              aria-label={loading || typingMsgId ? "Hentikan proses" : "Kirim pesan"}
              title={loading || typingMsgId ? "Hentikan proses" : "Kirim pesan"}
              className={`ai-btn-press inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                loading || typingMsgId
                  ? "cursor-pointer bg-[#BE2930] text-white hover:bg-[#8E1E24]"
                  : canSend
                    ? "cursor-pointer bg-[#141414] text-white hover:bg-[#333333]"
                    : "cursor-not-allowed bg-[#EAE6E0] text-[#8E877E]"
              }`}
            >
              {loading || typingMsgId ? (
                <span
                  key="stop"
                  aria-hidden="true"
                  className="ai-icon-pop size-2.5 rounded-[2px] bg-white"
                  style={{ animation: "agent-stop-breathe 1.6s ease-in-out infinite" }}
                />
              ) : (
                <ArrowUp key="send" className="ai-icon-pop size-4" strokeWidth={2.25} />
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
              className="ai-btn-press ai-pill-in cursor-pointer rounded-full border border-[#EAE6E0] bg-white px-3.5 py-1.5 text-[11.5px] font-medium whitespace-nowrap text-[#5C5752] hover:-translate-y-px hover:border-[#BE2930]/45 hover:bg-[#F7F5F2] hover:text-[#141414]"
            >
              {q.text}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
