"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  BarChart3,
  Calendar,
  ChevronDown,
  ExternalLink,
  RefreshCw,
  Search,
  TrendingUp,
  Heart,
  MessageCircle,
  Eye,
  Download,
  Film,
  Images,
  Database,
  CheckCircle2,
  CircleDashed,
  Clock,
  Square,
  Play,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { formatIdNumber, formatShortDateId, safeExternalUrl } from "@/lib/format";
import {
  computeFeedAnalytics,
  formatMonthLabel,
  listAvailableMonths,
} from "@/lib/feed-analytics";
import type { ArchivePost, FeedSyncPayload, MonthSyncStatus } from "@/types/studio";

function buildYearMonthOptions(year: string): Array<{ key: string; label: string; shortLabel: string }> {
  const out: Array<{ key: string; label: string; shortLabel: string }> = [];
  for (let m = 1; m <= 12; m++) {
    const key = `${year}-${String(m).padStart(2, "0")}`;
    out.push({
      key,
      label: formatMonthLabel(key, false),
      shortLabel: formatMonthLabel(key, true),
    });
  }
  return out;
}

function shiftMonthsBack(ym: string, monthsBack: number): string {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(y, (m - 1) - monthsBack, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function enumerateMonths(fromMonth: string, toMonth: string): string[] {
  const start = fromMonth <= toMonth ? fromMonth : toMonth;
  const end = fromMonth <= toMonth ? toMonth : fromMonth;
  const [sy, sm] = start.split("-").map(Number);
  const [ey, em] = end.split("-").map(Number);
  const list: string[] = [];
  let y = sy;
  let m = sm;
  while (y < ey || (y === ey && m <= em)) {
    list.push(`${y}-${String(m).padStart(2, "0")}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
    if (list.length >= 24) break;
  }
  return list;
}

function MonthDropdown({
  label,
  value,
  options,
  onChange,
  align = "left",
}: {
  label?: string;
  value: string;
  options: Array<{ key: string; label: string; badge?: string }>;
  onChange: (val: string) => void;
  align?: "left" | "right";
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const active = options.find((o) => o.key === value);

  return (
    <div ref={ref} className="relative">
      {label ? (
        <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-[#5C5752]">
          {label}
        </span>
      ) : null}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="listbox"
        className="inline-flex h-10 w-full min-w-[160px] items-center justify-between gap-2 rounded-full border border-[#EAE6E0] bg-white px-3.5 text-xs font-semibold text-[#141414] hover:border-[#BE2930]/50 cursor-pointer"
      >
        <span className="inline-flex items-center gap-1.5 truncate">
          <Calendar className="h-3.5 w-3.5 shrink-0 text-[#BE2930]" />
          <span className="truncate">{active?.label ?? value}</span>
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-[#5C5752] transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>
      {open ? (
        <div
          role="listbox"
          className={`absolute ${align === "right" ? "right-0" : "left-0"} z-40 mt-2 w-56 rounded-2xl border border-[#EAE6E0] bg-white p-1.5 shadow-[0_12px_32px_rgba(20,20,20,0.12)]`}
        >
          <div className="max-h-60 overflow-y-auto">
            {options.map((o) => (
              <button
                key={o.key}
                type="button"
                role="option"
                aria-selected={o.key === value}
                onClick={() => {
                  onChange(o.key);
                  setOpen(false);
                }}
                className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-medium cursor-pointer ${
                  o.key === value
                    ? "bg-[#BE2930] font-semibold text-white"
                    : "text-[#141414] hover:bg-[#F7F5F2]"
                }`}
              >
                <span>{o.label}</span>
                {o.badge ? (
                  <span className="font-mono text-[10px] opacity-80 tabular-nums">{o.badge}</span>
                ) : null}
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function PostThumbCard({
  post,
  aspectClass,
}: {
  post: ArchivePost;
  aspectClass: string;
}) {
  const [imgState, setImgState] = useState<"loading" | "loaded" | "failed">(
    post.thumb ? "loading" : "failed",
  );
  const imgRef = useRef<HTMLImageElement>(null);
  const href = safeExternalUrl(post.permalink);
  const typeLabel =
    post.mediaType === "reel"
      ? "Reels 9:16"
      : post.mediaType === "carousel"
        ? "Carousel 4:5"
        : "Foto 4:5";

  useEffect(() => {
    if (!post.thumb) {
      setImgState("failed");
      return;
    }
    if (imgRef.current?.complete && imgRef.current.naturalWidth > 0) {
      setImgState("loaded");
      return;
    }
    setImgState("loading");
    const timer = setTimeout(() => {
      setImgState((prev) => (prev === "loaded" ? "loaded" : "failed"));
    }, 10000);
    return () => clearTimeout(timer);
  }, [post.thumb]);

  return (
    <div className="flex flex-col overflow-hidden rounded-2xl border border-[#EAE6E0] bg-[#F7F5F2]">
      <div className={`relative ${aspectClass} w-full overflow-hidden bg-[#1F1D1A]`}>
        {imgState !== "loaded" ? (
          <div className="absolute inset-0 flex h-full w-full flex-col items-center justify-center gap-2 px-4 text-center text-white/80">
            <img
              src="/assets/logos/09_monogram_B_white.svg"
              alt=""
              className="h-9 w-9 object-contain opacity-65"
            />
            <span className="text-[10px] font-medium">
              {imgState === "failed" ? "Pratinjau tidak tersedia" : "Memuat pratinjau..."}
            </span>
          </div>
        ) : null}
        {post.thumb && imgState !== "failed" ? (
          <img
            ref={imgRef}
            src={post.thumb}
            alt={post.title}
            onLoad={() => setImgState("loaded")}
            onError={() => setImgState("failed")}
            className={`relative z-10 h-full w-full object-cover ${
              imgState === "loaded" ? "opacity-100" : "opacity-0"
            }`}
          />
        ) : null}
      </div>
      <div className="flex flex-1 flex-col p-3">
        <div className="flex items-center justify-between gap-2 text-[10px] text-[#5C5752]">
          <span>{formatShortDateId(post.date)}</span>
          <span className="rounded-full bg-white px-2 py-0.5 font-semibold text-[#141414]">
            {typeLabel}
          </span>
        </div>
        <p className="mt-1.5 line-clamp-2 text-xs font-bold leading-snug text-[#141414]">
          {post.title}
        </p>
        <div className="mt-auto flex flex-wrap items-center justify-between gap-1.5 pt-3 text-[11px] text-[#5C5752]">
          <span className="inline-flex flex-wrap items-center gap-2 font-mono tabular-nums">
            <span className="inline-flex items-center gap-1">
              <Heart className="h-3 w-3 text-[#BE2930]" />
              {formatIdNumber(post.likes)}
            </span>
            <span className="inline-flex items-center gap-1">
              <MessageCircle className="h-3 w-3" />
              {formatIdNumber(post.comments)}
            </span>
            {post.plays !== null && post.plays !== undefined ? (
              <span className="inline-flex items-center gap-1 text-[#141414]">
                <Eye className="h-3 w-3 text-[#6DA06F]" />
                {formatIdNumber(post.plays)}
              </span>
            ) : null}
          </span>
          {href ? (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-[#8E1E24] hover:underline"
            >
              <span>IG</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          ) : null}
        </div>
      </div>
    </div>
  );
}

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
          logs.unshift({
            month: m,
            status: "Akses Ditolak",
            detail:
              res.status === 401
                ? "Sesi berakhir. Silakan masuk ulang untuk menarik data Instagram."
                : "Peran akun Anda tidak diizinkan menarik ulang data Instagram.",
            ok: false,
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

      {/* Staged Month-by-Month Sync Modal */}
      {syncPanelOpen ? (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget && !syncing) setSyncPanelOpen(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#141414]/50 p-4 backdrop-blur-xs"
        >
        <section
          role="dialog"
          aria-modal="true"
          aria-label="Sinkronisasi Data Instagram"
          className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-[24px] border border-[#EAE6E0] bg-[#FCFBF9] p-5 shadow-2xl"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-[#141414]">
                Sinkronisasi Data Instagram Bertahap (Per Bulan / 1 Tahun)
              </h3>
              <p className="mt-0.5 text-xs text-[#5C5752]">
                Data ditarik per bulan dengan jeda aman. Bulan yang sudah lengkap dilewati otomatis.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onSync(true)}
                disabled={loading || syncing}
                title="Segarkan cepat 200 post terbaru"
                className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[#EAE6E0] bg-white px-3 text-[11px] font-semibold text-[#141414] hover:bg-[#F7F5F2] disabled:opacity-60 cursor-pointer"
              >
                <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} />
                <span>{loading ? "Menarik..." : "Tarik Cepat 200 Post"}</span>
              </button>
              <button
                type="button"
                disabled={syncing}
                onClick={() => setSyncPanelOpen(false)}
                aria-label="Tutup panel tarik data"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#EAE6E0] bg-white text-[#5C5752] hover:text-[#141414] disabled:opacity-40 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Preset Buttons */}
          <div className="mt-4 flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] font-semibold text-[#5C5752]">Preset cepat:</span>
            {[
              { label: "Bulan Ini", year: String(currentYearNum), from: currentMonthKey, to: currentMonthKey },
              {
                label: "3 Bulan Terakhir",
                year: shiftMonthsBack(currentMonthKey, 2).slice(0, 4),
                from: shiftMonthsBack(currentMonthKey, 2),
                to: currentMonthKey,
              },
              {
                label: "6 Bulan Terakhir",
                year: shiftMonthsBack(currentMonthKey, 5).slice(0, 4),
                from: shiftMonthsBack(currentMonthKey, 5),
                to: currentMonthKey,
              },
              {
                label: `1 Tahun Penuh (${syncYear})`,
                year: syncYear,
                from: `${syncYear}-01`,
                to: syncYear === String(currentYearNum) ? currentMonthKey : `${syncYear}-12`,
              },
              {
                label: `Jan–Jun ${syncYear}`,
                year: syncYear,
                from: `${syncYear}-01`,
                to: `${syncYear}-06`,
              },
              {
                label: `Jul–Des ${syncYear}`,
                year: syncYear,
                from: `${syncYear}-07`,
                to: `${syncYear}-12`,
              },
            ].map((p) => (
              <button
                key={p.label}
                type="button"
                disabled={syncing}
                onClick={() => {
                  setSyncYear(p.year);
                  setSyncFrom(p.from);
                  setSyncTo(p.to);
                }}
                className="rounded-full border border-[#EAE6E0] bg-white px-3 py-1 text-[11px] font-semibold text-[#141414] hover:border-[#BE2930]/50 disabled:opacity-50 cursor-pointer"
              >
                {p.label}
              </button>
            ))}
          </div>

          {/* Year + From / To Dropdowns + Skip Toggle + Start Button */}
          <div className="mt-4 flex flex-wrap items-end gap-3">
            <MonthDropdown
              label="Tahun Arsip"
              value={syncYear}
              options={syncYearOptions}
              onChange={handleSelectSyncYear}
            />
            <MonthDropdown
              label="Dari Bulan"
              value={syncFrom}
              options={syncMonthDropdownOptions}
              onChange={setSyncFrom}
            />
            <MonthDropdown
              label="Sampai Bulan"
              value={syncTo}
              options={syncMonthDropdownOptions}
              onChange={setSyncTo}
            />
            <label className="flex h-10 items-center gap-2 rounded-full border border-[#EAE6E0] bg-white px-3.5 text-xs font-medium text-[#141414] cursor-pointer">
              <input
                type="checkbox"
                checked={skipComplete}
                onChange={(e) => setSkipComplete(e.target.checked)}
                disabled={syncing}
                className="h-3.5 w-3.5 accent-[#BE2930]"
              />
              <span>Lewati bulan yang sudah lengkap</span>
            </label>
            <div className="ml-auto flex items-center gap-2">
              {syncing ? (
                <button
                  type="button"
                  onClick={() => {
                    stopRef.current = true;
                  }}
                  className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[#141414] px-4 text-xs font-semibold text-white hover:bg-[#333333] cursor-pointer"
                >
                  <Square className="h-3 w-3 fill-current" />
                  <span>Berhenti</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleStartStagedSync()}
                  disabled={syncTargets.length === 0}
                  className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[#BE2930] px-4 text-xs font-semibold text-white hover:bg-[#8E1E24] disabled:opacity-50 cursor-pointer"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  <span>
                    Mulai Tarik {syncTargets.length} Bulan
                  </span>
                </button>
              )}
            </div>
          </div>

          <p className="mt-2.5 text-[11px] text-[#5C5752]">
            Perkiraan kuota penarikan:{" "}
            <strong className="font-mono text-[#141414]">
              {syncTargets.length}–{syncTargets.length * 2}
            </strong>{" "}
            dari ~200/jam.
            {syncProgress?.usagePct !== undefined
              ? ` Pemakaian saat ini: ${syncProgress.usagePct}%.`
              : ""}
          </p>

          {/* 12-Month SQLite Status Grid */}
          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
            {yearMonths.map((m) => {
              const st = statusMap.get(m.key);
              const inRange = syncSelectedMonths.includes(m.key);
              const isComplete = Boolean(st?.complete);
              const hasPosts = (st?.postCount ?? 0) > 0;
              return (
                <button
                  key={m.key}
                  type="button"
                  disabled={syncing}
                  onClick={() => {
                    setSyncFrom(m.key);
                    setSyncTo(m.key);
                  }}
                  className={`flex flex-col items-start rounded-xl border p-2.5 text-left transition-colors cursor-pointer ${
                    inRange
                      ? "border-[#BE2930] bg-[#FCECEC]/70"
                      : "border-[#EAE6E0] bg-white hover:bg-[#F7F5F2]"
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-1">
                    <span className="text-[11px] font-bold text-[#141414]">{m.shortLabel}</span>
                    {isComplete ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#6DA06F]" />
                    ) : hasPosts ? (
                      <Clock className="h-3.5 w-3.5 text-[#F6BA42]" />
                    ) : (
                      <CircleDashed className="h-3.5 w-3.5 text-[#5C5752]/60" />
                    )}
                  </div>
                  <span className="mt-1 text-[10px] text-[#5C5752]">
                    {isComplete
                      ? `Lengkap · ${st?.postCount ?? 0} post`
                      : hasPosts
                        ? `Parsial · ${st?.postCount ?? 0} post`
                        : "Belum ditarik"}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Live Progress Bar & Log */}
          {syncProgress ? (
            <div className="mt-4 rounded-xl border border-[#EAE6E0] bg-white p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[#141414]">
                  {syncing
                    ? `Menarik ${formatMonthLabel(syncProgress.month, false)} (${syncProgress.current}/${syncProgress.total})`
                    : `Selesai (${syncProgress.logs.length} bulan diproses)`}
                </span>
                <span className="font-mono text-[11px] text-[#5C5752] tabular-nums">
                  {Math.round((syncProgress.current / Math.max(1, syncProgress.total)) * 100)}%
                </span>
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#F2EFEA]">
                <div
                  className="h-full rounded-full bg-[#BE2930] transition-all"
                  style={{
                    width: `${Math.round((syncProgress.current / Math.max(1, syncProgress.total)) * 100)}%`,
                  }}
                />
              </div>
              {syncProgress.logs.length > 0 ? (
                <div className="mt-3 max-h-36 space-y-1 overflow-y-auto text-[11px]">
                  {syncProgress.logs.map((l, idx) => (
                    <div
                      key={`${l.month}-${idx}`}
                      className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F2EFEA] pb-1 last:border-b-0"
                    >
                      <span className="font-semibold text-[#141414]">
                        {formatMonthLabel(l.month, true)}
                        <span
                          className={`ml-2 rounded-full px-2 py-0.5 text-[10px] ${
                            l.ok ? "bg-[#EEF9F4] text-[#141414]" : "bg-[#FCECEC] text-[#8E1E24]"
                          }`}
                        >
                          {l.status}
                        </span>
                      </span>
                      <span className="text-[#5C5752]">{l.detail}</span>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
        </section>
        </div>
      ) : null}

      {/* Local Display Range Filter Bar (0 Meta API calls) */}
      <section className="space-y-3 rounded-2xl border border-[#EAE6E0] bg-[#FCFBF9] p-3.5">
        <div className="flex flex-wrap items-end gap-2.5">
          <MonthDropdown
            label="Pilih Tahun"
            value={displayYear}
            options={displayYearOptions}
            onChange={handleSelectDisplayYear}
          />
          <MonthDropdown
            label="Dari Bulan"
            value={rangeFrom}
            options={displayOptions}
            onChange={(val) => {
              setRangeFrom(val);
              if (val === "semua") {
                setRangeTo("semua");
                setDisplayYear("semua");
              } else {
                setDisplayYear(val.slice(0, 4));
                if (rangeTo === "semua" || rangeTo.slice(0, 4) !== val.slice(0, 4)) setRangeTo(val);
              }
            }}
          />
          <MonthDropdown
            label="Sampai Bulan"
            value={rangeTo}
            options={displayOptions}
            onChange={(val) => {
              setRangeTo(val);
              if (val === "semua") {
                setRangeFrom("semua");
                setDisplayYear("semua");
              } else {
                if (rangeFrom === "semua") setRangeFrom(val);
              }
            }}
          />
          <div className="flex flex-wrap items-center gap-1.5 pb-0.5">
            {[
              { label: "Semua Data", action: applyDisplayAll, active: isAllPeriod },
              {
                label: `1 Tahun (${activeShortcutYear})`,
                action: () => applyDisplayRange(`${activeShortcutYear}-01`, `${activeShortcutYear}-12`),
                active:
                  !isAllPeriod &&
                  effFrom === `${activeShortcutYear}-01` &&
                  effTo === `${activeShortcutYear}-12`,
              },
              {
                label: "Jan–Mar",
                title: "Triwulan 1 (Januari – Maret)",
                action: () => applyDisplayRange(`${activeShortcutYear}-01`, `${activeShortcutYear}-03`),
                active:
                  !isAllPeriod &&
                  effFrom === `${activeShortcutYear}-01` &&
                  effTo === `${activeShortcutYear}-03`,
              },
              {
                label: "Apr–Jun",
                title: "Triwulan 2 (April – Juni)",
                action: () => applyDisplayRange(`${activeShortcutYear}-04`, `${activeShortcutYear}-06`),
                active:
                  !isAllPeriod &&
                  effFrom === `${activeShortcutYear}-04` &&
                  effTo === `${activeShortcutYear}-06`,
              },
              {
                label: "Jul–Sep",
                title: "Triwulan 3 (Juli – September)",
                action: () => applyDisplayRange(`${activeShortcutYear}-07`, `${activeShortcutYear}-09`),
                active:
                  !isAllPeriod &&
                  effFrom === `${activeShortcutYear}-07` &&
                  effTo === `${activeShortcutYear}-09`,
              },
              {
                label: "Okt–Des",
                title: "Triwulan 4 (Oktober – Desember)",
                action: () => applyDisplayRange(`${activeShortcutYear}-10`, `${activeShortcutYear}-12`),
                active:
                  !isAllPeriod &&
                  effFrom === `${activeShortcutYear}-10` &&
                  effTo === `${activeShortcutYear}-12`,
              },
            ].map((q) => (
              <button
                key={q.label}
                type="button"
                title={q.title}
                onClick={q.action}
                className={`rounded-full px-3 py-1.5 text-[11px] font-semibold cursor-pointer ${
                  q.active
                    ? "bg-[#141414] text-white"
                    : "border border-[#EAE6E0] bg-white text-[#5C5752] hover:text-[#141414]"
                }`}
              >
                {q.label}
              </button>
            ))}
          </div>
        </div>

        {/* Quick Pills for months already stored in SQLite */}
        {visibleQuickMonths.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1.5 border-t border-[#EAE6E0]/70 pt-2.5">
            <span className="mr-1 text-[10.5px] font-semibold text-[#5C5752]">
              Bulan tersimpan{displayYear !== "semua" ? ` (${displayYear})` : ""}:
            </span>
            {visibleQuickMonths.map((m) => {
              const isActive = !isAllPeriod && effFrom === m.key && effTo === m.key;
              return (
                <button
                  key={m.key}
                  type="button"
                  onClick={() => (isActive ? applyDisplayAll() : applyDisplaySingleMonth(m.key))}
                  className={`rounded-full px-2.5 py-1 text-[10.5px] font-semibold cursor-pointer ${
                    isActive
                      ? "bg-[#BE2930] text-white"
                      : "border border-[#EAE6E0] bg-white text-[#5C5752] hover:border-[#BE2930]/40 hover:text-[#141414]"
                  }`}
                >
                  {m.shortLabel} ({m.count})
                </button>
              );
            })}
          </div>
        ) : (
          <p className="border-t border-[#EAE6E0]/70 pt-2.5 text-[11px] text-[#5C5752]">
            Belum ada data tersimpan untuk tahun {displayYear}. Klik{" "}
            <strong className="text-[#141414]">Sinkron IG</strong> di atas lalu pilih{" "}
            <strong className="text-[#141414]">Tahun {displayYear}</strong> untuk memuat datanya dari Instagram.
          </p>
        )}
      </section>

      {/* 4 KPI Summary Cards */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="card-warm p-4">
          <p className="text-[11px] font-medium text-[#5C5752]">
            Rata-rata Interaksi / Post
          </p>
          <p className="mt-1 font-mono text-2xl font-bold text-[#141414] tabular-nums">
            {analytics ? formatIdNumber(analytics.avgInteraction) : "-"}
          </p>
          <p className="mt-1 text-[11px] text-[#5C5752]">
            {analytics
              ? `${formatIdNumber(analytics.avgLikes)} suka · ${formatIdNumber(analytics.avgComments)} komen`
              : "Menunggu data"}
          </p>
        </div>

        <div className="card-warm p-4">
          <p className="text-[11px] font-medium text-[#5C5752]">Rasio Interaksi / Pengikut</p>
          <p className="mt-1 font-mono text-2xl font-bold text-[#BE2930] tabular-nums">
            {analytics?.avgEngagementRatePct !== null && analytics?.avgEngagementRatePct !== undefined
              ? `${analytics.avgEngagementRatePct.toFixed(3).replace(".", ",")}%`
              : "-"}
          </p>
          <p className="mt-1 text-[11px] text-[#5C5752]">
            Total {analytics ? formatIdNumber(analytics.totalLikes + analytics.totalComments) : "-"} interaksi pada periode ini
          </p>
        </div>

        <div className="card-warm p-4">
          <p className="text-[11px] font-medium text-[#5C5752]">Format Paling Kuat</p>
          <p className="mt-1 text-2xl font-bold text-[#141414]">
            {analytics?.bestFormat ?? "-"}
          </p>
          <p className="mt-1 text-[11px] text-[#5C5752]">
            {isAllPeriod
              ? "Rata-rata tertinggi semua data"
              : `Rata-rata tertinggi ${periodLabel}`}
          </p>
        </div>

        <div className="card-warm p-4">
          <p className="text-[11px] font-medium text-[#5C5752]">Hari Posting Terbaik</p>
          <p className="mt-1 text-2xl font-bold text-[#141414]">
            {bestDay && bestDay.count > 0 ? bestDay.day : "-"}
          </p>
          <p className="mt-1 text-[11px] text-[#5C5752]">
            {bestDay && bestDay.count > 0
              ? `Rata-rata ${formatIdNumber(bestDay.avgInteraction)} interaksi (${bestDay.count} post)`
              : "Belum cukup data"}
          </p>
        </div>
      </section>

      {/* Analytics Charts */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="card-warm p-5">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-[#BE2930]" />
            <h3 className="text-sm font-bold text-[#141414]">Performa per Format</h3>
          </div>
          <div className="mt-4 space-y-3">
            {(analytics?.byFormat ?? []).map((f) => {
              const pct = Math.max(4, Math.round((f.avgInteraction / maxFormatAvg) * 100));
              return (
                <div key={f.format}>
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#141414]">
                      {f.label} <span className="font-normal text-[#5C5752]">({f.count})</span>
                    </span>
                    <span className="font-mono font-bold text-[#141414] tabular-nums">
                      {formatIdNumber(f.avgInteraction)}
                    </span>
                  </div>
                  <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-[#F2EFEA]">
                    <div
                      className="h-full rounded-full bg-[#BE2930] transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <p className="mt-1 text-[10px] text-[#5C5752]">
                    {formatIdNumber(f.avgLikes)} suka · {formatIdNumber(f.avgComments)} komentar
                  </p>
                </div>
              );
            })}
          </div>
        </div>

        <div className="card-warm p-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-[#6DA06F]" />
              <h3 className="text-sm font-bold text-[#141414]">Tren Rata-rata Bulanan</h3>
            </div>
            <span className="text-[10px] text-[#5C5752]">Klik bar untuk filter</span>
          </div>
          <div className="mt-4 space-y-2">
            {monthlySeries.map((m) => {
              const pct = Math.max(4, Math.round((m.avgInteraction / maxMonthAvg) * 100));
              const isInRange = !isAllPeriod && m.month >= effFrom && m.month <= effTo;
              return (
                <button
                  key={m.month}
                  type="button"
                  onClick={() =>
                    !isAllPeriod && effFrom === m.month && effTo === m.month
                      ? applyDisplayAll()
                      : applyDisplaySingleMonth(m.month)
                  }
                  className={`flex w-full items-center gap-2.5 rounded-lg px-1.5 py-1 text-xs transition-colors cursor-pointer ${
                    isInRange ? "bg-[#FCECEC]" : "hover:bg-[#F7F5F2]"
                  }`}
                >
                  <span
                    className={`w-16 shrink-0 text-left font-mono text-[11px] ${
                      isInRange ? "font-bold text-[#BE2930]" : "text-[#5C5752]"
                    }`}
                  >
                    {m.month}
                  </span>
                  <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-[#F2EFEA]">
                    <div
                      className={`h-full rounded-full transition-all ${
                        isInRange ? "bg-[#BE2930]" : "bg-[#6DA06F]"
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <span className="w-14 shrink-0 text-right font-mono text-[11px] font-semibold text-[#141414] tabular-nums">
                    {formatIdNumber(m.avgInteraction)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="card-warm p-5">
          <h3 className="text-sm font-bold text-[#141414]">Performa per Hari</h3>
          <p className="mt-0.5 text-[11px] text-[#5C5752]">
            Rata-rata suka + komentar berdasarkan hari unggah.
          </p>
          <div className="mt-4 flex h-[168px] items-end justify-between gap-2">
            {(analytics?.byDayOfWeek ?? []).map((d) => {
              const heightPct =
                d.count > 0 ? Math.max(10, Math.round((d.avgInteraction / maxDayAvg) * 100)) : 4;
              const isBest = bestDay && d.day === bestDay.day && d.count > 0;
              return (
                <div key={d.day} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
                  <span className="font-mono text-[9px] text-[#5C5752] tabular-nums">
                    {d.count > 0 ? formatIdNumber(d.avgInteraction) : "-"}
                  </span>
                  <div
                    className={`w-full rounded-t-lg transition-all ${
                      isBest ? "bg-[#BE2930]" : "bg-[#F6BA42]"
                    }`}
                    style={{ height: `${heightPct}%` }}
                  />
                  <span className="text-[10px] font-semibold text-[#141414]">{d.day}</span>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Grouped Top Posts: Feed (4:5) & Reels (9:16) */}
      <section className="card-warm space-y-6 p-5">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Images className="h-4 w-4 text-[#BE2930]" />
              <h3 className="text-sm font-bold text-[#141414]">
                Feed Teratas — Carousel &amp; Foto ({feedPosts.length} post)
              </h3>
            </div>
            <span className="text-[11px] text-[#5C5752]">Rasio asli 4:5 (1080×1350)</span>
          </div>
          {topFeedPosts.length > 0 ? (
            <div className="mt-3 grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
              {topFeedPosts.map((post) => (
                <PostThumbCard key={post.code} post={post} aspectClass="aspect-[4/5]" />
              ))}
            </div>
          ) : (
            <p className="mt-3 rounded-xl bg-[#F7F5F2] px-4 py-6 text-center text-xs text-[#5C5752]">
              Belum ada post Feed pada periode ini.
            </p>
          )}
        </div>

        <div className="border-t border-[#EAE6E0] pt-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Film className="h-4 w-4 text-[#BE2930]" />
              <h3 className="text-sm font-bold text-[#141414]">
                Reels Teratas — Video Vertikal ({reelPosts.length} post)
              </h3>
            </div>
            <span className="text-[11px] text-[#5C5752]">Rasio asli 9:16 (1080×1920)</span>
          </div>
          {topReelPosts.length > 0 ? (
            <div className="mt-3 grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
              {topReelPosts.map((post) => (
                <PostThumbCard key={post.code} post={post} aspectClass="aspect-[9/16]" />
              ))}
            </div>
          ) : (
            <p className="mt-3 rounded-xl bg-[#F7F5F2] px-4 py-6 text-center text-xs text-[#5C5752]">
              Belum ada post Reels pada periode ini.
            </p>
          )}
        </div>
      </section>

      {/* Full Feed Table */}
      <section className="card-warm p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-[#141414]">
              Semua Konten Masuk ({filteredPosts.length})
            </h3>
            <p className="text-[11px] text-[#5C5752]">
              {isAllPeriod
                ? "Menampilkan semua bulan di arsip."
                : `Menampilkan periode ${periodLabel}.`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-full border border-[#EAE6E0] bg-[#F7F5F2] p-0.5">
              {(
                [
                  { id: "semua", label: `Semua (${posts.length})` },
                  { id: "carousel", label: `Carousel (${posts.filter((p) => p.mediaType === "carousel").length})` },
                  { id: "photo", label: `Foto (${posts.filter((p) => p.mediaType === "photo").length})` },
                  { id: "reel", label: `Reels (${reelPosts.length})` },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setFilterType(t.id);
                    setGroupTab(t.id === "reel" ? "reels" : t.id === "semua" ? "semua" : "feed");
                  }}
                  className={`rounded-full px-3 py-1 text-[11px] font-semibold cursor-pointer ${
                    filterType === t.id
                      ? "bg-[#BE2930] text-white"
                      : "text-[#5C5752] hover:text-[#141414]"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#5C5752]" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cari caption atau kode..."
                className="w-48 rounded-full border border-[#EAE6E0] bg-[#F7F5F2] py-1.5 pl-8 pr-3 text-xs text-[#141414] focus:border-[#BE2930] focus:bg-white focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() =>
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
              className="rounded-full border border-[#EAE6E0] bg-[#F7F5F2] px-3 py-1 text-[11px] font-semibold text-[#141414] hover:bg-[#EAE6E0] cursor-pointer"
            >
              Urut: {sortBy}
            </button>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto rounded-xl border border-[#EAE6E0]">
          <table className="w-full min-w-[820px] text-left text-xs">
            <thead className="bg-[#F7F5F2] text-[11px] font-semibold text-[#5C5752]">
              <tr>
                <th className="px-3.5 py-2.5">Tanggal</th>
                <th className="px-3.5 py-2.5">Jenis</th>
                <th className="px-3.5 py-2.5">Sumber</th>
                <th className="px-3.5 py-2.5">Judul / Baris Pertama</th>
                <th className="px-3.5 py-2.5 text-right">Suka</th>
                <th className="px-3.5 py-2.5 text-right">Komentar</th>
                <th className="px-3.5 py-2.5 text-right">Interaksi</th>
                <th className="px-3.5 py-2.5 text-right">Tayangan</th>
                <th className="px-3.5 py-2.5 text-right">Tautan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAE6E0]">
              {(showAll ? filteredPosts : filteredPosts.slice(0, 25)).map((post) => (
                <tr key={post.code} className="hover:bg-[#F7F5F2]/60">
                  <td className="whitespace-nowrap px-3.5 py-2.5 font-mono text-[11px] text-[#5C5752]">
                    {formatShortDateId(post.date)}
                  </td>
                  <td className="px-3.5 py-2.5">
                    <span className="rounded-full bg-[#EEF9F4] px-2 py-0.5 text-[10px] font-semibold capitalize text-[#141414]">
                      {post.mediaType}
                    </span>
                  </td>
                  <td className="px-3.5 py-2.5">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        post.source === "live"
                          ? "bg-[#EEF9F4] text-[#141414]"
                          : "bg-[#F7F5F2] text-[#5C5752]"
                      }`}
                    >
                      {post.source === "live" ? "Meta API" : "Arsip"}
                    </span>
                  </td>
                  <td className="max-w-[340px] px-3.5 py-2.5 leading-snug font-medium text-[#141414]">
                    {post.title}
                  </td>
                  <td className="px-3.5 py-2.5 text-right font-mono tabular-nums">
                    {formatIdNumber(post.likes)}
                  </td>
                  <td className="px-3.5 py-2.5 text-right font-mono tabular-nums">
                    {formatIdNumber(post.comments)}
                  </td>
                  <td className="px-3.5 py-2.5 text-right font-mono font-bold text-[#141414] tabular-nums">
                    {formatIdNumber(post.likes + post.comments)}
                  </td>
                  <td className="px-3.5 py-2.5 text-right font-mono text-[#5C5752] tabular-nums">
                    {post.plays !== null && post.plays !== undefined
                      ? formatIdNumber(post.plays)
                      : "-"}
                  </td>
                  <td className="px-3.5 py-2.5 text-right">
                    {safeExternalUrl(post.permalink) ? (
                      <a
                        href={safeExternalUrl(post.permalink) ?? "#"}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-[#8E1E24] hover:underline"
                      >
                        <span>IG</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    ) : (
                      <span className="text-[#5C5752]">-</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {filteredPosts.length > 25 ? (
          <div className="mt-3 text-center">
            <button
              type="button"
              onClick={() => setShowAll((v) => !v)}
              className="rounded-full border border-[#EAE6E0] bg-white px-4 py-1.5 text-xs font-semibold text-[#141414] hover:bg-[#F7F5F2] cursor-pointer"
            >
              {showAll
                ? "Tampilkan 25 terbaru"
                : `Tampilkan semua ${filteredPosts.length} post`}
            </button>
          </div>
        ) : null}
      </section>
    </div>
  );
}
