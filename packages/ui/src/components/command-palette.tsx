"use client";

import { Command } from "cmdk";
import { cn } from "../cn";

export type PaletteCommand = {
  id: string;
  label: string;
  group?: string;
  shortcut?: string;
  onSelect: () => void;
};

type CommandPaletteProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  commands: PaletteCommand[];
  placeholder?: string;
};

export function CommandPalette({ open, onOpenChange, commands, placeholder = "Type a command or search…" }: CommandPaletteProps) {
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
      label="Command menu"
      className={cn("fixed left-1/2 top-[18%] z-50 w-[min(640px,calc(100vw-2rem))] -translate-x-1/2 overflow-hidden rounded-lg border border-border bg-popover text-popover-foreground shadow-2xl")}
    >
      <Command.Input
        placeholder={placeholder}
        className="w-full border-b border-border bg-transparent px-4 py-3 text-sm outline-none placeholder:text-muted-foreground"
      />
      <Command.List className="max-h-80 overflow-y-auto p-2">
        <Command.Empty className="px-3 py-6 text-center text-sm text-muted-foreground">No matches.</Command.Empty>
        {[...groups.entries()].map(([group, items]) => (
          <Command.Group key={group} heading={group} className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:text-muted-foreground">
            {items.map((item) => (
              <Command.Item
                key={item.id}
                value={`${item.label} ${item.id}`}
                onSelect={() => {
                  item.onSelect();
                  onOpenChange(false);
                }}
                className="flex cursor-pointer items-center justify-between rounded-md px-2 py-2 text-sm aria-selected:bg-accent"
              >
                <span>{item.label}</span>
                {item.shortcut ? <span className="text-xs text-muted-foreground">{item.shortcut}</span> : null}
              </Command.Item>
            ))}
          </Command.Group>
        ))}
      </Command.List>
    </Command.Dialog>
  );
}
