"use client";

import { useEffect, useState } from "react";

export function getAvatarInitials(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .map((s) => s[0]?.toUpperCase() || "")
      .join("")
      .slice(0, 2) || "IK"
  );
}

const AVATAR_TONES = [
  { bg: "#BE2930", ink: "#FFFFFF" },
  { bg: "#F6BA42", ink: "#141414" },
  { bg: "#6DA06F", ink: "#141414" },
  { bg: "#141414", ink: "#FFFFFF" },
  { bg: "#EF844F", ink: "#141414" },
];

function toneForName(name: string) {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  return AVATAR_TONES[hash % AVATAR_TONES.length];
}

export function ProfileAvatar({
  name,
  src,
  size = "md",
  className = "",
}: {
  name: string;
  src?: string;
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  className?: string;
}) {
  const [imgBroken, setImgBroken] = useState(false);

  useEffect(() => {
    setImgBroken(false);
  }, [src]);

  const sizeCls = {
    xs: "h-6 w-6 rounded-md text-[10px]",
    sm: "h-8 w-8 rounded-lg text-[11px]",
    md: "h-10 w-10 rounded-xl text-xs",
    lg: "h-14 w-14 rounded-2xl text-base",
    xl: "h-24 w-24 rounded-2xl text-2xl",
  }[size];

  const tone = toneForName(name || "Tim IKP");

  if (src && !imgBroken) {
    return (
      <img
        src={src}
        alt={`Foto profil ${name}`}
        onError={() => setImgBroken(true)}
        className={`aspect-square shrink-0 object-cover border border-black/10 ${sizeCls} ${className}`}
      />
    );
  }

  return (
    <span
      aria-label={`Inisial ${name}`}
      style={{ backgroundColor: tone.bg, color: tone.ink }}
      className={`inline-flex aspect-square shrink-0 items-center justify-center font-bold tracking-wide select-none ${sizeCls} ${className}`}
    >
      {getAvatarInitials(name || "Tim IKP")}
    </span>
  );
}
