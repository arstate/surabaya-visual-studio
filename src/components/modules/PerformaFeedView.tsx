"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { RefreshCw, Download, Database, SlidersHorizontal } from "lucide-react";
import { formatIdNumber, formatShortDateId } from "@/lib/format";
import { computeFeedAnalytics, formatMonthLabel, listAvailableMonths } from "@/lib/feed-analytics";
import { buildYearMonthOptions, enumerateMonths, shiftMonthsBack } from "./performa/date-utils";
import { PerformaSyncModal } from "./performa/PerformaSyncModal";
import { PerformaFilterBar } from "./performa/PerformaFilterBar";
import { PerformaChartsAndPosts, PerformaKpiGrid } from "./performa/PerformaChartsAndPosts";
import { IgPostInsightModal } from "./performa/IgPostInsightModal";
import type { ArchivePost, FeedSyncPayload, MonthSyncStatus } from "@/types/studio";

export function PerformaFeedView({
  feed,
  loading,
  onSync,
  onReloadSqlite,
}: {
  feed: FeedSyncPayload | null;
  loading: boolean;
  onSync: (forceRefresh: boolean) => void;
  onReloadSqlite: () => void;
}) {
  const now = new Date();
  const currentYearNum = now.getFullYear();
  const currentMonthKey = `${currentYearNum}-${String(now.getMonth() + 1).padStart(2, "0")}`;

  // Display filter state (pure local SQLite/browser cache — 0 Meta API calls)
  const [displayYear, setDisplayYear] = useState<string>("semua");
  const [rangeFrom, setRangeFrom] = useState<string>("semua");
  const [rangeTo, setRangeTo] = useState<string>("semua");
  const [query, setQuery] = useState("");
  const [groupTab, setGroupTab] = useState<"semua" | "feed" | "reels">("semua");
  const [filterType, setFilterType] = useState<"semua" | "reel" | "carousel" | "photo">("semua");
  const [sortBy, setSortBy] = useState<"terbaru" | "interaksi" | "suka" | "komentar">("terbaru");
  const [showAll, setShowAll] = useState(false);

  // IG Post Insight Modal + Universal IG Link Lookup
  const [inspectedTarget, setInspectedTarget] = useState<{
    post: ArchivePost;
    username: string;
    followers: number;
  } | null>(null);
  const [linkLoading, setLinkLoading] = useState(false);
  const [linkError, setLinkError] = useState("");

  // Staged monthly sync drawer state
  const [syncPanelOpen, setSyncPanelOpen] = useState(false);
  const [syncYear, setSyncYear] = useState<string>(String(currentYearNum));
  const [syncFrom, setSyncFrom] = useState<string>(`${currentYearNum}-01`);
  const [syncTo, setSyncTo] = useState<string>(currentMonthKey);
  const [skipComplete, setSkipComplete] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [syncProgress, setSyncProgress] = useState<{
    current: number;
    total: number;
    month: string;
    usagePct?: number;
    logs: Array<{ month: string; status: string; detail: string; ok: boolean }>;
  } | null>(null);
  const stopRef = useRef(false);

  const allPosts = useMemo(() => feed?.posts ?? [], [feed?.posts]);
  const followers = feed?.followers ?? 0;

  const availableMonths = useMemo(() => listAvailableMonths(allPosts), [allPosts]);

  // Allow choosing current year + 4 previous years + any year already present in SQLite
  const selectableYears = useMemo(() => {
    const set = new Set<number>();
    for (let y = currentYearNum; y >= currentYearNum - 4; y--) set.add(y);
    for (const m of availableMonths) {
      const y = Number(m.key.slice(0, 4));
      if (Number.isFinite(y) && y >= 2015) set.add(y);
    }
    return Array.from(set).sort((a, b) => b - a);
  }, [currentYearNum, availableMonths]);

  const activeShortcutYear = displayYear === "semua" ? String(currentYearNum) : displayYear;

  const statusMap = useMemo(() => {
    const map = new Map<string, MonthSyncStatus>();
    for (const s of feed?.monthStatuses ?? []) {
      map.set(s.month, s);
    }
    for (const m of availableMonths) {
      if (!map.has(m.key)) {
        map.set(m.key, { month: m.key, postCount: m.count, complete: false, syncedAt: "" });
      }
    }
    return map;
  }, [feed?.monthStatuses, availableMonths]);

  const allMonthsAnalytics = useMemo(
    () => (allPosts.length > 0 ? computeFeedAnalytics(allPosts, followers) : null),
    [allPosts, followers],
  );

  // Normalize display range
  const isAllPeriod = rangeFrom === "semua" || rangeTo === "semua";
  const effFrom = isAllPeriod ? "" : rangeFrom <= rangeTo ? rangeFrom : rangeTo;
  const effTo = isAllPeriod ? "" : rangeFrom <= rangeTo ? rangeTo : rangeFrom;

  const posts = useMemo(() => {
    if (isAllPeriod) return allPosts;
    return allPosts.filter((p) => {
      const m = (p.date || "").slice(0, 7);
      return m >= effFrom && m <= effTo;
    });
  }, [allPosts, isAllPeriod, effFrom, effTo]);

  const analytics = useMemo(
    () =>
      posts.length > 0 || !isAllPeriod
        ? computeFeedAnalytics(posts, followers)
        : feed?.analytics,
    [posts, followers, isAllPeriod, feed?.analytics],
  );

  const feedPosts = useMemo(() => posts.filter((p) => p.mediaType !== "reel"), [posts]);
  const reelPosts = useMemo(() => posts.filter((p) => p.mediaType === "reel"), [posts]);
  const topFeedPosts = useMemo(
    () =>
      [...feedPosts]
        .sort((a, b) => b.likes + b.comments - (a.likes + a.comments))
        .slice(0, 4),
    [feedPosts],
  );
  const topReelPosts = useMemo(
    () =>
      [...reelPosts]
        .sort((a, b) => b.likes + b.comments - (a.likes + a.comments))
        .slice(0, 4),
    [reelPosts],
  );

  const filteredPosts = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = posts
      .filter((p) => {
        if (groupTab === "feed") return p.mediaType !== "reel";
        if (groupTab === "reels") return p.mediaType === "reel";
        return true;
      })
      .filter((p) => (filterType === "semua" ? true : p.mediaType === filterType))
      .filter((p) => {
        if (!q) return true;
        return (
          p.title.toLowerCase().includes(q) ||
          p.caption.toLowerCase().includes(q) ||
          p.code.toLowerCase().includes(q)
        );
      });
    return [...list].sort((a, b) => {
      if (sortBy === "suka") return b.likes - a.likes;
      if (sortBy === "komentar") return b.comments - a.comments;
      if (sortBy === "interaksi") return b.likes + b.comments - (a.likes + a.comments);
      return (b.date || "").localeCompare(a.date || "");
    });
  }, [posts, groupTab, filterType, query, sortBy]);

  const maxFormatAvg = Math.max(
    1,
    ...(analytics?.byFormat.map((f) => f.avgInteraction) ?? [1]),
  );
  const monthlySeries = allMonthsAnalytics?.byMonth ?? [];
  const maxMonthAvg = Math.max(1, ...monthlySeries.map((m) => m.avgInteraction));
  const maxDayAvg = Math.max(
    1,
    ...(analytics?.byDayOfWeek.map((d) => d.avgInteraction) ?? [1]),
  );

  const bestDay = analytics?.byDayOfWeek
    ? [...analytics.byDayOfWeek].sort((a, b) => b.avgInteraction - a.avgInteraction)[0]
    : null;

  const periodLabel = isAllPeriod
    ? "Semua Bulan"
    : effFrom === effTo
      ? formatMonthLabel(effFrom, false)
      : `${formatMonthLabel(effFrom, true)} – ${formatMonthLabel(effTo, true)}`;

  const fetchedLabel = feed?.fetchedAt
    ? new Date(feed.fetchedAt).toLocaleString("id-ID", {
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      })
    : null;

  const syncSelectedMonths = useMemo(() => enumerateMonths(syncFrom, syncTo), [syncFrom, syncTo]);
  const syncTargets = useMemo(
    () =>
      skipComplete
        ? syncSelectedMonths.filter((m) => !statusMap.get(m)?.complete)
        : syncSelectedMonths,
    [syncSelectedMonths, skipComplete, statusMap],
  );
  const yearMonths = useMemo(() => buildYearMonthOptions(syncYear), [syncYear]);

  const applyDisplaySingleMonth = (mKey: string) => {
    setDisplayYear(mKey.slice(0, 4));
    setRangeFrom(mKey);
    setRangeTo(mKey);
  };

  const applyDisplayAll = () => {
    setDisplayYear("semua");
    setRangeFrom("semua");
    setRangeTo("semua");
  };

  const applyDisplayRange = (from: string, to: string) => {
    setDisplayYear(from.slice(0, 4) === to.slice(0, 4) ? from.slice(0, 4) : "semua");
    setRangeFrom(from);
    setRangeTo(to);
  };

  const handleSelectDisplayYear = (val: string) => {
    setDisplayYear(val);
    if (val === "semua") {
      setRangeFrom("semua");
      setRangeTo("semua");
    } else {
      setRangeFrom(`${val}-01`);
      setRangeTo(`${val}-12`);
    }
  };

  const handleSelectSyncYear = (val: string) => {
    setSyncYear(val);
    setSyncFrom(`${val}-01`);
    setSyncTo(val === String(currentYearNum) ? currentMonthKey : `${val}-12`);
  };

  const handleStartStagedSync = async () => {
    if (syncTargets.length === 0 || syncing) return;
    stopRef.current = false;
    setSyncing(true);
    const logs: Array<{ month: string; status: string; detail: string; ok: boolean }> = [];
    let latestUsage: number | undefined;

    for (let i = 0; i < syncTargets.length; i++) {
      if (stopRef.current) {
        logs.push({
          month: syncTargets[i],
          status: "Dihentikan",
          detail: "Proses dihentikan oleh pengguna.",
          ok: false,
        });
        break;
      }
      const m = syncTargets[i];
      setSyncProgress({
        current: i + 1,
        total: syncTargets.length,
        month: m,
        usagePct: latestUsage,
        logs: [...logs],
      });

      try {
        const res = await fetch("/api/meta-feed/sync-month", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ month: m, force: !skipComplete, maxPages: 3 }),
        });
        if (res.status === 401 || res.status === 403) {
          const msg =
            res.status === 401
              ? "Sesi berakhir. Silakan masuk ulang untuk menarik data Instagram."
              : "Peran akun Anda tidak diizinkan menarik ulang data Instagram.";
          logs.unshift({
            month: m,
            status: "Akses Ditolak",
            detail: msg,
            ok: false,
          });
          setSyncProgress({
            current: i + 1,
            total: syncTargets.length,
            month: m,
            usagePct: latestUsage,
            logs: [...logs],
          });
          break;
        }
        const data = (await res.json()) as {
          ok?: boolean;
          fetchedCount?: number;
          monthTotal?: number;
          pagesFetched?: number;
          complete?: boolean;
          skippedFromCache?: boolean;
          usagePct?: number;
          warning?: string;
          rateLimited?: boolean;
        };
        if (typeof data.usagePct === "number") latestUsage = data.usagePct;

        if (data.rateLimited || res.status === 429) {
          logs.unshift({
            month: m,
            status: "Batas Kuota",
            detail: data.warning || "Batas penarikan Instagram tercapai. Proses dihentikan.",
            ok: false,
          });
          setSyncProgress({
            current: i + 1,
            total: syncTargets.length,
            month: m,
            usagePct: latestUsage,
            logs: [...logs],
          });
          break;
        }

        if (data.ok) {
          const detail = data.skippedFromCache
            ? `Sudah lengkap di arsip (${data.monthTotal} post)`
            : `${data.fetchedCount} baru · total ${data.monthTotal} post${data.complete ? " · Lengkap" : " · Parsial"}`;
          logs.unshift({
            month: m,
            status: data.skippedFromCache ? "Lewati" : data.complete ? "Lengkap" : "Parsial",
            detail: data.warning ? `${detail} — ${data.warning}` : detail,
            ok: true,
          });
        } else {
          logs.unshift({
            month: m,
            status: "Gagal",
            detail: data.warning || "Gagal menarik data bulan ini.",
            ok: false,
          });
        }
      } catch {
        logs.unshift({
          month: m,
          status: "Gagal",
          detail: "Koneksi jaringan terputus.",
          ok: false,
        });
      }

      setSyncProgress({
        current: i + 1,
        total: syncTargets.length,
        month: m,
        usagePct: latestUsage,
        logs: [...logs],
      });

      // Gentle 1.2s spacing between months so Meta API usage stays calm
      if (i < syncTargets.length - 1 && !stopRef.current) {
        await new Promise((r) => setTimeout(r, 1200));
      }
    }

    setSyncing(false);
    onReloadSqlite();
    if (syncSelectedMonths.length > 0) {
      applyDisplayRange(syncSelectedMonths[0], syncSelectedMonths[syncSelectedMonths.length - 1]);
    }
  };

  const handleExportCsv = () => {
    const header = [
      "Tanggal",
      "Kode",
      "Jenis",
      "Sumber",
      "Judul",
      "Suka",
      "Komentar",
      "Interaksi",
      "Tayangan_Reels",
      "Tautan",
    ];
    const rows = filteredPosts.map((p: ArchivePost) => [
      p.date,
      p.code,
      p.mediaType,
      p.source,
      `"${p.title.replace(/"/g, '""')}"`,
      String(p.likes),
      String(p.comments),
      String(p.likes + p.comments),
      p.plays !== null && p.plays !== undefined ? String(p.plays) : "",
      p.permalink,
    ]);
    const csv = [header.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    const suffix = isAllPeriod
      ? new Date().toISOString().slice(0, 10)
      : effFrom === effTo
        ? effFrom
        : `${effFrom}_sd_${effTo}`;
    a.download = `performa-feed-surabaya-${suffix}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const displayYearOptions = [
    { key: "semua", label: "Semua Tahun", badge: `${allPosts.length}` },
    ...selectableYears.map((y) => {
      const yStr = String(y);
      const cnt = allPosts.filter((p) => (p.date || "").startsWith(yStr)).length;
      return { key: yStr, label: `Tahun ${yStr}`, badge: cnt > 0 ? `${cnt} post` : "0" };
    }),
  ];

  const displayOptions = [
    { key: "semua", label: "Semua Bulan", badge: `${allPosts.length}` },
    ...(displayYear === "semua"
      ? availableMonths
      : availableMonths.filter((m) => m.key.startsWith(`${displayYear}-`))
    ).map((m) => ({
      key: m.key,
      label: m.label,
      badge: `${m.count}`,
    })),
  ];

  const visibleQuickMonths =
    displayYear === "semua"
      ? availableMonths
      : availableMonths.filter((m) => m.key.startsWith(`${displayYear}-`));

  const syncYearOptions = selectableYears.map((y) => {
    const yStr = String(y);
    const cnt = allPosts.filter((p) => (p.date || "").startsWith(yStr)).length;
    return { key: yStr, label: `Tahun ${yStr}`, badge: cnt > 0 ? `${cnt} post` : "Kosong" };
  });

  const syncMonthDropdownOptions = buildYearMonthOptions(syncYear)
    .reverse()
    .map((m) => {
      const st = statusMap.get(m.key);
      return {
        key: m.key,
        label: m.label,
        badge: st ? (st.complete ? `Lengkap ${st.postCount}` : `${st.postCount}`) : "Kosong",
      };
    });

  return (
    <div className="space-y-5">
      {/* Sync & Period Header Bar */}
      <section className="card-warm flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-bold text-[#141414]">
              Data Feed @surabaya ({analytics ? analytics.totalPosts : 0} post
              {!isAllPeriod ? ` · ${periodLabel}` : " terdata"})
            </h2>
            {feed ? (
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                  feed.source === "live"
                    ? "bg-[#EEF9F4] text-[#141414]"
                    : "bg-[#FEF6E4] text-[#8B420F]"
                }`}
              >
                <Database className="h-3 w-3" />
                {feed.source === "live"
                  ? "Sinkron Baru"
                  : feed.source === "cache"
                    ? "Cache Lokal"
                    : "Arsip Lokal"}
              </span>
            ) : null}
          </div>
          <p className="mt-1 text-xs text-[#5C5752]">
            {feed
              ? `Pengikut: ${formatIdNumber(feed.followers)} · Total unggahan: ${formatIdNumber(feed.mediaCount)} · (${allMonthsAnalytics?.livePostsCount ?? 0} dari Meta API, ${allMonthsAnalytics?.archivePostsCount ?? 0} arsip historis)${fetchedLabel ? ` · Diperbarui: ${fetchedLabel}` : ""}.`
              : "Memuat ringkasan feed @surabaya..."}
          </p>
          {feed?.warning ? (
            <p className="mt-1 text-[11px] font-medium text-[#8B420F]">{feed.warning}</p>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href="/api/export-xlsx"
            className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[#141414] px-3.5 text-xs font-semibold text-white hover:bg-[#333333]"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Ekspor Excel</span>
          </a>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredPosts.length === 0}
            className="inline-flex h-10 items-center gap-1.5 rounded-full border border-[#EAE6E0] bg-white px-3.5 text-xs font-semibold text-[#141414] hover:bg-[#F7F5F2] disabled:opacity-50 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            <span>CSV</span>
          </button>
          <button
            type="button"
            onClick={() => setSyncPanelOpen(true)}
            className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[#BE2930] px-4 text-xs font-semibold text-white hover:bg-[#8E1E24] cursor-pointer"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>Sinkron IG</span>
          </button>
        </div>
      </section>


      <PerformaSyncModal
        open={syncPanelOpen}
        loading={loading}
        syncing={syncing}
        currentYearNum={currentYearNum}
        currentMonthKey={currentMonthKey}
        syncYear={syncYear}
        syncFrom={syncFrom}
        syncTo={syncTo}
        skipComplete={skipComplete}
        syncYearOptions={syncYearOptions}
        syncMonthDropdownOptions={syncMonthDropdownOptions}
        syncTargets={syncTargets}
        syncProgress={syncProgress}
        yearMonths={yearMonths}
        syncSelectedMonths={syncSelectedMonths}
        statusMap={statusMap}
        onSync={onSync}
        onClose={() => setSyncPanelOpen(false)}
        onSelectSyncYear={handleSelectSyncYear}
        onSetSyncYear={setSyncYear}
        onSetSyncFrom={setSyncFrom}
        onSetSyncTo={setSyncTo}
        onSetSkipComplete={setSkipComplete}
        onStartStagedSync={handleStartStagedSync}
        onStopSync={() => {
          stopRef.current = true;
        }}
      />

      <PerformaFilterBar
        displayYear={displayYear}
        displayYearOptions={displayYearOptions}
        displayOptions={displayOptions}
        rangeFrom={rangeFrom}
        rangeTo={rangeTo}
        effFrom={effFrom}
        effTo={effTo}
        isAllPeriod={isAllPeriod}
        activeShortcutYear={activeShortcutYear}
        visibleQuickMonths={visibleQuickMonths}
        onSelectDisplayYear={handleSelectDisplayYear}
        onSetDisplayYear={setDisplayYear}
        onSetRangeFrom={setRangeFrom}
        onSetRangeTo={setRangeTo}
        onApplyAll={applyDisplayAll}
        onApplyRange={applyDisplayRange}
        onApplySingleMonth={applyDisplaySingleMonth}
      />

      <PerformaKpiGrid
        analytics={analytics}
        bestDay={bestDay}
        isAllPeriod={isAllPeriod}
        periodLabel={periodLabel}
      />

      <PerformaChartsAndPosts
        analytics={analytics}
        maxFormatAvg={maxFormatAvg}
        monthlySeries={monthlySeries}
        maxMonthAvg={maxMonthAvg}
        maxDayAvg={maxDayAvg}
        bestDay={bestDay}
        isAllPeriod={isAllPeriod}
        effFrom={effFrom}
        effTo={effTo}
        periodLabel={periodLabel}
        posts={posts}
        feedPosts={feedPosts}
        reelPosts={reelPosts}
        topFeedPosts={topFeedPosts}
        topReelPosts={topReelPosts}
        filteredPosts={filteredPosts}
        filterType={filterType}
        query={query}
        sortBy={sortBy}
        showAll={showAll}
        onApplyAll={applyDisplayAll}
        onApplySingleMonth={applyDisplaySingleMonth}
        onFilterTypeChange={setFilterType}
        onGroupTabChange={setGroupTab}
        onQueryChange={setQuery}
        onToggleSortBy={() =>
          setSortBy((prev) =>
            prev === "terbaru"
              ? "interaksi"
              : prev === "interaksi"
                ? "suka"
                : prev === "suka"
                  ? "komentar"
                  : "terbaru",
          )
        }
        onToggleShowAll={() => setShowAll((v) => !v)}
        onInspectPost={(post) => {
          setLinkError("");
          setInspectedTarget({
            post,
            username: "surabaya",
            followers: followers || 544151,
          });
        }}
        linkLoading={linkLoading}
        linkError={linkError}
        onInspectLink={async (rawUrl) => {
          setLinkLoading(true);
          setLinkError("");
          try {
            const res = await fetch(
              `/api/meta-feed/post-insight?url=${encodeURIComponent(rawUrl)}`,
              { cache: "no-store" },
            );
            const json = (await res.json().catch(() => ({}))) as {
              ok?: boolean;
              post?: ArchivePost;
              username?: string;
              followers?: number;
              error?: string;
            };
            if (!res.ok || !json.ok || !json.post) {
              setLinkError(json.error || "Gagal mengambil insight postingan Instagram.");
              return;
            }
            setInspectedTarget({
              post: json.post,
              username: json.username || "surabaya",
              followers: json.followers || followers || 544151,
            });
          } catch {
            setLinkError("Koneksi gagal saat mengecek link Instagram.");
          } finally {
            setLinkLoading(false);
          }
        }}
      />

      <IgPostInsightModal
        post={inspectedTarget?.post ?? null}
        accountUsername={inspectedTarget?.username}
        followers={inspectedTarget?.followers}
        onClose={() => setInspectedTarget(null)}
      />
    </div>
  );
}
