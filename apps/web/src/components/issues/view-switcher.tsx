"use client";

import type { IssueStatusMode, IssueViewMode } from "@/lib/view-preferences";
import { cn } from "@cline/ui";
import { ChartGantt, LayoutGrid, List, type LucideIcon } from "lucide-react";

const MODE_META: Record<IssueViewMode, { label: string; icon: LucideIcon }> = {
  list: { label: "List", icon: List },
  board: { label: "Board", icon: LayoutGrid },
  gantt: { label: "Gantt", icon: ChartGantt },
};

/** Compact Linear-style segmented view picker: List | Board | Gantt. */
export function ViewModeSwitcher({ value, onChange, modes = ["list", "board", "gantt"], showLabels = false, className }: { value: IssueViewMode; onChange: (mode: IssueViewMode) => void; modes?: IssueViewMode[]; showLabels?: boolean; className?: string }) {
  return (
    <div role="radiogroup" aria-label="Layout" className={cn("flex items-center rounded-md bg-white/[0.04] p-0.5", className)} data-testid="view-mode-switcher">
      {modes.map((mode) => {
        const meta = MODE_META[mode];
        const Icon = meta.icon;
        const active = value === mode;
        return (
          <button
            key={mode}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={meta.label}
            title={meta.label}
            data-mode={mode}
            onClick={() => onChange(mode)}
            className={cn(
              "inline-flex h-6 items-center justify-center gap-1 rounded text-[12px] transition-colors",
              showLabels ? "px-2" : "w-6",
              active ? "bg-white/[0.1] text-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Icon className="h-3.5 w-3.5" />
            {showLabels ? meta.label : null}
          </button>
        );
      })}
    </div>
  );
}

/** "Status: Unified | Native" toggle for cross-board surfaces (PLAN §B.12B). */
export function StatusModeToggle({ value, onChange, className }: { value: IssueStatusMode; onChange: (mode: IssueStatusMode) => void; className?: string }) {
  return (
    <div className={cn("flex items-center gap-1.5", className)} data-testid="status-mode-toggle">
      <span className="hidden text-[12px] text-muted-foreground lg:inline">Status</span>
      <div role="radiogroup" aria-label="Status display" className="flex items-center rounded-md bg-white/[0.04] p-0.5">
        {(
          [
            ["unified", "Unified", "Group into Backlog · Todo · In Progress · Done · Canceled across boards"],
            ["native", "Native", "Show each board's own workflow states"],
          ] as const
        ).map(([mode, label, hint]) => (
          <button
            key={mode}
            type="button"
            role="radio"
            aria-checked={value === mode}
            title={hint}
            data-status-mode={mode}
            onClick={() => onChange(mode)}
            className={cn("inline-flex h-6 items-center rounded px-2 text-[12px] transition-colors", value === mode ? "bg-white/[0.1] text-foreground" : "text-muted-foreground hover:text-foreground")}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Subtle secondary badge for a board-native label inside a canonical group. */
export function NativeStatusBadge({ label, className }: { label: string; className?: string }) {
  return <span className={cn("inline-flex h-[18px] shrink-0 items-center rounded border border-white/[0.08] bg-white/[0.03] px-1.5 text-[11px] leading-none text-muted-foreground", className)}>{label}</span>;
}
