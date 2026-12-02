"use client";

import type { BoardIssue, CycleItem } from "@cline/db";
import { cn } from "@cline/ui";
import { useMemo, useState } from "react";
import { BurnupChart, COMPLETED_COLOR, SCOPE_COLOR, STARTED_COLOR } from "./cycle-burnup";
import { CycleStatusPill } from "./cycle-ui";
import { PersonDot } from "./cycle-ui";
import { cycleTitle, dateRange, pct, type CycleStatus, type DayPoint } from "./cycle-utils";

type Tab = "assignees" | "labels" | "projects";

type Row = { id: string; name: string; color: string | null; person: boolean; total: number; done: number; started: number };

function isDone(issue: BoardIssue) {
  return issue.state === "Done";
}

function isStarted(issue: BoardIssue) {
  return issue.state === "In Progress";
}

function breakdown(issues: BoardIssue[], tab: Tab): Row[] {
  const map = new Map<string, Row>();
  const bump = (id: string, name: string, color: string | null, person: boolean, issue: BoardIssue) => {
    const row = map.get(id) ?? { id, name, color, person, total: 0, done: 0, started: 0 };
    row.total += 1;
    if (isDone(issue)) row.done += 1;
    else if (isStarted(issue)) row.started += 1;
    map.set(id, row);
  };
  for (const issue of issues) {
    if (tab === "assignees") {
      const name = issue.assigneeName || issue.assigneeEmail || "No assignee";
      bump(issue.assigneeId ?? "none", name, null, Boolean(issue.assigneeId), issue);
    } else if (tab === "labels") {
      if (issue.labels.length === 0) bump("none", "No label", null, false, issue);
      for (const label of issue.labels) bump(label.id, label.name, label.color, false, issue);
    } else {
      bump(issue.projectId ?? "none", issue.projectName ?? "No project", null, false, issue);
    }
  }
  return [...map.values()].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
}

export function CycleRail({
  cycle,
  issues,
  points,
  today,
}: {
  cycle: CycleItem;
  issues: BoardIssue[];
  points: DayPoint[];
  today: string;
}) {
  const [tab, setTab] = useState<Tab>("assignees");
  const status = (cycle.status === "active" || cycle.status === "completed" ? cycle.status : "upcoming") as CycleStatus;
  const scope = issues.length;
  const inProgress = issues.filter(isStarted).length;
  const completed = issues.filter(isDone).length;
  const live = useMemo(() => ({ scope, started: inProgress + completed, completed }), [scope, inProgress, completed]);
  const rows = useMemo(() => breakdown(issues, tab), [issues, tab]);

  return (
    <aside className="flex h-full w-[320px] shrink-0 flex-col overflow-y-auto border-l border-white/[0.06] bg-background">
      <div className="px-5 pb-4 pt-5">
        <div className="flex items-center gap-2">
          <h2 className="min-w-0 truncate text-[15px] font-medium leading-5 text-foreground">{cycleTitle(cycle)}</h2>
          <CycleStatusPill status={status} />
        </div>
        <p className="mt-1 text-[12px] text-muted-foreground">{dateRange(cycle.startsAt, cycle.endsAt)}</p>
      </div>

      <div className="px-5 pb-4">
        <h3 className="mb-2 text-[12px] font-medium text-muted-foreground">Progress</h3>
        <ul className="flex flex-col">
          {(
            [
              ["Scope", scope, null, SCOPE_COLOR],
              ["Started", inProgress, pct(inProgress, scope), STARTED_COLOR],
              ["Completed", completed, pct(completed, scope), COMPLETED_COLOR],
            ] as const
          ).map(([label, value, percent, color]) => (
            <li key={label} className="flex h-7 items-center gap-2 text-[13px]">
              <span className="h-2 w-2 rounded-full" style={{ background: color }} />
              <span className="text-foreground">{label}</span>
              <span className="flex-1" />
              <span className="tabular-nums text-foreground">{value}</span>
              {percent != null ? <span className="w-9 text-right tabular-nums text-muted-foreground">({percent}%)</span> : <span className="w-9" />}
            </li>
          ))}
        </ul>
      </div>

      <div className="px-3 pb-4">
        <BurnupChart points={points} start={cycle.startsAt} end={cycle.endsAt} today={today} status={status} live={live} />
        <div className="mt-1 flex items-center justify-center gap-3 text-[11px] text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-px w-3 border-t border-dashed border-[#8a8f98]" />
            Target
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full" style={{ background: SCOPE_COLOR }} />
            Scope
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full" style={{ background: STARTED_COLOR }} />
            Started
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full" style={{ background: COMPLETED_COLOR }} />
            Completed
          </span>
        </div>
      </div>

      <div className="border-t border-white/[0.06] px-5 pb-6 pt-4">
        <div role="tablist" className="mb-3 inline-flex rounded-md bg-white/[0.05] p-0.5">
          {(
            [
              ["assignees", "Assignees"],
              ["labels", "Labels"],
              ["projects", "Projects"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={tab === value}
              onClick={() => setTab(value)}
              className={cn("h-6 rounded-[5px] px-2.5 text-[12px] transition-colors", tab === value ? "bg-white/[0.1] text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
            >
              {label}
            </button>
          ))}
        </div>
        {rows.length === 0 ? (
          <p className="text-[12px] text-muted-foreground">Nothing to break down yet.</p>
        ) : (
          <ul className="flex flex-col">
            {rows.slice(0, 10).map((row) => (
              <li key={row.id} className="flex h-8 items-center gap-2 text-[13px]">
                {tab === "assignees" ? (
                  row.person ? (
                    <PersonDot name={row.name} size={16} />
                  ) : (
                    <span className="h-4 w-4 shrink-0 rounded-full border border-dashed border-white/25" />
                  )
                ) : (
                  <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: row.color ?? "#6b6f76" }} />
                )}
                <span className="min-w-0 flex-1 truncate text-foreground">{row.name}</span>
                <span className="flex h-1 w-14 shrink-0 overflow-hidden rounded-full bg-white/[0.08]">
                  <span style={{ width: `${pct(row.done, row.total)}%`, background: COMPLETED_COLOR }} />
                  <span style={{ width: `${pct(row.started, row.total)}%`, background: STARTED_COLOR }} />
                </span>
                <span className="w-10 text-right text-[12px] tabular-nums text-muted-foreground">
                  {row.done}/{row.total}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </aside>
  );
}
