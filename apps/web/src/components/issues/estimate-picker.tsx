"use client";

import { ESTIMATE_CHOICES, estimateLabel, type EstimateScale } from "@cline/config/constants";
import { Button, Popover, PopoverContent, PopoverTrigger } from "@cline/ui";
import { Triangle } from "lucide-react";
import { useState } from "react";

export function EstimatePicker({ scale, value, onChange }: { scale: EstimateScale; value: number | null; onChange: (value: number | null) => void }) {
  const [open, setOpen] = useState(false);
  const [custom, setCustom] = useState(value?.toString() ?? "");
  const choices = ESTIMATE_CHOICES[scale];
  if (scale === "none") return <span className="text-[13px] text-muted-foreground">Estimates off for this team</span>;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button type="button" variant="ghost" size="sm" title="Estimate" className="h-7 w-full justify-start gap-2 px-1.5 text-[13px] font-normal hover:bg-white/[0.04]">
          <Triangle className="h-3.5 w-3.5 text-muted-foreground" />
          <span className={value == null ? "text-muted-foreground" : ""}>{value == null ? "Estimate" : estimateLabel(scale, value)}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-44 p-1">
        <button type="button" className="block w-full rounded px-2 py-1.5 text-left text-xs hover:bg-accent" onClick={() => { onChange(null); setOpen(false); }}>
          No estimate
        </button>
        {choices.map((choice) => (
          <button key={choice.value} type="button" className="block w-full rounded px-2 py-1.5 text-left text-xs hover:bg-accent" onClick={() => { onChange(choice.value); setOpen(false); }}>
            {choice.label}
          </button>
        ))}
        {scale === "points" ? (
          <form
            className="flex gap-1 p-1"
            onSubmit={(event) => {
              event.preventDefault();
              const next = custom.trim() === "" ? null : Number(custom);
              if (next != null && !Number.isFinite(next)) return;
              onChange(next);
              setOpen(false);
            }}
          >
            <input value={custom} onChange={(event) => setCustom(event.target.value)} inputMode="decimal" placeholder="Points" className="h-7 w-full rounded border border-border bg-card px-2 text-xs" />
          </form>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
