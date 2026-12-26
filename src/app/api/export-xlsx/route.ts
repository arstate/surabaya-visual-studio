import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { getActiveProfile } from "@/lib/auth";
import { getArchivePosts, readStore } from "@/lib/store";
import { readFeedFromSqlite } from "@/lib/sqlite";
import { BRAND_INFO } from "@/config/gsm";

export const dynamic = "force-dynamic";

function safeCell(val: unknown): string | number {
  if (typeof val === "number") return val;
  const s = String(val ?? "");
  return /^[\s\t\r\n]*[=+\-@]/.test(s) ? `'${s}` : s;
}

export async function GET() {
  const activeProfile = await getActiveProfile();
  if (!activeProfile) {
    return NextResponse.json(
      { ok: false, error: "Silakan masuk ke profil terlebih dahulu untuk mengekspor Excel." },
      { status: 401 },
    );
  }
  try {
    const [fallbackPosts, store] = await Promise.all([getArchivePosts(), readStore()]);
    const dbPosts = readFeedFromSqlite().posts;
    const posts = dbPosts.length > 0 ? dbPosts : fallbackPosts;
    const workbook = new ExcelJS.Workbook();
    workbook.creator = BRAND_INFO.fullName;
    workbook.created = new Date();

    // Sheet 1: Ringkasan Bulanan @surabaya
    const summarySheet = workbook.addWorksheet("Rekap Bulanan");
    summarySheet.columns = [
      { header: "Bulan", key: "bulan", width: 16 },
      { header: "Jumlah Post", key: "jumlah", width: 14 },
      { header: "Reels", key: "reels", width: 10 },
      { header: "Carousel", key: "carousel", width: 10 },
      { header: "Foto", key: "foto", width: 10 },
      { header: "Total Suka", key: "likes", width: 16 },
      { header: "Total Komentar", key: "comments", width: 16 },
      { header: "Total Tayangan Reels", key: "plays", width: 22 },
    ];
    summarySheet.getRow(1).eachCell((cell) => {
      cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFBE2930" } };
      cell.alignment = { vertical: "middle", horizontal: "center" };
    });

    const monthlyMap = new Map<
      string,
      { jumlah: number; reels: number; carousel: number; foto: number; likes: number; comments: number; plays: number }
    >();
    for (const p of posts) {
      const m = p.date.slice(0, 7) || "Lainnya";
      const cur = monthlyMap.get(m) ?? {
        jumlah: 0,
        reels: 0,
        carousel: 0,
        foto: 0,
        likes: 0,
        comments: 0,
        plays: 0,
      };
      cur.jumlah += 1;
      if (p.mediaType === "reel") cur.reels += 1;
      else if (p.mediaType === "carousel") cur.carousel += 1;
      else cur.foto += 1;
      cur.likes += p.likes;
      cur.comments += p.comments;
      cur.plays += p.plays ?? 0;
      monthlyMap.set(m, cur);
    }

    for (const [bulan, v] of [...monthlyMap.entries()].sort()) {
      summarySheet.addRow({ bulan: safeCell(bulan), ...v });
    }

    // Sheet 2: Arsip Post dinamis
    const postSheet = workbook.addWorksheet(`Arsip ${posts.length} Post`);
    postSheet.columns = [
      { header: "Tanggal", key: "date", width: 14 },
      { header: "Kode IG", key: "code", width: 16 },
      { header: "Jenis", key: "mediaType", width: 12 },
      { header: "Judul", key: "title", width: 52 },
      { header: "Suka", key: "likes", width: 12 },
      { header: "Komentar", key: "comments", width: 12 },
      { header: "Tayangan", key: "plays", width: 14 },
      { header: "Tautan", key: "permalink", width: 42 },
    ];
    postSheet.getRow(1).eachCell((cell) => {
      cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF141414" } };
    });
    for (const p of posts) {
      postSheet.addRow({
        date: safeCell(p.date),
        code: safeCell(p.code),
        mediaType: safeCell(p.mediaType),
        title: safeCell(p.title),
        likes: p.likes,
        comments: p.comments,
        plays: p.plays ?? "-",
        permalink: safeCell(p.permalink),
      });
    }

    // Sheet 3: Daftar Review Aktif
    const revSheet = workbook.addWorksheet("Proyek");
    revSheet.columns = [
      { header: "ID", key: "id", width: 24 },
      { header: "Judul", key: "title", width: 38 },
      { header: "Format", key: "formatLabel", width: 16 },
      { header: "PIC", key: "pic", width: 16 },
      { header: "OPD", key: "opd", width: 28 },
      { header: "Skor", key: "score", width: 10 },
      { header: "Status", key: "status", width: 14 },
      { header: "Versi", key: "currentVersion", width: 10 },
      { header: "Disetujui Oleh", key: "approvedBy", width: 24 },
    ];
    revSheet.getRow(1).eachCell((cell) => {
      cell.font = { bold: true, color: { argb: "FF141414" } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFB6E9D2" } };
    });
    for (const r of store.projects) {
      revSheet.addRow({
        id: safeCell(r.id),
        title: safeCell(r.title),
        formatLabel: safeCell(r.formatLabel),
        pic: safeCell(r.pic),
        opd: safeCell(r.opd),
        score: r.score,
        status: r.status.toUpperCase(),
        currentVersion: `v${r.currentVersion}`,
        approvedBy: safeCell(r.approvedBy || "-"),
      });
    }

    const buffer = await workbook.xlsx.writeBuffer();
    return new NextResponse(buffer as ArrayBuffer, {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="rekap-konten-surabaya-2026.xlsx"`,
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return NextResponse.json({ ok: false, error: "Gagal membuat file Excel." }, { status: 500 });
  }
}
