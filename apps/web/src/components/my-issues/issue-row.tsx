"use client";

import type { EstimateScale } from "@cline/config/constants";
import { NativeStatusBadge } from "@/components/issues/view-switcher";
import { cn } from "@cline/ui";
import { GitPullRequest } from "lucide-react";
import { useRouter } from "next/navigation";
import type { BulkOp } from "./bulk";
import { SelectBox, shortDate } from "./parts";
import { AssigneePopover, DueDatePopover, EstimatePopover, LabelsPopover, PriorityPopover, ProjectPopover, StatusPopover, SubIssuesPopover } from "./row-popovers";
import type { IssueRow, MyIssuesData } from "./types";

export type RowTreePosition = { depth: 0 | 1; last: boolean };

export function IssueListRow({
  row,
  tree,
  selected,
  anySelected,
  onToggle,
  board,
  me,
  scale,
  onOp,
  statusBadge,
}: {
  row: IssueRow;
  tree: RowTreePosition;
  selected: boolean;
  anySelected: boolean;
  onToggle: (id: string, next: boolean, shift: boolean) => void;
  board: MyIssuesData["board"];
  me: string;
  scale: EstimateScale;
  onOp: (row: IssueRow, op: BulkOp) => void;
  /** Board-native status label shown as a subtle secondary badge in Unified status mode. */
  statusBadge?: string | null;
}) {
  const router = useRouter();
  const finished = row.statusKind === "done" || row.statusKind === "canceled";
  const muted = row.context;
  const apply = (op: BulkOp) => onOp(row, op);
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
        <PriorityPopover row={row} onOp={apply} />
        <span className="w-[54px] shrink-0 whitespace-nowrap font-mono text-[12px] tabular-nums text-muted-foreground">{row.key}</span>
        <StatusPopover row={row} board={board} onOp={apply} />
        <span className="truncate font-medium text-foreground">{row.title}</span>
        {statusBadge ? <NativeStatusBadge label={statusBadge} /> : null}
      </div>

      <div className={cn("flex shrink-0 items-center gap-2", muted && "opacity-60")}>
        {row.childTotal > 0 ? <SubIssuesPopover row={row} /> : null}
        <LabelsPopover row={row} board={board} onOp={apply} />
        {row.pr ? (
          <span className="inline-flex h-5 items-center gap-1 rounded-full border border-white/[0.08] px-2 text-[11.5px] tabular-nums text-muted-foreground">
            <GitPullRequest className="h-3 w-3 text-emerald-400" />#{row.pr}
          </span>
        ) : null}
        <ProjectPopover row={row} board={board} onOp={apply} />
        <DueDatePopover row={row} finished={finished} onOp={apply} />
        <EstimatePopover row={row} scale={scale} onOp={apply} />
        <AssigneePopover row={row} board={board} me={me} onOp={apply} />
        <span className="w-[46px] text-right text-[12px] tabular-nums text-muted-foreground">{shortDate(row.createdAt)}</span>
      </div>
    </div>
  );
}
