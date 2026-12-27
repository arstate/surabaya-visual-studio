import { NextResponse } from "next/server";
import { z } from "zod";
import { readStore, withStoreLock, writeStore } from "@/lib/store";
import { getActiveProfile, isPrivilegedRole } from "@/lib/auth";
import { isValidProjectId } from "@/lib/format";
import { formatUserRoles } from "@/lib/roles";

export const dynamic = "force-dynamic";

const addSchema = z.object({
  slideNumber: z.number().int().min(1).max(500).optional(),
  parentCommentId: z.string().min(1).max(80).optional(),
  author: z.string().trim().min(1).max(60).optional(),
  text: z.string().trim().min(2, "Komentar minimal 2 karakter.").max(600),
});

const patchSchema = z.object({
  commentId: z.string().min(1),
  status: z.enum(["terbuka", "selesai"]),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    if (!isValidProjectId(id)) {
      return NextResponse.json({ ok: false, error: "ID proyek tidak valid." }, { status: 400 });
    }
    const body = await req.json();
    const parsed = addSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: parsed.error.issues[0]?.message || "Komentar tidak valid." },
        { status: 400 },
      );
    }

    const activeProfile = await getActiveProfile();
    if (!activeProfile) {
      return NextResponse.json(
        { ok: false, error: "Silakan masuk ke profil terlebih dahulu untuk berkomentar." },
        { status: 401 },
      );
    }
    const authorName = activeProfile.name;

    const out = await withStoreLock(async () => {
      const store = await readStore();
      const project = store.projects.find((p) => p.id === id);
      if (!project) return null;
      const now = new Date().toISOString();

      if (parsed.data.parentCommentId) {
        const parent = project.comments.find((c) => c.id === parsed.data.parentCommentId);
        if (!parent) return "not_comment" as const;
        const reply = {
          id: `rpl-${Date.now().toString(36)}`,
          author: authorName,
          authorId: activeProfile?.id,
          authorAvatar: activeProfile?.avatarPath || "",
          authorRole: formatUserRoles(activeProfile.roles ?? activeProfile.role),
          text: parsed.data.text,
          createdAt: now,
        };
        if (!Array.isArray(parent.replies)) parent.replies = [];
        parent.replies.push(reply);
        project.updatedAt = now;
        await writeStore(store);
        return { project, comment: reply };
      }

      const comment = {
        id: `cmt-${Date.now().toString(36)}`,
        slideNumber: parsed.data.slideNumber ?? 1,
        author: authorName,
        authorId: activeProfile?.id,
        authorAvatar: activeProfile?.avatarPath || "",
        authorRole: formatUserRoles(activeProfile.roles ?? activeProfile.role),
        text: parsed.data.text,
        createdAt: now,
        status: "terbuka" as const,
        replies: [],
      };
      project.comments.push(comment);
      if (project.status === "acc" && isPrivilegedRole(activeProfile.roles ?? activeProfile.role)) {
        project.status = "revisi";
        delete project.approvedBy;
        delete project.approvedById;
        delete project.approvedByAvatar;
        delete project.approvedAt;
      }
      project.updatedAt = now;
      await writeStore(store);
      return { project, comment };
    });
    if (out === "not_comment") {
      return NextResponse.json({ ok: false, error: "Komentar induk tidak ditemukan." }, { status: 404 });
    }
    if (!out) {
      return NextResponse.json({ ok: false, error: "Ruang review tidak ditemukan." }, { status: 404 });
    }
    return NextResponse.json({ ok: true, project: out.project, comment: out.comment }, { status: 201 });
  } catch {
    return NextResponse.json({ ok: false, error: "Gagal menambah komentar." }, { status: 500 });
  }
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const activeProfile = await getActiveProfile();
    if (!activeProfile) {
      return NextResponse.json(
        { ok: false, error: "Silakan masuk ke profil terlebih dahulu." },
        { status: 401 },
      );
    }
    const { id } = await context.params;
    if (!isValidProjectId(id)) {
      return NextResponse.json({ ok: false, error: "ID proyek tidak valid." }, { status: 400 });
    }
    const body = await req.json();
    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ ok: false, error: "Status komentar tidak valid." }, { status: 400 });
    }

    const out = await withStoreLock(async () => {
      const store = await readStore();
      const project = store.projects.find((p) => p.id === id);
      if (!project) return "not_project" as const;
      const target = project.comments.find((c) => c.id === parsed.data.commentId);
      if (!target) return "not_comment" as const;
      const isAuthor = Boolean(target.authorId && target.authorId === activeProfile.id);
      if (!isAuthor && !isPrivilegedRole(activeProfile.roles ?? activeProfile.role)) {
        return "forbidden" as const;
      }
      target.status = parsed.data.status;
      project.updatedAt = new Date().toISOString();
      await writeStore(store);
      return project;
    });
    if (out === "not_project") {
      return NextResponse.json({ ok: false, error: "Ruang review tidak ditemukan." }, { status: 404 });
    }
    if (out === "not_comment") {
      return NextResponse.json({ ok: false, error: "Komentar tidak ditemukan." }, { status: 404 });
    }
    if (out === "forbidden") {
      return NextResponse.json(
        { ok: false, error: "Hanya penulis komentar, Admin IKP, atau Reviewer yang dapat mengubah status komentar." },
        { status: 403 },
      );
    }
    return NextResponse.json({ ok: true, project: out });
  } catch {
    return NextResponse.json({ ok: false, error: "Gagal memperbarui komentar." }, { status: 500 });
  }
}
