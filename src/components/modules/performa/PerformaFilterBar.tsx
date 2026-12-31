"use client";

import { MonthDropdown } from "./PerformaWidgets";

export interface PerformaFilterBarProps {
  displayYear: string;
  displayYearOptions: Array<{ key: string; label: string }>;
  displayOptions: Array<{ key: string; label: string; badge?: string }>;
  rangeFrom: string;
  rangeTo: string;
  effFrom: string;
  effTo: string;
  isAllPeriod: boolean;
  activeShortcutYear: string;
  visibleQuickMonths: Array<{ key: string; shortLabel: string; count: number }>;
  onSelectDisplayYear: (y: string) => void;
  onSetDisplayYear: (y: string) => void;
  onSetRangeFrom: (v: string) => void;
  onSetRangeTo: (v: string) => void;
  onApplyAll: () => void;
  onApplyRange: (from: string, to: string) => void;
  onApplySingleMonth: (ym: string) => void;
}

export function PerformaFilterBar(props: PerformaFilterBarProps) {
  const {
    displayYear,
    displayYearOptions,
    displayOptions,
    rangeFrom,
    rangeTo,
    effFrom,
    effTo,
    isAllPeriod,
    activeShortcutYear,
    visibleQuickMonths,
    onSelectDisplayYear,
    onSetDisplayYear,
    onSetRangeFrom,
    onSetRangeTo,
    onApplyAll,
    onApplyRange,
    onApplySingleMonth,
  } = props;

  return (
      <section className="space-y-3 rounded-2xl border border-[#EAE6E0] bg-[#FCFBF9] p-3.5">
        <div className="flex flex-wrap items-end gap-2.5">
          <MonthDropdown
            label="Pilih Tahun"
            value={displayYear}
            options={displayYearOptions}
            onChange={onSelectDisplayYear}
          />
          <MonthDropdown
            label="Dari Bulan"
            value={rangeFrom}
            options={displayOptions}
            onChange={(val) => {
              onSetRangeFrom(val);
              if (val === "semua") {
                onSetRangeTo("semua");
                onSetDisplayYear("semua");
              } else {
                onSetDisplayYear(val.slice(0, 4));
                if (rangeTo === "semua" || rangeTo.slice(0, 4) !== val.slice(0, 4)) onSetRangeTo(val);
              }
            }}
          />
          <MonthDropdown
            label="Sampai Bulan"
            value={rangeTo}
            options={displayOptions}
            onChange={(val) => {
              onSetRangeTo(val);
              if (val === "semua") {
                onSetRangeFrom("semua");
                onSetDisplayYear("semua");
              } else {
                if (rangeFrom === "semua") onSetRangeFrom(val);
              }
            }}
          />
          <div className="flex flex-wrap items-center gap-1.5 pb-0.5">
            {[
              { label: "Semua Data", action: onApplyAll, active: isAllPeriod },
              {
                label: `1 Tahun (${activeShortcutYear})`,
                action: () => onApplyRange(`${activeShortcutYear}-01`, `${activeShortcutYear}-12`),
                active:
                  !isAllPeriod &&
                  effFrom === `${activeShortcutYear}-01` &&
                  effTo === `${activeShortcutYear}-12`,
              },
              {
                label: "Jan–Mar",
                title: "Triwulan 1 (Januari – Maret)",
                action: () => onApplyRange(`${activeShortcutYear}-01`, `${activeShortcutYear}-03`),
                active:
                  !isAllPeriod &&
                  effFrom === `${activeShortcutYear}-01` &&
                  effTo === `${activeShortcutYear}-03`,
              },
              {
                label: "Apr–Jun",
                title: "Triwulan 2 (April – Juni)",
                action: () => onApplyRange(`${activeShortcutYear}-04`, `${activeShortcutYear}-06`),
                active:
                  !isAllPeriod &&
                  effFrom === `${activeShortcutYear}-04` &&
                  effTo === `${activeShortcutYear}-06`,
              },
              {
                label: "Jul–Sep",
                title: "Triwulan 3 (Juli – September)",
                action: () => onApplyRange(`${activeShortcutYear}-07`, `${activeShortcutYear}-09`),
                active:
                  !isAllPeriod &&
                  effFrom === `${activeShortcutYear}-07` &&
                  effTo === `${activeShortcutYear}-09`,
              },
              {
                label: "Okt–Des",
                title: "Triwulan 4 (Oktober – Desember)",
                action: () => onApplyRange(`${activeShortcutYear}-10`, `${activeShortcutYear}-12`),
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
                  onClick={() => (isActive ? onApplyAll() : onApplySingleMonth(m.key))}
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
  );
}
