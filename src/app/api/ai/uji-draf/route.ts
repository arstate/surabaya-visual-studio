import { NextResponse } from "next/server";
import { z } from "zod";
import { askLocalAiJson } from "@/lib/ai";
import { getActiveProfile } from "@/lib/auth";
import { buildLocalDraftAudit } from "@/lib/heuristics";
import { readStore } from "@/lib/store";
import type { DraftAuditResult } from "@/types/studio";

export const dynamic = "force-dynamic";

const schema = z.object({
  format: z.enum(["4:5", "9:16"]).default("9:16"),
  headline: z.string().trim().min(2).max(160),
  subheadline: z.string().trim().max(320).default(""),
  caption: z.string().trim().max(1500).default(""),
  textBottomOffsetPx: z.number().min(0).max(120).default(0),
});

export async function POST(req: Request) {
  const activeProfile = await getActiveProfile();
  if (!activeProfile) {
    return NextResponse.json(
      { ok: false, error: "Silakan masuk ke profil terlebih dahulu untuk memakai AI Uji Draf." },
      { status: 401 },
    );
  }
  try {
    const body = await req.json();
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: parsed.error.issues[0]?.message || "Data draf tidak valid." },
        { status: 400 },
      );
    }
    const store = await readStore();
    const fallback = buildLocalDraftAudit({
      ...parsed.data,
      forbiddenWords: store.settings.forbiddenWords,
    });

    const safeRange = parsed.data.format === "4:5" ? "Y:135–1215" : "Y:300–1400";
    const safeLimit = parsed.data.format === "4:5" ? "Y:1215" : "Y:1400";
    const sys = [
      "Anda auditor visual & kepatuhan GSM v1.0 #BanggaSurabaya untuk akun resmi @surabaya.",
      `Format aktif: ${parsed.data.format}. Zona aman wajib: ${safeRange}. Batas bawah aman: ${safeLimit}.`,
      "Balas HANYA JSON valid tanpa markdown fence, tanpa emoji, bahasa Indonesia jelas.",
      'Skema: {"score":0-100,"statusLabel":"Layak Tayang"|"Perlu Revisi"|"Tahan","findings":[{"number":"01","title":"","detail":"","severity":"pass"|"warn"|"hold"}],"waRevision":""}.',
      "Buat tepat 3 temuan singkat.",
    ].join(" ");
    const user = `Headline: ${parsed.data.headline}\nSubheadline: ${parsed.data.subheadline}\nCaption: ${parsed.data.caption}\nOffset teks bawah melewati batas aman: ${parsed.data.textBottomOffsetPx}px.`;

    const aiRes = await askLocalAiJson<Partial<DraftAuditResult>>(
      sys,
      user,
      store.settings.preferredAiMode,
      "low",
      { tier: "lite" },
    );

    if (aiRes?.data?.findings && Array.isArray(aiRes.data.findings) && aiRes.data.findings.length >= 2) {
      const hasHold = fallback.statusLabel === "Tahan";
      const merged: DraftAuditResult = {
        ...fallback,
        source: "ai",
        model: aiRes.model,
        score: hasHold
          ? Math.min(
              fallback.score,
              typeof aiRes.data.score === "number" ? Math.round(aiRes.data.score) : fallback.score,
            )
          : typeof aiRes.data.score === "number"
            ? Math.max(0, Math.min(100, Math.round(aiRes.data.score)))
            : fallback.score,
        statusLabel: hasHold
          ? "Tahan"
          : aiRes.data.statusLabel === "Layak Tayang" ||
              aiRes.data.statusLabel === "Perlu Revisi" ||
              aiRes.data.statusLabel === "Tahan"
            ? aiRes.data.statusLabel
            : fallback.statusLabel,
        findings: aiRes.data.findings.slice(0, 3).map((f, idx) => ({
          number: String(idx + 1).padStart(2, "0"),
          title: String(f.title || fallback.findings[idx]?.title || "Catatan").slice(0, 90),
          detail: String(f.detail || fallback.findings[idx]?.detail || "").slice(0, 220),
          severity:
            f.severity === "pass" || f.severity === "warn" || f.severity === "hold"
              ? f.severity
              : fallback.findings[idx]?.severity || "warn",
        })),
        waRevision: String(aiRes.data.waRevision || fallback.waRevision).slice(0, 1600),
      };
      return NextResponse.json({ ok: true, result: merged });
    }

    return NextResponse.json({ ok: true, result: fallback });
  } catch {
    return NextResponse.json({ ok: false, error: "Gagal mengaudit draf." }, { status: 500 });
  }
}
