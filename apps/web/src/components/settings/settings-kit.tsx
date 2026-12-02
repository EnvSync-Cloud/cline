"use client";

import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger, Popover, PopoverContent, PopoverTrigger, cn } from "@cline/ui";
import { Check, ChevronDown, ChevronLeft, MoreHorizontal, Search } from "lucide-react";
import type { ReactNode } from "react";
import { useState } from "react";
import { settingsInputClass } from "./settings-card";

/** Popover / menu surface shared by every settings dropdown. */
export const settingsMenuClass = "rounded-[8px] border border-[#2b2c31] bg-[#1f2024] p-1 text-[13px] text-[#e6e6e8] shadow-[0_8px_24px_rgba(0,0,0,0.45)]";
export const settingsMenuItemClass =
  "flex h-[30px] cursor-pointer select-none items-center gap-2 rounded-[5px] px-2 text-[13px] text-[#e6e6e8] outline-none hover:bg-[#26272c] focus:bg-[#26272c] data-[highlighted]:bg-[#26272c] data-[disabled]:pointer-events-none data-[disabled]:opacity-40 [&_svg]:h-[14px] [&_svg]:w-[14px]";
export const settingsMenuHintClass = "ml-auto pl-3 text-[12px] text-[#6b6c72]";
export const settingsMenuSeparatorClass = "-mx-1 my-1 h-px bg-[#27282d]";
export const settingsTextareaClass =
  "w-full rounded-md border border-[#24252a] bg-[#1a1b1e] px-2.5 py-2 text-[13px] leading-relaxed text-foreground outline-none transition-colors placeholder:text-muted-foreground/60 hover:border-[#2f3036] focus:border-[#5e6ad2] focus:ring-1 focus:ring-[#5e6ad2]/40";
export const settingsGhostButtonClass =
  "inline-flex h-7 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-2 text-[13px] text-muted-foreground transition-colors hover:bg-[#26272c] hover:text-[#e6e6e8] disabled:pointer-events-none disabled:opacity-50";

/** Linear settings column with a right-aligned header action. `wide` is the 920px table layout. */
export function SettingsShell({
  title,
  description,
  actions,
  wide,
  back,
  children,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  wide?: boolean;
  back?: { label: string; onClick?: () => void; href?: string };
  children: ReactNode;
}) {
  return (
    <div className={cn("mx-auto w-full px-8 py-10", wide ? "max-w-[920px]" : "max-w-[680px]")}>
      {back ? (
        back.href ? (
          <a href={back.href} className="-ml-1 mb-3 inline-flex items-center gap-0.5 rounded px-1 text-[13px] text-muted-foreground hover:text-foreground">
            <ChevronLeft className="h-3.5 w-3.5" /> {back.label}
          </a>
        ) : (
          <button type="button" onClick={back.onClick} className="-ml-1 mb-3 inline-flex items-center gap-0.5 rounded px-1 text-[13px] text-muted-foreground hover:text-foreground">
            <ChevronLeft className="h-3.5 w-3.5" /> {back.label}
          </button>
        )
      ) : null}
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-[22px] font-semibold tracking-tight text-foreground">{title}</h1>
          {description ? <p className="mt-1 text-[13px] text-muted-foreground">{description}</p> : null}
        </div>
        {actions ? <div className="flex shrink-0 items-center gap-2 pt-1">{actions}</div> : null}
      </div>
      <div className="mt-8 flex flex-col gap-8">{children}</div>
    </div>
  );
}

/** Rounded #141518-style bordered card for lists. */
export function SettingsList({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("overflow-hidden rounded-[8px] border border-[#24252a] bg-[#17181b]", className)}>{children}</div>;
}

export function SettingsListHeader({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex h-9 items-center justify-between gap-2 border-b border-[#24252a] bg-[#1a1b1e] px-3 text-[12px] font-medium text-muted-foreground">
      <div className="flex min-w-0 items-center gap-2">{children}</div>
      {action}
    </div>
  );
}

export function SettingsEmpty({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-1 px-6 py-12 text-center">
      <p className="text-[13px] font-medium text-foreground">{title}</p>
      {description ? <p className="max-w-sm text-[12px] text-muted-foreground">{description}</p> : null}
      {action ? <div className="mt-3">{action}</div> : null}
    </div>
  );
}

export function SettingsSearch({ value, onChange, placeholder }: { value: string; onChange: (value: string) => void; placeholder: string }) {
  return (
    <div className="relative w-full max-w-[280px]">
      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
      <input value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} aria-label={placeholder} className={cn(settingsInputClass, "w-full pl-8")} />
    </div>
  );
}

export type RowAction = { label: string; icon?: ReactNode; hint?: string; onSelect: () => void; danger?: boolean; disabled?: boolean; separator?: boolean };

/** Hover `...` menu, right-aligned. */
export function RowMenu({ actions, label = "Actions", alwaysVisible }: { actions: RowAction[]; label?: string; alwaysVisible?: boolean }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={label}
          onClick={(event) => event.stopPropagation()}
          className={cn(
            "inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition hover:bg-[#26272c] hover:text-[#e6e6e8] data-[state=open]:bg-[#26272c] data-[state=open]:opacity-100",
            alwaysVisible ? "" : "opacity-0 focus-visible:opacity-100 group-hover:opacity-100",
          )}
        >
          <MoreHorizontal className="h-4 w-4" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className={cn(settingsMenuClass, "min-w-44")} onClick={(event) => event.stopPropagation()}>
        {actions.map((action, index) => (
          <div key={action.label}>
            {action.separator && index > 0 ? <DropdownMenuSeparator className={settingsMenuSeparatorClass} /> : null}
            <DropdownMenuItem disabled={action.disabled} onSelect={action.onSelect} className={cn(settingsMenuItemClass, action.danger ? "text-[#eb5757] [&_span]:text-[#eb5757]" : "")}>
              {action.icon ? <span className="flex h-4 w-4 items-center justify-center text-[#8a8b91]">{action.icon}</span> : null}
              {action.label}
              {action.hint ? <span className={settingsMenuHintClass}>{action.hint}</span> : null}
            </DropdownMenuItem>
          </div>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export const LABEL_COLORS = ["#95a2b3", "#5e6ad2", "#26b5ce", "#4cb782", "#f2c94c", "#f2994a", "#eb5757", "#bb87fc", "#f7c8c1", "#0f783c", "#6b6f76", "#e2e2e2"];

export function ColorPicker({ value, onChange, label = "Color" }: { value: string; onChange: (color: string) => void; label?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" aria-label={label} className="inline-flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-md border border-[#24252a] bg-[#1a1b1e] hover:border-[#2f3036]">
          <span className="h-3 w-3 rounded-full" style={{ background: value }} />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className={cn(settingsMenuClass, "w-[212px] p-2")}>
        <div className="grid grid-cols-6 gap-1.5">
          {LABEL_COLORS.map((color) => (
            <button
              key={color}
              type="button"
              aria-label={color}
              onClick={() => {
                onChange(color);
                setOpen(false);
              }}
              className={cn("flex h-7 w-7 items-center justify-center rounded-md hover:bg-[#26272c]", value.toLowerCase() === color ? "bg-[#2b2c31]" : "")}
            >
              <span className="h-3.5 w-3.5 rounded-full" style={{ background: color }} />
            </button>
          ))}
        </div>
        <div className="mt-2 flex items-center gap-2 border-t border-[#27282d] pt-2">
          <span className="text-[12px] text-muted-foreground">Hex</span>
          <input value={value} onChange={(event) => onChange(event.target.value)} className={cn(settingsInputClass, "h-7 w-full font-mono text-[12px]")} aria-label="Hex color" />
        </div>
      </PopoverContent>
    </Popover>
  );
}

export type PillOption = { value: string; label: string; icon?: ReactNode; hint?: string };

/** Compact Linear property pill (Status / Priority / Assignee …) with a searchable popover. */
export function PropertyPill({
  icon,
  placeholder,
  value,
  options,
  onChange,
  multiple,
  values,
  onValuesChange,
  searchable,
}: {
  icon?: ReactNode;
  placeholder: string;
  value?: string;
  options: PillOption[];
  onChange?: (value: string) => void;
  multiple?: boolean;
  values?: string[];
  onValuesChange?: (values: string[]) => void;
  searchable?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const selected = multiple ? options.filter((option) => values?.includes(option.value)) : options.filter((option) => option.value === value && option.value !== "");
  const shown = options.filter((option) => option.label.toLowerCase().includes(query.trim().toLowerCase()));
  const active = selected.length > 0;
  const text = !active ? placeholder : multiple ? (selected.length === 1 ? selected[0]!.label : `${selected.length} ${placeholder.toLowerCase()}`) : selected[0]!.label;
  const leading = active && !multiple && selected[0]!.icon ? selected[0]!.icon : icon;
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setQuery("");
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={placeholder}
          className={cn(
            "inline-flex h-7 max-w-[220px] items-center gap-1.5 rounded-full border px-2.5 text-[12px] transition-colors [&_svg]:h-[13px] [&_svg]:w-[13px]",
            active ? "border-[#2b2c31] bg-[#1f2024] text-[#e6e6e8]" : "border-[#24252a] text-[#8a8b91] hover:border-[#2f3036] hover:bg-[#1a1b1e] hover:text-[#e6e6e8]",
          )}
        >
          {leading ? <span className="flex h-3.5 w-3.5 shrink-0 items-center justify-center">{leading}</span> : null}
          <span className="truncate">{text}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className={cn(settingsMenuClass, "w-60")}>
        {searchable || options.length > 8 ? (
          <input autoFocus value={query} onChange={(event) => setQuery(event.target.value)} placeholder={`${placeholder}…`} className="-mx-1 -mt-1 mb-1 h-[34px] w-[calc(100%+8px)] border-b border-[#27282d] bg-transparent px-2 text-[13px] outline-none placeholder:text-muted-foreground/60" />
        ) : null}
        <div className="max-h-64 overflow-y-auto">
          {shown.length === 0 ? <p className="px-2 py-2 text-[12px] text-muted-foreground">No matches</p> : null}
          {shown.map((option) => {
            const on = multiple ? Boolean(values?.includes(option.value)) : option.value === value;
            return (
              <button
                key={option.value || "__none"}
                type="button"
                className={cn(settingsMenuItemClass, "w-full")}
                onClick={() => {
                  if (multiple) onValuesChange?.(on ? (values ?? []).filter((item) => item !== option.value) : [...(values ?? []), option.value]);
                  else {
                    onChange?.(option.value);
                    setOpen(false);
                  }
                }}
              >
                <span className="flex h-4 w-4 shrink-0 items-center justify-center text-muted-foreground">{option.icon}</span>
                <span className="min-w-0 flex-1 truncate text-left">{option.label}</span>
                {option.hint ? <span className={settingsMenuHintClass}>{option.hint}</span> : null}
                {on ? <Check className="text-[#e6e6e8]" /> : null}
              </button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** Right-aligned compact select used inside SettingsRow. */
export function RowSelect({ value, options, onChange, label }: { value: string; options: PillOption[]; onChange: (value: string) => void; label: string }) {
  const [open, setOpen] = useState(false);
  const current = options.find((option) => option.value === value);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" aria-label={label} className={cn(settingsInputClass, "inline-flex min-w-[148px] items-center justify-between gap-2")}>
          <span className="flex min-w-0 items-center gap-2">
            {current?.icon ? <span className="flex h-3.5 w-3.5 items-center justify-center">{current.icon}</span> : null}
            <span className="truncate">{current?.label ?? "Select"}</span>
          </span>
          <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className={cn(settingsMenuClass, "w-56")}>
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            className={cn(settingsMenuItemClass, "w-full")}
            onClick={() => {
              onChange(option.value);
              setOpen(false);
            }}
          >
            <span className="flex h-4 w-4 shrink-0 items-center justify-center">{option.icon}</span>
            <span className="flex-1 truncate text-left">{option.label}</span>
            {option.value === value ? <Check /> : null}
          </button>
        ))}
      </PopoverContent>
    </Popover>
  );
}

export function humanize(value: string): string {
  const text = value.replace(/[_.-]+/g, " ").trim();
  return text ? text[0]!.toUpperCase() + text.slice(1) : text;
}

export function relativeDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  const days = Math.floor((Date.now() - date.getTime()) / 86_400_000);
  if (days < 1) return "Today";
  if (days < 2) return "Yesterday";
  if (days < 30) return `${days}d ago`;
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: date.getFullYear() === new Date().getFullYear() ? undefined : "numeric" });
}

/** Small dot / ring icons for health and status. */
export function HealthDot({ value }: { value: string }) {
  const color = value === "on_track" ? "#4cb782" : value === "at_risk" ? "#f2c94c" : value === "off_track" ? "#eb5757" : "#6b6f76";
  return <span className="h-2 w-2 rounded-full" style={{ background: color, opacity: value === "none" ? 0.6 : 1 }} />;
}

export function StatusRing({ category, color }: { category: string; color?: string }) {
  const stroke = color ?? "#95a2b3";
  if (category === "completed") {
    return (
      <svg viewBox="0 0 14 14" className="h-3.5 w-3.5">
        <circle cx="7" cy="7" r="6" fill={stroke} />
        <path d="M4.2 7.2 6.1 9 9.8 5.2" stroke="#141518" strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (category === "canceled") {
    return (
      <svg viewBox="0 0 14 14" className="h-3.5 w-3.5">
        <circle cx="7" cy="7" r="6" fill={stroke} />
        <path d="M5 5l4 4M9 5 5 9" stroke="#141518" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    );
  }
  const fill = category === "started" ? 0.5 : category === "planned" ? 0 : 0;
  return (
    <svg viewBox="0 0 14 14" className="h-3.5 w-3.5">
      <circle cx="7" cy="7" r="5.5" fill="none" stroke={stroke} strokeWidth="1.5" strokeDasharray={category === "backlog" ? "2 1.6" : undefined} />
      {fill > 0 ? <path d="M7 3.5 A3.5 3.5 0 0 1 7 10.5 Z" fill={stroke} /> : null}
    </svg>
  );
}
