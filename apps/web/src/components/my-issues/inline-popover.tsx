"use client";

import { cn, Popover, PopoverAnchor, PopoverContent } from "@cline/ui";
import { Check } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode, type SyntheticEvent } from "react";

export type ShellItem = {
  id: string;
  label: string;
  icon?: ReactNode;
  /** Right-aligned muted text, e.g. a formatted date. */
  meta?: ReactNode;
  /** Number shortcut shown on the right and selectable while the popover is open with an empty query. */
  shortcut?: string;
  checked?: boolean;
  /** Render a checkbox on the left (multi-select lists like labels). */
  checkbox?: boolean;
  section?: string;
  keywords?: string;
  keepOpen?: boolean;
  onSelect: () => void;
};

/** Stops a row click (navigate to issue) from firing when the user interacts with an inline control. */
export function stopRow(event: SyntheticEvent) {
  event.stopPropagation();
}

export function HintPill({ children }: { children: ReactNode }) {
  return (
    <kbd className="pointer-events-none inline-flex h-[18px] min-w-[18px] shrink-0 items-center justify-center gap-0.5 rounded-[4px] border border-white/[0.08] bg-white/[0.04] px-1 font-sans text-[11px] leading-none text-[#8a8f98]">
      {children}
    </kbd>
  );
}

/**
 * Linear inline property popover: dark shell, search input with a keyboard hint pill,
 * grouped options, check on current value, arrow / Enter / Escape and number shortcuts.
 */
export function InlinePopover({
  label,
  trigger,
  triggerClassName,
  placeholder,
  hint,
  items,
  filter = true,
  numberShortcuts = false,
  width = 260,
  align = "start",
  emptyText = "No results",
  footer,
  onOpenChange,
}: {
  label: string;
  trigger: ReactNode;
  triggerClassName?: string;
  placeholder: string;
  hint?: ReactNode;
  items: ShellItem[] | ((query: string) => ShellItem[]);
  filter?: boolean;
  numberShortcuts?: boolean;
  width?: number;
  align?: "start" | "center" | "end";
  emptyText?: string;
  footer?: (helpers: { close: () => void; query: string }) => ReactNode;
  onOpenChange?: (open: boolean) => void;
}) {
  const [open, setOpenState] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const setOpen = (next: boolean) => {
    setOpenState(next);
    onOpenChange?.(next);
    if (!next) setQuery("");
  };

  const visible = useMemo(() => {
    const all = typeof items === "function" ? items(query) : items;
    if (!filter || !query.trim()) return all;
    const needle = query.trim().toLowerCase();
    return all.filter((item) => `${item.label} ${item.keywords ?? ""}`.toLowerCase().includes(needle));
  }, [items, query, filter]);

  useEffect(() => {
    if (!open) return;
    const current = visible.findIndex((item) => item.checked && !item.checkbox);
    setActive(query ? 0 : Math.max(0, current));
    // Only reset the highlight when the list identity meaningfully changes (open / query).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, query]);

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const choose = (item: ShellItem | undefined) => {
    if (!item) return;
    item.onSelect();
    if (!item.keepOpen) setOpen(false);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    event.stopPropagation();
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((index) => (visible.length ? (index + 1) % visible.length : 0));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((index) => (visible.length ? (index - 1 + visible.length) % visible.length : 0));
    } else if (event.key === "Enter") {
      event.preventDefault();
      choose(visible[active]);
    } else if (event.key === "Escape") {
      event.preventDefault();
      setOpen(false);
      triggerRef.current?.focus();
    } else if (numberShortcuts && query === "" && /^[0-9]$/.test(event.key) && !event.metaKey && !event.ctrlKey && !event.altKey) {
      const hit = visible.find((item) => item.shortcut === event.key);
      if (hit) {
        event.preventDefault();
        choose(hit);
      }
    }
  };

  let lastSection: string | undefined;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverAnchor asChild>
        <button
          ref={triggerRef}
          type="button"
          aria-label={label}
          aria-haspopup="listbox"
          aria-expanded={open}
          onPointerDown={stopRow}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            setOpen(!open);
          }}
          className={cn("inline-flex shrink-0 items-center rounded-[5px] outline-none transition-colors focus-visible:ring-1 focus-visible:ring-[#5e6ad2]", triggerClassName)}
        >
          {trigger}
        </button>
      </PopoverAnchor>
      <PopoverContent
        align={align}
        sideOffset={4}
        onClick={stopRow}
        onPointerDown={stopRow}
        onDoubleClick={stopRow}
        onInteractOutside={(event) => {
          if (triggerRef.current?.contains(event.target as Node)) event.preventDefault();
        }}
        onEscapeKeyDown={() => triggerRef.current?.focus()}
        style={{ width }}
        className="overflow-hidden rounded-lg border border-[#2a2b30] bg-[#1c1d20] p-0 text-[13px] text-[#e2e4e9] shadow-[0_12px_32px_rgba(0,0,0,0.55)]"
      >
        <div className="flex h-9 items-center gap-2 border-b border-[#2a2b30] px-3">
          <input
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={onKeyDown}
            placeholder={placeholder}
            aria-label={placeholder}
            className="h-full min-w-0 flex-1 bg-transparent text-[13px] text-foreground outline-none placeholder:text-[#6b6f76]"
          />
          {hint ? <HintPill>{hint}</HintPill> : null}
        </div>
        <div ref={listRef} role="listbox" className="max-h-[300px] overflow-y-auto p-1">
          {visible.length === 0 ? <div className="px-2.5 py-3 text-[12.5px] text-[#6b6f76]">{emptyText}</div> : null}
          {visible.map((item, index) => {
            const header = item.section && item.section !== lastSection ? item.section : null;
            lastSection = item.section;
            return (
              <div key={item.id}>
                {header ? <div className={cn("px-2.5 pb-1 text-[11.5px] font-medium text-[#6b6f76]", index > 0 ? "mt-1 border-t border-[#2a2b30] pt-2" : "pt-1")}>{header}</div> : null}
                <button
                  type="button"
                  role="option"
                  aria-selected={index === active}
                  data-index={index}
                  onMouseMove={() => setActive(index)}
                  onClick={(event) => {
                    event.stopPropagation();
                    choose(item);
                  }}
                  className={cn("flex h-8 w-full items-center gap-2.5 rounded-[5px] px-2.5 text-left text-[13px] outline-none", index === active ? "bg-white/[0.06] text-foreground" : "text-[#d0d3d8]")}
                >
                  {item.checkbox ? (
                    <span className={cn("flex h-[14px] w-[14px] shrink-0 items-center justify-center rounded-[4px] border", item.checked ? "border-[#5e6ad2] bg-[#5e6ad2] text-white" : "border-white/[0.22]")}>
                      {item.checked ? <Check className="h-2.5 w-2.5" strokeWidth={3.5} /> : null}
                    </span>
                  ) : null}
                  {item.icon ? <span className="flex w-4 shrink-0 items-center justify-center text-[#8a8f98]">{item.icon}</span> : null}
                  <span className="min-w-0 flex-1 truncate">{item.label}</span>
                  {item.meta ? <span className="shrink-0 text-[12px] text-[#6b6f76]">{item.meta}</span> : null}
                  {!item.checkbox && item.checked ? <Check className="h-3.5 w-3.5 shrink-0 text-[#d0d3d8]" /> : null}
                  {item.shortcut ? <span className="w-3 shrink-0 text-right text-[12px] tabular-nums text-[#6b6f76]">{item.shortcut}</span> : null}
                </button>
              </div>
            );
          })}
        </div>
        {footer ? footer({ close: () => setOpen(false), query }) : null}
      </PopoverContent>
    </Popover>
  );
}
