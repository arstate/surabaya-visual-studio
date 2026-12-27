import { NextResponse } from "next/server";
import { getActiveProfile } from "@/lib/auth";
import {
  IG_REF_CATEGORIES,
  IG_REF_PRESETS,
  fetchIgReferencePosts,
  type IgRefTopicCategory,
} from "@/lib/ig-references";
import {
  deleteCustomIgAccount,
  listCustomIgAccounts,
  upsertCustomIgAccount,
} from "@/lib/sqlite";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const activeProfile = await getActiveProfile();
  if (!activeProfile) {
    return NextResponse.json(
      { ok: false, error: "Silakan masuk ke profil terlebih dahulu." },
      { status: 401 },
    );
  }

  const { searchParams } = new URL(req.url);
  const username = (searchParams.get("username") || "").trim().slice(0, 40);
  const query = (searchParams.get("q") || "").trim().slice(0, 80);
  const catParam = (searchParams.get("category") || "semua").trim() as IgRefTopicCategory;
  const sort = searchParams.get("sort") === "latest" ? "latest" : "trending";
  const refresh = searchParams.get("refresh") === "1";

  const customAccounts = listCustomIgAccounts();
  const data = await fetchIgReferencePosts({
    username,
    query,
    category: catParam,
    customAccounts: customAccounts.map((a) => a.username),
    sort,
    refresh,
  });

  return NextResponse.json({
    ...data,
    categories: IG_REF_CATEGORIES.map((c) => ({ id: c.id, label: c.label })),
    presets: IG_REF_PRESETS,
    customAccounts,
  });
}

export async function POST(req: Request) {
  const activeProfile = await getActiveProfile();
  if (!activeProfile) {
    return NextResponse.json(
      { ok: false, error: "Silakan masuk ke profil terlebih dahulu." },
      { status: 401 },
    );
  }
  const body = (await req.json().catch(() => ({}))) as { username?: string; category?: string };
  const clean = (body.username || "").trim().replace(/^@+/, "").replace(/[^a-zA-Z0-9._]/g, "").toLowerCase();
  if (clean.length < 2) {
    return NextResponse.json({ ok: false, error: "Username Instagram tidak valid." }, { status: 400 });
  }
  const account = upsertCustomIgAccount({
    username: clean,
    category: body.category || "Favorit Tim",
    addedBy: activeProfile.name,
  });
  return NextResponse.json({ ok: true, account, customAccounts: listCustomIgAccounts() });
}

export async function DELETE(req: Request) {
  const activeProfile = await getActiveProfile();
  if (!activeProfile) {
    return NextResponse.json(
      { ok: false, error: "Silakan masuk ke profil terlebih dahulu." },
      { status: 401 },
    );
  }
  const { searchParams } = new URL(req.url);
  const username = searchParams.get("username") || "";
  if (!username) {
    return NextResponse.json({ ok: false, error: "Username wajib diisi." }, { status: 400 });
  }
  deleteCustomIgAccount(username);
  return NextResponse.json({ ok: true, customAccounts: listCustomIgAccounts() });
}
