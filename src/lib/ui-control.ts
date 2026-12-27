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
  "profil",
];

// ponytail: in-memory UI command queue (max 40) scoped by optional profileId — local studio; swap to Redis/SQLite if multi-node needed.
interface ScopedUiCommand extends StudioUiCommand {
  profileId?: string;
}
const queue: ScopedUiCommand[] = [];
const MAX_QUEUE = 40;

let lastCmdMs = 0;
let cmdSeq = 0;

export function pushUiCommand(
  cmd: Omit<StudioUiCommand, "id" | "createdAt">,
  profileId?: string,
): StudioUiCommand {
  const nowMs = Date.now();
  if (nowMs <= lastCmdMs) {
    cmdSeq += 1;
  } else {
    lastCmdMs = nowMs;
    cmdSeq = 0;
  }
  const ts = new Date(lastCmdMs).toISOString();
  const id = `cmd_${lastCmdMs}_${String(cmdSeq).padStart(3, "0")}_${Math.random().toString(36).slice(2, 6)}`;
  const createdAt =
    cmdSeq > 0 ? `${ts.slice(0, -1)}${String(cmdSeq).padStart(3, "0")}Z` : ts;
  const entry: ScopedUiCommand = {
    id,
    createdAt,
    ...cmd,
    profileId,
  };
  queue.push(entry);
  if (queue.length > MAX_QUEUE) {
    queue.splice(0, queue.length - MAX_QUEUE);
  }
  return { id: entry.id, createdAt: entry.createdAt, action: entry.action, target: entry.target, payload: entry.payload };
}

export function getUiCommandsSince(sinceIso?: string | null, profileId?: string): StudioUiCommand[] {
  const scoped = queue.filter((c) => !c.profileId || !profileId || c.profileId === profileId);
  const list = !sinceIso ? scoped.slice(-5) : scoped.filter((c) => c.createdAt > sinceIso);
  return list.map(({ id, createdAt, action, target, payload }) => ({ id, createdAt, action, target, payload }));
}

export function clearUiCommands(): void {
  queue.length = 0;
}
