"use client";

import Link from "next/link";
import {
  ArrowRight,
  Calendar,
  RefreshCw,
} from "lucide-react";
import { StatusPill } from "@/components/ui/CopyButton";
import { ReviewGlowCard } from "@/components/ui/ReviewGlowCard";
import { LOCAL_ARCHIVE_PHOTOS } from "@/config/gsm";
import { formatIdNumber, formatShortDateId } from "@/lib/format";
import type { LiveIgPayload, ReviewProject, StudioModule } from "@/types/studio";

export function BerandaView({
  projects,
  profiles,
  liveIg,
  loadingIg,
  onRefreshIg,
  onNavigate,
}: {
  projects: ReviewProject[];
  profiles?: import("@/types/studio").PublicUserProfile[];
  liveIg: LiveIgPayload | null;
  loadingIg: boolean;
  onRefreshIg: () => void;
  onNavigate: (mod: StudioModule) => void;
}) {
  const featured = projects.slice(0, 2);
  const waiting = projects.filter((p) => p.status !== "acc").slice(0, 3);
  const approvedCount = projects.filter((p) => p.status === "acc").length;
  const openComments = projects.reduce(
    (sum, p) => sum + p.comments.filter((c) => c.status === "terbuka").length,
    0,
  );
  const avgScore = projects.length
    ? Math.round(projects.reduce((s, p) => s + p.score, 0) / projects.length)
    : 0;

  const now = new Date();
  const monday = new Date(now);
  const diffToMon = (now.getDay() + 6) % 7;
  monday.setHours(0, 0, 0, 0);
  monday.setDate(now.getDate() - diffToMon);
  const dayNames = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];
  const toIsoKey = (dt: Date) =>
    `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
  const todayKey = toIsoKey(now);
  const projectsByDue = new Map<string, ReviewProject[]>();
  for (const p of projects) {
    if (!p.dueDate) continue;
    const dueKey = p.dueDate.slice(0, 10);
    const list = projectsByDue.get(dueKey) ?? [];
    list.push(p);
    projectsByDue.set(dueKey, list);
  }
  const weekDays = dayNames.map((d, i) => {
    const dt = new Date(monday);
    dt.setDate(monday.getDate() + i);
    const key = toIsoKey(dt);
    const dueItems = projectsByDue.get(key) ?? [];
    return { d, n: String(dt.getDate()), key, active: key === todayKey, dueItems };
  });
  const monthLabel = now.toLocaleDateString("id-ID", { month: "long", year: "numeric" });
  const weekDueProjects = weekDays.flatMap((w) => w.dueItems);

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_348px]">
      {/* Left main column */}
      <div className="min-w-0 space-y-5">
        {/* Highlighted Draft Cards */}
        <section>
          <div className="mb-3 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[#141414]">Draf Konten Pilihan</h2>
              <p className="text-xs text-[#5C5752]">
                Pantau progres kelengkapan visual dan catatan review tim IKP.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate("review")}
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-xs font-semibold text-[#8E1E24] hover:underline cursor-pointer"
            >
              <span>Lihat semua</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {featured.map((proj) => (
              <ReviewGlowCard key={proj.id} project={proj} compact profiles={profiles} />
            ))}
          </div>
        </section>

        {/* Compact Metrics Row */}
        <section className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
          <div className="card-warm p-4">
            <p className="text-xs font-medium text-[#5C5752]">Rata-rata Skor Visual</p>
            <p className="mt-1 font-mono text-2xl font-bold text-[#141414] tabular-nums">
              {avgScore}%
            </p>
            <p className="mt-0.5 text-[11px] text-[#5C5752]">Dari {projects.length} draf aktif</p>
          </div>

          <div className="card-warm p-4">
            <p className="text-xs font-medium text-[#5C5752]">Siap Unduh (ACC)</p>
            <p className="mt-1 font-mono text-2xl font-bold text-[#141414] tabular-nums">
              {approvedCount}/{projects.length}
            </p>
            <p className="mt-0.5 text-[11px] text-[#5C5752]">{openComments} catatan belum selesai</p>
          </div>

          <div className="card-warm flex flex-col justify-between p-4">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#5C5752]">Pengikut @surabaya</p>
                <p className="mt-1 font-mono text-xl font-bold text-[#141414] tabular-nums">
                  {liveIg?.followers ? formatIdNumber(liveIg.followers) : "—"}
                </p>
              </div>
              <button
                type="button"
                onClick={onRefreshIg}
                disabled={loadingIg}
                aria-label="Segarkan data Instagram"
                className="rounded-lg border border-[#EAE6E0] p-1.5 text-[#5C5752] hover:bg-[#F7F5F2] hover:text-[#141414] cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingIg ? "animate-spin" : ""}`} />
              </button>
            </div>
            <div className="mt-2 flex items-center justify-between gap-2">
              <span className="truncate text-[11px] text-[#5C5752]">
                {liveIg?.source === "live"
                  ? `Data Instagram terbaru (${liveIg.posts?.length ?? 0} post)`
                  : `Arsip ${liveIg?.posts?.length ?? 0} post`}
              </span>
              <button
                type="button"
                onClick={() => onNavigate("performa")}
                className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#F7F5F2] px-2.5 py-1 text-[10px] font-semibold text-[#141414] hover:bg-[#EAE6E0] cursor-pointer"
              >
                <span>Buka Arsip</span>
              </button>
            </div>
          </div>
        </section>

        {/* Weekly Calendar Strip + Quick Actions */}
        <section className="card-warm p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-[#BE2930]" />
              <h2 className="text-sm font-bold text-[#141414]">Jadwal Produksi Pekan Ini</h2>
            </div>
            <span className="text-xs font-medium text-[#5C5752]">{monthLabel}</span>
          </div>

          <div className="mt-4 grid grid-cols-7 gap-2">
            {weekDays.map((item) => {
              const hasDue = item.dueItems.length > 0;
              return (
                <div
                  key={item.key}
                  title={
                    hasDue
                      ? `Tenggat: ${item.dueItems.map((p) => p.title).join(", ")}`
                      : "Tidak ada tenggat"
                  }
                  className={`flex flex-col items-center justify-center rounded-2xl border py-2.5 text-center ${
                    item.active
                      ? "border-[#BE2930] bg-[#BE2930] text-white"
                      : hasDue
                        ? "border-[#F6BA42] bg-[#FEF6E4] text-[#141414]"
                        : "border-[#EAE6E0] bg-[#F7F5F2] text-[#141414]"
                  }`}
                >
                  <span className={`text-[10px] font-medium ${item.active ? "text-white/85" : "text-[#5C5752]"}`}>
                    {item.d}
                  </span>
                  <span className="mt-0.5 font-mono text-sm font-bold tabular-nums">{item.n}</span>
                  <span className="mt-1 flex h-2 items-center justify-center gap-0.5">
                    {hasDue
                      ? item.dueItems.slice(0, 3).map((p) => (
                          <span
                            key={p.id}
                            className={`h-1.5 w-1.5 rounded-full ${
                              item.active
                                ? "bg-white"
                                : p.status === "acc"
                                  ? "bg-[#6DA06F]"
                                  : p.status === "revisi"
                                    ? "bg-[#BE2930]"
                                    : "bg-[#8B420F]"
                            }`}
                          />
                        ))
                      : null}
                  </span>
                </div>
              );
            })}
          </div>

          {weekDueProjects.length > 0 ? (
            <div className="mt-3 space-y-1.5">
              {weekDueProjects.slice(0, 4).map((p) => (
                <Link
                  key={p.id}
                  href={`/review/${p.id}`}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[#EAE6E0] bg-[#FCFBF9] px-3 py-2 text-xs hover:border-[#BE2930]/50 hover:bg-white"
                >
                  <span className="min-w-0 truncate font-semibold text-[#141414]">{p.title}</span>
                  <span className="shrink-0 font-mono text-[10.5px] text-[#5C5752] tabular-nums">
                    {formatShortDateId(p.dueDate)}
                  </span>
                </Link>
              ))}
            </div>
          ) : (
            <p className="mt-3 rounded-xl border border-dashed border-[#EAE6E0] bg-[#FCFBF9] px-3 py-2.5 text-[11px] text-[#5C5752]">
              Belum ada tenggat review jatuh tempo pada pekan ini.
            </p>
          )}

          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onNavigate("brief")}
              className="rounded-full bg-[#BE2930] px-4 py-2 text-xs font-semibold text-white hover:bg-[#8E1E24] cursor-pointer"
            >
              Buat Proyek Baru
            </button>
            <button
              type="button"
              onClick={() => onNavigate("uji")}
              className="rounded-full border border-[#EAE6E0] bg-white px-4 py-2 text-xs font-semibold text-[#141414] hover:bg-[#F7F5F2] cursor-pointer"
            >
              Cek Draf Visual
            </button>
            <button
              type="button"
              onClick={() => onNavigate("radar")}
              className="rounded-full border border-[#EAE6E0] bg-white px-4 py-2 text-xs font-semibold text-[#141414] hover:bg-[#F7F5F2] cursor-pointer"
            >
              Uji Ide Konten
            </button>
          </div>
        </section>
      </div>

      {/* Right column: Editorial Banner + Waiting Approval */}
      <div className="min-w-0 space-y-5">
        <div className="overflow-hidden rounded-[22px] border border-[#B6E9D2] bg-[#B6E9D2]">
          <div className="relative aspect-[16/9.2] w-full overflow-hidden">
            <img
              src={LOCAL_ARCHIVE_PHOTOS.heroBanner}
              alt="Ilustrasi Tugu Pahlawan, Suroboyo Bus, dan tim redaksi Bidang IKP"
              className="h-full w-full object-cover"
            />
          </div>
          <div className="bg-[#EEF9F4] px-4 py-3.5">
            <p className="text-xs font-bold text-[#141414]">Pusat Produksi @surabaya</p>
            <p className="mt-1 text-[11px] leading-relaxed text-[#4D4843]">
              Seluruh konten wajib melewati cek netralitas ASN, warna identitas, dan batas area aman.
            </p>
          </div>
        </div>

        <section className="card-warm p-5">
          <div className="mb-3.5 flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-[#141414]">Menunggu Persetujuan</h2>
            <span className="rounded-full bg-[#FCECEC] px-2 py-0.5 font-mono text-[10px] font-bold text-[#8E1E24] tabular-nums">
              {waiting.length}
            </span>
          </div>

          <div className="space-y-3">
            {waiting.map((item) => (
              <Link
                key={item.id}
                href={`/review/${item.id}`}
                className="block rounded-2xl border border-[#EAE6E0] bg-[#F7F5F2] p-3.5 transition-colors hover:border-[#BE2930]/50 hover:bg-white"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[13px] font-bold leading-snug text-[#141414]">
                      {item.title}
                    </p>
                    <p className="mt-1 text-[11px] text-[#5C5752]">
                      PIC: {item.pic} · Tenggat {formatShortDateId(item.dueDate)}
                    </p>
                  </div>
                  <span className="shrink-0 font-mono text-sm font-bold text-[#141414] tabular-nums">
                    {item.score}%
                  </span>
                </div>
                <div className="mt-2.5 flex items-center justify-between gap-2">
                  <StatusPill status={item.status} />
                  <span className="text-[11px] font-medium text-[#5C5752]">
                    {item.comments.filter((c) => c.status === "terbuka").length} catatan
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
