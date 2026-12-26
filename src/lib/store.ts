import "server-only";
import { promises as fs } from "node:fs";
import path from "node:path";
import archiveRaw from "@/data/archive-posts.json";
import { SEED_STORE } from "@/data/seed";
import type { ArchivePost, ReviewProject, StudioSettings, StudioStore } from "@/types/studio";

const STORE_PATH = path.join(process.cwd(), "data", "studio-store.json");
let mutationQueue: Promise<unknown> = Promise.resolve();

export function getArchivePosts(): ArchivePost[] {
  return archiveRaw as ArchivePost[];
}

export async function readStore(): Promise<StudioStore> {
  try {
    const raw = await fs.readFile(STORE_PATH, "utf8");
    const parsed = JSON.parse(raw) as StudioStore;
    if (!parsed || !Array.isArray(parsed.projects) || !parsed.settings) {
      throw new Error("Struktur studio-store.json tidak valid.");
    }
    return parsed;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === "ENOENT") {
      const seed = structuredClone(SEED_STORE);
      await writeStore(seed);
      return seed;
    }
    // Backup corrupted store instead of silently wiping user data.
    try {
      const backup = `${STORE_PATH}.corrupt-${Date.now()}.bak`;
      await fs.copyFile(STORE_PATH, backup);
    } catch {
      // Ignore if unreadable
    }
    throw err;
  }
}

export async function writeStore(store: StudioStore): Promise<void> {
  await fs.mkdir(path.dirname(STORE_PATH), { recursive: true });
  const tmp = `${STORE_PATH}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.tmp`;
  try {
    await fs.writeFile(tmp, JSON.stringify(store, null, 2), "utf8");
    await fs.rename(tmp, STORE_PATH);
  } catch (err) {
    await fs.unlink(tmp).catch(() => {});
    throw err;
  }
}

export function withStoreLock<T>(fn: () => Promise<T>): Promise<T> {
  const next = mutationQueue.then(fn, fn);
  mutationQueue = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

export async function getProjectById(id: string): Promise<ReviewProject | null> {
  const store = await readStore();
  return store.projects.find((p) => p.id === id) ?? null;
}

export async function updateSettings(partial: Partial<StudioSettings>): Promise<StudioSettings> {
  return withStoreLock(async () => {
    const store = await readStore();
    store.settings = {
      ...store.settings,
      ...partial,
    };
    await writeStore(store);
    return store.settings;
  });
}
