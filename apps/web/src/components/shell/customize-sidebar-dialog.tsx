"use client";

import { cn, Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@cline/ui";
import { Check, ChevronDown, X } from "lucide-react";
import { useState } from "react";
import {
  SIDEBAR_ITEM_BY_ID,
  useSidebarPrefs,
  type SidebarBadgeStyle,
  type SidebarSectionId,
  type SidebarVisibility,
} from "./sidebar-prefs";

const VISIBILITY_LABEL: Record<SidebarVisibility, string> = {
  always: "Always show",
  badged: "Show when badged",
  hidden: "Don't show",
};

const BADGE_LABEL: Record<SidebarBadgeStyle, string> = { count: "Count", dot: "Dot", none: "None" };

const MENU = "z-[60] min-w-[148px] rounded-lg border border-[#2a2b30] bg-[#1d1e22] p-1 text-[#d7d8db] shadow-[0_10px_30px_rgba(0,0,0,0.5)]";
const MENU_ITEM = "flex h-7 cursor-pointer items-center gap-2 rounded-md px-2 py-0 text-[13px] text-[#d7d8db] focus:bg-[#2a2b30] focus:text-[#f0f0f2]";

function Picker<T extends string>({
  value,
  options,
  onChange,
  label,
  prefix,
  ariaLabel,
}: {
  value: T;
  options: Record<T, string>;
  onChange: (value: T) => void;
  label?: string;
  prefix?: React.ReactNode;
  ariaLabel: string;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={ariaLabel}
        className="flex h-7 items-center gap-1.5 rounded-md border border-[#2a2b30] bg-[#18191d] px-2 text-[13px] text-[#d7d8db] outline-none hover:bg-[#222328] focus-visible:ring-1 focus-visible:ring-[#5e6ad2] data-[state=open]:bg-[#222328]"
      >
        {prefix}
        {label ?? options[value]}
        <ChevronDown className="h-3 w-3 text-[#8a8b90]" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={4} className={MENU}>
        {(Object.keys(options) as T[]).map((key) => (
          <DropdownMenuItem key={key} onSelect={() => onChange(key)} className={MENU_ITEM}>
            <span className="flex-1">{options[key]}</span>
            {key === value ? <Check className="h-3.5 w-3.5 text-[#8a8b90]" /> : null}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function DragHandle() {
  return (
    <svg width="8" height="14" viewBox="0 0 8 14" fill="currentColor" aria-hidden className="shrink-0 text-[#63646a]">
      {[2, 7, 12].flatMap((y) => [1.5, 6.5].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1" />))}
    </svg>
  );
}

function SectionCard({ section, title }: { section: SidebarSectionId; title: string }) {
  const { prefs, setVisibility, reorder } = useSidebarPrefs();
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const ids = prefs.order[section];

  function drop(beforeId: string | null) {
    if (dragId && dragId !== beforeId) reorder(section, dragId, beforeId);
    setDragId(null);
    setOverId(null);
  }

  return (
    <section aria-label={title}>
      <h3 className="mb-1.5 text-[12px] font-medium text-[#8a8b90]">{title}</h3>
      <ul
        className="overflow-hidden rounded-lg border border-[#26272c] bg-[#1d1e22]"
        onDragOver={(event) => {
          if (dragId) event.preventDefault();
        }}
        onDrop={(event) => {
          event.preventDefault();
          if (overId === "__end") drop(null);
        }}
      >
        {ids.map((id) => {
          const item = SIDEBAR_ITEM_BY_ID[id];
          if (!item) return null;
          const Icon = item.icon;
          const visibility = prefs.visibility[id] ?? "always";
          const dimmed = visibility === "hidden";
          return (
            <li
              key={id}
              draggable
              onDragStart={(event) => {
                event.dataTransfer.effectAllowed = "move";
                event.dataTransfer.setData("text/plain", id);
                setDragId(id);
              }}
              onDragEnd={() => {
                setDragId(null);
                setOverId(null);
              }}
              onDragOver={(event) => {
                if (!dragId) return;
                event.preventDefault();
                event.stopPropagation();
                const rect = event.currentTarget.getBoundingClientRect();
                const after = event.clientY > rect.top + rect.height / 2;
                const index = ids.indexOf(id);
                setOverId(after ? (ids[index + 1] ?? "__end") : id);
              }}
              onDrop={(event) => {
                event.preventDefault();
                event.stopPropagation();
                drop(overId === "__end" ? null : overId);
              }}
              className={cn(
                "relative flex h-10 items-center gap-2.5 border-b border-[#26272c] px-3 last:border-b-0",
                dragId === id && "opacity-40",
                overId === id && dragId !== id && "shadow-[inset_0_2px_0_0_#5e6ad2]",
                overId === "__end" && ids[ids.length - 1] === id && dragId !== id && "shadow-[inset_0_-2px_0_0_#5e6ad2]",
              )}
            >
              <span className="cursor-grab active:cursor-grabbing" aria-hidden title="Drag to reorder">
                <DragHandle />
              </span>
              <Icon className={cn("h-3.5 w-3.5 shrink-0", dimmed ? "text-[#63646a]" : "text-[#8a8b90]")} strokeWidth={1.75} />
              <span className={cn("min-w-0 flex-1 truncate text-[13px]", dimmed ? "text-[#63646a]" : "text-[#e4e5e7]")}>{item.label}</span>
              <Picker
                ariaLabel={`${item.label} visibility`}
                value={visibility}
                options={VISIBILITY_LABEL}
                onChange={(next) => setVisibility(id, next)}
              />
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function CustomizeSidebarDialog() {
  const { customizeOpen, setCustomizeOpen, prefs, setBadgeStyle, reset } = useSidebarPrefs();
  return (
    <Dialog open={customizeOpen} onOpenChange={setCustomizeOpen}>
      <DialogContent
        data-customize-sidebar
        className="top-[8%] flex max-h-[84vh] w-full max-w-[440px] flex-col gap-0 rounded-xl border border-[#2a2b30] bg-[#18191d] p-5 text-[#e4e5e7] shadow-[0_20px_50px_rgba(0,0,0,0.6)]"
      >
        <div className="mb-4 flex items-center justify-between">
          <DialogTitle className="text-[15px] font-medium text-[#f0f0f2]">Customize sidebar</DialogTitle>
          <DialogClose aria-label="Close" className="-mr-1.5 rounded-md p-1 text-[#8a8b90] outline-none hover:bg-[#26272c] hover:text-[#f0f0f2] focus-visible:ring-1 focus-visible:ring-[#5e6ad2]">
            <X className="h-4 w-4" />
          </DialogClose>
        </div>
        <DialogDescription className="sr-only">Choose which items appear in the sidebar, their order and how badges look.</DialogDescription>
        <div className="-mr-2 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto pr-2">
          <div className="flex items-center justify-between rounded-lg border border-[#26272c] bg-[#141518] px-3.5 py-2.5">
            <span className="text-[13px] text-[#e4e5e7]">Default badge style</span>
            <Picker
              ariaLabel="Default badge style"
              value={prefs.badgeStyle}
              options={BADGE_LABEL}
              onChange={setBadgeStyle}
              prefix={
                prefs.badgeStyle === "count" ? (
                  <span className="rounded-full bg-[#5e6ad2] px-1.5 text-[10px] font-medium leading-4 text-white">1</span>
                ) : prefs.badgeStyle === "dot" ? (
                  <span className="h-1.5 w-1.5 rounded-full bg-[#5e6ad2]" />
                ) : null
              }
            />
          </div>
          <SectionCard section="personal" title="Personal" />
          <SectionCard section="workspace" title="Workspace" />
        </div>
        <div className="mt-4 flex justify-end">
          <button type="button" onClick={reset} className="rounded-md px-2 py-1 text-[12px] text-[#8a8b90] hover:bg-[#26272c] hover:text-[#f0f0f2]">
            Reset to default
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
