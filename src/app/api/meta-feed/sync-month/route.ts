import { NextResponse } from "next/server";
import { getActiveProfile, isPrivilegedRole } from "@/lib/auth";
import { fetchSurabayaMonth } from "@/lib/meta-ig";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const activeProfile = await getActiveProfile();
  if (!activeProfile) {
    return NextResponse.json(
      { ok: false, warning: "Silakan masuk ke profil terlebih dahulu untuk menarik data Meta IG." },
      { status: 401 },
    );
  }
  if (!isPrivilegedRole(activeProfile.role)) {
    return NextResponse.json(
      { ok: false, warning: "Hanya Admin IKP atau Reviewer / Atasan yang dapat menyinkronkan feed bulanan." },
      { status: 403 },
    );
  }
  let body: { month?: string; force?: boolean; maxPages?: number } = {};
  try {
    body = (await req.json()) as { month?: string; force?: boolean; maxPages?: number };
  } catch {
    return NextResponse.json({ ok: false, warning: "Body JSON tidak valid." }, { status: 400 });
  }

  const month = String(body.month || "").trim();
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    return NextResponse.json(
      { ok: false, warning: "Format bulan harus YYYY-MM." },
      { status: 400 },
    );
  }

  const result = await fetchSurabayaMonth({
    month,
    force: Boolean(body.force),
    maxPages: typeof body.maxPages === "number" ? body.maxPages : 3,
  });

  const status = result.rateLimited ? 429 : result.ok ? 200 : 502;
  return NextResponse.json(result, { status });
}
