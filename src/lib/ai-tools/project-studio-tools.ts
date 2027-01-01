import "server-only";
import { assertCanMutateProject } from "@/lib/auth";
import { isValidProjectId } from "@/lib/format";
import { listStoryboardScenes, MAX_SAFE_DURATION_SEC } from "@/lib/sqlite";
import { curateAndSaveMoodboardWeb } from "@/lib/moodboard-ai-service";
import {
  generateProjectStoryboardFrame,
  reviseProjectBrief,
  reviseProjectStoryboardOrShotlist,
} from "@/lib/storyboard-ai-service";
import { getProjectById } from "@/lib/store";
import { compactTraceLinks, makeTraceLink } from "./helpers";
import type { ChatTraceNode, PublicUserProfile, StudioUiCommand } from "@/types/studio";
import type { AiToolDefinition } from "./types";

const RATE_WINDOW_MS = 60_000;
const studioToolRateBuckets = new Map<string, number[]>();
const activeProjectLocks = new Set<string>();

function consumeToolQuota(key: string, maxPerMin: number, cost = 1): boolean {
  const now = Date.now();
  if (studioToolRateBuckets.size > 200) {
    for (const [k, ts] of studioToolRateBuckets) {
      const kept = ts.filter((t) => now - t < RATE_WINDOW_MS);
      if (kept.length === 0) studioToolRateBuckets.delete(k);
      else studioToolRateBuckets.set(k, kept);
    }
  }
  const recent = (studioToolRateBuckets.get(key) ?? []).filter((t) => now - t < RATE_WINDOW_MS);
  if (recent.length + cost > maxPerMin) return false;
  for (let i = 0; i < cost; i++) recent.push(now);
  studioToolRateBuckets.set(key, recent);
  return true;
}

export const PROJECT_STUDIO_TOOL_DEFINITIONS: AiToolDefinition[] = [
  {
    type: "function",
    function: {
      name: "curate_moodboard",
      description:
        "Kurasi moodboard web-first untuk proyek (palet warna, tipografi/catatan, dan foto referensi Pinterest/web) langsung ke database proyek tanpa render PDF otomatis. Jika proyek terkunci (`activeProjectId`), hanya bisa menarget proyek itu.",
      parameters: {
        type: "object",
        properties: {
          projectId: { type: "string", description: "ID proyek target (opsional jika activeProjectId sudah terkunci)." },
          prompt: { type: "string", description: "Arahan vibe/gaya tambahan untuk kurasi moodboard." },
          targetCount: { type: "number", description: "Jumlah foto referensi (1–30). Kosongkan agar otomatis mengikuti jumlah scene." },
          replaceExisting: { type: "boolean", description: "Jika true, ganti item non-PDF lama setelah kurasi baru selesai." },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "update_project_brief_storyboard",
      description:
        "Perbarui brief, storyboard, atau susun shotlist hierarkis Scene → Shot untuk proyek (tiap scene wajib 2–4 variasi shot dengan shotSize/movement berbeda; mendukung writeMode replace/append). Untuk menimpa seluruh baris (replace), wajib set confirmReplace=true hanya bila user sudah setuju.",
      parameters: {
        type: "object",
        properties: {
          projectId: { type: "string", description: "ID proyek target (opsional jika activeProjectId sudah terkunci)." },
          target: {
            type: "string",
            enum: ["brief", "storyboard", "shotlist"],
            description: "Bagian yang diperbarui: brief, storyboard, atau shotlist (hierarki Scene → Shot).",
          },
          prompt: { type: "string", description: "Instruksi rinci pembaruan brief/storyboard/shotlist." },
          syncStoryboard: { type: "boolean", description: "Jika target=brief, sinkronkan ke scene storyboard." },
          targetDurationSec: { type: "number", description: "Target total durasi video dalam detik (opsional, bebas s/d 86400)." },
          writeMode: {
            type: "string",
            enum: ["replace", "append"],
            description: "replace untuk ganti semua baris (destruktif), append untuk tambah batch lanjutan di akhir.",
          },
          confirmReplace: {
            type: "boolean",
            description: "Wajib true jika writeMode=replace dan user sudah eksplisit menyetujui penggantian baris lama.",
          },
        },
        required: ["target", "prompt"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "generate_storyboard_frame",
      description:
        "Generate visual frame AI (sketsa storyboard, editorial, flat GSM, atau free style) untuk satu scene/shot pada proyek. sceneId WAJIB memakai ID asli (`sb_...`) dari get_project_detail atau hasil update_project_brief_storyboard — jangan menebak label seperti Sc1-Sh1.",
      parameters: {
        type: "object",
        properties: {
          projectId: { type: "string", description: "ID proyek target (opsional jika activeProjectId sudah terkunci)." },
          sceneId: { type: "string", description: "ID asli scene/shot di proyek (mis. sb_... dari get_project_detail)." },
          prompt: { type: "string", description: "Prompt visual tambahan (opsional)." },
          style: {
            type: "string",
            enum: ["storyboard", "editorial", "flat", "free"],
            description: "Gaya visual frame (bawaan storyboard sketsa hitam-putih).",
          },
          aspect: {
            type: "string",
            enum: ["4:5", "9:16", "1:1", "16:9"],
            description: "Rasio aspek gambar (opsional).",
          },
        },
        required: ["sceneId"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "generate_storyboard_frames_batch",
      description:
        "Generate visual frame AI secara batch untuk SELURUH shot yang belum punya frameUrl (atau daftar sceneIds tertentu). Wajib dipakai saat user meminta 'lengkapi storyboard', 'lengkapi semua', atau 'generate semua frame storyboard' agar tidak berhenti di 2–3 shot kunci saja.",
      parameters: {
        type: "object",
        properties: {
          projectId: { type: "string", description: "ID proyek target (opsional jika activeProjectId sudah terkunci)." },
          sceneIds: {
            type: "array",
            items: { type: "string" },
            description: "Opsional daftar ID asli scene/shot (`sb_...`). Kosongkan untuk men-generate semua shot yang belum punya frame.",
          },
          prompt: { type: "string", description: "Arahan visual global tambahan untuk semua shot (opsional)." },
          style: {
            type: "string",
            enum: ["storyboard", "editorial", "flat", "free"],
            description: "Gaya visual frame (bawaan storyboard sketsa hitam-putih).",
          },
          aspect: {
            type: "string",
            enum: ["4:5", "9:16", "1:1", "16:9"],
            description: "Rasio aspek gambar (opsional, bawaan ikut format proyek).",
          },
          overwrite: {
            type: "boolean",
            description: "Jika true, timpa shot yang sudah punya frame (bawaan false).",
          },
          limit: {
            type: "number",
            description: "Maksimum shot yang di-generate dalam 1 batch (bawaan 20, maks 40).",
          },
        },
      },
    },
  },
];

export const PROJECT_STUDIO_TOOL_NAMES = new Set(
  PROJECT_STUDIO_TOOL_DEFINITIONS.map((d) => d.function.name),
);

export interface ProjectStudioToolResult {
  result: unknown;
  traceNode: ChatTraceNode;
  suggestedAction?: {
    type: StudioUiCommand["action"];
    target?: StudioUiCommand["target"];
    payload?: string;
    label: string;
  };
}

export async function executeProjectStudioTool(
  name: string,
  args: Record<string, unknown>,
  options: {
    activeProfile?: PublicUserProfile;
    activeProjectId?: string;
    signal?: AbortSignal;
  },
): Promise<ProjectStudioToolResult> {
  const started = Date.now();
  if (!options.activeProfile) {
    throw new Error("Profil aktif tidak ditemukan. Silakan masuk terlebih dahulu.");
  }

  const argProjectId =
    typeof args.projectId === "string" && args.projectId.trim() ? args.projectId.trim() : "";

  // Enforce strict scope lock: never allow silent cross-project override when a session locks a project
  if (options.activeProjectId && argProjectId && argProjectId !== options.activeProjectId) {
    throw new Error(
      `Sesi ini terkunci pada proyek ${options.activeProjectId}. Lepas atau ganti pilihan proyek di tombol "Pilih Proyek" untuk mengubah proyek lain.`,
    );
  }

  const rawProjectId = options.activeProjectId || argProjectId;
  if (!rawProjectId || !isValidProjectId(rawProjectId)) {
    throw new Error("projectId wajib ditentukan atau kunci proyek lewat pemilih Pilih Proyek terlebih dahulu.");
  }

  const project = await getProjectById(rawProjectId);
  if (!project) {
    throw new Error("Proyek tidak ditemukan.");
  }
  const authCheck = assertCanMutateProject(project, options.activeProfile);
  if (!authCheck.ok) {
    throw new Error(authCheck.error);
  }

  const profileId = options.activeProfile.id;

  if (name === "curate_moodboard") {
    if (!consumeToolQuota(`mb:${profileId}`, 6)) {
      throw new Error("Terlalu banyak kurasi moodboard dalam 1 menit. Tunggu sebentar lalu coba lagi.");
    }
    const lockKey = `mb:${project.id}`;
    if (activeProjectLocks.has(lockKey)) {
      throw new Error("Kurasi moodboard untuk proyek ini sedang berjalan.");
    }
    activeProjectLocks.add(lockKey);
    try {
      const prompt = typeof args.prompt === "string" ? args.prompt.trim().slice(0, 500) : undefined;
      const rawCount = args.targetCount !== undefined ? Number(args.targetCount) : undefined;
      const targetCount =
        rawCount !== undefined && Number.isFinite(rawCount) && rawCount >= 1
          ? Math.min(30, Math.floor(rawCount))
          : undefined;

      const replaceExisting = Boolean(args.replaceExisting);
      const { curated, createdItems } = await curateAndSaveMoodboardWeb({
        project,
        profile: options.activeProfile,
        prompt,
        targetCount,
        replaceExisting,
        signal: options.signal,
      });

      const createdImageItems = createdItems.filter((it) => it.kind === "image" && Boolean(it.url));
      const mediaLinks = compactTraceLinks(
        createdImageItems.map((it) =>
          makeTraceLink(it.title, it.url, {
            source: project.code,
            kind: "data",
            meta: it.note ? it.note.replace(/^Sumber:\s*/i, "").slice(0, 60) : "Moodboard",
            thumb: it.url,
            allowInternal: true,
          }),
        ),
        12,
      );

      return {
        result: {
          ok: true,
          projectId: project.id,
          projectCode: project.code,
          createdCount: createdItems.length,
          selectedImages: curated.images.length,
          paletteCount: curated.plan.palette.length,
          typographySubtitle: curated.plan.typographySubtitle,
          createdImages: createdImageItems.slice(0, 12).map((it) => ({
            title: it.title,
            url: it.url,
            sourceUrl: it.note ? it.note.replace(/^Sumber:\s*/i, "").trim() : "",
          })),
          note: "Moodboard disimpan web-first (tanpa auto-PDF) dan foto pratinjau sudah otomatis tampil di chat. User bisa klik Download PDF kapan saja di tab Moodboard.",
        },
        suggestedAction: {
          type: "navigate",
          target: "review",
          payload: `${project.id}?tab=moodboard`,
          label: `Buka Moodboard ${project.code}`,
        },
        traceNode: {
          id: `tool-mb-${Date.now()}`,
          type: "tool",
          label: `Kurasi Moodboard ${project.code}`,
          detail: `${curated.images.length} foto · ${curated.plan.palette.length} warna`,
          links: mediaLinks.length > 0 ? mediaLinks : undefined,
          status: "done",
          durationMs: Date.now() - started,
        },
      };
    } finally {
      activeProjectLocks.delete(lockKey);
    }
  }

  if (name === "update_project_brief_storyboard") {
    const target = String(args.target || "").trim();
    const prompt = typeof args.prompt === "string" ? args.prompt.trim().slice(0, 1500) : "";
    if (prompt.length < 3) {
      throw new Error("Instruksi prompt minimal 3 karakter.");
    }
    if (!consumeToolQuota(`sb:${profileId}`, 10)) {
      throw new Error("Terlalu banyak pembaruan brief/storyboard dalam 1 menit. Tunggu sebentar.");
    }
    const lockKey = `sb:${project.id}`;
    if (activeProjectLocks.has(lockKey)) {
      throw new Error("Pembaruan brief/storyboard untuk proyek ini sedang berjalan.");
    }
    activeProjectLocks.add(lockKey);
    try {

    if (target === "brief") {
      const out = await reviseProjectBrief({
        project,
        activeProfile: options.activeProfile,
        prompt,
        syncStoryboard: Boolean(args.syncStoryboard),
        signal: options.signal,
      });
      return {
        result: {
          ok: true,
          projectId: project.id,
          projectCode: project.code,
          target: "brief",
          model: out.model,
          sectionCount: out.project.briefDoc?.sections.length ?? 0,
          storyboardCount: out.storyboard.filter((s) => s.kind !== "pdf").length,
        },
        suggestedAction: {
          type: "navigate",
          target: "review",
          payload: `${project.id}?tab=brief`,
          label: `Buka Brief ${project.code}`,
        },
        traceNode: {
          id: `tool-brf-${Date.now()}`,
          type: "tool",
          label: `Perbarui Brief ${project.code}`,
          detail: `${out.project.briefDoc?.sections.length ?? 0} bagian · ${out.model}`,
          status: "done",
          durationMs: Date.now() - started,
        },
      };
    }

    if (target === "storyboard" || target === "shotlist") {
      const writeMode = args.writeMode === "append" ? "append" : "replace";
      const existingRows = listStoryboardScenes(project.id).filter((s) => s.kind !== "pdf").length;
      if (writeMode === "replace" && existingRows > 0 && args.confirmReplace !== true) {
        return {
          result: {
            ok: false,
            requiresConfirmation: true,
            projectId: project.id,
            projectCode: project.code,
            existingRows,
            message: `Proyek ${project.code} sudah memiliki ${existingRows} baris storyboard/shotlist. Minta konfirmasi user dulu apakah ingin menimpa (replace) semua baris lama atau menambah di akhir (append).`,
          },
          suggestedAction: {
            type: "navigate",
            target: "review",
            payload: project.id,
            label: `Tinjau ${project.code}`,
          },
          traceNode: {
            id: `tool-sl-${Date.now()}`,
            type: "tool",
            label: `Konfirmasi ${project.code}`,
            detail: `${existingRows} baris ada (replace ditahan)`,
            status: "done",
            durationMs: Date.now() - started,
          },
        };
      }

      const rawDur = args.targetDurationSec !== undefined ? Number(args.targetDurationSec) : null;
      const targetDurationSec =
        rawDur !== null && Number.isFinite(rawDur) && rawDur >= 1
          ? Math.min(MAX_SAFE_DURATION_SEC, rawDur)
          : null;

      const out = await reviseProjectStoryboardOrShotlist({
        project,
        activeProfile: options.activeProfile,
        mode: target === "shotlist" ? "generate_shotlist" : "revise_storyboard",
        prompt,
        targetDurationSec,
        writeMode,
        signal: options.signal,
      });
      const nonPdfScenes = out.storyboard.filter((s) => s.kind !== "pdf");
      return {
        result: {
          ok: true,
          projectId: project.id,
          projectCode: project.code,
          target,
          writeMode,
          model: out.model,
          countWritten: out.countWritten,
          totalDurationSec: out.totalDurationSec,
          totalRows: nonPdfScenes.length,
          scenes: nonPdfScenes.slice(0, 30).map((s) => ({
            id: s.id,
            sceneNumber: s.sceneNumber ?? s.order,
            shotNumber: s.shotNumber ?? 1,
            title: s.title,
            durationSec: s.durationSec,
          })),
        },
        suggestedAction: {
          type: "navigate",
          target: "review",
          payload: `${project.id}?tab=storyboard`,
          label: `Buka ${target === "shotlist" ? "Shotlist" : "Storyboard"} ${project.code}`,
        },
        traceNode: {
          id: `tool-sl-${Date.now()}`,
          type: "tool",
          label: `${target === "shotlist" ? "Shotlist" : "Storyboard"} ${project.code}`,
          detail: `${out.countWritten} baris (${writeMode}) · ${out.totalDurationSec}s`,
          status: "done",
          durationMs: Date.now() - started,
        },
      };
    }

    throw new Error("Target harus salah satu dari: brief, storyboard, shotlist.");
    } finally {
      activeProjectLocks.delete(lockKey);
    }
  }

  if (name === "generate_storyboard_frame") {
    const sceneId = typeof args.sceneId === "string" ? args.sceneId.trim() : "";
    if (!sceneId || !/^[a-z0-9_-]+$/i.test(sceneId)) {
      throw new Error("sceneId tidak valid. Panggil get_project_detail dulu lalu pakai field storyboard[].id (mis. sb_...).");
    }
    if (!consumeToolQuota(`img:${profileId}`, 45, 1)) {
      throw new Error("Terlalu banyak generate frame dalam 1 menit. Tunggu sebentar lalu coba lagi.");
    }
    const lockKey = `frm:${project.id}:${sceneId}`;
    if (activeProjectLocks.has(lockKey)) {
      throw new Error("Generate frame untuk shot ini sedang berjalan.");
    }
    activeProjectLocks.add(lockKey);
    try {
      const style =
        args.style === "editorial" || args.style === "flat" || args.style === "free"
          ? args.style
          : "storyboard";
      const aspect =
        args.aspect === "4:5" || args.aspect === "9:16" || args.aspect === "1:1" || args.aspect === "16:9"
          ? args.aspect
          : undefined;
      const out = await generateProjectStoryboardFrame({
        project,
        sceneId,
        prompt: typeof args.prompt === "string" ? args.prompt.trim().slice(0, 1500) : undefined,
        style,
        aspect,
        signal: options.signal,
      });
      const frameLinks = out.scene.frameUrl
        ? compactTraceLinks([
            makeTraceLink(out.scene.title, out.scene.frameUrl, {
              source: project.code,
              kind: "data",
              meta: `${style} · ${out.model}`,
              thumb: out.scene.frameUrl,
              allowInternal: true,
            }),
          ])
        : [];
      return {
        result: {
          ok: true,
          projectId: project.id,
          projectCode: project.code,
          sceneId: out.scene.id,
          frameUrl: out.scene.frameUrl,
          model: out.model,
        },
        suggestedAction: {
          type: "navigate",
          target: "review",
          payload: `${project.id}?tab=storyboard`,
          label: `Lihat Frame ${project.code}`,
        },
        traceNode: {
          id: `tool-frm-${Date.now()}`,
          type: "tool",
          label: `Frame ${out.scene.title.slice(0, 28)}`,
          detail: out.model,
          links: frameLinks.length > 0 ? frameLinks : undefined,
          status: "done",
          durationMs: Date.now() - started,
        },
      };
    } finally {
      activeProjectLocks.delete(lockKey);
    }
  }

  if (name === "generate_storyboard_frames_batch") {
    const lockKey = `frmb:${project.id}`;
    if (activeProjectLocks.has(lockKey)) {
      throw new Error("Batch generate frame untuk proyek ini sedang berjalan.");
    }
    activeProjectLocks.add(lockKey);
    try {
      const { listStoryboardScenes } = await import("@/lib/sqlite");
      const allScenes = listStoryboardScenes(project.id).filter((s) => s.kind !== "pdf");
      const overwrite = Boolean(args.overwrite);
      const limit = Math.min(40, Math.max(1, Math.floor(Number(args.limit) || 20)));
      const style =
        args.style === "editorial" || args.style === "flat" || args.style === "free"
          ? args.style
          : "storyboard";
      const aspect =
        args.aspect === "4:5" || args.aspect === "9:16" || args.aspect === "1:1" || args.aspect === "16:9"
          ? args.aspect
          : undefined;
      const globalPrompt =
        typeof args.prompt === "string" && args.prompt.trim()
          ? args.prompt.trim().slice(0, 1200)
          : undefined;

      const requestedIds = Array.isArray(args.sceneIds)
        ? Array.from(
            new Set(
              args.sceneIds
                .map((x) => (typeof x === "string" ? x.trim() : ""))
                .filter((id) => id && /^[a-z0-9_-]+$/i.test(id)),
            ),
          )
        : [];

      const candidates = requestedIds.length > 0
        ? allScenes.filter((s) => requestedIds.includes(s.id) && (overwrite || !s.frameUrl))
        : allScenes.filter((s) => overwrite || !s.frameUrl);

      const targets = candidates.slice(0, limit);
      if (targets.length > 0 && !consumeToolQuota(`img:${profileId}`, 45, targets.length)) {
        throw new Error("Kuota generate gambar sementara tercapai (maks 45 frame/menit). Tunggu sebentar lalu coba lagi.");
      }
      if (targets.length === 0) {
        return {
          result: {
            ok: true,
            projectId: project.id,
            projectCode: project.code,
            totalTargets: 0,
            generatedCount: 0,
            failedCount: 0,
            remainingWithoutFrame: allScenes.filter((s) => !s.frameUrl).length,
            note: "Semua shot target sudah memiliki frameUrl. Set overwrite=true jika ingin mengganti.",
          },
          suggestedAction: {
            type: "navigate",
            target: "review",
            payload: `${project.id}?tab=storyboard`,
            label: `Lihat Frame ${project.code}`,
          },
          traceNode: {
            id: `tool-frmb-${Date.now()}`,
            type: "tool",
            label: `Batch Frame ${project.code}`,
            detail: "0 shot baru · semua sudah ada",
            status: "done",
            durationMs: Date.now() - started,
          },
        };
      }

      const generated: Array<{ sceneId: string; title: string; frameUrl: string; model: string }> = [];
      const failed: Array<{ sceneId: string; title: string; error: string }> = [];
      let cursor = 0;
      const concurrency = Math.min(3, targets.length);
      const workers = Array.from({ length: concurrency }, async () => {
        while (cursor < targets.length) {
          if (options.signal?.aborted) break;
          const scene = targets[cursor++];
          try {
            const perPrompt = globalPrompt
              ? [scene.visual || scene.title, globalPrompt].filter(Boolean).join(". ")
              : undefined;
            const out = await generateProjectStoryboardFrame({
              project,
              sceneId: scene.id,
              prompt: perPrompt,
              style,
              aspect,
              signal: options.signal,
            });
            if (out.scene.frameUrl) {
              generated.push({
                sceneId: out.scene.id,
                title: out.scene.title,
                frameUrl: out.scene.frameUrl,
                model: out.model,
              });
            }
          } catch (err) {
            failed.push({
              sceneId: scene.id,
              title: scene.title,
              error: err instanceof Error ? err.message : "Gagal generate frame.",
            });
          }
        }
      });
      await Promise.all(workers);

      const refreshed = listStoryboardScenes(project.id).filter((s) => s.kind !== "pdf");
      const remainingWithoutFrame = refreshed.filter((s) => !s.frameUrl).length;
      const frameLinks = compactTraceLinks(
        generated.map((g) =>
          makeTraceLink(g.title, g.frameUrl, {
            source: project.code,
            kind: "data",
            meta: `${style} · ${g.model}`,
            thumb: g.frameUrl,
            allowInternal: true,
          }),
        ),
        40,
      );

      return {
        result: {
          ok: generated.length > 0 || failed.length === 0,
          projectId: project.id,
          projectCode: project.code,
          totalTargets: targets.length,
          generatedCount: generated.length,
          failedCount: failed.length,
          remainingWithoutFrame,
          generated,
          failed,
        },
        suggestedAction: {
          type: "navigate",
          target: "review",
          payload: `${project.id}?tab=storyboard`,
          label: `Lihat Frame ${project.code}`,
        },
        traceNode: {
          id: `tool-frmb-${Date.now()}`,
          type: "tool",
          label: `Batch Frame ${project.code}`,
          detail: `${generated.length}/${targets.length} dibuat${failed.length > 0 ? ` · ${failed.length} gagal` : ""}`,
          links: frameLinks.length > 0 ? frameLinks : undefined,
          status: generated.length === 0 && failed.length > 0 ? "error" : "done",
          durationMs: Date.now() - started,
        },
      };
    } finally {
      activeProjectLocks.delete(lockKey);
    }
  }

  throw new Error(`Project studio tool tidak dikenal: ${name}`);
}
