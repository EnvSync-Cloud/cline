"use client";

import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, Popover, PopoverContent, PopoverTrigger, cn } from "@cline/ui";
import { useShortcutAction } from "@/lib/shortcuts/events";
import type { PickerTarget } from "@/lib/shortcuts/definitions";
import { Check } from "lucide-react";
import { useState, type ReactNode } from "react";

/** Shared Linear dark popover chrome for every dropdown in the issue right rail. */
export const RAIL_POPOVER = "z-50 w-[236px] overflow-hidden rounded-lg border border-white/[0.1] bg-surface-overlay p-0 text-popover-foreground shadow-2xl";

export type RailOption = {
  id: string;
  label: string;
  icon?: ReactNode;
  /** Extra search terms. */
  keywords?: string[];
  /** Rendered right-aligned, before the selected check. */
  trailing?: ReactNode;
};

/**
 * Searchable single/multi picker used by every right-rail property.
 * Opens right-aligned under its trigger and keeps 12px from the viewport edge.
 */
export function RailPicker({
  trigger,
  placeholder,
  shortcut,
  action,
  options,
  selected,
  multi,
  onSelect,
  footer,
  empty = "No results",
}: {
  trigger: ReactNode;
  placeholder: string;
  shortcut?: string;
  /** Keyboard shortcut target: the picker opens when the shortcut manager dispatches this action. */
  action?: PickerTarget;
  options: RailOption[];
  selected: string[];
  multi?: boolean;
  onSelect: (id: string) => void;
  footer?: (close: () => void) => ReactNode;
  empty?: string;
}) {
  const [open, setOpen] = useState(false);
  useShortcutAction(action, () => setOpen(true));
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent align="end" side="bottom" sideOffset={4} collisionPadding={12} className={RAIL_POPOVER}>
        <Command className="rounded-none bg-transparent" loop>
          <div className="relative [&>div]:border-white/[0.08] [&>div]:px-3">
            <CommandInput placeholder={placeholder} className="h-9 pr-8 text-[13px]" />
            {shortcut ? <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 rounded bg-white/[0.06] px-1.5 text-[10px] leading-4 text-muted-foreground">{shortcut}</span> : null}
          </div>
          <CommandList className="max-h-[260px] p-1">
            <CommandEmpty className="py-4 text-[13px]">{empty}</CommandEmpty>
            <CommandGroup className="p-0">
              {options.map((option) => {
                const isSelected = selected.includes(option.id);
                return (
                  <CommandItem
                    key={option.id}
                    value={`${option.label} ${option.id} ${(option.keywords ?? []).join(" ")}`}
                    onSelect={() => {
                      onSelect(option.id);
                      if (!multi) setOpen(false);
                    }}
                    className="group h-7 gap-2 rounded-md px-2 py-0 text-[13px] aria-selected:bg-white/[0.06]"
                  >
                    {option.icon ? <span className="flex w-4 shrink-0 items-center justify-center text-muted-foreground">{option.icon}</span> : null}
                    <span className="min-w-0 flex-1 truncate">{option.label}</span>
                    {option.trailing}
                    <span className="flex w-3.5 shrink-0 justify-end">{isSelected ? <Check className="h-3.5 w-3.5 text-muted-foreground" /> : null}</span>
                  </CommandItem>
                );
              })}
            </CommandGroup>
          </CommandList>
        </Command>
        {footer ? <div className="border-t border-white/[0.08] p-1.5">{footer(() => setOpen(false))}</div> : null}
      </PopoverContent>
    </Popover>
  );
}

export const RAIL_ROW = "flex h-7 w-full items-center gap-2 rounded-md px-1.5 text-left text-[13px] font-normal transition-colors hover:bg-white/[0.04] data-[state=open]:bg-white/[0.06]";

