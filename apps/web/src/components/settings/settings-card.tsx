"use client";

import { cn } from "@cline/ui";
import { Check, ChevronDown } from "lucide-react";
import type { ReactNode, SelectHTMLAttributes } from "react";

/** Centered Linear settings column: title, one-line subtitle, then grouped cards. */
export function SettingsPage({ title, description, children, className }: { title: string; description?: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn("mx-auto w-full max-w-[680px] px-4 py-8 md:px-8 md:py-10", className)}>
      <h1 className="text-[22px] font-semibold tracking-tight text-foreground">{title}</h1>
      {description ? <p className="mt-1 text-[13px] text-muted-foreground">{description}</p> : null}
      <div className="mt-8 flex flex-col gap-8">{children}</div>
    </div>
  );
}

/** A titled group of rows inside one rounded card. */
export function SettingsSection({ title, description, children, tone = "default" }: { title?: string; description?: string; children: ReactNode; tone?: "default" | "danger" }) {
  return (
    <section>
      {title ? (
        <div className="mb-2 px-0.5">
          <h2 className={cn("text-[13px] font-medium", tone === "danger" ? "text-red-400" : "text-foreground")}>{title}</h2>
          {description ? <p className="mt-0.5 text-[12px] text-muted-foreground">{description}</p> : null}
        </div>
      ) : null}
      <div
        className={cn(
          "divide-y rounded-[8px] border",
          tone === "danger" ? "divide-red-500/10 border-red-500/20 bg-red-500/[0.03]" : "divide-surface-hover border-line bg-surface-raised",
        )}
      >
        {children}
      </div>
    </section>
  );
}

export function SettingsRow({ label, description, children, className }: { label: string; description?: string; children?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex min-h-[52px] items-center justify-between gap-6 px-4 py-2.5", className)}>
      <div className="min-w-0">
        <div className="text-[13px] font-medium text-foreground">{label}</div>
        {description ? <p className="mt-0.5 text-[12px] leading-snug text-muted-foreground">{description}</p> : null}
      </div>
      {children ? <div className="flex shrink-0 items-center justify-end gap-2">{children}</div> : null}
    </div>
  );
}

export const settingsInputClass =
  "h-[30px] rounded-[6px] border border-line bg-surface-raised px-2.5 text-[13px] text-ink outline-none transition-colors placeholder:text-ink-faint hover:border-line-strong focus:border-[#5e6ad2] focus:ring-1 focus:ring-[#5e6ad2]/40 disabled:opacity-50";

export const settingsButtonClass =
  "inline-flex h-[30px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-[6px] border border-line-strong bg-surface-hover px-3 text-[13px] font-medium text-ink transition-colors hover:border-line-strong hover:bg-line disabled:pointer-events-none disabled:opacity-50 [&_svg]:h-[14px] [&_svg]:w-[14px]";

export const settingsDangerButtonClass =
  "inline-flex h-[30px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-[6px] border border-red-500/30 bg-red-500/[0.06] px-3 text-[13px] font-medium text-red-300 transition-colors hover:bg-red-500/[0.14] disabled:pointer-events-none disabled:opacity-50";

export const settingsPrimaryButtonClass =
  "inline-flex h-[30px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-[6px] bg-[#5e6ad2] px-3 text-[13px] font-medium text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] transition-colors hover:bg-[#6c78e0] disabled:pointer-events-none disabled:opacity-50 [&_svg]:h-[14px] [&_svg]:w-[14px]";

export function SettingsSelect({ className, children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <div className="relative">
      <select {...props} className={cn(settingsInputClass, "appearance-none pr-7 [&>option]:bg-surface-hover", className)}>
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
    </div>
  );
}

export function SettingsSwitch({ checked, onCheckedChange, label, disabled }: { checked: boolean; onCheckedChange: (checked: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onCheckedChange(!checked)}
      className={cn(
        "relative h-[18px] w-[32px] shrink-0 rounded-full transition-colors disabled:opacity-50",
        checked ? "bg-[#5e6ad2]" : "bg-ink-muted/35 hover:bg-ink-muted/45",
      )}
    >
      <span className={cn("absolute top-[2px] h-[14px] w-[14px] rounded-full bg-white shadow-sm transition-all", checked ? "left-[16px]" : "left-[2px]")} />
    </button>
  );
}

export function SettingsCheck({ checked, label }: { checked: boolean; label: string }) {
  return (
    <span
      aria-hidden
      title={label}
      className={cn(
        "mt-px flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] border transition-colors",
        checked ? "border-[#5e6ad2] bg-[#5e6ad2] text-white" : "border-line-strong bg-transparent text-transparent",
      )}
    >
      <Check className="h-3 w-3" strokeWidth={3} />
    </span>
  );
}
