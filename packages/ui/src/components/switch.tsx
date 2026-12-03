"use client";

import { cn } from "../cn";

function Switch({
  checked,
  onCheckedChange,
  disabled,
  id,
  label,
}: {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  id?: string;
  label?: string;
}) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onCheckedChange(!checked)}
      className={cn(
        "relative h-5 w-9 shrink-0 rounded-full border border-transparent transition-colors disabled:opacity-50",
        checked ? "bg-primary" : "bg-ink-muted/35 hover:bg-ink-muted/45",
      )}
    >
      <span className={cn("absolute top-0.5 h-3.5 w-3.5 rounded-full bg-white shadow-sm transition-all", checked ? "left-4" : "left-0.5")} />
    </button>
  );
}

export { Switch };
