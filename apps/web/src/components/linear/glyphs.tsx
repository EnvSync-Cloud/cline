import { cn, Emoji } from "@cline/ui";
import { ProjectIconSvg, isProjectIconToken } from "./project-icon";

/** Small Linear-style glyphs (14px unless noted). Pure SVG, no state. */

export function ProjectGlyph({ icon, color, size = 14, className }: { icon?: string | null; color?: string | null; size?: number; className?: string }) {
  if (isProjectIconToken(icon)) return <ProjectIconSvg token={icon} color={color} size={size} className={cn("shrink-0", className)} />;
  if (icon) return <Emoji value={icon} className={cn("shrink-0 leading-none", className)} />;
  const fill = color || "#5e6ad2";
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" className={cn("shrink-0", className)} aria-hidden>
      <path d="M8 1.5 14 4.75v6.5L8 14.5 2 11.25v-6.5L8 1.5Z" fill={fill} fillOpacity="0.22" stroke={fill} strokeWidth="1.3" strokeLinejoin="round" />
      <path d="M2.4 4.9 8 8l5.6-3.1M8 8v6.2" stroke={fill} strokeWidth="1.3" strokeLinejoin="round" />
    </svg>
  );
}

export function ProjectTile({ icon, color, size = 32 }: { icon?: string | null; color?: string | null; size?: number }) {
  const tint = color || "#5e6ad2";
  return (
    <span className="inline-flex shrink-0 items-center justify-center rounded-md" style={{ width: size, height: size, background: `${tint}26` }}>
      {isProjectIconToken(icon) ? (
        <ProjectIconSvg token={icon} color={tint} size={Math.round(size * 0.55)} />
      ) : icon ? (
        <Emoji value={icon} className="text-lg leading-none" />
      ) : (
        <ProjectGlyph color={tint} size={Math.round(size * 0.55)} />
      )}
    </span>
  );
}

const HEALTH_COLOR: Record<string, string> = { on_track: "#4cb782", at_risk: "#f2994a", off_track: "#eb5757" };
export const HEALTH_LABEL: Record<string, string> = { on_track: "On track", at_risk: "At risk", off_track: "Off track", none: "No updates" };

export function HealthGlyph({ health, size = 14 }: { health: string; size?: number }) {
  const color = HEALTH_COLOR[health];
  if (!color) {
    return (
      <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden className="shrink-0 text-muted-foreground">
        <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" strokeWidth="1.4" strokeDasharray="2.2 2.2" />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden className="shrink-0">
      <path d="M1.5 8.5h3l1.8-4.5 3.2 8 1.8-3.5h3.2" fill="none" stroke={color} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export const PRIORITY_LABEL: Record<string, string> = { none: "No priority", urgent: "Urgent", high: "High", medium: "Medium", low: "Low" };

export function PriorityGlyph({ priority, size = 14, className }: { priority: string; size?: number; className?: string }) {
  if (priority === "urgent") {
    return (
      <svg width={size} height={size} viewBox="0 0 16 16" aria-label="Urgent" className={cn("shrink-0", className)}>
        <rect x="1" y="1" width="14" height="14" rx="3" fill="#f2994a" />
        <path d="M8 4v5" stroke="#1b1b1b" strokeWidth="1.8" strokeLinecap="round" />
        <circle cx="8" cy="11.6" r="1.05" fill="#1b1b1b" />
      </svg>
    );
  }
  const level = priority === "high" ? 3 : priority === "medium" ? 2 : priority === "low" ? 1 : 0;
  if (level === 0) {
    return (
      <svg width={size} height={size} viewBox="0 0 16 16" aria-label="No priority" className={cn("shrink-0 text-muted-foreground", className)}>
        <rect x="1.5" y="7.25" width="3" height="1.5" rx="0.5" fill="currentColor" />
        <rect x="6.5" y="7.25" width="3" height="1.5" rx="0.5" fill="currentColor" />
        <rect x="11.5" y="7.25" width="3" height="1.5" rx="0.5" fill="currentColor" />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-label={PRIORITY_LABEL[priority]} className={cn("shrink-0 text-foreground", className)}>
      <rect x="1.5" y="8" width="3" height="6" rx="1" fill="currentColor" fillOpacity={level >= 1 ? 0.9 : 0.25} />
      <rect x="6.5" y="5" width="3" height="9" rx="1" fill="currentColor" fillOpacity={level >= 2 ? 0.9 : 0.25} />
      <rect x="11.5" y="2" width="3" height="12" rx="1" fill="currentColor" fillOpacity={level >= 3 ? 0.9 : 0.25} />
    </svg>
  );
}

const STATUS_COLOR: Record<string, string> = { backlog: "#8a8f98", planned: "#a3a7ae", started: "#f2c94c", completed: "#5e6ad2", canceled: "#8a8f98" };

/** Linear project status ring: dashed for backlog, pie fill for progress. */
export function StatusRing({ category, percent, size = 14 }: { category: string; percent: number; size?: number }) {
  const color = STATUS_COLOR[category] ?? "#a3a7ae";
  const value = category === "completed" ? 100 : Math.max(0, Math.min(100, percent));
  const r = 3.2;
  const circumference = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden className="shrink-0">
      <circle cx="8" cy="8" r="6.4" fill="none" stroke={color} strokeWidth="1.5" strokeDasharray={category === "backlog" ? "2 2" : undefined} />
      {value > 0 ? (
        <circle cx="8" cy="8" r={r} fill="none" stroke={color} strokeWidth={r * 2} strokeDasharray={`${(value / 100) * circumference} ${circumference}`} transform="rotate(-90 8 8)" />
      ) : null}
    </svg>
  );
}

export function MiniSparkline({ values, width = 36, height = 12 }: { values: number[]; width?: number; height?: number }) {
  const series = values.length > 1 ? values : [0, 0];
  let running = 0;
  const cumulative = series.map((value) => (running += value));
  const max = Math.max(1, ...cumulative);
  const step = width / (cumulative.length - 1);
  const path = cumulative.map((value, index) => `${index === 0 ? "M" : "L"}${(index * step).toFixed(1)} ${(height - 1 - (value / max) * (height - 2)).toFixed(1)}`).join(" ");
  return (
    <svg width={width} height={height} aria-hidden className="shrink-0 text-muted-foreground">
      <path d={path} fill="none" stroke="currentColor" strokeOpacity="0.7" strokeWidth="1.2" />
    </svg>
  );
}

export function DiamondGlyph({ className, filled }: { className?: string; filled?: boolean }) {
  return (
    <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden className={cn("shrink-0", className)}>
      <path d="M8 2 14 8 8 14 2 8Z" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  );
}
