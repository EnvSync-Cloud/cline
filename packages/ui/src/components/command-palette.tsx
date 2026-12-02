"use client";

import { Command } from "cmdk";
import { type ReactNode } from "react";
import { cn } from "../cn";

export type PaletteCommand = {
  id: string;
  label: string;
  group?: string;
  shortcut?: string;
  hint?: string;
  icon?: ReactNode;
  onSelect: () => void;
};

type CommandPaletteProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  commands: PaletteCommand[];
  placeholder?: string;
  onQueryChange?: (query: string) => void;
  shouldFilter?: boolean;
  loading?: boolean;
};

export function CommandPalette({
  open,
  onOpenChange,
  commands,
  placeholder = "Type a command or search…",
  onQueryChange,
  shouldFilter = true,
  loading = false,
}: CommandPaletteProps) {
  const groups = new Map<string, PaletteCommand[]>();
  for (const command of commands) {
    const group = command.group ?? "Commands";
    const list = groups.get(group) ?? [];
    list.push(command);
    groups.set(group, list);
  }

  return (
    <Command.Dialog
      open={open}
      onOpenChange={onOpenChange}
      shouldFilter={shouldFilter}
      label="Command menu"
      className={cn("fixed left-1/2 top-[18%] z-50 w-[min(640px,calc(100vw-2rem))] -translate-x-1/2 overflow-hidden rounded-lg border border-border bg-popover text-popover-foreground shadow-2xl")}
    >
      <Command.Input
        placeholder={placeholder}
        onValueChange={onQueryChange}
        className="w-full border-b border-border bg-transparent px-4 py-3 text-sm outline-none placeholder:text-muted-foreground"
      />
      <Command.List className="max-h-80 overflow-y-auto p-2">
        <Command.Empty className="px-3 py-6 text-center text-sm text-muted-foreground">{loading ? "Searching…" : "No matches."}</Command.Empty>
        {[...groups.entries()].map(([group, items]) => (
          <Command.Group
            key={group}
            heading={group}
            className="overflow-hidden text-foreground [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wide [&_[cmdk-group-heading]]:text-muted-foreground"
          >
            {items.map((item) => (
              <Command.Item
                key={item.id}
                value={`${item.hint ?? ""} ${item.label} ${item.id}`}
                onSelect={() => {
                  item.onSelect();
                  onOpenChange(false);
                }}
                className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm aria-selected:bg-accent aria-selected:text-accent-foreground"
              >
                {item.icon ? <span className="text-muted-foreground">{item.icon}</span> : <span className="w-4" />}
                {item.hint ? <span className="w-16 shrink-0 truncate font-mono text-[11px] text-muted-foreground">{item.hint}</span> : null}
                <span className="min-w-0 flex-1 truncate">{item.label}</span>
                {item.shortcut ? (
                  <kbd className="ml-2 rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">{item.shortcut}</kbd>
                ) : null}
              </Command.Item>
            ))}
          </Command.Group>
        ))}
      </Command.List>
    </Command.Dialog>
  );
}
