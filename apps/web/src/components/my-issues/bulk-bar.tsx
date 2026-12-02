"use client";

import { Command as CommandIcon, Triangle, X } from "lucide-react";

export function BulkBar({ count, estimate, onActions, onClear }: { count: number; estimate: number; onActions: () => void; onClear: () => void }) {
  if (count === 0) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-6 z-40 flex justify-center">
      <div className="pointer-events-auto flex items-center gap-2.5 rounded-xl border border-white/[0.1] bg-surface-hover px-3 py-1.5 text-[13px] shadow-2xl">
        <span className="font-medium text-foreground">{count} selected</span>
        <span className="inline-flex items-center gap-1 text-muted-foreground tabular-nums" title="Total estimate">
          <Triangle className="h-3 w-3" />
          {estimate}
        </span>
        <button
          type="button"
          onClick={onActions}
          className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-white/[0.1] bg-white/[0.06] px-2.5 text-[12.5px] font-medium text-foreground transition-colors hover:bg-white/[0.1]"
        >
          <CommandIcon className="h-3.5 w-3.5" />
          Actions
        </button>
        <button type="button" onClick={onClear} aria-label="Clear selection" title="Clear selection (Esc)" className="inline-flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-white/[0.08] hover:text-foreground">
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
