"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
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
  triggerClassName?: string;
  menuClassName?: string;
  align?: "left" | "right";
  disabled?: boolean;
  ariaLabel?: string;
  compact?: boolean;
  portal?: boolean;
  size?: "default" | "sm";
  minMenuWidth?: number;
  portalZIndex?: number;
}

export function CustomDropdown<T extends string>({
  label,
  value,
  options,
  onChange,
  className = "",
  triggerClassName = "",
  menuClassName = "",
  align = "left",
  disabled = false,
  ariaLabel,
  compact = false,
  portal = false,
  size = "default",
  minMenuWidth,
  portalZIndex = 150,
}: CustomDropdownProps<T>) {
  const [open, setOpen] = useState(false);
  const [activeIdx, setActiveIdx] = useState(-1);
  const [portalPos, setPortalPos] = useState<{
    left: number;
    top?: number;
    bottom?: number;
    width: number;
    maxHeight: number;
  } | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const portalRef = useRef<HTMLDivElement>(null);
  const active = options.find((o) => o.value === value) ?? options[0];

  useEffect(() => {
    if (!open) {
      setPortalPos(null);
      return;
    }

    const updatePos = () => {
      if (!portal || !triggerRef.current) return;
      const rect = triggerRef.current.getBoundingClientRect();
      const targetMinW = minMenuWidth ?? (size === "sm" ? Math.max(rect.width, 112) : Math.max(rect.width, 200));
      const width = Math.min(Math.max(rect.width, targetMinW), window.innerWidth - 16);
      const rawLeft = align === "right" ? rect.right - width : rect.left;
      const left = Math.max(8, Math.min(rawLeft, window.innerWidth - width - 8));
      const spaceBelow = window.innerHeight - rect.bottom - 12;
      const spaceAbove = rect.top - 12;
      const openUp = spaceBelow < 180 && spaceAbove > spaceBelow;
      if (openUp) {
        setPortalPos({
          left,
          bottom: Math.max(8, window.innerHeight - rect.top + 4),
          width,
          maxHeight: Math.max(120, Math.min(264, spaceAbove)),
        });
      } else {
        setPortalPos({
          left,
          top: Math.max(8, rect.bottom + 4),
          width,
          maxHeight: Math.max(120, Math.min(264, spaceBelow)),
        });
      }
    };

    if (portal) updatePos();

    const onDoc = (e: MouseEvent) => {
      const target = e.target as Node;
      if (rootRef.current?.contains(target)) return;
      if (portalRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onDoc);
    window.addEventListener("keydown", onEsc, true);
    if (portal) {
      window.addEventListener("resize", updatePos);
      window.addEventListener("scroll", updatePos, true);
    }
    return () => {
      document.removeEventListener("mousedown", onDoc);
      window.removeEventListener("keydown", onEsc, true);
      if (portal) {
        window.removeEventListener("resize", updatePos);
        window.removeEventListener("scroll", updatePos, true);
      }
    };
  }, [open, portal, align, size, minMenuWidth]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      if (open) e.stopPropagation();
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
        triggerRef.current?.focus();
      }
    }
  };

  const defaultTriggerClass = compact
    ? "flex items-center justify-between gap-1.5 bg-transparent font-sans text-[11px] font-semibold text-[#141414] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#BE2930] disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
    : size === "sm"
      ? "flex w-full items-center justify-between gap-1 rounded-lg border border-transparent bg-[#F7F5F2] px-1.5 py-1 text-left text-[11px] font-medium text-[#141414] transition-colors hover:border-[#D6CFC5] focus-visible:border-[#BE2930] focus-visible:bg-white focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
      : "flex w-full items-center justify-between gap-2 rounded-xl border border-[#EAE6E0] bg-white px-3.5 py-2.5 text-left text-sm font-medium text-[#141414] transition-colors hover:border-[#CFC9BF] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#BE2930] disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer";

  const menuContent = (
    <div
      ref={portal ? portalRef : undefined}
      role="listbox"
      aria-label={ariaLabel || label || "Pilihan"}
      style={
        portal && portalPos
          ? {
              position: "fixed",
              left: portalPos.left,
              top: portalPos.top,
              bottom: portalPos.bottom,
              width: portalPos.width,
              maxHeight: portalPos.maxHeight,
              zIndex: portalZIndex,
            }
          : undefined
      }
      className={
        portal
          ? `overflow-y-auto rounded-xl border border-[#EAE6E0] bg-white p-1 shadow-[0_14px_34px_rgba(20,20,20,0.14)] ${menuClassName}`
          : `absolute z-40 mt-1.5 max-h-64 min-w-[230px] overflow-y-auto rounded-xl border border-[#EAE6E0] bg-white p-1.5 shadow-[0_12px_32px_rgba(20,20,20,0.08)] ${
              compact ? "" : "w-full"
            } ${align === "right" ? "right-0" : "left-0"} ${menuClassName}`
      }
    >
      {options.map((opt, idx) => {
        const isSelected = opt.value === value;
        const isFocused = idx === activeIdx;
        return (
          <button
            key={opt.value || "__empty__"}
            type="button"
            role="option"
            aria-selected={isSelected}
            onMouseEnter={() => setActiveIdx(idx)}
            onClick={() => {
              onChange(opt.value);
              setOpen(false);
              triggerRef.current?.focus();
            }}
            className={`flex w-full items-start justify-between gap-2 rounded-lg text-left transition-colors cursor-pointer ${
              size === "sm" ? "px-2.5 py-1.5 text-[11px]" : "px-3 py-2 text-sm"
            } ${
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
            {isSelected ? (
              <Check
                className={`${size === "sm" ? "mt-0.5 h-3.5 w-3.5" : "mt-0.5 h-4 w-4"} shrink-0 text-[#BE2930]`}
              />
            ) : null}
          </button>
        );
      })}
    </div>
  );

  return (
    <div ref={rootRef} onKeyDown={handleKeyDown} className={`relative ${className}`}>
      {label ? (
        <span className="mb-1.5 block text-xs font-medium text-[#5C5752]">{label}</span>
      ) : null}
      <button
        ref={triggerRef}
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
        className={`${defaultTriggerClass} ${open && size === "sm" ? "border-[#BE2930] bg-white" : ""} ${triggerClassName}`}
      >
        <span className="truncate">{active?.label}</span>
        <ChevronDown
          className={`${compact || size === "sm" ? "h-3 w-3" : "h-4 w-4"} shrink-0 text-[#5C5752] transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open
        ? portal
          ? portalPos && typeof document !== "undefined"
            ? createPortal(menuContent, document.body)
            : null
          : menuContent
        : null}
    </div>
  );
}
