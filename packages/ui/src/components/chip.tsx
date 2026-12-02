import type { ReactNode } from "react";
import { cn } from "../cn";

function Chip({ color, children, onRemove, className }: { color?: string; children: ReactNode; onRemove?: () => void; className?: string }) {
  return (
    <span className={cn("inline-flex max-w-full items-center gap-1 rounded-full bg-secondary px-1.5 py-0.5 text-[11px] text-secondary-foreground", className)}>
      {color ? <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: color }} /> : null}
      <span className="truncate">{children}</span>
      {onRemove ? (
        <button type="button" className="text-muted-foreground hover:text-foreground" onClick={onRemove} aria-label="Remove">
          ×
        </button>
      ) : null}
    </span>
  );
}

export { Chip };
