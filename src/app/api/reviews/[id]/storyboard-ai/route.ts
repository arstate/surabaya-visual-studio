import { NextResponse } from "next/server";
import { z } from "zod";
import { IMAGE_MODELS, type LocalImageModelOption } from "@/lib/ai";
import { assertCanMutateProject, getActiveProfile } from "@/lib/auth";
import { isValidProjectId } from "@/lib/format";
import { MAX_SAFE_DURATION_SEC } from "@/lib/sqlite";
import {
  generateProjectStoryboardFrame,
  reviseProjectBrief,
  reviseProjectStoryboardOrShotlist,
  StoryboardAiError,
} from "@/lib/storyboard-ai-service";
import { getProjectById } from "@/lib/store";

export const dynamic = "force-dynamic";

const SB_RATE_WINDOW_MS = 60_000;
const sbRateBuckets = new Map<string, number[]>();
const activeSbProjectLocks = new Set<string>();

function consumeStoryboardQuota(profileId: string, maxPerMin: number): boolean {
  const now = Date.now();
  if (sbRateBuckets.size > 200) {
    for (const [k, ts] of sbRateBuckets) {
      const alive = ts.filter((t) => now - t < SB_RATE_WINDOW_MS);
      if (alive.length === 0) sbRateBuckets.delete(k);
      else sbRateBuckets.set(k, alive);
    }
  }
  const recent = (sbRateBuckets.get(profileId) ?? []).filter((t) => now - t < SB_RATE_WINDOW_MS);
  if (recent.length >= maxPerMin) return false;
  recent.push(now);
  sbRateBuckets.set(profileId, recent);
  return true;
}

const requestSchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("generate_frame"),
    sceneId: z.string().trim().min(1).max(80).regex(/^[a-z0-9_-]+$/i),
    prompt: z.string().trim().max(1500).optional(),
    model: z.enum(["auto", ...IMAGE_MODELS]).default("auto"),
    style: z.enum(["free", "storyboard", "editorial", "flat"]).default("storyboard"),
    aspect: z.enum(["4:5", "9:16", "1:1", "16:9"]).optional(),
  }),
  z.object({
    mode: z.literal("revise_storyboard"),
    prompt: z.string().trim().min(3, "Tulis instruksi revisi minimal 3 karakter.").max(1500),
    targetDurationSec: z.number().finite().min(1).max(MAX_SAFE_DURATION_SEC).nullable().optional(),
    writeMode: z.enum(["replace", "append"]).default("replace"),
  }),
  z.object({
    mode: z.literal("generate_shotlist"),
    prompt: z.string().trim().min(3, "Tulis arahan shotlist minimal 3 karakter.").max(1500),
    targetDurationSec: z.number().finite().min(1).max(MAX_SAFE_DURATION_SEC).nullable().optional(),
    writeMode: z.enum(["replace", "append"]).default("replace"),
  }),
  z.object({
    mode: z.literal("revise_brief"),
    prompt: z.string().trim().min(3, "Tulis instruksi revisi minimal 3 karakter.").max(1500),
    syncStoryboard: z.boolean().default(false),
  }),
]);

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const activeProfile = await getActiveProfile();
    if (!activeProfile) {
      return NextResponse.json(
        { ok: false, error: "Silakan masuk ke akun terlebih dahulu." },
        { status: 401 },
      );
    }
    const { id } = await context.params;
    if (!isValidProjectId(id)) {
      return NextResponse.json({ ok: false, error: "ID proyek tidak valid." }, { status: 400 });
    }
    const project = await getProjectById(id);
    if (!project) {
      return NextResponse.json({ ok: false, error: "Proyek tidak ditemukan." }, { status: 404 });
    }
    const authCheck = assertCanMutateProject(project, activeProfile);
    if (!authCheck.ok) {
      return NextResponse.json({ ok: false, error: authCheck.error }, { status: authCheck.status });
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ ok: false, error: "Format JSON tidak valid." }, { status: 400 });
    }
    const parsed = requestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: parsed.error.issues[0]?.message || "Permintaan tidak valid." },
        { status: 400 },
      );
    }

    const data = parsed.data;
    const isFrameGen = data.mode === "generate_frame";
    if (!consumeStoryboardQuota(activeProfile.id, isFrameGen ? 30 : 10)) {
      return NextResponse.json(
        { ok: false, error: "Batas permintaan AI storyboard tercapai. Tunggu sebentar lalu coba lagi." },
        { status: 429 },
      );
    }

    const lockKey = isFrameGen ? `frm:${project.id}:${data.sceneId}` : `sb:${project.id}`;
    if (activeSbProjectLocks.has(lockKey)) {
      return NextResponse.json(
        { ok: false, error: "Proses AI storyboard untuk proyek ini sedang berjalan." },
        { status: 429 },
      );
    }
    activeSbProjectLocks.add(lockKey);
    try {
      if (data.mode === "generate_frame") {
        const out = await generateProjectStoryboardFrame({
          project,
          sceneId: data.sceneId,
          prompt: data.prompt,
          model: data.model as LocalImageModelOption,
          style: data.style,
          aspect: data.aspect,
          signal: req.signal,
        });
        return NextResponse.json({ ok: true, ...out });
      }

      if (data.mode === "revise_storyboard" || data.mode === "generate_shotlist") {
        const out = await reviseProjectStoryboardOrShotlist({
          project,
          activeProfile,
          mode: data.mode,
          prompt: data.prompt,
          targetDurationSec: data.targetDurationSec,
          writeMode: data.writeMode,
          signal: req.signal,
        });
        return NextResponse.json({ ok: true, ...out });
      }

      const out = await reviseProjectBrief({
        project,
        activeProfile,
        prompt: data.prompt,
        syncStoryboard: data.syncStoryboard,
        signal: req.signal,
      });
      return NextResponse.json({ ok: true, ...out });
    } finally {
      activeSbProjectLocks.delete(lockKey);
    }
  } catch (err) {
    if (req.signal.aborted) {
      return NextResponse.json({ ok: false, error: "Permintaan dibatalkan." }, { status: 499 });
    }
    if (err instanceof StoryboardAiError) {
      return NextResponse.json({ ok: false, error: err.message }, { status: err.statusCode });
    }
    console.error("[storyboard-ai] unexpected error:", err);
    return NextResponse.json(
      { ok: false, error: "Gagal memproses permintaan AI storyboard." },
      { status: 500 },
    );
  }
}
