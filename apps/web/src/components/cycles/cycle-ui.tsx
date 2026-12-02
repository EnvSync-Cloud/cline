import { cn } from "@cline/ui";
import { Repeat } from "lucide-react";
import { initialsOf, statusLabel, toneFor } from "./cycle-utils";

export function CycleIcon({ className }: { className?: string }) {
  return <Repeat aria-hidden className={cn("h-3.5 w-3.5 shrink-0 text-muted-foreground", className)} />;
}

export function TeamSquare({ name, color, className }: { name: string; color: string; className?: string }) {
  return (
    <span aria-hidden className={cn("inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] text-[9px] font-semibold leading-none text-white", className)} style={{ background: color }}>
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}

export function PersonDot({ name, size = 16, className }: { name: string; size?: number; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn("inline-flex shrink-0 items-center justify-center rounded-full font-semibold leading-none text-white", className)}
      style={{ width: size, height: size, background: toneFor(name), fontSize: Math.max(7, Math.round(size * 0.46)) }}
    >
      {initialsOf(name)}
    </span>
  );
}

export function ProgressRing({ value, size = 16, tone = "#5e6ad2", className }: { value: number; size?: number; tone?: string; className?: string }) {
  const stroke = 2;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.min(100, Math.max(0, value));
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden className={cn("shrink-0 -rotate-90", className)}>
      <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth={stroke} />
      {clamped > 0 ? (
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={tone}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${(clamped / 100) * circumference} ${circumference}`}
        />
      ) : null}
    </svg>
  );
}

const PILL: Record<string, string> = {
  active: "bg-[#f2c94c]/10 text-[#f2c94c] ring-[#f2c94c]/25",
  upcoming: "bg-white/[0.05] text-muted-foreground ring-white/[0.08]",
  completed: "bg-[#5e6ad2]/15 text-[#8e97f0] ring-[#5e6ad2]/30",
};

export function CycleStatusPill({ status, className }: { status: string; className?: string }) {
  return (
    <span className={cn("inline-flex h-[18px] items-center rounded-full px-2 text-[11px] font-medium ring-1 ring-inset", PILL[status] ?? PILL.upcoming, className)}>{statusLabel(status)}</span>
  );
}
