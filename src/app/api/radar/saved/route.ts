import { NextResponse } from "next/server";
import { z } from "zod";
import { getActiveProfile, isPrivilegedRole } from "@/lib/auth";
import {
  createSavedCollection,
  deleteSavedCollection,
  deleteSavedReference,
  listSavedCollections,
  listSavedReferences,
  saveReferenceItem,
} from "@/lib/sqlite";

export const dynamic = "force-dynamic";

const safeSavedMediaUrlSchema = z
  .string()
  .max(1000)
  .refine(
    (v) => {
      if (!v) return true;
      if (v.startsWith("/") && !v.startsWith("//") && !v.startsWith("/\\")) return true;
      try {
        const u = new URL(v);
        return u.protocol === "https:" && !u.username && !u.password;
      } catch {
        return false;
      }
    },
    { message: "URL media harus https atau path lokal yang aman." },
  );

const postSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("create_collection"),
    name: z.string().trim().min(2, "Nama kelompok minimal 2 karakter.").max(60),
    description: z.string().trim().max(160).optional(),
  }),
  z.object({
    action: z.literal("save_item"),
    collectionId: z.string().trim().min(1),
    kind: z.enum(["ig_post", "fresh_idea"]).default("ig_post"),
    title: z.string().trim().min(1).max(200),
    caption: z.string().max(2000).optional(),
    sourceAccount: z.string().max(80).optional(),
    mediaType: z.enum(["reel", "carousel", "photo"]).optional(),
    aspectRatio: z.enum(["4:5", "9:16", "1:1"]).optional(),
    thumbUrl: safeSavedMediaUrlSchema.optional(),
    mediaUrl: safeSavedMediaUrlSchema.optional(),
    slides: z
      .array(
        z.object({
          id: z.string().max(120),
          mediaType: z.enum(["image", "video"]),
          url: safeSavedMediaUrlSchema,
          thumbUrl: safeSavedMediaUrlSchema,
        }),
      )
      .max(20)
      .optional(),
    permalink: z
      .string()
      .max(500)
      .refine(
        (v) => {
          if (!v) return true;
          try {
            const u = new URL(v);
            return (u.protocol === "https:" || u.protocol === "http:") && !u.username && !u.password;
          } catch {
            return false;
          }
        },
        { message: "Permalink harus URL http/https yang valid." },
      )
      .optional(),
    likes: z.number().optional(),
    comments: z.number().optional(),
    ideaJson: z.string().max(4000).optional(),
  }),
]);

export async function GET(req: Request) {
  const activeProfile = await getActiveProfile();
  if (!activeProfile) {
    return NextResponse.json({ ok: false, error: "Silakan masuk ke profil terlebih dahulu." }, { status: 401 });
  }
  const { searchParams } = new URL(req.url);
  const collectionId = (searchParams.get("collectionId") || "").trim() || undefined;
  return NextResponse.json({
    ok: true,
    collections: listSavedCollections(),
    items: listSavedReferences(collectionId),
  });
}

export async function POST(req: Request) {
  const activeProfile = await getActiveProfile();
  if (!activeProfile) {
    return NextResponse.json({ ok: false, error: "Silakan masuk ke profil terlebih dahulu." }, { status: 401 });
  }
  const body = await req.json().catch(() => null);
  const parsed = postSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message || "Input tidak valid." },
      { status: 400 },
    );
  }

  if (parsed.data.action === "create_collection") {
    const collection = createSavedCollection({
      name: parsed.data.name,
      description: parsed.data.description,
      createdById: activeProfile.id,
      createdBy: activeProfile.name,
    });
    return NextResponse.json({
      ok: true,
      collection,
      collections: listSavedCollections(),
    });
  }

  const item = saveReferenceItem({
    ...parsed.data,
    savedById: activeProfile.id,
    savedBy: activeProfile.name,
  });
  return NextResponse.json({
    ok: true,
    item,
    collections: listSavedCollections(),
  });
}

export async function DELETE(req: Request) {
  const activeProfile = await getActiveProfile();
  if (!activeProfile) {
    return NextResponse.json({ ok: false, error: "Silakan masuk ke profil terlebih dahulu." }, { status: 401 });
  }
  const { searchParams } = new URL(req.url);
  const itemId = searchParams.get("itemId");
  const collectionId = searchParams.get("collectionId");
  const privileged = isPrivilegedRole(activeProfile.roles ?? activeProfile.role);
  if (itemId) {
    const target = listSavedReferences().find((it) => it.id === itemId);
    if (!target) {
      return NextResponse.json({ ok: false, error: "Referensi tidak ditemukan." }, { status: 404 });
    }
    if (!privileged && target.savedById !== activeProfile.id) {
      return NextResponse.json(
        { ok: false, error: "Anda hanya bisa menghapus referensi yang Anda simpan." },
        { status: 403 },
      );
    }
    deleteSavedReference(itemId);
  } else if (collectionId) {
    const col = listSavedCollections().find((c) => c.id === collectionId);
    if (!col) {
      return NextResponse.json({ ok: false, error: "Koleksi tidak ditemukan." }, { status: 404 });
    }
    if (!privileged && col.createdById !== activeProfile.id) {
      return NextResponse.json(
        { ok: false, error: "Anda hanya bisa menghapus koleksi yang Anda buat." },
        { status: 403 },
      );
    }
    deleteSavedCollection(collectionId);
  } else {
    return NextResponse.json({ ok: false, error: "Parameter hapus wajib diisi." }, { status: 400 });
  }
  return NextResponse.json({
    ok: true,
    collections: listSavedCollections(),
    items: listSavedReferences(),
  });
}
