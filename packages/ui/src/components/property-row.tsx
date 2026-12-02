import type { ReactNode } from "react";
import { cn } from "../cn";

function PropertyRow({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn("grid grid-cols-[104px_minmax(0,1fr)] items-center gap-2 py-1 text-xs", className)}>
      <div className="text-muted-foreground">{label}</div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export { PropertyRow };
