import "server-only";
import type { StudioModule, StudioUiCommand } from "@/types/studio";

export const ALLOWED_MODULES: StudioModule[] = [
  "beranda",
  "performa",
  "brief",
  "uji",
  "panduan",
  "radar",
  "review",
  "chat",
];

// ponytail: in-memory UI command queue (max 30) — local single-user studio; swap to Redis/SQLite if multi-tab sync needed.
const queue: StudioUiCommand[] = [];
const MAX_QUEUE = 30;

let lastCmdMs = 0;
let cmdSeq = 0;

export function pushUiCommand(
  cmd: Omit<StudioUiCommand, "id" | "createdAt">,
): StudioUiCommand {
  const nowMs = Date.now();
  if (nowMs <= lastCmdMs) {
    cmdSeq += 1;
  } else {
    lastCmdMs = nowMs;
    cmdSeq = 0;
  }
  // Keep strict monotonic ISO timestamp across same-ms or clock-skew calls
  const ts = new Date(lastCmdMs).toISOString();
  const id = `cmd_${lastCmdMs}_${String(cmdSeq).padStart(3, "0")}_${Math.random().toString(36).slice(2, 6)}`;
  const createdAt =
    cmdSeq > 0 ? `${ts.slice(0, -1)}${String(cmdSeq).padStart(3, "0")}Z` : ts;
  const entry: StudioUiCommand = {
    id,
    createdAt,
    ...cmd,
  };
  queue.push(entry);
  if (queue.length > MAX_QUEUE) {
    queue.splice(0, queue.length - MAX_QUEUE);
  }
  return entry;
}

export function getUiCommandsSince(sinceIso?: string | null): StudioUiCommand[] {
  if (!sinceIso) return queue.slice(-5);
  return queue.filter((c) => c.createdAt > sinceIso);
}

export function clearUiCommands(): void {
  queue.length = 0;
}
