"use client";

import type { BoardIssue, CycleItem } from "@cline/db";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, cn, toast } from "@cline/ui";
import { ArrowRight, ChevronDown, MoreHorizontal } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { StatusIcon } from "@/components/issues/status-icon";
import { BurnupChart, ChartLegend, COMPLETED_COLOR, scopeDelta, STARTED_COLOR } from "./cycle-burnup";
import type { CycleVelocity } from "./cycle-data";
import { PersonDot } from "./cycle-ui";
import { cycleTitle, dayNumber, dayOf, pct, shortDay, weekdaysBetween, type CycleStatus, type DayPoint } from "./cycle-utils";

type Tab = "assignees" | "status" | "labels" | "projects";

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
    } else if (tab === "status") {
      const name = issue.workflowStateName ?? issue.state;
      bump(name, name, null, false, issue);
    } else if (tab === "labels") {
      if (issue.labels.length === 0) bump("none", "No label", null, false, issue);
      for (const label of issue.labels) bump(label.id, label.name, label.color, false, issue);
    } else {
      bump(issue.projectId ?? "none", issue.projectName ?? "No project", null, false, issue);
    }
  }
  return [...map.values()].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
}

const MENU = "w-48 border-line-strong bg-surface-overlay text-[13px]";

export function CycleRail({
  cycle,
  issues,
  points,
  today,
  cyclesHref,
  settingsHref,
  velocity,
}: {
  cycle: CycleItem;
  issues: BoardIssue[];
  points: DayPoint[];
  today: string;
  cyclesHref: string;
  settingsHref: string | null;
  velocity?: CycleVelocity | null;
}) {
  const [tab, setTab] = useState<Tab>("assignees");
  const [planningOpen, setPlanningOpen] = useState(true);
  const status = (cycle.status === "active" || cycle.status === "completed" ? cycle.status : "upcoming") as CycleStatus;
  const scope = issues.length;
  const inProgress = issues.filter(isStarted).length;
  const completed = issues.filter(isDone).length;
  const points_ = issues.reduce((sum, issue) => sum + (issue.estimate ?? 0), 0);
  const live = useMemo(() => ({ scope, started: inProgress + completed, completed }), [scope, inProgress, completed]);
  const rows = useMemo(() => breakdown(issues, tab), [issues, tab]);
  const start = dayOf(cycle.startsAt);
  const end = dayOf(cycle.endsAt);
  const completion = pct(completed, scope);

  const delta = status === "upcoming" ? null : scopeDelta(points, scope);
  const capacity = velocity && velocity.sample > 0 && velocity.issuesPerCycle > 0 ? Math.round((scope / velocity.issuesPerCycle) * 100) : null;
  const success = scope > 0 ? Math.round(((completed + inProgress * 0.25) / scope) * 100) : 0;

  let dayLabel = "Weekdays left";
  let dayValue: string = "—";
  if (start && end) {
    if (status === "upcoming") {
      dayLabel = "Starts in";
      dayValue = `${Math.max(0, dayNumber(start) - dayNumber(today))}d`;
    } else if (status === "active") {
      dayValue = String(dayNumber(end) >= dayNumber(today) ? weekdaysBetween(today, end) : 0);
    } else {
      dayLabel = "Duration";
      dayValue = `${Math.max(0, dayNumber(end) - dayNumber(start) + 1)}d`;
    }
  }
  const chip = status === "active" ? "Current" : status === "upcoming" ? "Upcoming" : "Completed";

  return (
    <aside className="flex w-[340px] shrink-0 flex-col overflow-y-auto border-l border-white/[0.06] bg-surface-base">
      <div className="border-b border-white/[0.06] px-5 pb-4 pt-4">
        <div className="flex items-center gap-1.5">
          <span className={cn("inline-flex h-6 items-center rounded-[5px] px-2 text-[12px]", status === "active" ? "bg-white/[0.07] text-foreground" : "bg-white/[0.05] text-muted-foreground")}>{chip}</span>
          {start && end ? (
            <span className="inline-flex h-6 items-center gap-1.5 rounded-[5px] bg-white/[0.05] px-2 text-[12px] tabular-nums text-foreground/90">
              {shortDay(start)}
              <ArrowRight className="h-3 w-3 text-muted-foreground" />
              {shortDay(end)}
            </span>
          ) : (
            <span className="inline-flex h-6 items-center rounded-[5px] bg-white/[0.05] px-2 text-[12px] text-muted-foreground">No dates</span>
          )}
        </div>
        <div className="mt-3 flex items-center gap-2">
          <h2 className="min-w-0 flex-1 truncate text-[16px] font-medium leading-6 text-foreground">{cycleTitle(cycle)}</h2>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" aria-label="Cycle actions" className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-white/[0.06] hover:text-foreground">
                <MoreHorizontal className="h-4 w-4" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className={MENU}>
              <DropdownMenuItem
                onSelect={() => {
                  void navigator.clipboard?.writeText(window.location.href);
                  toast("Link copied");
                }}
              >
                Copy link
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link href={cyclesHref}>All cycles</Link>
              </DropdownMenuItem>
              {settingsHref ? (
                <DropdownMenuItem asChild>
                  <Link href={settingsHref}>Cycle settings</Link>
                </DropdownMenuItem>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <div className="border-b border-white/[0.06] px-5 py-4">
        <button
          type="button"
          onClick={() => setPlanningOpen(!planningOpen)}
          aria-expanded={planningOpen}
          className="flex items-center gap-1.5 text-[13px] text-muted-foreground hover:text-foreground"
        >
          {status === "upcoming" ? "Planning" : status === "active" ? "Progress" : "Summary"}
          <ChevronDown className={cn("h-3 w-3 transition-transform", !planningOpen && "-rotate-90")} />
        </button>
        {planningOpen ? (
          <>
            <ChartLegend className="mt-4" layout="row" scope={scope} started={inProgress + completed} completed={completed} delta={delta} />
            <div className="-mx-1 mt-4">
              {scope > 0 || points.length > 0 ? (
                <BurnupChart points={points} start={cycle.startsAt} end={cycle.endsAt} today={today} status={status} live={live} width={300} height={184} />
              ) : (
                <div className="flex h-[150px] items-center justify-center rounded-md border border-dashed border-white/[0.08] px-6 text-center text-[12px] text-muted-foreground">Add issues to this cycle to see scope and completion over time.</div>
              )}
            </div>
            <div className="mt-2 flex items-center gap-3 text-[11px] text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 border-t border-dashed border-[#7c84f0]" />
                Ideal pace
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-3 rounded-[2px] bg-[repeating-linear-gradient(135deg,rgba(255,255,255,0.14)_0_2px,transparent_2px_4px)]" />
                Weekend
              </span>
            </div>
          </>
        ) : null}
      </div>

      <div className="grid grid-cols-2 gap-px border-b border-white/[0.06] bg-white/[0.06]">
        {(
          [
            ["Completion", `${completion}%`, `${completed} of ${scope} issues`],
            [dayLabel, dayValue, start && end ? `${shortDay(start)} – ${shortDay(end)}` : "No dates"],
            [
              "Velocity",
              velocity && velocity.sample > 0 ? `${velocity.issuesPerCycle}` : "—",
              velocity && velocity.sample > 0 ? `Issues / cycle · last ${velocity.sample}${velocity.pointsPerCycle > 0 ? ` · ${velocity.pointsPerCycle} pts` : ""}` : "No completed cycles yet",
            ],
            status === "completed"
              ? ["Success", `${success}%`, "Completed 100% · started 25%"]
              : ["Capacity", capacity != null ? `${capacity}%` : "—", points_ > 0 ? `${scope} issues · ${points_} pts` : `${scope} issues in scope`],
          ] as const
        ).map(([label, value, hint]) => (
          <div key={label} className="bg-surface-base px-5 py-3">
            <p className="text-[12px] text-muted-foreground">{label}</p>
            <p className="mt-1 text-[15px] font-medium tabular-nums text-foreground">{value}</p>
            <p className="mt-0.5 truncate text-[11px] text-muted-foreground/80">{hint}</p>
          </div>
        ))}
      </div>

      {scope > 0 ? (
        <div className="px-5 py-4">
          <div role="tablist" className="mb-3 inline-flex rounded-md bg-white/[0.05] p-0.5">
            {(
              [
                ["assignees", "Assignees"],
                ["status", "Status"],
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
                  ) : tab === "status" ? (
                    <StatusIcon name={row.name} />
                  ) : (
                    <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: row.color ?? "hsl(var(--ink-faint))" }} />
                  )}
                  <span className="min-w-0 flex-1 truncate text-foreground">{row.name}</span>
                  <span className="flex h-1 w-14 shrink-0 overflow-hidden rounded-full bg-white/[0.08]">
                    <span style={{ width: `${pct(row.done, row.total)}%`, background: COMPLETED_COLOR }} />
                    <span style={{ width: `${pct(row.started, row.total)}%`, background: STARTED_COLOR }} />
                  </span>
                  <span className="w-[76px] text-right text-[12px] tabular-nums text-muted-foreground">
                    {pct(row.done, row.total)}% <span className="text-muted-foreground/70">of {row.total}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </aside>
  );
}
