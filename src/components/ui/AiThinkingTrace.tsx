"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Brain, ChevronDown, Database, Wrench } from "lucide-react";
import type { ChatTraceNode } from "@/types/studio";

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
    const active = nodes[nodes.length - 1];
    if (active?.type === "reasoning") return "Berpikir…";
    if (active?.type === "data") return "Membaca data @surabaya…";
    return "Memproses…";
  }
  const dataCount = nodes.filter((n) => n.type === "data").length;
  const hasThought = nodes.some((n) => n.type === "reasoning");
  const actionCount = nodes.filter((n) => n.type === "action").length;
  const toolCount = nodes.filter((n) => n.type === "tool").length;
  const parts: string[] = [];
  if (dataCount > 0) parts.push(`${dataCount} sumber data`);
  if (toolCount > 0) parts.push(`${toolCount} mode`);
  if (actionCount > 0) parts.push(`${actionCount} navigasi`);
  if (parts.length === 0) return hasThought ? "Selesai berpikir" : "Selesai diperiksa";
  return `Cek ${parts.join(" · ")}`;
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
  const stroke = failed ? "#BE2930" : "#35322D";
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
  const cls = `size-3.5 shrink-0 ${failed ? "text-[#EF844F]" : "text-[#9E988F]"}`;
  if (type === "reasoning") return <Brain className={cls} aria-hidden="true" />;
  if (type === "data") return <Database className={cls} aria-hidden="true" />;
  if (type === "action") return <ArrowRight className={cls} aria-hidden="true" />;
  return <Wrench className={cls} aria-hidden="true" />;
}

function TraceRow({
  node,
  first,
  last,
  index,
  defaultOpen,
}: {
  node: ChatTraceNode;
  first: boolean;
  last: boolean;
  index: number;
  defaultOpen: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const viewportRef = useRef<HTMLDivElement>(null);
  const isThought = node.type === "reasoning";
  const isRunning = node.status === "running";
  const failed = node.status === "error";
  const lines = node.lines ?? [];
  const expandable = lines.length > 0;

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
        animation: "agent-row-in 420ms cubic-bezier(0.16,1,0.3,1) both",
        animationDelay: `${70 + index * 70}ms`,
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
          <span
            aria-hidden="true"
            className="size-3 animate-spin rounded-full border-[1.5px] border-[#4A463F] border-t-[#F6BA42]"
          />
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
                ? "text-[#EF844F]"
                : expandable
                  ? "text-[#A8A39B] group-hover/chip:text-[#F4F1EC]"
                  : "text-[#A8A39B]"
            }`}
          >
            {node.label}
          </span>
          {secs ? (
            <span className="shrink-0 font-mono text-[10.5px] tabular-nums text-[#7C776F]">
              {secs}
            </span>
          ) : null}
          {node.detail ? (
            <span className="inline-flex h-[20px] min-w-0 max-w-[56%] shrink items-center overflow-hidden rounded-[5px] bg-[#24221F] px-2 font-mono text-[10.5px] text-[#D8D3CA]">
              <span className="truncate">{node.detail}</span>
            </span>
          ) : null}
          {expandable ? (
            <span className="flex size-4 shrink-0 items-center justify-center text-[#7C776F] transition-colors group-hover/chip:text-[#E5E0D7]">
              <ChevronDown
                className={`size-3 transition-transform duration-[320ms] ease-[cubic-bezier(0.16,1,0.3,1)] ${
                  open ? "rotate-0" : "-rotate-90"
                }`}
              />
            </span>
          ) : null}
        </button>
      </div>

      {expandable ? (
        <div
          className={`grid transition-[grid-template-rows,opacity] duration-[360ms] ease-[cubic-bezier(0.16,1,0.3,1)] ${
            open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0 pointer-events-none"
          }`}
        >
          <div className="min-h-0 overflow-hidden">
            <div style={{ paddingLeft: isThought ? 48 : 56 }}>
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
                  <div className="flex flex-col gap-1 border-l border-[#2E2B27] pl-3">
                    {lines.map((line, i) => (
                      <p
                        key={i}
                        className="m-0 text-[12px] leading-[19px] text-[#B5AFA5]"
                        style={{ animation: "agent-fade 320ms cubic-bezier(0.16,1,0.3,1) both" }}
                      >
                        {line}
                      </p>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="my-1 rounded-lg border border-[#2B2925] bg-[#191816] px-3 py-2 font-mono text-[11px] leading-[18px] text-[#C4BEB4]">
                  {lines.map((line, i) => (
                    <div key={i} className="truncate">
                      {line}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function AiThinkingTrace({
  nodes,
  isWorking = false,
  totalElapsedMs,
}: {
  nodes: ChatTraceNode[];
  isWorking?: boolean;
  totalElapsedMs?: number;
}) {
  const [manualExpanded, setManualExpanded] = useState<boolean | null>(null);
  const [liveMs, setLiveMs] = useState(0);

  useEffect(() => {
    if (!isWorking) return;
    const started = Date.now();
    const timer = setInterval(() => setLiveMs(Date.now() - started), 100);
    return () => clearInterval(timer);
  }, [isWorking]);

  const totalMs = useMemo(() => {
    if (isWorking) return liveMs;
    if (typeof totalElapsedMs === "number") return totalElapsedMs;
    const sum = nodes.reduce((acc, n) => acc + (n.durationMs ?? 0), 0);
    return sum > 0 ? sum : undefined;
  }, [isWorking, liveMs, nodes, totalElapsedMs]);

  if (nodes.length === 0) return null;

  const expanded = manualExpanded !== null ? manualExpanded : isWorking;
  const title = summarizeNodes(nodes, isWorking);

  return (
    <div className="flex w-full flex-col select-none">
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setManualExpanded((prev) => !(prev !== null ? prev : isWorking))}
        className="group flex h-[26px] w-fit max-w-full cursor-pointer items-center gap-1.5 rounded-md pr-2 text-left text-[12px] leading-[18px] text-[#9E988F] transition-colors hover:text-[#F4F1EC] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#F6BA42]/60"
      >
        <span className="relative h-[18px] w-[22px] shrink-0">
          <ChevronDown
            aria-hidden="true"
            className="absolute size-3.5 text-[#9E988F] transition-transform duration-[320ms] ease-[cubic-bezier(0.16,1,0.3,1)]"
            style={{
              left: TRUNK_X - 7,
              top: 2,
              transform: `rotate(${expanded ? 0 : -90}deg)`,
            }}
          />
        </span>
        {isWorking ? (
          <span
            className="truncate bg-clip-text font-medium text-transparent motion-reduce:animate-none"
            style={{
              backgroundImage:
                "linear-gradient(100deg, #8F8A82 40%, #F4F1EC 50%, #8F8A82 60%)",
              backgroundSize: "220% 100%",
              animation: "agent-shimmer 2.8s linear infinite",
            }}
          >
            {title}
          </span>
        ) : (
          <span className="truncate font-normal">{title}</span>
        )}
        {typeof totalMs === "number" ? (
          <span className="ml-1 shrink-0 font-mono text-[10.5px] tabular-nums text-[#7C776F]">
            {(totalMs / 1000).toFixed(1)}s
          </span>
        ) : null}
      </button>

      <div
        className={`grid transition-[grid-template-rows,opacity] duration-[380ms] ease-[cubic-bezier(0.16,1,0.3,1)] ${
          expanded ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0 pointer-events-none"
        }`}
      >
        <div className="min-h-0 overflow-hidden">
          <div className="flex flex-col pt-0.5">
            {nodes.map((node, idx) => (
              <TraceRow
                key={node.id}
                node={node}
                first={idx === 0}
                last={idx === nodes.length - 1}
                index={idx}
                defaultOpen={isWorking && node.type === "reasoning"}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
