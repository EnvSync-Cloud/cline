"use client";

import { ESTIMATE_CHOICES, estimateLabel, type EstimateScale } from "@cline/config/constants";
import { cn } from "@cline/ui";
import { Triangle } from "lucide-react";
import { useState } from "react";
import { RAIL_ROW, RailPicker } from "./rail-picker";

export function EstimatePicker({ scale, value, onChange }: { scale: EstimateScale; value: number | null; onChange: (value: number | null) => void }) {
  const [custom, setCustom] = useState(value?.toString() ?? "");
  if (scale === "none") return <span className="px-1.5 text-[13px] text-muted-foreground">Estimates off for this team</span>;
  const choices = ESTIMATE_CHOICES[scale];
  const options = [
    { id: "none", label: "No estimate", icon: <Triangle className="h-3.5 w-3.5" /> },
    ...choices.map((choice) => ({ id: String(choice.value), label: choice.label, icon: <Triangle className="h-3.5 w-3.5" />, keywords: [String(choice.value)] })),
  ];
  return (
    <RailPicker
      trigger={
        <button type="button" title="Estimate" className={cn(RAIL_ROW, value == null && "text-muted-foreground")}>
          <Triangle className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          <span className="truncate">{value == null ? "Estimate" : estimateLabel(scale, value)}</span>
        </button>
      }
      placeholder="Set estimate..."
      shortcut="⇧E"
      action="estimate"
      options={options}
      selected={[value == null ? "none" : String(value)]}
      onSelect={(id) => onChange(id === "none" ? null : Number(id))}
      footer={
        scale === "points"
          ? (close) => (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  const next = custom.trim() === "" ? null : Number(custom);
                  if (next != null && !Number.isFinite(next)) return;
                  onChange(next);
                  close();
                }}
              >
                <input value={custom} onChange={(event) => setCustom(event.target.value)} inputMode="decimal" placeholder="Custom points" className="h-7 w-full rounded-md bg-white/[0.05] px-2 text-[13px] outline-none placeholder:text-muted-foreground/60" />
              </form>
            )
          : undefined
      }
    />
  );
}
