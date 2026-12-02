"use client";

import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator, Popover, PopoverContent, PopoverTrigger, cn } from "@cline/ui";
import { Check } from "lucide-react";
import { useState, type ReactNode } from "react";

export type PickerOption = { id: string; label: string; icon?: ReactNode; hint?: ReactNode; keywords?: string[] };
export type PickerGroup = { heading?: string; options: PickerOption[] };

/**
 * Linear command popover: search input with a shortcut hint at the right, grouped
 * options with icons, a check (single) or checkbox (multi) for selection.
 */
export function Picker({
  trigger,
  placeholder,
  shortcut,
  groups,
  selected,
  multi,
  onSelect,
  footer,
  align = "start",
  width = 260,
}: {
  trigger: ReactNode;
  placeholder: string;
  shortcut?: string;
  groups: PickerGroup[];
  selected: string[];
  multi?: boolean;
  onSelect: (id: string) => void;
  footer?: ReactNode;
  align?: "start" | "center" | "end";
  width?: number;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent align={align} className="overflow-hidden p-0" style={{ width }}>
        <Command className="bg-popover" loop>
          <div className="relative">
            <CommandInput placeholder={placeholder} className="h-9 pr-20 text-[13px]" />
            {shortcut ? <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-muted-foreground">{shortcut}</span> : null}
          </div>
          <CommandList className="max-h-80 p-1">
            <CommandEmpty className="py-4 text-[13px]">No results</CommandEmpty>
            {groups.map((group, index) => (
              <div key={group.heading ?? index}>
                {index > 0 ? <CommandSeparator className="my-1 h-px bg-border" /> : null}
                <CommandGroup heading={group.heading}>
                  {group.options.map((option) => {
                    const isSelected = selected.includes(option.id);
                    return (
                      <CommandItem
                        key={option.id}
                        value={`${option.label} ${option.id} ${(option.keywords ?? []).join(" ")}`}
                        onSelect={() => {
                          onSelect(option.id);
                          if (!multi) setOpen(false);
                        }}
                        className="h-8 gap-2 py-0 text-[13px]"
                      >
                        {multi ? (
                          <span className={cn("flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-[3px] border", isSelected ? "border-primary bg-primary text-white" : "border-muted-foreground/50")}>
                            {isSelected ? <Check className="h-2.5 w-2.5" strokeWidth={3} /> : null}
                          </span>
                        ) : null}
                        {option.icon ? <span className="flex w-4 shrink-0 justify-center text-muted-foreground">{option.icon}</span> : null}
                        <span className="min-w-0 flex-1 truncate">{option.label}</span>
                        {option.hint ? <span className="text-[12px] text-muted-foreground">{option.hint}</span> : null}
                        {!multi && isSelected ? <Check className="h-3.5 w-3.5 text-foreground" /> : null}
                      </CommandItem>
                    );
                  })}
                </CommandGroup>
              </div>
            ))}
            {footer}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

export const propertyPillClass =
  "inline-flex h-7 items-center gap-1.5 rounded-full border border-border/80 px-2.5 text-[12px] text-foreground/90 transition-colors hover:bg-accent data-[state=open]:bg-accent [&_svg]:shrink-0";
