"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Search } from "lucide-react";

const HEX6_RE = /^#[0-9A-Fa-f]{6}$/;

export interface ColorSwatchItem {
  name: string;
  hex: string;
  group?: "gsm" | "neutral" | "accent";
}

export const GSM_BRAND_SWATCHES: ColorSwatchItem[] = [
  { name: "Bangga Red", hex: "#BE2930", group: "gsm" },
  { name: "Maroon Bata", hex: "#8E1E24", group: "gsm" },
  { name: "Fusion Yellow", hex: "#F6BA42", group: "gsm" },
  { name: "Bluss Orange", hex: "#EF844F", group: "gsm" },
  { name: "Soft Mint", hex: "#B6E9D2", group: "gsm" },
  { name: "Lite Green", hex: "#6DA06F", group: "gsm" },
  { name: "Charcoal", hex: "#141414", group: "gsm" },
  { name: "Warm Cream", hex: "#F2EFEA", group: "gsm" },
];

const EXTRA_PALETTE: Array<{ name: string; hex: string }> = [
  // Neutrals & Warm Stones
  { name: "White", hex: "#FFFFFF" },
  { name: "Alabaster", hex: "#FCFBF9" },
  { name: "Sand Light", hex: "#F7F5F2" },
  { name: "Bone", hex: "#EAE6E0" },
  { name: "Pebble", hex: "#D6CFC5" },
  { name: "Taupe", hex: "#B5AEA4" },
  { name: "Warm Gray", hex: "#8C857C" },
  { name: "Umber Gray", hex: "#5C5752" },
  { name: "Espresso", hex: "#33302D" },
  // Reds & Terracotta
  { name: "Blush Mist", hex: "#FCECEC" },
  { name: "Rose Clay", hex: "#E5989B" },
  { name: "Crimson", hex: "#A82027" },
  { name: "Brick", hex: "#7A191F" },
  { name: "Terracotta", hex: "#C85A32" },
  { name: "Rust", hex: "#9E3E1F" },
  { name: "Apricot", hex: "#F9D8C4" },
  { name: "Peach", hex: "#F3AC82" },
  { name: "Amber", hex: "#D98A1C" },
  // Yellows & Golds
  { name: "Cream Gold", hex: "#FEF6E4" },
  { name: "Butter", hex: "#FAE19A" },
  { name: "Marigold", hex: "#E5A529" },
  { name: "Ochre", hex: "#B77C14" },
  { name: "Bronze", hex: "#8B420F" },
  { name: "Olive Light", hex: "#DFE4CF" },
  { name: "Moss", hex: "#8C9B6A" },
  { name: "Olive Dark", hex: "#56613D" },
  { name: "Forest", hex: "#365339" },
  // Greens & Mints
  { name: "Mint Mist", hex: "#E9F7F0" },
  { name: "Sage Light", hex: "#D6E9D7" },
  { name: "Sage", hex: "#8EB890" },
  { name: "Leaf", hex: "#5D8E5F" },
  { name: "Pine", hex: "#3B6B40" },
  { name: "Emerald Dark", hex: "#234F36" },
  { name: "Seafoam", hex: "#7AC2AD" },
  { name: "Deep Teal", hex: "#2D6A62" },
  { name: "Slate Ink", hex: "#2B2D2F" },
];

const ALL_NAMES = new Map<string, string>();
for (const s of [...GSM_BRAND_SWATCHES, ...EXTRA_PALETTE]) {
  ALL_NAMES.set(s.hex.toUpperCase(), s.name);
}

function isLightHex(hex: string): boolean {
  if (!HEX6_RE.test(hex)) return true;
  const n = parseInt(hex.slice(1), 16);
  const lum = 0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255);
  return lum > 155;
}

function normalizeHex(raw: string): string | null {
  const clean = raw.trim().replace(/^#?/, "#").toUpperCase();
  if (/^#[0-9A-F]{3}$/.test(clean)) {
    const [, r, g, b] = clean;
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  if (HEX6_RE.test(clean)) return clean;
  return null;
}

export function ColorPickerPopover({
  value,
  onChange,
  onPickName,
  recentColors = [],
  disabled = false,
}: {
  value: string;
  onChange: (hex: string) => void;
  onPickName?: (name: string) => void;
  recentColors?: string[];
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [hexDraft, setHexDraft] = useState(value);
  const [hoverInfo, setHoverInfo] = useState<{ name: string; hex: string } | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const safeValue = HEX6_RE.test(value) ? value.toUpperCase() : "#BE2930";

  useEffect(() => {
    setHexDraft(value);
  }, [value]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const dedupRecent = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const raw of recentColors) {
      const n = normalizeHex(raw);
      if (!n || seen.has(n)) continue;
      seen.add(n);
      out.push(n);
    }
    return out.slice(0, 8);
  }, [recentColors]);

  const filteredExtra = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return EXTRA_PALETTE;
    return EXTRA_PALETTE.filter(
      (c) => c.name.toLowerCase().includes(q) || c.hex.toLowerCase().includes(q),
    );
  }, [query]);

  const pickHex = (hex: string, name?: string) => {
    const up = hex.toUpperCase();
    onChange(up);
    setHexDraft(up);
    if (name && onPickName) onPickName(name);
  };

  const commitDraft = () => {
    const norm = normalizeHex(hexDraft);
    if (norm) {
      onChange(norm);
      setHexDraft(norm);
    } else {
      setHexDraft(value);
    }
  };

  const activeName = ALL_NAMES.get(safeValue) ?? "Kustom";
  const readout = hoverInfo ?? { name: activeName, hex: safeValue };

  return (
    <div ref={rootRef} className="relative flex flex-1 items-center gap-2 min-w-0">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((cur) => !cur)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label="Buka pemilih warna palet"
        className="inline-flex h-9 shrink-0 items-center gap-2 rounded-xl border border-[#EAE6E0] bg-white px-2 text-xs font-semibold text-[#141414] transition-colors hover:border-[#CFC9BF] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#BE2930] disabled:opacity-50 cursor-pointer"
      >
        <span
          className="h-5 w-5 rounded-md ring-1 ring-black/10 ring-inset"
          style={{ backgroundColor: safeValue }}
        />
        <span className="hidden sm:inline max-w-[92px] truncate text-[11px] font-medium text-[#5C5752]">
          {activeName}
        </span>
      </button>

      <input
        required
        disabled={disabled}
        pattern="^#[0-9A-Fa-f]{6}$"
        title="Format warna harus #RRGGBB (contoh: #BE2930)"
        value={hexDraft}
        onChange={(e) => {
          const next = e.target.value.toUpperCase();
          setHexDraft(next);
          onChange(next);
        }}
        onBlur={commitDraft}
        placeholder="#BE2930"
        className="min-w-0 flex-1 rounded-xl border border-[#EAE6E0] bg-[#F7F5F2] px-3 py-2 font-mono text-xs text-[#141414] focus:border-[#BE2930] focus:bg-white focus:outline-none"
      />

      {open ? (
        <div
          role="dialog"
          aria-label="Pemilih warna palet"
          onPointerLeave={() => setHoverInfo(null)}
          className="absolute right-0 top-11 z-50 w-[min(320px,calc(100vw-48px))] rounded-2xl border border-[#EAE6E0] bg-[#FCFBF9] p-3.5 shadow-[0_18px_48px_rgba(20,20,20,0.14)]"
        >
          {/* Hex input + native spectrum wheel */}
          <div className="flex items-center gap-2">
            <span
              className="h-9 w-9 shrink-0 rounded-xl ring-1 ring-black/10 ring-inset"
              style={{ backgroundColor: safeValue }}
            />
            <div className="flex flex-1 items-center rounded-xl border border-[#EAE6E0] bg-white px-2.5 h-9">
              <span className="font-mono text-xs text-[#8C857C]">#</span>
              <input
                aria-label="Kode hex"
                value={hexDraft.replace(/^#/, "")}
                onChange={(e) => {
                  const cleaned = e.target.value.replace(/[^0-9A-Fa-f]/g, "").slice(0, 6).toUpperCase();
                  const full = `#${cleaned}`;
                  setHexDraft(full);
                  if (cleaned.length === 6) onChange(full);
                }}
                onBlur={commitDraft}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    commitDraft();
                    setOpen(false);
                  }
                }}
                className="w-full min-w-0 bg-transparent px-1 font-mono text-xs font-semibold text-[#141414] uppercase focus:outline-none"
                spellCheck={false}
              />
            </div>
            <label
              title="Pilih warna bebas"
              className="relative h-9 w-9 shrink-0 cursor-pointer overflow-hidden rounded-full ring-1 ring-black/10 hover:ring-2 hover:ring-[#141414]/60"
              style={{
                background:
                  "conic-gradient(from 0deg, #BE2930, #EF844F, #F6BA42, #6DA06F, #B6E9D2, #5C5752, #141414, #BE2930)",
              }}
            >
              <input
                type="color"
                aria-label="Warna spektrum bebas"
                value={safeValue}
                onChange={(e) => pickHex(e.target.value)}
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              />
            </label>
          </div>

          {/* GSM Official Swatches */}
          <div className="mt-3">
            <span className="text-[10px] font-semibold uppercase tracking-[0.06em] text-[#5C5752]">
              Palet Resmi GSM @surabaya
            </span>
            <div className="mt-1.5 grid grid-cols-8 gap-1.5">
              {GSM_BRAND_SWATCHES.map((sw) => {
                const active = safeValue === sw.hex.toUpperCase();
                return (
                  <button
                    key={sw.hex}
                    type="button"
                    aria-label={`${sw.name} (${sw.hex})`}
                    aria-pressed={active}
                    onMouseEnter={() => setHoverInfo({ name: sw.name, hex: sw.hex })}
                    onClick={() => pickHex(sw.hex, sw.name)}
                    style={{ backgroundColor: sw.hex }}
                    className={`relative aspect-square rounded-lg ring-1 ring-black/10 ring-inset transition-transform hover:scale-110 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#141414] cursor-pointer ${
                      active ? "scale-105 ring-2 ring-[#141414]" : ""
                    }`}
                  >
                    {active ? (
                      <Check
                        className="absolute inset-0 m-auto h-3 w-3"
                        style={{ color: isLightHex(sw.hex) ? "#141414" : "#FFFFFF" }}
                        strokeWidth={3}
                      />
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Search + extra warm/neutral swatches */}
          <div className="mt-3 space-y-2">
            <label className="flex h-8 items-center gap-1.5 rounded-xl border border-[#EAE6E0] bg-white px-2.5">
              <Search className="h-3.5 w-3.5 shrink-0 text-[#8C857C]" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cari warna: red, gold, sage..."
                className="w-full min-w-0 bg-transparent text-[11px] text-[#141414] placeholder:text-[#8C857C] focus:outline-none"
                spellCheck={false}
              />
            </label>
            {filteredExtra.length > 0 ? (
              <div className="grid max-h-36 grid-cols-9 gap-1 overflow-y-auto pr-0.5">
                {filteredExtra.map((sw) => {
                  const active = safeValue === sw.hex.toUpperCase();
                  return (
                    <button
                      key={sw.hex}
                      type="button"
                      aria-label={`${sw.name} (${sw.hex})`}
                      aria-pressed={active}
                      onMouseEnter={() => setHoverInfo({ name: sw.name, hex: sw.hex })}
                      onClick={() => pickHex(sw.hex, sw.name)}
                      style={{ backgroundColor: sw.hex }}
                      className={`relative aspect-square rounded-md ring-1 ring-black/10 ring-inset transition-transform hover:scale-110 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#141414] cursor-pointer ${
                        active ? "ring-2 ring-[#141414]" : ""
                      }`}
                    >
                      {active ? (
                        <Check
                          className="absolute inset-0 m-auto h-2.5 w-2.5"
                          style={{ color: isLightHex(sw.hex) ? "#141414" : "#FFFFFF" }}
                          strokeWidth={3.5}
                        />
                      ) : null}
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="py-3 text-center text-[11px] text-[#8C857C]">
                Tidak ada warna cocok untuk &ldquo;{query}&rdquo;.
              </p>
            )}
          </div>

          {/* Recent project palette */}
          {dedupRecent.length > 0 ? (
            <div className="mt-3">
              <span className="text-[10px] font-semibold uppercase tracking-[0.06em] text-[#5C5752]">
                Dipakai di Proyek Ini
              </span>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {dedupRecent.map((hex) => {
                  const active = safeValue === hex;
                  return (
                    <button
                      key={hex}
                      type="button"
                      aria-label={hex}
                      aria-pressed={active}
                      onMouseEnter={() => setHoverInfo({ name: ALL_NAMES.get(hex) ?? "Proyek", hex })}
                      onClick={() => pickHex(hex)}
                      style={{ backgroundColor: hex }}
                      className={`h-6 w-6 rounded-md ring-1 ring-black/10 ring-inset transition-transform hover:scale-110 cursor-pointer ${
                        active ? "ring-2 ring-[#141414]" : ""
                      }`}
                    />
                  );
                })}
              </div>
            </div>
          ) : null}

          <div className="flex items-center gap-2 border-t border-[#EAE6E0] pt-2.5 mt-3" aria-live="polite">
            <span
              className="h-4 w-4 shrink-0 rounded ring-1 ring-black/10 ring-inset"
              style={{ backgroundColor: readout.hex }}
            />
            <span className="truncate text-[11px] font-semibold text-[#141414]">{readout.name}</span>
            <span className="ml-auto font-mono text-[11px] text-[#5C5752]">{readout.hex}</span>
          </div>
        </div>
      ) : null}
    </div>
  );
}
