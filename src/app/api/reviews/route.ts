import { NextResponse } from "next/server";
import { z } from "zod";
import { readStore, withStoreLock, writeStore } from "@/lib/store";
import { getActiveProfile, getInitials } from "@/lib/auth";
import { sniffImageExt } from "@/lib/file-magic";
import { isValidIsoDate, slugifyId } from "@/lib/format";
import { insertMoodboardItem, insertStoryboardScene, listAllProjectBoards } from "@/lib/sqlite";
import {
  PROJECT_KIND_META,
  createDefaultBriefDoc,
  sanitizeBriefHtml,
  stripHtmlToText,
} from "@/lib/brief-doc";
import type { CarouselSlide, ProjectKind, ReviewProject } from "@/types/studio";

export const dynamic = "force-dynamic";

const slideSchema = z.object({
  index: z.number().int().min(1).max(500),
  eyebrow: z.string().max(60),
  headline: z.string().max(120),
  subheadline: z.string().max(200),
  body: z.string().max(320),
  footer: z.string().max(80),
  tone: z.enum(["red", "cream", "mint", "yellow", "dark"]),
  wordCount: z.number().int().min(0).max(200),
});

const createSchema = z.object({
  title: z.string().trim().min(3, "Judul minimal 3 karakter.").max(120),
  format: z.enum(["4:5", "9:16"]).default("4:5"),
  projectKind: z.enum(["carousel", "reels", "poster", "custom"]).optional(),
  category: z.enum(["A", "B", "C", "D", "E", "F", "G"]).optional(),
  seedText: z.string().trim().max(4000).optional(),
  pic: z.string().trim().max(60).optional(),
  opd: z.string().trim().max(100).optional(),
  score: z.number().min(0).max(100).default(80),
  caption: z.string().trim().max(1800).default(""),
  dueDate: z
    .string()
    .trim()
    .refine((val) => isValidIsoDate(val), "Format tanggal tidak valid (YYYY-MM-DD).")
    .optional(),
  moodboard: z
    .array(
      z.object({
        kind: z.enum(["image", "link", "palette", "note"]),
        title: z.string().trim().min(1).max(120),
        url: z.string().trim().max(1000).optional(),
        hex: z.string().trim().max(12).optional(),
        note: z.string().trim().max(800).optional(),
      }),
    )
    .max(20)
    .optional(),
  storyboard: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(120),
        durationSec: z.number().min(0.5).max(300).default(3),
        visual: z.string().trim().min(1).max(1000),
        onScreenText: z.string().trim().max(400).optional(),
        voiceover: z.string().trim().max(1000).optional(),
        frameUrl: z.string().trim().max(1000).optional(),
      }),
    )
    .max(20)
    .optional(),
  designApp: z.string().trim().max(60).optional(),
  designLink: z
    .string()
    .trim()
    .max(500)
    .refine((val) => {
      if (!val) return true;
      try {
        const u = new URL(val);
        return u.protocol === "https:" || u.protocol === "http:";
      } catch {
        return false;
      }
    }, "Tautan desain harus diawali https:// atau http://.")
    .optional(),
  designNotes: z.string().trim().max(1500).optional(),
  previewImage: z
    .string()
    .max(3_800_000, "Ukuran gambar terlalu besar (maks sekitar 2,5 MB).")
    .refine(
      (val) => {
        if (!val) return true;
        if (val.startsWith("/assets/")) {
          return !val.includes("..") && /^\/assets\/[a-z0-9/._-]+\.(png|jpg|jpeg|webp)$/i.test(val);
        }
        return /^data:image\/(?:png|jpeg|jpg|webp);base64,/i.test(val);
      },
      "Format gambar harus PNG, JPG, atau WebP.",
    )
    .optional(),
  slides: z.array(slideSchema).min(1).max(500).optional(),
});

export async function GET() {
  const activeProfile = await getActiveProfile();
  if (!activeProfile) {
    return NextResponse.json(
      { ok: false, error: "Silakan masuk ke profil terlebih dahulu." },
      { status: 401 },
    );
  }
  const store = await readStore();
  const { moodboardByProject, storyboardByProject } = listAllProjectBoards();
  const projects = store.projects.map((p) => ({
    ...p,
    moodboard: p.moodboard ?? moodboardByProject.get(p.id) ?? [],
    storyboard: p.storyboard ?? storyboardByProject.get(p.id) ?? [],
  }));
  return NextResponse.json({ ok: true, projects });
}

export async function POST(req: Request) {
  try {
    const activeProfile = await getActiveProfile();
    if (!activeProfile) {
      return NextResponse.json(
        { ok: false, error: "Silakan masuk ke akun terlebih dahulu untuk membuat proyek." },
        { status: 401 },
      );
    }
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ ok: false, error: "Format JSON tidak valid." }, { status: 400 });
    }
    const parsed = createSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: parsed.error.issues[0]?.message || "Data proyek tidak valid." },
        { status: 400 },
      );
    }
    if (parsed.data.previewImage?.startsWith("data:image/")) {
      const commaIdx = parsed.data.previewImage.indexOf(",");
      const headB64 = commaIdx !== -1 ? parsed.data.previewImage.slice(commaIdx + 1, commaIdx + 64) : "";
      const headExt = sniffImageExt(Buffer.from(headB64, "base64"));
      if (!headExt || headExt === "gif") {
        return NextResponse.json(
          { ok: false, error: "Isi gambar pratinjau tidak valid (harus PNG, JPG, atau WebP asli)." },
          { status: 400 },
        );
      }
    }
    // Validate optional initial moodboard & storyboard items before persisting
    const isHttpUrl = (val?: string) => {
      if (!val) return undefined;
      try {
        const u = new URL(val);
        return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : undefined;
      } catch {
        return undefined;
      }
    };
    const validMoodboard: Array<{
      kind: "image" | "link" | "palette" | "note";
      title: string;
      url?: string;
      hex?: string;
      note?: string;
    }> = [];
    for (const mb of parsed.data.moodboard ?? []) {
      const safeUrl = mb.kind === "image" || mb.kind === "link" ? isHttpUrl(mb.url) : undefined;
      if ((mb.kind === "image" || mb.kind === "link") && !safeUrl) {
        return NextResponse.json(
          { ok: false, error: `URL moodboard "${mb.title}" harus diawali https:// atau http://.` },
          { status: 400 },
        );
      }
      const safeHex =
        mb.kind === "palette" && mb.hex && /^#[0-9A-Fa-f]{6}$/.test(mb.hex.trim())
          ? mb.hex.trim().toUpperCase()
          : undefined;
      if (mb.kind === "palette" && !safeHex) {
        return NextResponse.json(
          { ok: false, error: `Kode hex moodboard "${mb.title}" harus format #RRGGBB.` },
          { status: 400 },
        );
      }
      validMoodboard.push({ kind: mb.kind, title: mb.title, url: safeUrl, hex: safeHex, note: mb.note });
    }
    const project = await withStoreLock(async () => {
      const store = await readStore();
      const now = new Date().toISOString();
      // Always derive PIC & OPD from authenticated session profile to prevent spoofing
      const picName = activeProfile.name;
      const opdName = parsed.data.opd?.trim() || activeProfile.opd || store.settings.defaultOpd || "Bidang IKP Diskominfo Surabaya";
      const initials = getInitials(picName);
      const defaultSlides: CarouselSlide[] =
        parsed.data.slides ?? [
          {
            index: 1,
            eyebrow: parsed.data.format === "9:16" ? "Reels 9:16" : "Info Warga",
            headline: parsed.data.title,
            subheadline: "Draf awal siap ditinjau tim Bidang IKP.",
            body: "Periksa area aman, kontras warna identitas, dan kejelasan sumber OPD.",
            footer: "@surabaya · #BanggaSurabaya",
            tone: "red",
            wordCount: 16,
          },
          {
            index: 2,
            eyebrow: "Detail Info",
            headline: "Poin Utama untuk Warga",
            subheadline: "Lengkapi jadwal, lokasi, dan nomor layanan resmi.",
            body: "Pastikan kalimat singkat agar mudah dibaca di ponsel.",
            footer: "@surabaya",
            tone: "cream",
            wordCount: 16,
          },
        ];

      // Server-derived baseline score from slide word-count hygiene instead of trusting client blindly
      const avgWords =
        defaultSlides.reduce((acc, s) => acc + Math.max(0, s.wordCount || 0), 0) /
        Math.max(1, defaultSlides.length);
      const serverScore = Math.max(40, Math.min(96, Math.round(avgWords <= 25 ? 84 : 84 - (avgWords - 25) * 1.5)));

      let id = slugifyId(parsed.data.title);
      if (store.projects.some((p) => p.id === id)) {
        id = `${id}-${Math.random().toString(36).slice(2, 6)}`;
      }

      const resolvedKind: ProjectKind =
        parsed.data.projectKind ?? (parsed.data.format === "9:16" ? "reels" : "carousel");
      const kindMeta = PROJECT_KIND_META[resolvedKind];
      const resolvedFormat = parsed.data.projectKind ? kindMeta.format : parsed.data.format;
      const defaultBriefDoc = createDefaultBriefDoc(
        resolvedKind,
        parsed.data.title,
        parsed.data.category ?? "A",
      );
      if (parsed.data.seedText && defaultBriefDoc.sections[0]) {
        defaultBriefDoc.sections[0].html = sanitizeBriefHtml(
          parsed.data.seedText.replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\n/g, "<br>"),
        );
      }

      const created: ReviewProject = {
        id,
        code: kindMeta.code,
        title: parsed.data.title,
        format: resolvedFormat,
        formatLabel: kindMeta.formatLabel,
        projectKind: resolvedKind,
        pic: picName,
        picId: activeProfile.id,
        collaborators: [initials],
        opd: opdName,
        score: serverScore,
        status: "menunggu",
        currentVersion: 1,
        updatedAt: now,
        dueDate:
          parsed.data.dueDate ||
          new Date(Date.now() + 2 * 86400_000).toISOString().slice(0, 10),
        designApp: parsed.data.designApp || undefined,
        designLink: parsed.data.designLink || undefined,
        designNotes: parsed.data.designNotes || undefined,
        previewImage: parsed.data.previewImage || undefined,
        caption: parsed.data.caption || `${parsed.data.title}. #BanggaSurabaya #Surabaya`,
        briefDoc: defaultBriefDoc,
        versions: [
          {
            version: 1,
            label: "Draf Awal",
            createdAt: now,
            note: "Dibuat dari ruang kerja Surabaya Visual Studio.",
            slides: defaultSlides,
          },
        ],
        comments: [],
      };

      store.projects.unshift(created);
      await writeStore(store);
      return created;
    });

    const savedMoodboard = [];
    const savedStoryboard = [];
    let boardWarning = "";
    try {
      for (const mb of validMoodboard) {
        savedMoodboard.push(
          insertMoodboardItem(project.id, {
            kind: mb.kind,
            title: mb.title,
            url: mb.url,
            hex: mb.hex,
            note: mb.note,
            createdById: activeProfile.id,
            createdBy: activeProfile.name,
            createdByAvatar: activeProfile.avatarPath || undefined,
          }),
        );
      }
      // Auto-seed storyboard rows from brief sections for Reels/Video when none provided
      const sbList =
        parsed.data.storyboard ??
        (project.projectKind === "reels" && project.briefDoc
          ? project.briefDoc.sections.map((s) => ({
              title: s.title || s.label,
              durationSec: s.durationSec ?? 4,
              visual: stripHtmlToText(s.html).slice(0, 500) || "Arahan visual scene.",
              onScreenText: undefined,
              voiceover: undefined,
              frameUrl: undefined,
            }))
          : []);
      for (const sb of sbList) {
        savedStoryboard.push(
          insertStoryboardScene(project.id, {
            title: sb.title,
            durationSec: sb.durationSec,
            visual: sb.visual,
            onScreenText: sb.onScreenText,
            voiceover: sb.voiceover,
            frameUrl: isHttpUrl(sb.frameUrl),
            status: "draft",
            createdById: activeProfile.id,
            createdBy: activeProfile.name,
            createdByAvatar: activeProfile.avatarPath || undefined,
          }),
        );
      }
    } catch {
      boardWarning = "Proyek tersimpan, tetapi sebagian item board awal gagal disimpan.";
    }
    return NextResponse.json(
      {
        ok: true,
        warning: boardWarning || undefined,
        project: {
          ...project,
          moodboard: savedMoodboard,
          storyboard: savedStoryboard,
        },
      },
      { status: 201 },
    );
  } catch {
    return NextResponse.json({ ok: false, error: "Gagal membuat ruang review." }, { status: 500 });
  }
}
