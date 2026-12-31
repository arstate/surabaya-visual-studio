import { NextResponse } from "next/server";
import { z } from "zod";
import { getActiveProfile } from "@/lib/auth";
import { readStore } from "@/lib/store";
import { listAllProjectBoards } from "@/lib/sqlite";
import { isValidIsoDate } from "@/lib/format";
import { sniffImageExt } from "@/lib/file-magic";
import { createReviewProject } from "@/lib/review-create";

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
        durationSec: z.number().finite().min(0.5).max(86_400).default(3),
        visual: z.string().trim().min(1).max(1000),
        onScreenText: z.string().trim().max(400).optional(),
        voiceover: z.string().trim().max(1000).optional(),
        frameUrl: z.string().trim().max(1000).optional(),
      }),
    )
    .max(200)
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
        return (u.protocol === "https:" || u.protocol === "http:") && !u.username && !u.password;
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
    const result = await createReviewProject(activeProfile, parsed.data);
    if (!result.ok) {
      return NextResponse.json({ ok: false, error: result.error }, { status: 400 });
    }
    return NextResponse.json(
      { ok: true, warning: result.warning, project: result.project },
      { status: 201 },
    );
  } catch {
    return NextResponse.json({ ok: false, error: "Gagal membuat ruang review." }, { status: 500 });
  }
}
