import { cn } from "@cline/ui";
import { Check } from "lucide-react";
import type { ReactNode } from "react";

export const INDIGO = "#5e6ad2";

export function SelectBox({ checked, onChange, className }: { checked: boolean; onChange: (next: boolean, shift: boolean) => void; className?: string }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label="Select issue"
      onClick={(event) => {
        event.stopPropagation();
        onChange(!checked, event.shiftKey);
      }}
      className={cn(
        "flex h-[14px] w-[14px] shrink-0 items-center justify-center rounded-[4px] border transition-colors",
        checked ? "border-[#5e6ad2] bg-[#5e6ad2] text-white" : "border-white/[0.22] bg-transparent text-transparent hover:border-white/40",
        className,
      )}
    >
      <Check className="h-2.5 w-2.5" strokeWidth={3.5} />
    </button>
  );
}

/** Sub-issue progress pie, e.g. 7/8. */
export function ProgressPie({ done, total }: { done: number; total: number }) {
  const r = 3;
  const circumference = 2 * Math.PI * r;
  const fraction = total > 0 ? done / total : 0;
  return (
    <span className="inline-flex shrink-0 items-center gap-1 text-[11px] tabular-nums text-muted-foreground" title={`${done} of ${total} sub-issues done`}>
      <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden>
        <circle cx="8" cy="8" r="6.4" fill="none" stroke="hsl(var(--ink-muted))" strokeOpacity="0.55" strokeWidth="1.5" />
        <circle cx="8" cy="8" r={r} fill="none" stroke="hsl(var(--ink-muted))" strokeWidth={r * 2} strokeDasharray={`${fraction * circumference} ${circumference}`} transform="rotate(-90 8 8)" />
      </svg>
      {done}/{total}
    </span>
  );
}

export function KeyCap({ children }: { children: ReactNode }) {
  return <kbd className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-[5px] border border-white/[0.1] bg-white/[0.05] px-1 font-sans text-[11px] leading-none text-muted-foreground">{children}</kbd>;
}

export function initials(name: string): string {
  return (
    name
      .split(/[\s@._-]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("") || "?"
  );
}

export function Avatar({ name, size = 18 }: { name: string; size?: number }) {
  return (
    <span aria-hidden title={name} style={{ width: size, height: size, fontSize: Math.round(size * 0.46) }} className="inline-flex shrink-0 items-center justify-center rounded-full bg-[#5e6ad2] font-semibold leading-none text-white">
      {initials(name)}
    </span>
  );
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function shortDate(value: string): string {
  const date = new Date(value.length === 10 ? `${value}T00:00:00` : value);
  if (Number.isNaN(date.getTime())) return "";
  const label = `${MONTHS[date.getMonth()]} ${date.getDate()}`;
  return date.getFullYear() === new Date().getFullYear() ? label : `${label}, ${date.getFullYear()}`;
}

export function isOverdue(dueDate: string | null, finished: boolean): boolean {
  if (!dueDate || finished) return false;
  const due = new Date(`${dueDate.slice(0, 10)}T23:59:59`);
  return due.getTime() < Date.now();
}
