"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, Check } from "lucide-react";

export interface DropdownOption<T extends string> {
  value: T;
  label: string;
  description?: string;
}

interface CustomDropdownProps<T extends string> {
  label?: string;
  value: T;
  options: DropdownOption<T>[];
  onChange: (value: T) => void;
  className?: string;
  align?: "left" | "right";
  disabled?: boolean;
  ariaLabel?: string;
  compact?: boolean;
}

export function CustomDropdown<T extends string>({
  label,
  value,
  options,
  onChange,
  className = "",
  align = "left",
  disabled = false,
  ariaLabel,
  compact = false,
}: CustomDropdownProps<T>) {
  const [open, setOpen] = useState(false);
  const [activeIdx, setActiveIdx] = useState(-1);
  const rootRef = useRef<HTMLDivElement>(null);
  const active = options.find((o) => o.value === value) ?? options[0];

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    window.addEventListener("keydown", onEsc);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      window.removeEventListener("keydown", onEsc);
    };
  }, [open]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      setOpen(false);
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        setActiveIdx(Math.max(0, options.findIndex((o) => o.value === value)));
        return;
      }
      setActiveIdx((i) => (i + 1) % options.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        setActiveIdx(Math.max(0, options.findIndex((o) => o.value === value)));
        return;
      }
      setActiveIdx((i) => (i - 1 + options.length) % options.length);
    } else if ((e.key === "Enter" || e.key === " ") && open && activeIdx >= 0) {
      e.preventDefault();
      const chosen = options[activeIdx];
      if (chosen) {
        onChange(chosen.value);
        setOpen(false);
      }
    }
  };

  return (
    <div ref={rootRef} onKeyDown={handleKeyDown} className={`relative ${className}`}>
      {label ? (
        <span className="mb-1.5 block text-xs font-medium text-[#5C5752]">{label}</span>
      ) : null}
      <button
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        onClick={() => {
          if (disabled) return;
          setOpen((prev) => {
            const next = !prev;
            if (next) setActiveIdx(Math.max(0, options.findIndex((o) => o.value === value)));
            return next;
          });
        }}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={
          compact
            ? "flex items-center justify-between gap-1.5 bg-transparent font-sans text-[11px] font-semibold text-[#141414] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#BE2930] disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
            : "flex w-full items-center justify-between gap-2 rounded-xl border border-[#EAE6E0] bg-white px-3.5 py-2.5 text-left text-sm font-medium text-[#141414] transition-colors hover:border-[#CFC9BF] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#BE2930] disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
        }
      >
        <span className="truncate">{active?.label}</span>
        <ChevronDown
          className={`${compact ? "h-3.5 w-3.5" : "h-4 w-4"} shrink-0 text-[#5C5752] transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open ? (
        <div
          role="listbox"
          className={`absolute z-40 mt-1.5 max-h-64 min-w-[230px] overflow-y-auto rounded-xl border border-[#EAE6E0] bg-white p-1.5 shadow-[0_12px_32px_rgba(20,20,20,0.08)] ${
            compact ? "" : "w-full"
          } ${align === "right" ? "right-0" : "left-0"}`}
        >
          {options.map((opt, idx) => {
            const isSelected = opt.value === value;
            const isFocused = idx === activeIdx;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={isSelected}
                onMouseEnter={() => setActiveIdx(idx)}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={`flex w-full items-start justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm transition-colors cursor-pointer ${
                  isSelected
                    ? "bg-[#FCECEC] text-[#8E1E24] font-semibold"
                    : isFocused
                      ? "bg-[#F7F5F2] text-[#141414]"
                      : "text-[#141414] hover:bg-[#F7F5F2]"
                }`}
              >
                <span className="min-w-0">
                  <span className="block truncate">{opt.label}</span>
                  {opt.description ? (
                    <span className="mt-0.5 block text-[11px] font-normal text-[#5C5752]">
                      {opt.description}
                    </span>
                  ) : null}
                </span>
                {isSelected ? <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#BE2930]" /> : null}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
