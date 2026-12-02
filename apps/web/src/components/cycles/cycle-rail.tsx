"use client";

import type { BoardIssue, CycleItem } from "@cline/db";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, cn, toast } from "@cline/ui";
import { ChevronDown, Clock, MoreHorizontal, Triangle } from "lucide-react";
import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import { BurnupChart, COMPLETED_COLOR, SCOPE_COLOR, STARTED_COLOR } from "./cycle-burnup";
import { CycleIcon, PersonDot, ProgressRing } from "./cycle-ui";
import { cycleTitle, dayNumber, dayOf, pct, shortDay, statusLabel, type CycleStatus, type DayPoint } from "./cycle-utils";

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

const MENU = "w-48 border-[#2a2b31] bg-[#1c1d20] text-[13px]";

function Metric({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0 flex-1">
      <p className="mb-1.5 truncate text-[11px] text-muted-foreground">{label}</p>
      <div className="flex h-5 items-center gap-1.5 text-[13px] tabular-nums text-foreground">{children}</div>
    </div>
  );
}

export function CycleRail({
  cycle,
  issues,
  points,
  today,
  cyclesHref,
  settingsHref,
}: {
  cycle: CycleItem;
  issues: BoardIssue[];
  points: DayPoint[];
  today: string;
  cyclesHref: string;
  settingsHref: string | null;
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

  let dayLabel = "Days";
  let dayValue: string = "—";
  if (start && end) {
    if (status === "upcoming") {
      dayLabel = "Days to start";
      dayValue = String(Math.max(0, dayNumber(start) - dayNumber(today)));
    } else if (status === "active") {
      dayLabel = "Days left";
      dayValue = String(Math.max(0, dayNumber(end) - dayNumber(today) + 1));
    } else {
      dayLabel = "Duration";
      dayValue = `${Math.max(0, dayNumber(end) - dayNumber(start) + 1)}d`;
    }
  }

  return (
    <aside className="my-2 mr-2 flex max-h-[calc(100%-1rem)] w-[310px] shrink-0 flex-col self-start overflow-y-auto rounded-xl border border-[#23242a] bg-[#141518] p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[12px] text-muted-foreground">{statusLabel(status)}</span>
        {start && end ? (
          <span className="inline-flex h-5 items-center rounded-full bg-[#1f2025] px-2 text-[11px] tabular-nums text-muted-foreground">
            {shortDay(start)} → {shortDay(end)}
          </span>
        ) : (
          <span className="inline-flex h-5 items-center rounded-full bg-[#1f2025] px-2 text-[11px] text-muted-foreground">No dates</span>
        )}
      </div>

      <div className="mt-3 flex items-center gap-2">
        {status === "active" ? <ProgressRing value={completion} size={16} /> : <CycleIcon className="h-4 w-4 text-foreground/80" />}
        <h2 className="min-w-0 flex-1 truncate text-[14px] font-semibold leading-5 text-foreground">{cycleTitle(cycle)}</h2>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" aria-label="Cycle actions" className="inline-flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground hover:bg-white/[0.06] hover:text-foreground">
              <MoreHorizontal className="h-3.5 w-3.5" />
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

      <div className="mt-4 border-t border-[#23242a] pt-3">
        <button
          type="button"
          onClick={() => setPlanningOpen(!planningOpen)}
          aria-expanded={planningOpen}
          className="flex items-center gap-1 text-[12px] font-medium text-muted-foreground hover:text-foreground"
        >
          {status === "upcoming" ? "Planning" : status === "active" ? "Progress" : "Summary"}
          <ChevronDown className={cn("h-3 w-3 transition-transform", !planningOpen && "-rotate-90")} />
        </button>
        {planningOpen ? (
          <div className="mt-3 flex gap-3">
            <Metric label="Capacity">
              <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: COMPLETED_COLOR }} />
              <span title="Share of scope completed">{completion}%</span>
            </Metric>
            <Metric label={dayLabel}>
              <Clock className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              {dayValue}
            </Metric>
            <Metric label="Scope">
              <span className="h-2 w-2 shrink-0 rounded-[2px]" style={{ background: SCOPE_COLOR }} />
              {scope}
              {points_ > 0 ? (
                <span className="inline-flex items-center gap-0.5 text-muted-foreground" title="Estimate points">
                  <Triangle className="h-2.5 w-2.5" />
                  {points_}
                </span>
              ) : null}
            </Metric>
          </div>
        ) : null}
      </div>

      {scope > 0 ? (
        <>
          <ul className="mt-4 flex flex-col border-t border-[#23242a] pt-3">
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

          <div className="-mx-1 mt-3">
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

          <div className="mt-4 border-t border-[#23242a] pt-3">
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
        </>
      ) : null}
    </aside>
  );
}
