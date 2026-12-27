"use client";

import { useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";

export type AvatarMember = {
  name: string;
  avatarUrl?: string;
};

export function CopyButton({
  text,
  label = "Salin",
  copiedLabel = "Tersalin",
  variant = "neutral",
  className = "",
}: {
  text: string;
  label?: string;
  copiedLabel?: string;
  variant?: "neutral" | "red" | "dark";
  className?: string;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const styleMap = {
    neutral: "bg-white border border-[#EAE6E0] text-[#141414] hover:bg-[#F7F5F2]",
    red: "bg-[#BE2930] text-white hover:bg-[#8E1E24]",
    dark: "bg-[#141414] text-white hover:bg-[#333333]",
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      className={`inline-flex items-center justify-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${styleMap[variant]} ${className}`}
    >
      {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
      <span>{copied ? copiedLabel : label}</span>
    </button>
  );
}

export function AvatarStack({
  initials,
  profiles,
}: {
  initials: string[];
  profiles?: AvatarMember[];
}) {
  const bg = ["#FCECEC", "#EEF9F4", "#FEF6E4", "#FDEFE8"];
  const ink = ["#8E1E24", "#141414", "#8B420F", "#8B420F"];
  const [broken, setBroken] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setBroken({});
  }, [profiles]);

  const findProfile = (label: string): AvatarMember | undefined => {
    if (!profiles?.length) return undefined;
    const norm = label.trim().toLowerCase();
    const exact = profiles.find((p) => p.name.trim().toLowerCase() === norm);
    if (exact) return exact;
    return profiles.find((p) => {
      const parts = p.name.trim().split(/\s+/);
      const ini = parts
        .map((s) => s[0]?.toLowerCase() || "")
        .join("")
        .slice(0, 2);
      const prefix = p.name.trim().slice(0, 2).toLowerCase();
      return ini === norm || prefix === norm || p.name.toLowerCase().includes(norm);
    });
  };

  return (
    <div className="flex items-center -space-x-2">
      {initials.slice(0, 4).map((init, i) => {
        const match = findProfile(init);
        const src = match?.avatarUrl;
        const key = `${init}-${i}`;
        if (src && !broken[key]) {
          return (
            <img
              key={key}
              src={src}
              alt={match?.name || init}
              title={match?.name || init}
              onError={() => setBroken((prev) => ({ ...prev, [key]: true }))}
              className="h-7 w-7 shrink-0 rounded-full border-2 border-white bg-[#F7F5F2] object-cover object-top"
            />
          );
        }
        return (
          <span
            key={key}
            title={match?.name || init}
            className="inline-flex h-7 w-7 items-center justify-center rounded-full border-2 border-white text-[10px] font-bold tracking-wide"
            style={{ backgroundColor: bg[i % bg.length], color: ink[i % ink.length] }}
          >
            {init.slice(0, 2).toUpperCase()}
          </span>
        );
      })}
    </div>
  );
}

export function StatusPill({
  status,
}: {
  status: "menunggu" | "revisi" | "acc" | "lolos" | "tahan" | "aman" | "disaring";
}) {
  const map = {
    acc: { label: "ACC", cls: "bg-[#ECF4EC] text-[#141414] border-[#6DA06F]/40" },
    lolos: { label: "Lolos", cls: "bg-[#ECF4EC] text-[#141414] border-[#6DA06F]/40" },
    aman: { label: "Aman Netral", cls: "bg-[#EEF9F4] text-[#141414] border-[#6DA06F]/40" },
    menunggu: { label: "Menunggu ACC", cls: "bg-[#FEF6E4] text-[#8B420F] border-[#F6BA42]/60" },
    revisi: { label: "Perlu Revisi", cls: "bg-[#FDEFE8] text-[#8B420F] border-[#EF844F]/60" },
    tahan: { label: "Tahan", cls: "bg-[#FCECEC] text-[#8E1E24] border-[#BE2930]/40" },
    disaring: { label: "Disaring", cls: "bg-[#FCECEC] text-[#8E1E24] border-[#BE2930]/40" },
  };
  const cfg = map[status];
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${cfg.cls}`}
    >
      {cfg.label}
    </span>
  );
}
