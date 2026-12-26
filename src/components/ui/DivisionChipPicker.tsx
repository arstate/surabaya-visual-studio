"use client";

import { useEffect, useState } from "react";
import { Check, Plus } from "lucide-react";

export const DIVISION_PRESETS = [
  "Tim Medsos",
  "Desain Grafis",
  "Video / Reels",
  "Liputan & Copywriting",
  "Humas & Publikasi",
] as const;

const MAX_SELECTIONS = 3;
const SUFFIX = " — Bidang IKP";

export function formatDivisionValue(selected: string[], custom: string): string {
  const parts = [...selected];
  const trimmedCustom = custom.trim();
  if (trimmedCustom) parts.push(trimmedCustom);
  if (parts.length === 0) return "";

  const hasAmpersand = parts.some((p) => p.includes("&"));
  const joined =
    parts.length === 1
      ? parts[0]
      : parts.length === 2 && !hasAmpersand
        ? `${parts[0]} & ${parts[1]}`
        : parts.join(", ");

  if (/\bbidang ikp\b/i.test(joined) || joined.length + SUFFIX.length > 100) {
    return joined.slice(0, 100);
  }
  return `${joined}${SUFFIX}`;
}

export function parseDivisionValue(raw: string): {
  selected: string[];
  custom: string;
} {
  let rest = (raw || "").replace(/\s*[—-]\s*Bidang IKP\s*$/i, "").trim();
  if (!rest) return { selected: [], custom: "" };

  const selected: string[] = [];
  for (const preset of DIVISION_PRESETS) {
    const escaped = preset.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(`(^|[,&]\\s*)${escaped}(?=\\s*($|[,&]))`, "i");
    if (re.test(rest)) {
      selected.push(preset);
      rest = rest.replace(re, "$1");
    }
  }

  const custom = rest
    .split(/[,&]/)
    .map((s) => s.trim())
    .filter(Boolean)
    .join(", ");

  return { selected, custom };
}

export function DivisionChipPicker({
  label = "Bagian / Bidang",
  value,
  onChange,
  compact = false,
}: {
  label?: string;
  value: string;
  onChange: (next: string) => void;
  compact?: boolean;
}) {
  const parsed = parseDivisionValue(value);
  const [customOpen, setCustomOpen] = useState(Boolean(parsed.custom));
  const [customDraft, setCustomDraft] = useState(parsed.custom);

  useEffect(() => {
    setCustomDraft((prev) => (prev.trim() === parsed.custom ? prev : parsed.custom));
    if (parsed.custom) setCustomOpen(true);
  }, [parsed.custom]);

  const showCustomInput = customOpen || Boolean(parsed.custom);
  const totalCount = parsed.selected.length + (customDraft.trim() ? 1 : 0);

  const togglePreset = (preset: string) => {
    const exists = parsed.selected.includes(preset);
    if (exists) {
      const next = parsed.selected.filter((item) => item !== preset);
      onChange(formatDivisionValue(next, customDraft));
      return;
    }
    if (totalCount >= MAX_SELECTIONS) return;
    onChange(formatDivisionValue([...parsed.selected, preset], customDraft));
  };

  const toggleCustom = () => {
    if (showCustomInput) {
      setCustomOpen(false);
      setCustomDraft("");
      if (parsed.custom) {
        onChange(formatDivisionValue(parsed.selected, ""));
      }
      return;
    }
    if (totalCount >= MAX_SELECTIONS) return;
    setCustomOpen(true);
  };

  const handleCustomChange = (text: string) => {
    const safe = text.replace(/[,&]/g, " ").slice(0, 60);
    setCustomDraft(safe);
    onChange(formatDivisionValue(parsed.selected, safe));
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[#141414]">{label}</span>
        <span className="text-[10px] font-medium text-[#5C5752]">
          Bisa pilih lebih dari satu (maks. {MAX_SELECTIONS})
        </span>
      </div>

      <div className="flex flex-wrap gap-1.5" role="group" aria-label={label}>
        {DIVISION_PRESETS.map((preset) => {
          const active = parsed.selected.includes(preset);
          const disabled = !active && totalCount >= MAX_SELECTIONS;
          return (
            <button
              key={preset}
              type="button"
              disabled={disabled}
              aria-pressed={active}
              onClick={() => togglePreset(preset)}
              className={`inline-flex items-center gap-1 rounded-full border font-semibold transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45 ${
                compact ? "px-2.5 py-1 text-[11px]" : "px-3 py-1.5 text-xs"
              } ${
                active
                  ? "border-[#141414] bg-[#141414] text-white"
                  : "border-[#EAE6E0] bg-[#F7F5F2] text-[#5C5752] hover:border-[#141414]/40 hover:text-[#141414]"
              }`}
            >
              {active ? <Check className="h-3 w-3 shrink-0" /> : null}
              <span>{preset}</span>
            </button>
          );
        })}

        <button
          type="button"
          disabled={!showCustomInput && totalCount >= MAX_SELECTIONS}
          aria-pressed={showCustomInput}
          onClick={toggleCustom}
          className={`inline-flex items-center gap-1 rounded-full border font-semibold transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45 ${
            compact ? "px-2.5 py-1 text-[11px]" : "px-3 py-1.5 text-xs"
          } ${
            showCustomInput
              ? "border-[#BE2930] bg-[#FCECEC] text-[#8E1E24]"
              : "border-dashed border-[#C9C2B8] bg-white text-[#5C5752] hover:border-[#141414]/50 hover:text-[#141414]"
          }`}
        >
          <Plus className="h-3 w-3 shrink-0" />
          <span>Lainnya</span>
        </button>
      </div>

      {showCustomInput ? (
        <input
          value={customDraft}
          onChange={(e) => handleCustomChange(e.target.value)}
          placeholder="Tulis bagian / OPD lain..."
          className="w-full rounded-xl border border-[#EAE6E0] bg-[#F7F5F2] px-3 py-2 text-xs text-[#141414] focus:border-[#BE2930] focus:bg-white focus:outline-none"
        />
      ) : null}

      {value ? (
        <p className="text-[11px] text-[#5C5752]">
          Tercatat sebagai: <span className="font-semibold text-[#141414]">{value}</span>
        </p>
      ) : (
        <p className="text-[11px] text-[#8E1E24]">Pilih minimal 1 bagian.</p>
      )}
    </div>
  );
}
