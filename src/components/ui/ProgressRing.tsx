"use client";

interface ProgressRingProps {
  value: number;
  size?: number;
  stroke?: number;
  color?: string;
  trackColor?: string;
  labelColor?: string;
  sublabel?: string;
}

export function ProgressRing({
  value,
  size = 56,
  stroke = 5.5,
  color = "#6DA06F",
  trackColor = "#EAE6E0",
  labelColor = "#141414",
  sublabel,
}: ProgressRingProps) {
  const safeValue = Number.isFinite(value) ? value : 0;
  const clamped = Math.max(0, Math.min(100, Math.round(safeValue)));
  const radius = Math.max(1, (size - stroke) / 2);
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;

  return (
    <div
      className="relative inline-flex shrink-0 items-center justify-center"
      style={{ width: size, height: size }}
      aria-label={`Skor ${clamped} persen`}
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={trackColor}
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="transition-[stroke-dashoffset] duration-300"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
        <span
          className="font-mono font-semibold tabular-nums"
          style={{ color: labelColor, fontSize: size >= 64 ? 15 : size >= 52 ? 13 : 11 }}
        >
          {clamped}%
        </span>
        {sublabel ? (
          <span className="mt-0.5 text-[9px] font-medium text-[#5C5752]">{sublabel}</span>
        ) : null}
      </div>
    </div>
  );
}
