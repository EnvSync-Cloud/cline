"use client";

import { deleteMilestoneAction, saveMilestoneAction } from "@/lib/actions";
import { formatLinearDate } from "@/components/linear/chrome";
import { DiamondGlyph } from "@/components/linear/glyphs";
import type { ProjectMilestone } from "@cline/db";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger, Popover, PopoverContent, PopoverTrigger, cn } from "@cline/ui";
import { CalendarDays, Check, MoreHorizontal, Pencil, Plus, Trash2, X } from "lucide-react";
import { useRef, useState } from "react";
import { useProjectRunner } from "./use-project-runner";

export type MilestoneStats = Record<string, { total: number; done: number }>;

const menuContent = "w-40 rounded-lg border border-line-strong bg-surface-overlay p-1 text-[13px] shadow-xl shadow-black/40";
const menuItem = "h-8 gap-2 rounded-md px-2 text-[13px] focus:bg-white/[0.06] [&_svg]:h-3.5 [&_svg]:w-3.5 [&_svg]:text-muted-foreground";

/** Linear milestones: subtle rows with yellow diamond, inline name, target date popover, progress, `...` menu. */
export function ProjectMilestones({ projectId, milestones, stats }: { projectId: string; milestones: ProjectMilestone[]; stats: MilestoneStats }) {
  const [drafting, setDrafting] = useState(false);
  return (
    <section className="mt-10">
      <h2 className="text-[13px] font-medium text-muted-foreground">Milestones</h2>
      <div className="mt-2 flex flex-col gap-1.5">
        {milestones.map((milestone) => (
          <MilestoneRow key={milestone.id} milestone={milestone} stats={stats[milestone.id]} />
        ))}
        {drafting ? <DraftRow projectId={projectId} onClose={() => setDrafting(false)} /> : null}
      </div>
      {!drafting ? (
        <button type="button" onClick={() => setDrafting(true)} className="mt-1.5 inline-flex h-7 items-center gap-1.5 rounded-md px-1.5 text-[13px] text-muted-foreground transition-colors hover:bg-white/[0.05] hover:text-foreground">
          <Plus className="h-3.5 w-3.5" />
          Milestone
        </button>
      ) : null}
    </section>
  );
}

function ProgressLabel({ stat }: { stat: { total: number; done: number } | undefined }) {
  const total = stat?.total ?? 0;
  const percent = total === 0 ? 0 : Math.round(((stat?.done ?? 0) / total) * 100);
  return (
    <span className="shrink-0 whitespace-nowrap text-[12px] tabular-nums text-muted-foreground">
      {total} {total === 1 ? "issue" : "issues"} · {percent}%
    </span>
  );
}

function DateButton({ value, onChange }: { value: string | null; onChange: (value: string | null) => void }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className={cn("inline-flex h-6 shrink-0 items-center gap-1.5 rounded-md px-1.5 text-[12px] transition-colors hover:bg-white/[0.06]", value ? "text-foreground/90" : "text-muted-foreground")}>
          <CalendarDays className="h-3.5 w-3.5 text-muted-foreground" />
          {value ? formatLinearDate(value) : "Set target date"}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-56 rounded-lg border border-line-strong bg-surface-overlay p-3 text-[13px]">
        <label className="flex items-center justify-between gap-2">
          <span className="text-muted-foreground">Target date</span>
          <input type="date" defaultValue={value ?? ""} onChange={(event) => onChange(event.target.value || null)} className="h-7 rounded-md border border-line-strong bg-transparent px-2 text-[12px] [color-scheme:dark]" />
        </label>
        {value ? (
          <button type="button" onClick={() => onChange(null)} className="mt-2 inline-flex h-7 items-center gap-1.5 rounded-md px-1.5 text-[12px] text-muted-foreground hover:bg-white/[0.06] hover:text-foreground">
            <X className="h-3 w-3" />
            Clear date
          </button>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}

function MilestoneRow({ milestone, stats }: { milestone: ProjectMilestone; stats: { total: number; done: number } | undefined }) {
  const { run } = useProjectRunner();
  const [name, setName] = useState(milestone.name);
  const [description, setDescription] = useState(milestone.description);
  const [expanded, setExpanded] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const cancelled = useRef(false);
  const done = Boolean(milestone.completedAt);

  return (
    <div className="rounded-lg border border-surface-hover bg-surface-raised transition-colors hover:border-line-strong">
      <div className="flex h-10 items-center gap-2 px-3">
        <button
          type="button"
          aria-label={done ? "Reopen milestone" : "Complete milestone"}
          title={done ? "Reopen milestone" : "Complete milestone"}
          onClick={() => void run(() => saveMilestoneAction({ id: milestone.id, name: milestone.name, completed: !done }))}
          className="inline-flex h-5 w-5 shrink-0 items-center justify-center text-[#f2c94c] hover:brightness-125 [&_svg]:h-3.5 [&_svg]:w-3.5"
        >
          <DiamondGlyph filled={done} />
        </button>
        <input
          ref={nameRef}
          value={name}
          aria-label="Milestone name"
          onFocus={() => setExpanded(true)}
          onChange={(event) => setName(event.target.value)}
          onBlur={() => {
            if (cancelled.current) {
              cancelled.current = false;
              setName(milestone.name);
            } else if (!name.trim()) setName(milestone.name);
            else if (name !== milestone.name) void run(() => saveMilestoneAction({ id: milestone.id, name }));
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.currentTarget.blur();
            if (event.key === "Escape") {
              cancelled.current = true;
              event.currentTarget.blur();
            }
          }}
          className={cn("h-7 min-w-0 flex-1 bg-transparent text-[13px] font-medium outline-none", done && "text-muted-foreground")}
        />
        <DateButton value={milestone.targetDate} onChange={(targetDate) => void run(() => saveMilestoneAction({ id: milestone.id, name: milestone.name, targetDate }))} />
        <ProgressLabel stat={stats} />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" aria-label="Milestone actions" className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-white/[0.06] hover:text-foreground">
              <MoreHorizontal className="h-4 w-4" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className={menuContent}>
            <DropdownMenuItem
              className={menuItem}
              onSelect={() => {
                setExpanded(true);
                setTimeout(() => nameRef.current?.focus(), 0);
              }}
            >
              <Pencil />
              Edit
            </DropdownMenuItem>
            <DropdownMenuItem className={menuItem} onSelect={() => void run(() => saveMilestoneAction({ id: milestone.id, name: milestone.name, completed: !done }))}>
              <Check />
              {done ? "Reopen" : "Mark complete"}
            </DropdownMenuItem>
            <DropdownMenuSeparator className="bg-line" />
            <DropdownMenuItem className={cn(menuItem, "text-red-400 focus:text-red-400 [&_svg]:text-red-400")} onSelect={() => void run(() => deleteMilestoneAction(milestone.id))}>
              <Trash2 />
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {expanded || description ? (
        <div className="px-3 pb-2.5 pl-10">
          <textarea
            value={description}
            rows={1}
            placeholder="Add a description..."
            aria-label="Milestone description"
            onFocus={() => setExpanded(true)}
            onChange={(event) => setDescription(event.target.value)}
            onBlur={() => {
              if (description !== milestone.description) void run(() => saveMilestoneAction({ id: milestone.id, name: milestone.name, description }));
              if (!description) setExpanded(false);
            }}
            className="w-full resize-none bg-transparent text-[13px] leading-relaxed text-muted-foreground outline-none [field-sizing:content] placeholder:text-muted-foreground/60"
          />
        </div>
      ) : null}
    </div>
  );
}

function DraftRow({ projectId, onClose }: { projectId: string; onClose: () => void }) {
  const { run } = useProjectRunner();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [date, setDate] = useState<string | null>(null);

  function submit() {
    if (!name.trim()) return onClose();
    void run(async () => {
      await saveMilestoneAction({ projectId, name: name.trim(), description, targetDate: date });
      onClose();
    });
  }

  return (
    <div className="rounded-lg border border-line-strong bg-surface-raised">
      <div className="flex h-10 items-center gap-2 px-3">
        <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center text-[#f2c94c] [&_svg]:h-3.5 [&_svg]:w-3.5">
          <DiamondGlyph />
        </span>
        <input
          autoFocus
          value={name}
          aria-label="Milestone name"
          placeholder="Milestone name"
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") submit();
            if (event.key === "Escape") onClose();
          }}
          className="h-7 min-w-0 flex-1 bg-transparent text-[13px] font-medium outline-none placeholder:text-muted-foreground/60"
        />
        <DateButton value={date} onChange={setDate} />
        <ProgressLabel stat={undefined} />
      </div>
      <div className="px-3 pb-2.5 pl-10">
        <input
          value={description}
          placeholder="Add a description..."
          aria-label="Milestone description"
          onChange={(event) => setDescription(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") submit();
            if (event.key === "Escape") onClose();
          }}
          className="w-full bg-transparent text-[13px] text-muted-foreground outline-none placeholder:text-muted-foreground/60"
        />
        <div className="mt-2 flex items-center gap-2">
          <button type="button" onClick={submit} className="h-6 rounded-md bg-[#5e6ad2] px-2.5 text-[12px] font-medium text-white hover:bg-[#6c78e0]">
            Add milestone
          </button>
          <button type="button" onClick={onClose} className="h-6 rounded-md px-2 text-[12px] text-muted-foreground hover:bg-white/[0.06] hover:text-foreground">
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
