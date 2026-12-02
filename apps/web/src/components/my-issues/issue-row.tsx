"use client";

import { StatusIcon } from "@/components/issues/status-icon";
import { PriorityGlyph, ProjectGlyph } from "@/components/linear/glyphs";
import { cn } from "@cline/ui";
import { CalendarDays, GitPullRequest, Triangle } from "lucide-react";
import { useRouter } from "next/navigation";
import { Avatar, isOverdue, ProgressPie, SelectBox, shortDate } from "./parts";
import type { IssueRow } from "./types";

export type RowTreePosition = { depth: 0 | 1; last: boolean };

export function IssueListRow({
  row,
  tree,
  selected,
  anySelected,
  onToggle,
}: {
  row: IssueRow;
  tree: RowTreePosition;
  selected: boolean;
  anySelected: boolean;
  onToggle: (id: string, next: boolean, shift: boolean) => void;
}) {
  const router = useRouter();
  const finished = row.statusKind === "done" || row.statusKind === "canceled";
  const overdue = isOverdue(row.dueDate, finished);
  const label = row.labels[0];
  const muted = row.context;
  return (
    <div
      role="row"
      data-issue-row={row.id}
      onClick={() => router.push(`/issues/${row.key}`)}
      className={cn(
        "group relative flex h-10 cursor-pointer items-center gap-2 border-b border-white/[0.04] pr-4 text-[13px] transition-colors",
        tree.depth === 1 ? "pl-12" : "pl-4",
        selected ? "bg-[#5e6ad2]/[0.12] hover:bg-[#5e6ad2]/[0.16]" : "hover:bg-white/[0.025]",
      )}
    >
      {tree.depth === 1 ? (
        <>
          <span aria-hidden className="pointer-events-none absolute left-[27px] top-0 h-1/2 w-3 rounded-bl-[6px] border-b border-l border-white/[0.14]" />
          {!tree.last ? <span aria-hidden className="pointer-events-none absolute bottom-0 left-[27px] top-1/2 border-l border-white/[0.14]" /> : null}
        </>
      ) : null}

      <div className={cn("flex min-w-0 flex-1 items-center gap-2.5", muted && "opacity-60")}>
        <span className={cn("flex w-[14px] shrink-0 items-center transition-opacity", selected || anySelected ? "opacity-100" : "opacity-0 group-hover:opacity-100")}>
          {muted ? null : <SelectBox checked={selected} onChange={(next, shift) => onToggle(row.id, next, shift)} />}
        </span>
        <PriorityGlyph priority={row.priority} size={14} />
        <span className="w-[54px] shrink-0 whitespace-nowrap font-mono text-[12px] tabular-nums text-muted-foreground">{row.key}</span>
        <span title={row.statusName} className="flex shrink-0">
          <StatusIcon name={row.statusName} className="h-[14px] w-[14px]" />
        </span>
        <span className="truncate font-medium text-foreground">{row.title}</span>
      </div>

      <div className={cn("flex shrink-0 items-center gap-2", muted && "opacity-60")}>
        {row.childTotal > 0 ? <ProgressPie done={row.childDone} total={row.childTotal} /> : null}
        {label ? (
          <span className="inline-flex h-5 items-center gap-1.5 rounded-full border border-white/[0.08] px-2 text-[11.5px] text-muted-foreground" title={row.labels.map((item) => item.name).join(", ")}>
            <span className="h-2 w-2 rounded-full" style={{ background: label.color }} />
            {label.name}
            {row.labels.length > 1 ? <span className="text-muted-foreground/70">+{row.labels.length - 1}</span> : null}
          </span>
        ) : null}
        {row.pr ? (
          <span className="inline-flex h-5 items-center gap-1 rounded-full border border-white/[0.08] px-2 text-[11.5px] tabular-nums text-muted-foreground">
            <GitPullRequest className="h-3 w-3 text-emerald-400" />#{row.pr}
          </span>
        ) : null}
        {row.project ? (
          <span className="inline-flex h-5 max-w-[140px] items-center gap-1.5 rounded-full border border-white/[0.08] px-2 text-[11.5px] text-muted-foreground">
            <ProjectGlyph icon={row.project.icon} color={row.project.color} size={12} className="text-[11px]" />
            <span className="truncate">{row.project.name}</span>
          </span>
        ) : null}
        {row.dueDate ? (
          <span className={cn("inline-flex h-5 items-center gap-1 rounded-full border px-2 text-[11.5px]", overdue ? "border-red-500/30 text-red-400" : "border-white/[0.08] text-muted-foreground")}>
            <CalendarDays className="h-3 w-3" />
            {shortDate(row.dueDate)}
          </span>
        ) : null}
        {row.estimate != null ? (
          <span className="inline-flex h-5 items-center gap-1 rounded-full border border-white/[0.08] px-2 text-[11.5px] tabular-nums text-muted-foreground">
            <Triangle className="h-2.5 w-2.5" />
            {row.estimate}
          </span>
        ) : null}
        {row.assignee ? <Avatar name={row.assignee.name} size={18} /> : <span className="inline-block h-[18px] w-[18px] rounded-full border border-dashed border-white/[0.18]" aria-label="Unassigned" />}
        <span className="w-[46px] text-right text-[12px] tabular-nums text-muted-foreground">{shortDate(row.createdAt)}</span>
      </div>
    </div>
  );
}
