"use client";

import { cn } from "../cn";

function Checkbox({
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
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onCheckedChange(!checked)}
      className={cn(
        "flex h-4 w-4 shrink-0 items-center justify-center rounded border text-[10px]",
        checked ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-transparent",
      )}
    >
      ✓
    </button>
  );
}

export { Checkbox };
