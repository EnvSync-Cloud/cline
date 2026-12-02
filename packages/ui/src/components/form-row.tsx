import type { ReactNode } from "react";
import { cn } from "../cn";

function FormRow({ label, description, children, className }: { label: string; description?: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn("flex items-start justify-between gap-6 border-b border-border py-4", className)}>
      <div className="min-w-0">
        <div className="text-sm text-foreground">{label}</div>
        {description ? <p className="mt-1 max-w-md text-xs text-muted-foreground">{description}</p> : null}
      </div>
      <div className="flex shrink-0 items-center justify-end">{children}</div>
    </div>
  );
}

export { FormRow };
