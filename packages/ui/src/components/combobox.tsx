"use client";

import { useMemo, useState } from "react";
import { cn } from "../cn";
import { Input } from "./input";

function Combobox({
  options,
  value,
  placeholder = "Search",
  empty = "Nothing matches",
  onSelect,
}: {
  options: { value: string; label: string; hint?: string }[];
  value?: string | null;
  placeholder?: string;
  empty?: string;
  onSelect: (value: string) => void;
}) {
  const [query, setQuery] = useState("");
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return options.slice(0, 30);
    return options.filter((option) => option.label.toLowerCase().includes(needle) || option.hint?.toLowerCase().includes(needle)).slice(0, 30);
  }, [options, query]);
  return (
    <div>
      <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={placeholder} className="h-8" autoFocus />
      <div className="mt-1 max-h-52 overflow-auto">
        {filtered.length === 0 ? <p className="px-2 py-3 text-xs text-muted-foreground">{empty}</p> : null}
        {filtered.map((option) => (
          <button
            key={option.value}
            type="button"
            className={cn("flex w-full items-center justify-between gap-2 rounded px-2 py-1.5 text-left text-xs hover:bg-accent", option.value === value && "bg-accent")}
            onClick={() => onSelect(option.value)}
          >
            <span className="truncate">{option.label}</span>
            {option.hint ? <span className="shrink-0 font-mono text-[10px] text-muted-foreground">{option.hint}</span> : null}
          </button>
        ))}
      </div>
    </div>
  );
}

export { Combobox };
