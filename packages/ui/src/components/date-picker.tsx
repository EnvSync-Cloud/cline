"use client";

import { useMemo, useState } from "react";
import { cn } from "../cn";
import { Button } from "./button";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";

function iso(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function parse(value: string | null): Date | null {
  if (!value) return null;
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match?.[1] || !match[2] || !match[3]) return null;
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

function weekStart(date: Date, firstDay: number): Date {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  start.setDate(start.getDate() - ((start.getDay() - firstDay + 7) % 7));
  return start;
}

function DatePicker({
  value,
  onChange,
  weekStartsOn = 1,
  placeholder = "No date",
}: {
  value: string | null;
  onChange: (value: string | null) => void;
  weekStartsOn?: 0 | 1 | 6;
  placeholder?: string;
}) {
  const selected = parse(value);
  const [cursor, setCursor] = useState(() => selected ?? new Date());
  const [open, setOpen] = useState(false);
  const days = useMemo(() => {
    const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
    const start = weekStart(first, weekStartsOn);
    return Array.from({ length: 42 }, (_, index) => {
      const date = new Date(start);
      date.setDate(start.getDate() + index);
      return date;
    });
  }, [cursor, weekStartsOn]);
  const labels = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
  const ordered = [...labels.slice(weekStartsOn), ...labels.slice(0, weekStartsOn)];
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button type="button" variant="ghost" size="sm" className="h-7 px-2 font-normal">
          {selected ? selected.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : placeholder}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-64 p-2">
        <div className="mb-2 flex items-center justify-between">
          <Button type="button" variant="ghost" size="sm" onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))}>
            ‹
          </Button>
          <span className="text-xs">{cursor.toLocaleDateString(undefined, { month: "long", year: "numeric" })}</span>
          <Button type="button" variant="ghost" size="sm" onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))}>
            ›
          </Button>
        </div>
        <div className="grid grid-cols-7 gap-0.5 text-center text-[10px] text-muted-foreground">
          {ordered.map((label) => (
            <div key={label}>{label}</div>
          ))}
        </div>
        <div className="mt-1 grid grid-cols-7 gap-0.5">
          {days.map((date) => {
            const key = iso(date);
            const inMonth = date.getMonth() === cursor.getMonth();
            const active = value?.slice(0, 10) === key;
            return (
              <button
                key={key}
                type="button"
                className={cn("h-7 rounded text-xs", inMonth ? "text-foreground" : "text-muted-foreground/50", active && "bg-primary text-primary-foreground")}
                onClick={() => {
                  onChange(key);
                  setOpen(false);
                }}
              >
                {date.getDate()}
              </button>
            );
          })}
        </div>
        <Button type="button" variant="ghost" size="sm" className="mt-1 w-full" onClick={() => { onChange(null); setOpen(false); }}>
          Clear
        </Button>
      </PopoverContent>
    </Popover>
  );
}

export { DatePicker };
