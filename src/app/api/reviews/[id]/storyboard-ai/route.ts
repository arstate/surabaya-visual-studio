import { mkdirSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  askLocalAiJson,
  generateLocalAiImage,
  IMAGE_MODELS,
  type LocalImageModelOption,
} from "@/lib/ai";
import { getActiveProfile } from "@/lib/auth";
import { PROJECT_KIND_META, sanitizeBriefHtml, stripHtmlToText } from "@/lib/brief-doc";
import { sniffImageExt } from "@/lib/file-magic";
import { isValidProjectId } from "@/lib/format";
import { buildLocalBrief } from "@/lib/heuristics";
import {
  getStoryboardSceneById,
  insertStoryboardScene,
  listStoryboardScenes,
  updateStoryboardScene,
} from "@/lib/sqlite";
import { getProjectById, readStore, withStoreLock, writeStore } from "@/lib/store";
import type { BriefAccent, BriefDocument } from "@/types/studio";

export const dynamic = "force-dynamic";

const MEDIA_ROOT = path.join(process.cwd(), "data", "media");

const STYLE_PROMPTS: Record<string, string> = {
  free: "",
  storyboard: "",
  editorial:
    "Style: crisp documentary editorial photography in Surabaya Indonesia, authentic natural lighting, vivid yet balanced colors, realistic atmosphere, no watermark, no random gibberish text.",
  flat:
    "Style: modern flat vector editorial illustration inspired by Surabaya civic design, crisp geometric shapes, warm cream background accents with crimson red #BE2930 and golden yellow #F6BA42 highlights, no watermark.",
};

const ORIENTATION_LABELS: Record<"4:5" | "9:16" | "1:1" | "16:9", string> = {
  "9:16": "vertical 9:16",
  "4:5": "vertical 4:5",
  "1:1": "square 1:1",
  "16:9": "horizontal 16:9 widescreen",
};

function buildStoryboardStylePrefix(aspect: "4:5" | "9:16" | "1:1" | "16:9"): string {
  const orientation = ORIENTATION_LABELS[aspect];
  return `Single standalone full-bleed ${orientation} rough messy scribble storyboard outline sketch (no grid, no frame border, no margins). Strictly PURE BLACK ink outline lines on SOLID PURE WHITE paper (#FFFFFF) ONLY — 75% blank empty white paper background, sparse loose hand-drawn pen scribbles only. ABSOLUTE MONOCHROME: ZERO red, ZERO yellow, ZERO orange, ZERO blue, ZERO green, ZERO color, ZERO gray wash, ZERO dark sky, ZERO black fill, ZERO white-on-black strokes, ZERO shading, ZERO hatching. Ignore any night, dark, rain, or lighting mood words — draw ONLY minimal rough black ink outlines on solid white paper. ZERO text, ZERO words, ZERO letters, ZERO banners with text, ZERO labels, ZERO numbers anywhere. CRITICAL FACE RULE: Every single person (adults and children) MUST have an identical blank oval head with ONLY two tiny black dot eyes and one simple curved line for a smile—strictly NO nose, NO eyebrows, NO teeth, NO eyelashes, NO anime or cartoon face detail. Simple stickman / rough scribble bodies with thick uneven overlapping black ink lines, NO detailed clothing folds or realistic textures.`;
}

function sanitizeStoryboardScenePrompt(raw: string): string {
  return raw
    .replace(/#[0-9a-f]{3,8}\b/gi, "")
    .replace(/\b(?:clean\s+lower-third|lower-third|pill\s+tag|subtitle\s*:|on-screen\s+text\s*:|badge\s+\S+|teks\s+di\s+zona\s+aman[^.,;]*|overlay\s+gelap[^.,;]*|aksen\s+garis\s+kuning[^.,;]*|warna\s+(?:merah|kuning|oranye|biru|hijau|gelap|terang|emas)[^.,;]*)/gi, "")
    .replace(/\b(?:di\s+malam\s+hari|malam\s+hari|suasana\s+gelap|gelap\s+tipis|gelap|lampu\s+sorot|pencahayaan|bayangan|siluet|dramatis|cinematic|whip\s+pan|split\s+cut|nighttime|dark\s+sky|spotlight|dramatic\s+lighting)\b/gi, "")
    .replace(/\b(?:reading|bertuliskan|tulisan|angka)\s*:\s*["“][^"”]*["”]/gi, "")
    .replace(/["“][^"”]{1,80}["”]/g, "")
    .replace(/\s+/g, " ")
    .replace(/\s+([.,;!?])/g, "$1")
    .trim();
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
  }),
  z.object({
    mode: z.literal("revise_brief"),
    prompt: z.string().trim().min(3, "Tulis instruksi revisi minimal 3 karakter.").max(1500),
    syncStoryboard: z.boolean().default(false),
  }),
]);

function safeUnlinkLocalMedia(projectId: string, url?: string | null) {
  const prefix = `/api/media/${encodeURIComponent(projectId)}/`;
  if (!url || !url.startsWith(prefix)) return;
  const filename = path.basename(url);
  if (!/^[a-z0-9-]+\.(png|jpg|webp|gif|pdf)$/i.test(filename)) return;
  try {
    unlinkSync(path.join(MEDIA_ROOT, path.basename(projectId), filename));
  } catch {
    // ignore missing file
  }
}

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

    if (data.mode === "generate_frame") {
      const scene = getStoryboardSceneById(id, data.sceneId);
      if (!scene) {
        return NextResponse.json({ ok: false, error: "Scene tidak ditemukan." }, { status: 404 });
      }
      const basePrompt = data.prompt?.trim() || scene.visual.trim() || scene.title.trim();
      const aspect = data.aspect ?? (project.format === "9:16" ? "9:16" : "4:5");
      const finalPrompt =
        data.style === "storyboard"
          ? `${buildStoryboardStylePrefix(aspect)} Scene: ${
              sanitizeStoryboardScenePrompt(basePrompt) ||
              sanitizeStoryboardScenePrompt(scene.title) ||
              "simple stickman character in Surabaya setting"
            }`.slice(0, 2000)
          : [
              `Scene: ${scene.title}.`,
              basePrompt,
              scene.onScreenText ? `Context/mood cue (avoid garbled text): ${scene.onScreenText}` : "",
              STYLE_PROMPTS[data.style] || "",
            ]
              .filter(Boolean)
              .join("\n")
              .slice(0, 2000);

      const gen = await generateLocalAiImage({
        prompt: finalPrompt,
        model: data.model as LocalImageModelOption,
        aspect,
        signal: req.signal,
      });

      const ext =
        sniffImageExt(gen.buffer) ||
        (gen.mime === "image/jpeg" ? "jpg" : gen.mime === "image/webp" ? "webp" : "png");
      const projectDir = path.join(MEDIA_ROOT, path.basename(id));
      mkdirSync(projectDir, { recursive: true });
      const storedName = `sb-ai-${randomUUID().slice(0, 12)}.${ext}`;
      writeFileSync(path.join(projectDir, storedName), gen.buffer);
      const nextUrl = `/api/media/${encodeURIComponent(id)}/${storedName}`;

      const prevUrl = scene.frameUrl;
      const updated = updateStoryboardScene(id, scene.id, { frameUrl: nextUrl });
      if (prevUrl && prevUrl !== nextUrl && prevUrl.includes("/sb-ai-")) {
        safeUnlinkLocalMedia(id, prevUrl);
      }

      return NextResponse.json({
        ok: true,
        model: gen.model,
        rotatedFrom: gen.rotatedFrom,
        scene: updated,
        storyboard: listStoryboardScenes(id),
      });
    }

    if (data.mode === "revise_storyboard") {
      const store = await readStore();
      const currentScenes = listStoryboardScenes(id).filter((s) => s.kind !== "pdf");
      const briefSummary = project.briefDoc
        ? project.briefDoc.sections
            .map((s) => `[${s.label}] ${s.title}: ${stripHtmlToText(s.html).slice(0, 240)}`)
            .join("\n")
        : "";

      const sys = [
        "Anda sutradara storyboard senior Bidang IKP Diskominfo Kota Surabaya (@surabaya).",
        "Balas HANYA JSON valid tanpa markdown fence, bahasa Indonesia ringkas & praktis.",
        'Skema wajib: {"scenes":[{"title":"","durationSec":4,"visual":"","onScreenText":"","voiceover":""}]}',
        "Maksimal 10 scene. Deskripsi visual harus konkret, jelas framing & lighting sehingga siap dipakai sebagai prompt gambar.",
      ].join(" ");
      const user = [
        `Proyek: ${project.title} (${project.formatLabel})`,
        briefSummary ? `Brief:\n${briefSummary}` : "",
        `Storyboard saat ini (${currentScenes.length} scene):\n${JSON.stringify(
          currentScenes.map((s) => ({
            order: s.order,
            title: s.title,
            durationSec: s.durationSec,
            visual: s.visual,
            onScreenText: s.onScreenText || "",
            voiceover: s.voiceover || "",
          })),
        )}`,
        `Instruksi revisi user:\n${data.prompt}`,
      ]
        .filter(Boolean)
        .join("\n\n");

      const aiRes = await askLocalAiJson<{
        scenes?: Array<{
          title?: string;
          durationSec?: number;
          visual?: string;
          onScreenText?: string;
          voiceover?: string;
        }>;
      }>(sys, user, store.settings.preferredAiMode, "medium", { tier: "balanced" });

      const revised = Array.isArray(aiRes?.data?.scenes) ? aiRes!.data!.scenes! : [];
      if (revised.length === 0) {
        return NextResponse.json(
          { ok: false, error: "AI belum mengembalikan hasil revisi storyboard yang valid. Coba ulangi dengan prompt lebih jelas." },
          { status: 502 },
        );
      }

      revised.slice(0, 12).forEach((sc, idx) => {
        const cleanTitle = String(sc.title || `Scene ${idx + 1}`).trim().slice(0, 120);
        const cleanVisual = String(sc.visual || "Visual adegan.").trim().slice(0, 1000);
        const cleanDur = Math.max(0.5, Math.min(300, Number(sc.durationSec) || 4));
        const cleanOnScreen = sc.onScreenText ? String(sc.onScreenText).trim().slice(0, 400) : "";
        const cleanVo = sc.voiceover ? String(sc.voiceover).trim().slice(0, 1000) : "";
        const existing = currentScenes[idx];
        if (existing) {
          updateStoryboardScene(id, existing.id, {
            title: cleanTitle,
            durationSec: cleanDur,
            visual: cleanVisual,
            onScreenText: cleanOnScreen,
            voiceover: cleanVo,
            status: "revisi",
          });
        } else {
          insertStoryboardScene(id, {
            title: cleanTitle,
            durationSec: cleanDur,
            visual: cleanVisual,
            onScreenText: cleanOnScreen || undefined,
            voiceover: cleanVo || undefined,
            status: "draft",
            createdById: activeProfile.id,
            createdBy: activeProfile.name,
            createdByAvatar: activeProfile.avatarPath || undefined,
          });
        }
      });

      return NextResponse.json({
        ok: true,
        model: aiRes?.model,
        storyboard: listStoryboardScenes(id),
      });
    }

    // mode === "revise_brief"
    const storeSnapshot = await readStore();
    const curDoc = project.briefDoc;
    const sys = [
      "Anda editor senior Bidang IKP Diskominfo Kota Surabaya (@surabaya).",
      "Balas HANYA JSON valid tanpa markdown fence, bahasa Indonesia santai-profesional khas Surabaya.",
      'Skema wajib: {"title":"","caption":"","sections":[{"label":"","title":"","accent":"red"|"yellow"|"mint"|"orange"|"green","html":""}],"hashtags":["#BanggaSurabaya","#Surabaya"]}',
      "Gunakan HTML sederhana aman hanya <p>, <strong>, <em>, <ul>, <li>, <br>. Maksimal 8 section.",
    ].join(" ");
    const user = [
      `Judul proyek: ${project.title} (${project.formatLabel})`,
      `Kategori: ${curDoc?.category || "A"}`,
      curDoc
        ? `Brief saat ini:\n${JSON.stringify({
            sections: curDoc.sections.map((s) => ({
              label: s.label,
              title: s.title,
              accent: s.accent,
              text: stripHtmlToText(s.html),
            })),
            caption: project.caption,
          })}`
        : `Caption saat ini: ${project.caption}`,
      `Instruksi revisi user:\n${data.prompt}`,
    ].join("\n\n");

    const aiRes = await askLocalAiJson<{
      title?: string;
      caption?: string;
      sections?: Array<{ label?: string; title?: string; accent?: string; html?: string }>;
      hashtags?: string[];
    }>(sys, user, storeSnapshot.settings.preferredAiMode, "medium", { tier: "balanced" });

    const nextSectionsRaw = Array.isArray(aiRes?.data?.sections) ? aiRes!.data!.sections! : [];
    if (nextSectionsRaw.length === 0) {
      return NextResponse.json(
        { ok: false, error: "AI belum mengembalikan hasil revisi brief yang valid. Coba ulangi." },
        { status: 502 },
      );
    }

    const validAccents = new Set<BriefAccent>(["red", "yellow", "mint", "orange", "green"]);
    const updatedProject = await withStoreLock(async () => {
      const store = await readStore();
      const target = store.projects.find((p) => p.id === id);
      if (!target) return null;
      const now = new Date().toISOString();
      const kind = target.briefDoc?.kind ?? target.projectKind ?? "carousel";
      const category = target.briefDoc?.category ?? "A";
      const meta = PROJECT_KIND_META[kind];
      const nextSections = nextSectionsRaw.slice(0, 12).map((s, i) => ({
        id: target.briefDoc?.sections[i]?.id || `sec_${randomUUID().slice(0, 8)}`,
        label: String(s.label || `SLIDE ${String(i + 1).padStart(2, "0")}`).trim().slice(0, 80),
        title: String(s.title || `Bagian ${i + 1}`).trim().slice(0, 160),
        accent: (validAccents.has(s.accent as BriefAccent)
          ? s.accent
          : (["red", "yellow", "mint", "orange", "green"][i % 5] as BriefAccent)) as BriefAccent,
        html: sanitizeBriefHtml(String(s.html || "").trim()) || `<p>${String(s.title || "")}</p>`,
      }));
      const cleanDoc: BriefDocument = {
        kind,
        category,
        sections: nextSections,
        hashtags: Array.isArray(aiRes?.data?.hashtags)
          ? aiRes!.data!.hashtags!.map((h) => String(h).trim()).filter(Boolean).slice(0, 12)
          : target.briefDoc?.hashtags,
        waBrief: target.briefDoc?.waBrief,
        updatedAt: now,
      };
      target.briefDoc = cleanDoc;
      if (aiRes?.data?.title && String(aiRes.data.title).trim().length >= 3) {
        target.title = String(aiRes.data.title).trim().slice(0, 120);
      }
      if (aiRes?.data?.caption) {
        target.caption = String(aiRes.data.caption).trim().slice(0, 2200);
      }
      const combined = [
        target.title,
        ...cleanDoc.sections.map((s) => `${s.title} ${stripHtmlToText(s.html)}`),
      ]
        .join(". ")
        .trim();
      target.score = buildLocalBrief(
        combined || target.title,
        meta.format,
        category,
        store.settings.forbiddenWords,
      ).score;
      target.updatedAt = now;
      await writeStore(store);
      return target;
    });

    if (!updatedProject) {
      return NextResponse.json({ ok: false, error: "Proyek tidak ditemukan." }, { status: 404 });
    }

    let storyboard = listStoryboardScenes(id);
    if (data.syncStoryboard && updatedProject.briefDoc) {
      const existing = storyboard.filter((s) => s.kind !== "pdf");
      updatedProject.briefDoc.sections.forEach((sec, idx) => {
        const title = (sec.title || sec.label || `Scene ${idx + 1}`).trim().slice(0, 120);
        const visual = stripHtmlToText(sec.html).slice(0, 800) || "Arahan visual scene.";
        if (existing[idx]) {
          updateStoryboardScene(id, existing[idx].id, {
            title,
            visual,
            durationSec: sec.durationSec ?? existing[idx].durationSec ?? 4,
            status: "revisi",
          });
        } else {
          insertStoryboardScene(id, {
            title,
            durationSec: sec.durationSec ?? 4,
            visual,
            status: "draft",
            createdById: activeProfile.id,
            createdBy: activeProfile.name,
            createdByAvatar: activeProfile.avatarPath || undefined,
          });
        }
      });
      storyboard = listStoryboardScenes(id);
    }

    return NextResponse.json({
      ok: true,
      model: aiRes?.model,
      project: updatedProject,
      storyboard,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Gagal memproses permintaan AI storyboard.";
    return NextResponse.json({ ok: false, error: msg }, { status: 502 });
  }
}
