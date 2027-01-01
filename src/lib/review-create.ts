import "server-only";
import { randomUUID } from "node:crypto";
import { getInitials } from "@/lib/auth";
import { slugifyId } from "@/lib/format";
import { readStore, withStoreLock, writeStore } from "@/lib/store";
import { deleteProjectBoard, insertMoodboardItem, insertStoryboardScene } from "@/lib/sqlite";
import {
  escapeHtml,
  PROJECT_KIND_META,
  createDefaultBriefDoc,
  parseSeedBriefText,
  sanitizeBriefHtml,
  stripHtmlToText,
} from "@/lib/brief-doc";
import type {
  BriefAccent,
  CarouselSlide,
  ContentCategory,
  MoodboardItem,
  ProjectKind,
  PublicUserProfile,
  ReviewProject,
  SlideFormat,
  StoryboardScene,
} from "@/types/studio";

export interface CreateReviewProjectInput {
  title: string;
  format?: SlideFormat;
  projectKind?: ProjectKind;
  category?: ContentCategory;
  seedText?: string;
  briefSections?: Array<{
    label?: string;
    title: string;
    html: string;
    accent?: BriefAccent;
    durationSec?: number;
  }>;
  opd?: string;
  caption?: string;
  dueDate?: string;
  designApp?: string;
  designLink?: string;
  designNotes?: string;
  previewImage?: string;
  slides?: CarouselSlide[];
  moodboard?: Array<{
    kind: "image" | "link" | "palette" | "note";
    title: string;
    url?: string;
    hex?: string;
    note?: string;
  }>;
  storyboard?: Array<{
    sceneNumber?: number;
    shotNumber?: number;
    title: string;
    durationSec: number;
    shotSize?: string;
    movement?: string;
    gear?: string;
    location?: string;
    extInt?: "EXT" | "INT";
    sound?: boolean;
    preferred?: boolean;
    visual: string;
    onScreenText?: string;
    voiceover?: string;
    frameUrl?: string;
  }>;
}

function isSafeHttpUrl(val?: string): string | undefined {
  if (!val) return undefined;
  try {
    const u = new URL(val);
    if (u.username || u.password) return undefined;
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : undefined;
  } catch {
    return undefined;
  }
}

function isSafeMediaOrHttpUrl(val?: string): string | undefined {
  if (!val) return undefined;
  const trimmed = val.trim();
  if (/^\/api\/media\/[a-z0-9][a-z0-9_-]{0,119}\/[a-z0-9_-]+\.(png|jpg|jpeg|webp|gif|pdf)$/i.test(trimmed)) {
    return trimmed;
  }
  return isSafeHttpUrl(trimmed);
}

export async function createReviewProject(
  activeProfile: PublicUserProfile,
  input: CreateReviewProjectInput,
): Promise<{ ok: true; project: ReviewProject; warning?: string } | { ok: false; error: string }> {
  const cleanTitle = input.title.trim();
  if (cleanTitle.length < 3) {
    return { ok: false, error: "Judul proyek minimal 3 karakter." };
  }

  const validMoodboard: Array<{
    kind: "image" | "link" | "palette" | "note";
    title: string;
    url?: string;
    hex?: string;
    note?: string;
  }> = [];

  for (const mb of (input.moodboard ?? []).slice(0, 20)) {
    const safeUrl = mb.kind === "image" || mb.kind === "link" ? isSafeHttpUrl(mb.url) : undefined;
    if ((mb.kind === "image" || mb.kind === "link") && !safeUrl) {
      return { ok: false, error: `URL moodboard "${mb.title}" harus diawali https:// atau http://.` };
    }
    const safeHex =
      mb.kind === "palette" && mb.hex && /^#[0-9A-Fa-f]{6}$/.test(mb.hex.trim())
        ? mb.hex.trim().toUpperCase()
        : undefined;
    if (mb.kind === "palette" && !safeHex) {
      return { ok: false, error: `Kode hex moodboard "${mb.title}" harus format #RRGGBB.` };
    }
    validMoodboard.push({ kind: mb.kind, title: mb.title, url: safeUrl, hex: safeHex, note: mb.note });
  }

  const requestedFormat: SlideFormat = input.format ?? "4:5";
  const project = await withStoreLock(async () => {
    const store = await readStore();
    const now = new Date().toISOString();
    // Always derive PIC & OPD from authenticated session profile to prevent spoofing
    const picName = activeProfile.name;
    const opdName = input.opd?.trim() || activeProfile.opd || store.settings.defaultOpd || "Bidang IKP Diskominfo Surabaya";
    const initials = getInitials(picName);
    const structuredSections = Array.isArray(input.briefSections)
      ? input.briefSections
          .filter((s) => s && typeof s.title === "string" && s.title.trim())
          .slice(0, 20)
          .map((s, idx) => {
            const accents: BriefAccent[] = ["red", "yellow", "mint", "orange", "green"];
            const accent = accents.includes(s.accent as BriefAccent)
              ? (s.accent as BriefAccent)
              : accents[idx % accents.length];
            const cleanTitleSec = s.title.trim().slice(0, 160);
            const cleanHtml = sanitizeBriefHtml((s.html || "").trim()) || `<p>${escapeHtml(cleanTitleSec)}</p>`;
            const dur =
              s.durationSec !== undefined && Number.isFinite(Number(s.durationSec)) && Number(s.durationSec) > 0
                ? Math.min(86_400, Math.max(0.5, Number(s.durationSec)))
                : undefined;
            return {
              id: `sec_${randomUUID().slice(0, 8)}`,
              label: (s.label || `SLIDE ${String(idx + 1).padStart(2, "0")}`).trim().slice(0, 80),
              title: cleanTitleSec,
              accent,
              html: cleanHtml,
              ...(dur ? { durationSec: dur } : {}),
            };
          })
      : [];

    const parsedSeed = input.seedText
      ? parseSeedBriefText(
          input.seedText.slice(0, 12_000),
          input.projectKind ?? (requestedFormat === "9:16" ? "reels" : "carousel"),
          cleanTitle,
          input.category ?? "A",
        )
      : null;

    const resolvedKind: ProjectKind =
      input.projectKind ?? (parsedSeed?.parsedSlides ? parsedSeed.kind : requestedFormat === "9:16" ? "reels" : "carousel");
    const resolvedCategory: ContentCategory = input.category ?? parsedSeed?.category ?? "A";
    const resolvedTitle = parsedSeed?.title && /^\[Brief\b/i.test(cleanTitle) ? parsedSeed.title : cleanTitle;
    const kindMeta = PROJECT_KIND_META[resolvedKind];
    const resolvedFormat = input.projectKind || parsedSeed?.parsedSlides ? kindMeta.format : requestedFormat;

    const defaultSlides: CarouselSlide[] =
      input.slides ??
      (structuredSections.length >= 1
        ? structuredSections.map((sec, idx) => ({
            index: idx + 1,
            eyebrow: sec.label.slice(0, 40),
            headline: sec.title.slice(0, 120),
            subheadline: "",
            body: stripHtmlToText(sec.html).slice(0, 320),
            footer: idx === structuredSections.length - 1 ? "@surabaya · #BanggaSurabaya" : "@surabaya",
            tone: (["red", "cream", "yellow", "mint", "dark"] as const)[idx % 5],
            wordCount: sec.title.split(/\s+/).filter(Boolean).length,
          }))
        : parsedSeed?.parsedSlides && parsedSeed.slides.length >= 1
          ? parsedSeed.slides
          : [
            {
              index: 1,
              eyebrow: resolvedFormat === "9:16" ? "Reels 9:16" : "Info Warga",
              headline: resolvedTitle,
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
          ]);

    // Server-derived baseline score from slide word-count hygiene instead of trusting client blindly
    const avgWords =
      defaultSlides.reduce((acc, s) => acc + Math.max(0, s.wordCount || 0), 0) /
      Math.max(1, defaultSlides.length);
    const serverScore = Math.max(40, Math.min(96, Math.round(avgWords <= 25 ? 84 : 84 - (avgWords - 25) * 1.5)));

    let id = slugifyId(resolvedTitle);
    if (store.projects.some((p) => p.id === id)) {
      id = `${id}-${Math.random().toString(36).slice(2, 6)}`;
    }

    const defaultBriefDoc = createDefaultBriefDoc(
      resolvedKind,
      resolvedTitle,
      resolvedCategory,
    );
    if (structuredSections.length >= 1) {
      defaultBriefDoc.sections = structuredSections;
      defaultBriefDoc.category = resolvedCategory;
      if (parsedSeed?.hashtags.length) defaultBriefDoc.hashtags = parsedSeed.hashtags;
    } else if (parsedSeed?.parsedSlides && parsedSeed.sections.length >= 1) {
      defaultBriefDoc.sections = parsedSeed.sections;
      defaultBriefDoc.category = resolvedCategory;
      if (parsedSeed.hashtags.length > 0) defaultBriefDoc.hashtags = parsedSeed.hashtags;
    } else if (input.seedText && defaultBriefDoc.sections[0]) {
      defaultBriefDoc.sections[0].html = sanitizeBriefHtml(
        escapeHtml(input.seedText.slice(0, 4000)).replace(/\n/g, "<br>"),
      );
      if (parsedSeed?.hashtags.length) defaultBriefDoc.hashtags = parsedSeed.hashtags;
    }

    const created: ReviewProject = {
      id,
      code: kindMeta.code,
      title: resolvedTitle,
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
        input.dueDate ||
        new Date(Date.now() + 2 * 86400_000).toISOString().slice(0, 10),
      designApp: input.designApp || undefined,
      designLink: input.designLink ? isSafeHttpUrl(input.designLink) : undefined,
      designNotes: input.designNotes || undefined,
      previewImage: input.previewImage || undefined,
      caption:
        input.caption?.trim() ||
        parsedSeed?.caption?.trim() ||
        `${resolvedTitle}. #BanggaSurabaya #Surabaya`,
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

  const savedMoodboard: MoodboardItem[] = [];
  const savedStoryboard: StoryboardScene[] = [];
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
    const sbList =
      input.storyboard ??
      (project.projectKind === "reels" && project.briefDoc
        ? project.briefDoc.sections.map((s, idx) => ({
            sceneNumber: idx + 1,
            shotNumber: 1,
            title: s.title || s.label,
            durationSec: s.durationSec ?? 4,
            shotSize: undefined,
            movement: undefined,
            gear: undefined,
            location: undefined,
            extInt: undefined,
            sound: undefined,
            preferred: undefined,
            visual: stripHtmlToText(s.html).slice(0, 500) || "Arahan visual scene.",
            onScreenText: undefined,
            voiceover: undefined,
            frameUrl: undefined,
          }))
        : []);
    for (const sb of sbList) {
      savedStoryboard.push(
        insertStoryboardScene(project.id, {
          sceneNumber: sb.sceneNumber,
          shotNumber: sb.shotNumber,
          title: sb.title,
          durationSec: Math.max(0.5, Math.min(86_400, Number(sb.durationSec) || 3)),
          shotSize: sb.shotSize,
          movement: sb.movement,
          gear: sb.gear,
          location: sb.location,
          extInt: sb.extInt,
          sound: sb.sound,
          preferred: sb.preferred,
          visual: sb.visual,
          onScreenText: sb.onScreenText,
          voiceover: sb.voiceover,
          frameUrl: isSafeMediaOrHttpUrl(sb.frameUrl),
          status: "draft",
          createdById: activeProfile.id,
          createdBy: activeProfile.name,
          createdByAvatar: activeProfile.avatarPath || undefined,
        }),
      );
    }
  } catch (err) {
    // Rollback half-created project & SQLite board so failed create leaves zero orphan
    try {
      deleteProjectBoard(project.id);
      await withStoreLock(async () => {
        const st = await readStore();
        st.projects = st.projects.filter((p) => p.id !== project.id);
        await writeStore(st);
      });
    } catch {
      // ignore rollback error
    }
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Gagal menyimpan board proyek awal.",
    };
  }

  return {
    ok: true,
    warning: boardWarning || undefined,
    project: {
      ...project,
      moodboard: savedMoodboard,
      storyboard: savedStoryboard,
    },
  };
}
