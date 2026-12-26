import { NextResponse } from "next/server";
import { z } from "zod";
import { getActiveProfile, isPrivilegedRole } from "@/lib/auth";
import { PROJECT_KIND_META, sanitizeBriefHtml, stripHtmlToText } from "@/lib/brief-doc";
import { isValidIsoDate, isValidProjectId } from "@/lib/format";
import { buildLocalBrief } from "@/lib/heuristics";
import { insertStoryboardScene, listStoryboardScenes } from "@/lib/sqlite";
import { readStore, withStoreLock, writeStore } from "@/lib/store";
import type { BriefDocument } from "@/types/studio";

export const dynamic = "force-dynamic";

const MAX_STORYBOARD_SCENES = 200;

const sectionSchema = z.object({
  id: z.string().trim().min(1).max(60).regex(/^[a-z0-9_-]+$/i),
  label: z.string().trim().max(80),
  title: z.string().trim().max(160),
  accent: z.enum(["red", "yellow", "mint", "orange", "green"]),
  html: z.string().max(12000),
  durationSec: z.number().min(0.5).max(300).optional(),
});

const patchSchema = z.object({
  title: z.string().trim().min(3, "Judul minimal 3 karakter.").max(120).optional(),
  opd: z.string().trim().max(100).optional(),
  dueDate: z
    .string()
    .trim()
    .refine((val) => val === "" || isValidIsoDate(val), "Format tanggal tidak valid (YYYY-MM-DD).")
    .optional(),
  caption: z.string().trim().max(2200).optional(),
  briefDoc: z
    .object({
      kind: z.enum(["carousel", "reels", "poster", "custom"]),
      category: z.enum(["A", "B", "C", "D", "E", "F", "G"]),
      summary: z.string().trim().max(500).optional(),
      sections: z.array(sectionSchema).min(1).max(200),
      hashtags: z.array(z.string().trim().max(60)).max(20).optional(),
      waBrief: z.string().trim().max(4000).optional(),
    })
    .optional(),
  syncStoryboard: z.boolean().optional(),
});

export async function PATCH(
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
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ ok: false, error: "Format JSON tidak valid." }, { status: 400 });
    }
    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: parsed.error.issues[0]?.message || "Data brief tidak valid." },
        { status: 400 },
      );
    }

    const result = await withStoreLock(async () => {
      const store = await readStore();
      const target = store.projects.find((p) => p.id === id);
      if (!target) return { kind: "not_found" as const };
      const isOwner = Boolean(target.picId && target.picId === activeProfile.id);
      const privileged = isPrivilegedRole(activeProfile.roles ?? activeProfile.role);
      if (!isOwner && !privileged) {
        return { kind: "forbidden" as const };
      }
      if (target.status === "acc" && !privileged) {
        return { kind: "locked" as const };
      }

      const now = new Date().toISOString();
      if (parsed.data.title !== undefined) target.title = parsed.data.title;
      if (parsed.data.opd !== undefined) target.opd = parsed.data.opd;
      if (parsed.data.dueDate !== undefined) target.dueDate = parsed.data.dueDate;
      if (parsed.data.caption !== undefined) target.caption = parsed.data.caption;
      if (parsed.data.briefDoc) {
        const meta = PROJECT_KIND_META[parsed.data.briefDoc.kind];
        const cleanDoc: BriefDocument = {
          kind: parsed.data.briefDoc.kind,
          category: parsed.data.briefDoc.category,
          summary: parsed.data.briefDoc.summary,
          sections: parsed.data.briefDoc.sections.map((s) => ({
            ...s,
            html: sanitizeBriefHtml(s.html),
          })),
          hashtags: parsed.data.briefDoc.hashtags,
          waBrief: parsed.data.briefDoc.waBrief,
          updatedAt: now,
        };
        target.briefDoc = cleanDoc;
        target.projectKind = cleanDoc.kind;
        target.code = meta.code;
        target.format = meta.format;
        target.formatLabel = meta.formatLabel;
        // Same 5-point compliance scoring engine as the editor rail
        const combined = [
          target.title,
          ...cleanDoc.sections.map((s) => `${s.title} ${stripHtmlToText(s.html)}`),
        ]
          .join(". ")
          .trim();
        const compliance = buildLocalBrief(
          combined || target.title || "Brief",
          meta.format,
          cleanDoc.category,
          store.settings.forbiddenWords,
        );
        target.score = compliance.score;
      }
      target.updatedAt = now;
      await writeStore(store);
      return { kind: "ok" as const, project: target };
    });

    if (result.kind === "not_found") {
      return NextResponse.json({ ok: false, error: "Proyek tidak ditemukan." }, { status: 404 });
    }
    if (result.kind === "forbidden") {
      return NextResponse.json(
        { ok: false, error: "Hanya pembuat proyek, Admin IKP, atau Reviewer yang dapat mengubah brief ini." },
        { status: 403 },
      );
    }
    if (result.kind === "locked") {
      return NextResponse.json(
        { ok: false, error: "Proyek sudah di-ACC sehingga brief terkunci." },
        { status: 403 },
      );
    }

    let storyboard = listStoryboardScenes(id);
    const kindMeta = result.project.briefDoc
      ? PROJECT_KIND_META[result.project.briefDoc.kind]
      : null;
    if (parsed.data.syncStoryboard && result.project.briefDoc && kindMeta?.showStoryboard) {
      const existingTitles = new Set(
        storyboard.map((s) => s.title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()),
      );
      for (const sec of result.project.briefDoc.sections) {
        if (storyboard.length >= MAX_STORYBOARD_SCENES) break;
        const title = (sec.title || sec.label || "Scene Baru").trim().slice(0, 120);
        const norm = title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
        if (existingTitles.has(norm)) continue;
        existingTitles.add(norm);
        const created = insertStoryboardScene(id, {
          title,
          durationSec: sec.durationSec ?? 4,
          visual: stripHtmlToText(sec.html).slice(0, 800) || "Arahan visual scene.",
          status: "draft",
          createdById: activeProfile.id,
          createdBy: activeProfile.name,
          createdByAvatar: activeProfile.avatarPath || undefined,
        });
        storyboard.push(created);
      }
      storyboard = listStoryboardScenes(id);
    }

    return NextResponse.json({ ok: true, project: result.project, storyboard });
  } catch {
    return NextResponse.json({ ok: false, error: "Gagal menyimpan brief proyek." }, { status: 500 });
  }
}
