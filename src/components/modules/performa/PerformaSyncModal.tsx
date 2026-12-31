"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

import {
  CheckCircle2,
  CircleDashed,
  Clock,
  Play,
  RefreshCw,
  Square,
  X,
} from "lucide-react";
import { formatMonthLabel } from "@/lib/feed-analytics";
import { shiftMonthsBack } from "./date-utils";
import { MonthDropdown } from "./PerformaWidgets";
import type { MonthSyncStatus } from "@/types/studio";

export interface PerformaSyncModalProps {
  open: boolean;
  loading: boolean;
  syncing: boolean;
  currentYearNum: number;
  currentMonthKey: string;
  syncYear: string;
  syncFrom: string;
  syncTo: string;
  skipComplete: boolean;
  syncYearOptions: Array<{ key: string; label: string }>;
  syncMonthDropdownOptions: Array<{ key: string; label: string; badge?: string }>;
  syncTargets: string[];
  syncProgress: {
    current: number;
    total: number;
    month: string;
    usagePct?: number;
    logs: Array<{ month: string; status: string; detail: string; ok: boolean }>;
  } | null;
  yearMonths: Array<{ key: string; label: string; shortLabel: string }>;
  syncSelectedMonths: string[];
  statusMap: Map<string, MonthSyncStatus>;
  onSync: (forceRefresh: boolean) => void;
  onClose: () => void;
  onSelectSyncYear: (y: string) => void;
  onSetSyncYear: (y: string) => void;
  onSetSyncFrom: (ym: string) => void;
  onSetSyncTo: (ym: string) => void;
  onSetSkipComplete: (v: boolean) => void;
  onStartStagedSync: () => void;
  onStopSync: () => void;
}

export function PerformaSyncModal(props: PerformaSyncModalProps) {
  const {
    open,
    loading,
    syncing,
    currentYearNum,
    currentMonthKey,
    syncYear,
    syncFrom,
    syncTo,
    skipComplete,
    syncYearOptions,
    syncMonthDropdownOptions,
    syncTargets,
    syncProgress,
    yearMonths,
    syncSelectedMonths,
    statusMap,
    onSync,
    onClose,
    onSelectSyncYear,
    onSetSyncYear,
    onSetSyncFrom,
    onSetSyncTo,
    onSetSkipComplete,
    onStartStagedSync,
    onStopSync,
  } = props;

  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open || syncing) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onEsc);
    return () => window.removeEventListener("keydown", onEsc);
  }, [open, syncing, onClose]);

  if (!open || !mounted || typeof document === "undefined") return null;

  return createPortal(
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget && !syncing) onClose();
          }}
          className="ai-backdrop-in fixed inset-0 z-[120] flex items-center justify-center bg-[#141414]/50 p-4"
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
                onClick={() => onClose()}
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
                  onSetSyncYear(p.year);
                  onSetSyncFrom(p.from);
                  onSetSyncTo(p.to);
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
              onChange={onSelectSyncYear}
            />
            <MonthDropdown
              label="Dari Bulan"
              value={syncFrom}
              options={syncMonthDropdownOptions}
              onChange={onSetSyncFrom}
            />
            <MonthDropdown
              label="Sampai Bulan"
              value={syncTo}
              options={syncMonthDropdownOptions}
              onChange={onSetSyncTo}
            />
            <label className="flex h-10 items-center gap-2 rounded-full border border-[#EAE6E0] bg-white px-3.5 text-xs font-medium text-[#141414] cursor-pointer">
              <input
                type="checkbox"
                checked={skipComplete}
                onChange={(e) => onSetSkipComplete(e.target.checked)}
                disabled={syncing}
                className="h-3.5 w-3.5 accent-[#BE2930]"
              />
              <span>Lewati bulan yang sudah lengkap</span>
            </label>
            <div className="ml-auto flex items-center gap-2">
              {syncing ? (
                <button
                  type="button"
                  onClick={onStopSync}
                  className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[#141414] px-4 text-xs font-semibold text-white hover:bg-[#333333] cursor-pointer"
                >
                  <Square className="h-3 w-3 fill-current" />
                  <span>Berhenti</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void onStartStagedSync()}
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
                    onSetSyncFrom(m.key);
                    onSetSyncTo(m.key);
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
        </div>,
    document.body,
  );
}
