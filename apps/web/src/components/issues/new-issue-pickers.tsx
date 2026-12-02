"use client";

import { Popover, PopoverContent, PopoverTrigger, cn } from "@cline/ui";
import { Check, Search } from "lucide-react";
import { useState, type ReactNode } from "react";

export const PILL =
  "inline-flex h-7 max-w-[190px] shrink-0 items-center gap-1.5 rounded-md border border-white/[0.08] bg-white/[0.04] px-2 text-[12px] font-medium text-foreground/90 outline-none transition-colors hover:bg-white/[0.08] focus-visible:ring-1 focus-visible:ring-[#5e6ad2] data-[state=open]:bg-white/[0.08]";
export const MENU_ITEM = "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] text-foreground/90 outline-none hover:bg-white/[0.07] focus-visible:bg-white/[0.07]";

/** A compact property pill that opens a dark popover. `children` receives a `close` callback. */
export function PillPopover({
  label,
  icon,
  value,
  active,
  align = "start",
  width = "w-56",
  bare,
  children,
}: {
  label: string;
  icon: ReactNode;
  value?: ReactNode;
  active?: boolean;
  align?: "start" | "end";
  width?: string;
  /** Drops the pill chrome so it can sit inside a shared container. */
  bare?: boolean;
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" title={label} aria-label={label} className={cn(PILL, bare && "border-transparent bg-transparent", !active && "text-muted-foreground")}>
          {icon}
          {value != null ? <span className="truncate">{value}</span> : null}
        </button>
      </PopoverTrigger>
      <PopoverContent
        align={align}
        sideOffset={6}
        className={cn(width, "rounded-lg border-white/[0.1] bg-[#1f2023] p-1 shadow-2xl")}
      >
        {children(() => setOpen(false))}
      </PopoverContent>
    </Popover>
  );
}

/** Searchable single/multi list used by assignee, project, labels, team and repo menus. */
export function SearchList<T>({
  placeholder,
  items,
  keyOf,
  textOf,
  render,
  isSelected,
  onPick,
  empty,
  header,
  footer,
  maxHeight = "max-h-[260px]",
}: {
  placeholder: string;
  items: T[];
  keyOf: (item: T) => string;
  textOf: (item: T) => string;
  render: (item: T) => ReactNode;
  isSelected?: (item: T) => boolean;
  onPick: (item: T) => void;
  empty?: ReactNode;
  header?: ReactNode;
  footer?: (query: string) => ReactNode;
  maxHeight?: string;
}) {
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const shown = needle ? items.filter((item) => textOf(item).toLowerCase().includes(needle)) : items;
  return (
    <div>
      <div className="flex items-center gap-2 border-b border-white/[0.07] px-2 pb-1.5 pt-1">
        <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        <input
          data-autofocus
          autoFocus
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={placeholder}
          className="h-6 w-full bg-transparent text-[13px] outline-none placeholder:text-muted-foreground/70"
        />
      </div>
      <div className={cn("overflow-y-auto pt-1", maxHeight)}>
        {header}
        {shown.map((item) => (
          <button key={keyOf(item)} type="button" className={MENU_ITEM} onClick={() => onPick(item)}>
            <span className="flex min-w-0 flex-1 items-center gap-2">{render(item)}</span>
            {isSelected?.(item) ? <Check className="h-3.5 w-3.5 shrink-0 text-muted-foreground" /> : null}
          </button>
        ))}
        {shown.length === 0 ? empty ?? <p className="px-2 py-2 text-[12px] text-muted-foreground">No results</p> : null}
        {footer?.(query)}
      </div>
    </div>
  );
}

export function Dot({ color, className }: { color: string; className?: string }) {
  return <span aria-hidden className={cn("inline-block h-2.5 w-2.5 shrink-0 rounded-full", className)} style={{ backgroundColor: color }} />;
}

export function TeamSquare({ team, className }: { team: { key: string; color: string }; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn("inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] text-[9px] font-semibold text-white", className)}
      style={{ backgroundColor: team.color || "#5e6ad2" }}
    >
      {team.key.slice(0, 1)}
    </span>
  );
}
