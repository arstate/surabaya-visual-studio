"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Brain, ChevronDown, Database, Image as ImageIcon, Wrench } from "lucide-react";
import { safeThumbUrl } from "@/components/modules/ai-chat/ResponseInspectorCards";
import type { ChatTraceLink, ChatTraceNode } from "@/types/studio";

export function extractTraceMediaLinks(links?: ChatTraceLink[]): Array<{ url: string; title: string; meta?: string }> {
  if (!links || links.length === 0) return [];
  const out: Array<{ url: string; title: string; meta?: string }> = [];
  const seen = new Set<string>();
  for (const l of links) {
    const thumb = safeThumbUrl(l.thumb);
    if (!thumb || seen.has(thumb)) continue;
    seen.add(thumb);
    out.push({ url: thumb, title: l.title || "Pratinjau gambar", meta: l.meta });
    if (out.length >= 40) break;
  }
  return out;
}

const TRUNK_X = 12.5;
const BEND_R = 6;
const BRANCH_END_X = 28;
const ICON_LEFT = 32;
const ICON_SIZE = 16;
const ROW_H = 30;
const THOUGHT_MAX_H = 168;
const FADE_PX = 18;

function summarizeNodes(nodes: ChatTraceNode[], isWorking: boolean): string {
  if (isWorking) {
    const running = [...nodes].reverse().find((n) => n.status === "running");
    if (running) {
      return running.label.endsWith("…") ? running.label : `${running.label}…`;
    }
    const active = nodes[nodes.length - 1];
    if (active?.type === "reasoning") return "Sedang berpikir…";
    if (active?.type === "data") return "Menganalisis data…";
    return "Sedang berpikir…";
  }
  const dataCount = nodes.filter((n) => n.type === "data").length;
  const hasThought = nodes.some((n) => n.type === "reasoning");
  const actionCount = nodes.filter((n) => n.type === "action").length;
  const toolCount = nodes.filter((n) => n.type === "tool").length;
  const parts: string[] = [];
  if (dataCount > 0) parts.push(`${dataCount} data`);
  if (toolCount > 0) parts.push(`${toolCount} alat`);
  if (actionCount > 0) parts.push(`${actionCount} aksi`);
  if (hasThought) parts.push("penalaran");
  if (parts.length === 0) return "Selesai diperiksa";
  return `Ringkasan proses · ${parts.join(" · ")}`;
}

function ActivityRail({
  hasPredecessor,
  continues,
  failed,
}: {
  hasPredecessor: boolean;
  continues: boolean;
  failed: boolean;
}) {
  const stroke = failed ? "#BE2930" : "#EAE6E0";
  const branchY = ROW_H / 2;
  const bendY = branchY - BEND_R;
  return (
    <svg
      aria-hidden="true"
      width={BRANCH_END_X}
      height={ROW_H}
      className="pointer-events-none absolute inset-y-0 left-0 h-full flex-none overflow-visible"
    >
      <line
        x1={TRUNK_X}
        y1={hasPredecessor ? 0 : -10}
        x2={TRUNK_X}
        y2={bendY}
        stroke={stroke}
        strokeWidth={1}
      />
      <path
        d={`M${TRUNK_X} ${bendY} Q${TRUNK_X} ${branchY} ${TRUNK_X + BEND_R} ${branchY} H${BRANCH_END_X}`}
        fill="none"
        stroke={stroke}
        strokeWidth={1}
      />
      {continues ? (
        <line x1={TRUNK_X} y1={bendY} x2={TRUNK_X} y2="100%" stroke={stroke} strokeWidth={1} />
      ) : null}
    </svg>
  );
}

function nodeIcon(type: ChatTraceNode["type"], failed: boolean) {
  const cls = `size-3.5 shrink-0 ${failed ? "text-[#BE2930]" : "text-[#5C5752]"}`;
  if (type === "reasoning") return <Brain className={cls} aria-hidden="true" />;
  if (type === "data") return <Database className={cls} aria-hidden="true" />;
  if (type === "action") return <ArrowRight className={cls} aria-hidden="true" />;
  return <Wrench className={cls} aria-hidden="true" />;
}

const TraceRow = memo(function TraceRow({
  node,
  first,
  last,
  index,
  defaultOpen,
  isWorking,
  onOpenImage,
}: {
  node: ChatTraceNode;
  first: boolean;
  last: boolean;
  index: number;
  defaultOpen: boolean;
  isWorking: boolean;
  onOpenImage?: (img: { url: string; name: string }) => void;
}) {
  // Track open state and keep reasoning expanded automatically while working
  const [open, setOpen] = useState(defaultOpen);
  const prevDefaultOpenRef = useRef(defaultOpen);
  useEffect(() => {
    if (defaultOpen && !prevDefaultOpenRef.current) {
      setOpen(true);
    }
    prevDefaultOpenRef.current = defaultOpen;
  }, [defaultOpen]);
  const viewportRef = useRef<HTMLDivElement>(null);
  const isThought = node.type === "reasoning";
  const isRunning = isWorking && node.status === "running";
  const failed = node.status === "error";
  const lines = node.lines ?? [];
  const mediaLinks = useMemo(() => extractTraceMediaLinks(node.links), [node.links]);
  const expandable = lines.length > 0 || mediaLinks.length > 0;

  useEffect(() => {
    if (isThought && open && viewportRef.current) {
      viewportRef.current.scrollTop = viewportRef.current.scrollHeight;
    }
  }, [isThought, open, lines.length]);

  const secs =
    typeof node.durationMs === "number" ? `${(node.durationMs / 1000).toFixed(1)}s` : null;

  const mask =
    isThought && lines.length > 5
      ? `linear-gradient(to bottom, transparent 0, #000 ${FADE_PX}px, #000 calc(100% - ${FADE_PX}px), transparent 100%)`
      : undefined;

  return (
    <div
      className="relative flex w-full flex-col"
      style={{
        animation: "agent-row-in 320ms cubic-bezier(0.16,1,0.3,1) both",
        animationDelay: `${Math.min(index, 6) * 50}ms`,
      }}
    >
      <ActivityRail hasPredecessor={!first} continues={!last || open} failed={failed} />

      <span
        className="absolute z-[1] flex items-center justify-center"
        style={{
          left: ICON_LEFT,
          top: ROW_H / 2 - ICON_SIZE / 2,
          width: ICON_SIZE,
          height: ICON_SIZE,
        }}
      >
        {isRunning ? (
          <span className="relative flex size-3 items-center justify-center" aria-hidden="true">
            <span className="absolute size-3 animate-ping rounded-full bg-[#BE2930]/25" />
            <span className="size-2 rounded-full bg-[#BE2930] animate-[agent-pulse-dot_1.2s_ease-in-out_infinite]" />
          </span>
        ) : (
          nodeIcon(node.type, failed)
        )}
      </span>

      <div className="min-w-0 flex-1 flex flex-col" style={{ marginLeft: 56 }}>
        <button
          type="button"
          disabled={!expandable}
          aria-expanded={expandable ? open : undefined}
          onClick={() => expandable && setOpen((v) => !v)}
          className={`group/chip flex w-full items-center gap-2 text-left ${
            expandable ? "cursor-pointer" : "cursor-default"
          }`}
          style={{ height: ROW_H }}
        >
          <span
            className={`shrink-0 text-[12px] font-medium leading-[18px] transition-colors ${
              failed
                ? "text-[#BE2930]"
                : expandable
                  ? "text-[#5C5752] group-hover/chip:text-[#141414]"
                  : "text-[#5C5752]"
            }`}
          >
            {node.label}
          </span>
          {secs ? (
            <span className="shrink-0 font-mono text-[10.5px] tabular-nums text-[#5C5752]">
              {secs}
            </span>
          ) : null}
          {node.detail ? (
            <span className="inline-flex h-[20px] min-w-0 max-w-[56%] shrink items-center overflow-hidden rounded-[5px] bg-[#F7F5F2] px-2 font-mono text-[10.5px] text-[#141414]">
              <span className="truncate">{node.detail}</span>
            </span>
          ) : null}
          {expandable ? (
            <span className="flex size-4 shrink-0 items-center justify-center text-[#5C5752] transition-colors group-hover/chip:text-[#141414]">
              <ChevronDown
                className={`size-3 transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                  open ? "rotate-0" : "-rotate-90"
                }`}
              />
            </span>
          ) : null}
        </button>
      </div>

      {expandable && open ? (
        <div className="ai-trace-expand" style={{ paddingLeft: isThought ? 48 : 56 }}>
          {isThought ? (
            <div
              ref={viewportRef}
              className="max-h-[168px] overflow-y-auto py-1 pr-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              style={{
                maxHeight: THOUGHT_MAX_H,
                WebkitMaskImage: mask,
                maskImage: mask,
              }}
            >
              <div className="flex flex-col gap-1 border-l border-[#EAE6E0] pl-3">
                {lines.map((line, i) => (
                  <p
                    key={i}
                    className="m-0 text-[12px] leading-[19px] text-[#5C5752]"
                  >
                    {line}
                  </p>
                ))}
              </div>
            </div>
          ) : (
            <div className="my-1 space-y-2">
              {lines.length > 0 ? (
                <div className="rounded-lg border border-[#EAE6E0] bg-[#F7F5F2] px-3 py-2 font-mono text-[11px] leading-[18px] text-[#141414]">
                  {lines.map((line, i) => (
                    <div key={i} className="truncate">
                      {line}
                    </div>
                  ))}
                </div>
              ) : null}
              {mediaLinks.length > 0 ? (
                <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4">
                  {mediaLinks.map((img) => (
                    <button
                      key={img.url}
                      type="button"
                      onClick={() => onOpenImage?.({ url: img.url, name: img.title })}
                      aria-label={`Buka pratinjau ${img.title}`}
                      className="group relative aspect-[4/5] w-full cursor-pointer overflow-hidden rounded-lg border border-[#EAE6E0] bg-[#F7F5F2] text-left focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#BE2930]/60"
                    >
                      <img
                        src={img.url}
                        alt={img.title}
                        loading="lazy"
                        className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                      />
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
});

export const AiThinkingTrace = memo(function AiThinkingTrace({
  nodes,
  isWorking = false,
  totalElapsedMs,
  onOpenImage,
}: {
  nodes: ChatTraceNode[];
  isWorking?: boolean;
  totalElapsedMs?: number;
  onOpenImage?: (img: { url: string; name: string }) => void;
}) {
  const [manualExpanded, setManualExpanded] = useState<boolean | null>(null);
  const timerRef = useRef<HTMLSpanElement>(null);

  // Direct DOM timer mutation — zero React re-renders while AI is working.
  // Automatically pauses when the browser tab is hidden.
  useEffect(() => {
    if (!isWorking) return;
    const started = performance.now();
    let timerId: number | null = null;

    const writeElapsed = () => {
      const el = timerRef.current;
      if (!el) return;
      el.textContent = `${((performance.now() - started) / 1000).toFixed(1)}s`;
    };

    const startTick = () => {
      if (timerId !== null || document.hidden) return;
      writeElapsed();
      timerId = window.setInterval(writeElapsed, 150);
    };

    const stopTick = () => {
      if (timerId !== null) {
        window.clearInterval(timerId);
        timerId = null;
      }
    };

    const onVisibility = () => {
      if (document.hidden) stopTick();
      else startTick();
    };

    startTick();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stopTick();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [isWorking]);

  const staticMs = useMemo(() => {
    if (isWorking) return undefined;
    if (typeof totalElapsedMs === "number") return totalElapsedMs;
    const sum = nodes.reduce((acc, n) => acc + (n.durationMs ?? 0), 0);
    return sum > 0 ? sum : undefined;
  }, [isWorking, nodes, totalElapsedMs]);

  if (nodes.length === 0) return null;

  // Remember manual user toggle across working->done transition,
  // and keep trace readable when multiple reasoning/tool rounds stream in.
  const expanded = manualExpanded !== null ? manualExpanded : isWorking;
  const title = summarizeNodes(nodes, isWorking);

  return (
    <div className="flex w-full flex-col select-none">
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setManualExpanded((prev) => !(prev !== null ? prev : isWorking))}
        className="group flex h-[26px] w-fit max-w-full cursor-pointer items-center gap-1.5 rounded-md pr-2 text-left text-[12px] leading-[18px] text-[#5C5752] transition-colors hover:text-[#141414] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#BE2930]/60"
      >
        <span className="relative h-[18px] w-[22px] shrink-0">
          <ChevronDown
            aria-hidden="true"
            className="absolute size-3.5 text-[#5C5752] transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)]"
            style={{
              left: TRUNK_X - 7,
              top: 2,
              transform: `rotate(${expanded ? 0 : -90}deg)`,
            }}
          />
        </span>
        {isWorking ? (
          <span className="ai-working-shimmer truncate font-semibold">
            {title}
          </span>
        ) : (
          <span className="truncate font-normal">{title}</span>
        )}
        {isWorking ? (
          <span
            ref={timerRef}
            className="ml-1 shrink-0 font-mono text-[10.5px] tabular-nums text-[#5C5752]"
          >
            0.0s
          </span>
        ) : typeof staticMs === "number" ? (
          <span className="ml-1 shrink-0 font-mono text-[10.5px] tabular-nums text-[#5C5752]">
            {(staticMs / 1000).toFixed(1)}s
          </span>
        ) : null}
      </button>

      {expanded ? (
        <div className="ai-trace-expand flex flex-col pt-0.5">
          {nodes.map((node, idx) => (
            <TraceRow
              key={node.id}
              node={node}
              first={idx === 0}
              last={idx === nodes.length - 1}
              index={idx}
              defaultOpen={isWorking && node.type === "reasoning"}
              isWorking={isWorking}
              onOpenImage={onOpenImage}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
});
