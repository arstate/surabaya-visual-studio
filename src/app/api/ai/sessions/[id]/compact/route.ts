import { NextResponse } from "next/server";
import { getActiveProfile } from "@/lib/auth";
import { askLocalAiText } from "@/lib/ai";
import {
  estimateTokens,
  getAiSessionRaw,
  updateAiSessionContext,
} from "@/lib/sqlite";

export const dynamic = "force-dynamic";

export async function POST(
  _req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const profile = await getActiveProfile();
  if (!profile) {
    return NextResponse.json({ ok: false, error: "Belum login profil." }, { status: 401 });
  }
  const { id } = await ctx.params;
  const data = getAiSessionRaw(id, profile.id);
  if (!data) {
    return NextResponse.json({ ok: false, error: "Sesi tidak ditemukan." }, { status: 404 });
  }
  const msgs = data.messages;
  if (msgs.length <= 2) {
    return NextResponse.json({
      ok: true,
      compacted: false,
      summary: data.row.compact_summary,
      tokenEstimate: data.row.token_estimate,
      reason: "Pesan masih terlalu sedikit untuk diringkas.",
    });
  }

    // Only compact messages NOT yet compacted to prevent double-summarization
    const prevCutoff = Number(data.row.compacted_until_idx || 0);
    const uncompacted = msgs.filter((m) => m.seq > prevCutoff);
    if (uncompacted.length <= 2) {
      return NextResponse.json({
        ok: true,
        compacted: false,
        summary: data.row.compact_summary,
        tokenEstimate: data.row.token_estimate,
        reason: "Pesan baru masih terlalu sedikit untuk diringkas.",
      });
    }

    const keepRecent = Math.min(6, Math.max(2, Math.floor(uncompacted.length / 2)));
    const cutoffIdx = uncompacted.length - keepRecent;
    const toCompact = uncompacted.slice(0, cutoffIdx);
    const recent = uncompacted.slice(cutoffIdx);

  const existingSummary = data.row.compact_summary.trim();
  const transcript = toCompact
    .map((m) => `${m.role === "user" ? "User" : "Asisten"}: ${m.content.slice(0, 1200)}`)
    .join("\n");

  let nextSummary = "";
  const aiSummary = await askLocalAiText(
    [
      {
        role: "system",
        content:
          "Ringkas riwayat percakapan ini menjadi poin konteks padat (maks 180 kata, Bahasa Indonesia). Pertahankan angka, keputusan, topik konten @surabaya, dan preferensi user yang masih relevan. Jangan menambahkan fakta baru.",
      },
      {
        role: "user",
        content: `${existingSummary ? `Ringkasan sebelumnya:\n${existingSummary}\n\n` : ""}Pesan tambahan:\n${transcript}`,
      },
    ],
    "auto",
  );

  if (aiSummary?.text) {
    nextSummary = aiSummary.text.trim();
  } else {
    // Fallback deterministic compression if local LLM is offline
    const lines = toCompact
      .slice(-16)
      .map((m) => `- ${m.role === "user" ? "U" : "A"}: ${m.content.replace(/\s+/g, " ").slice(0, 120)}`);
    nextSummary = [existingSummary ? existingSummary.slice(0, 400) : "", ...lines]
      .filter(Boolean)
      .join("\n")
      .slice(0, 1800);
  }

  const lastSeq = toCompact[toCompact.length - 1]?.seq ?? data.row.compacted_until_idx;
  const tokenEstimate =
    estimateTokens(nextSummary) +
    recent.reduce((acc, m) => acc + estimateTokens(m.content), 0);

  updateAiSessionContext(id, profile.id, {
    compactSummary: nextSummary,
    compactedUntilIdx: lastSeq,
    tokenEstimate,
  });

  return NextResponse.json({
    ok: true,
    compacted: true,
    summary: nextSummary,
    tokenEstimate,
    compactedCount: toCompact.length,
    keptRecentCount: recent.length,
  });
}
