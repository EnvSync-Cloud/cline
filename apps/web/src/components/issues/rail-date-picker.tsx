"use client";

import { Popover, PopoverContent, PopoverTrigger, cn } from "@cline/ui";
import { Calendar, ChevronLeft, ChevronRight } from "lucide-react";
import { useMemo, useState } from "react";
import { useShortcutAction } from "@/lib/shortcuts/events";
import { RAIL_POPOVER, RAIL_ROW } from "./rail-picker";

function iso(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function parse(value: string | null): Date | null {
  const match = value?.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : null;
}

/** Due-date picker with the same right-aligned Linear popover chrome as the other rail pickers. */
export function RailDatePicker({ value, onChange, weekStartsOn = 1 }: { value: string | null; onChange: (value: string | null) => void; weekStartsOn?: 0 | 1 | 6 }) {
  const selected = parse(value);
  const [open, setOpen] = useState(false);
  useShortcutAction("due-date", () => setOpen(true));
  const [cursor, setCursor] = useState(() => selected ?? new Date());
  const today = iso(new Date());
  const days = useMemo(() => {
    const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
    const start = new Date(first);
    start.setDate(first.getDate() - ((first.getDay() - weekStartsOn + 7) % 7));
    return Array.from({ length: 42 }, (_, index) => {
      const date = new Date(start);
      date.setDate(start.getDate() + index);
      return date;
    });
  }, [cursor, weekStartsOn]);
  const names = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
  const ordered = [...names.slice(weekStartsOn), ...names.slice(0, weekStartsOn)];

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" title="Due date" className={cn(RAIL_ROW, !selected && "text-muted-foreground")}>
          <Calendar className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          <span className="truncate">{selected ? selected.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "Due date"}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" side="bottom" sideOffset={4} collisionPadding={12} className={cn(RAIL_POPOVER, "p-2")}>
        <div className="mb-1 flex items-center justify-between px-1">
          <span className="text-[13px] font-medium">{cursor.toLocaleDateString(undefined, { month: "long", year: "numeric" })}</span>
          <span className="flex items-center">
            <button type="button" aria-label="Previous month" className="rounded p-1 text-muted-foreground hover:bg-white/[0.06] hover:text-foreground" onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))}>
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <button type="button" aria-label="Next month" className="rounded p-1 text-muted-foreground hover:bg-white/[0.06] hover:text-foreground" onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))}>
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </span>
        </div>
        <div className="grid grid-cols-7 text-center text-[11px] text-muted-foreground">
          {ordered.map((name) => (
            <span key={name} className="py-1">
              {name}
            </span>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {days.map((date) => {
            const key = iso(date);
            const isSelected = selected ? key === iso(selected) : false;
            return (
              <button
                key={key}
                type="button"
                onClick={() => {
                  onChange(key);
                  setOpen(false);
                }}
                className={cn(
                  "mx-auto flex h-7 w-7 items-center justify-center rounded-md text-[12px] hover:bg-white/[0.08]",
                  date.getMonth() !== cursor.getMonth() && "text-muted-foreground/50",
                  key === today && !isSelected && "text-indigo-300",
                  isSelected && "bg-indigo-500 text-white hover:bg-indigo-500",
                )}
              >
                {date.getDate()}
              </button>
            );
          })}
        </div>
        {selected ? (
          <button
            type="button"
            className="mt-1 h-7 w-full rounded-md text-[12px] text-muted-foreground hover:bg-white/[0.06] hover:text-foreground"
            onClick={() => {
              onChange(null);
              setOpen(false);
            }}
          >
            Clear due date
          </button>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
