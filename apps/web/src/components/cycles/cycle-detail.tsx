"use client";

import { StatusIcon, statusKind } from "@/components/issues/status-icon";
import { createIssueAction, setIssueCycleAction } from "@/lib/actions";
import { displayIssueKey } from "@cline/config/constants";
import type { BoardIssue, CycleItem } from "@cline/db";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  PriorityIcon,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  cn,
  toast,
} from "@cline/ui";
import { Check, ChevronRight, ChevronsUpDown, ListFilter, MoreHorizontal, PanelRight, Plus, SlidersHorizontal, Star } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { CycleRail } from "./cycle-rail";
import { CycleIcon, PersonDot, TeamSquare } from "./cycle-ui";
import { cycleTitle, dayOf, shortDay, type DayPoint } from "./cycle-utils";

type GroupBy = "status" | "assignee" | "priority";
type Group = { key: string; name: string; icon: ReactNode; issues: BoardIssue[]; order: number };

const KIND_ORDER = { progress: 0, todo: 1, backlog: 2, done: 3, canceled: 4 } as const;
const PRIORITY_ORDER = ["urgent", "high", "medium", "low", "none"];
const PRIORITY_NAME: Record<string, string> = { urgent: "Urgent", high: "High", medium: "Medium", low: "Low", none: "No priority" };
const STAR_KEY = "cline:starred-cycles";

function HeaderButton({ label, onClick, active, children }: { label: string; onClick?: () => void; active?: boolean; children: ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={label}
          onClick={onClick}
          className={cn("relative inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-white/[0.06] hover:text-foreground", active && "bg-white/[0.06] text-foreground")}
        >
          {children}
        </button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

function groupIssues(issues: BoardIssue[], by: GroupBy): Group[] {
  const map = new Map<string, Group>();
  for (const issue of issues) {
    let key: string;
    let name: string;
    let icon: ReactNode;
    let order: number;
    if (by === "status") {
      name = issue.workflowStateName ?? issue.state;
      key = name;
      icon = <StatusIcon name={name} />;
      order = KIND_ORDER[statusKind(name)];
    } else if (by === "assignee") {
      name = issue.assigneeName || issue.assigneeEmail || "No assignee";
      key = issue.assigneeId ?? "none";
      icon = issue.assigneeId ? <PersonDot name={name} size={16} /> : <span className="h-4 w-4 rounded-full border border-dashed border-white/25" />;
      order = issue.assigneeId ? 0 : 1;
    } else {
      key = issue.priority || "none";
      name = PRIORITY_NAME[key] ?? key;
      icon = <PriorityIcon priority={key} />;
      order = PRIORITY_ORDER.indexOf(key);
    }
    const group = map.get(key) ?? { key, name, icon, issues: [], order };
    group.issues.push(issue);
    map.set(key, group);
  }
  return [...map.values()].sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
}

function LabelPill({ name, color }: { name: string; color: string }) {
  return (
    <span className="inline-flex h-5 shrink-0 items-center gap-1.5 rounded-full border border-white/[0.09] px-2 text-[11px] leading-none text-muted-foreground">
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: color }} />
      {name}
    </span>
  );
}

function IssueRow({ issue }: { issue: BoardIssue }) {
  const key = displayIssueKey(issue);
  const visible = issue.labels.slice(0, 2);
  const extra = issue.labels.length - visible.length;
  const person = issue.assigneeName || issue.assigneeEmail;
  return (
    <Link
      href={`/issues/${key}`}
      className="group/row flex h-9 items-center gap-2.5 border-b border-white/[0.04] px-6 text-[13px] transition-colors hover:bg-white/[0.03]"
    >
      <PriorityIcon priority={issue.priority || "none"} className="shrink-0 opacity-80" />
      <span className="w-[58px] shrink-0 truncate text-[12px] tabular-nums text-muted-foreground">{key}</span>
      <StatusIcon name={issue.workflowStateName ?? issue.state} />
      <span className="min-w-0 flex-1 truncate text-[13px] font-normal text-foreground">{issue.title}</span>
      <span className="flex shrink-0 items-center gap-1.5">
        {visible.map((label) => (
          <LabelPill key={label.id} name={label.name} color={label.color} />
        ))}
        {extra > 0 ? <span className="inline-flex h-5 items-center rounded-full border border-white/[0.09] px-1.5 text-[11px] text-muted-foreground">+{extra}</span> : null}
        {issue.projectName ? (
          <span className="inline-flex h-5 max-w-[140px] items-center gap-1.5 truncate rounded-md border border-white/[0.09] px-1.5 text-[11px] text-muted-foreground">
            <span className="h-2.5 w-2.5 shrink-0 rounded-[3px] bg-white/25" />
            <span className="truncate">{issue.projectName}</span>
          </span>
        ) : null}
        {issue.estimate != null ? <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-md border border-white/[0.09] px-1.5 text-[11px] tabular-nums text-muted-foreground">{issue.estimate}</span> : null}
        {person ? <PersonDot name={person} size={18} /> : <span className="h-[18px] w-[18px] rounded-full border border-dashed border-white/20" />}
        <span className="w-12 text-right text-[12px] tabular-nums text-muted-foreground">{shortDay(dayOf(issue.createdAt))}</span>
      </span>
    </Link>
  );
}

function QuickAdd({ cycle, group, by, onDone }: { cycle: CycleItem; group: Group; by: GroupBy; onDone: () => void }) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit() {
    if (!title.trim() || busy) return;
    setBusy(true);
    try {
      const state = by === "status" && (["Backlog", "Todo", "In Progress", "Done"] as const).find((name) => name === group.name);
      const created = await createIssueAction({ title, teamId: cycle.teamId, state: state || undefined, priority: by === "priority" ? group.key : undefined, assigneeId: by === "assignee" && group.key !== "none" ? group.key : undefined });
      await setIssueCycleAction(created.id, cycle.id);
      setTitle("");
      onDone();
      router.refresh();
    } catch (error) {
      toast("Could not create issue", error instanceof Error ? error.message : "Try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="flex h-9 items-center gap-2.5 border-b border-white/[0.04] px-6">
      <input
        autoFocus
        value={title}
        disabled={busy}
        placeholder="Issue title — press Enter to add"
        onChange={(event) => setTitle(event.target.value)}
        onBlur={() => !title && onDone()}
        onKeyDown={(event) => {
          if (event.key === "Enter") void submit();
          if (event.key === "Escape") onDone();
        }}
        className="h-7 min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-muted-foreground/70"
      />
    </div>
  );
}

export function CycleDetail({
  cycle,
  team,
  issues,
  points,
  today,
}: {
  cycle: CycleItem;
  team: { name: string; key: string; color: string } | null;
  issues: BoardIssue[];
  points: DayPoint[];
  today: string;
}) {
  const [railOpen, setRailOpen] = useState(true);
  const [groupBy, setGroupBy] = useState<GroupBy>("status");
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [adding, setAdding] = useState<string | null>(null);
  const [hideDone, setHideDone] = useState(false);
  const [assigneeFilter, setAssigneeFilter] = useState<string[]>([]);
  const [labelFilter, setLabelFilter] = useState<string[]>([]);
  const [starred, setStarred] = useState(false);
  useEffect(() => {
    try {
      setStarred((JSON.parse(window.localStorage.getItem(STAR_KEY) ?? "[]") as string[]).includes(cycle.id));
    } catch {
      setStarred(false);
    }
  }, [cycle.id]);

  const assignees = useMemo(() => {
    const map = new Map<string, string>();
    for (const issue of issues) if (issue.assigneeId) map.set(issue.assigneeId, issue.assigneeName || issue.assigneeEmail || "Unknown");
    return [...map.entries()];
  }, [issues]);
  const labels = useMemo(() => {
    const map = new Map<string, { name: string; color: string }>();
    for (const issue of issues) for (const label of issue.labels) map.set(label.id, { name: label.name, color: label.color });
    return [...map.entries()];
  }, [issues]);

  const filtered = useMemo(
    () =>
      issues.filter(
        (issue) =>
          (!hideDone || issue.state !== "Done") &&
          (assigneeFilter.length === 0 || (issue.assigneeId != null && assigneeFilter.includes(issue.assigneeId))) &&
          (labelFilter.length === 0 || issue.labels.some((label) => labelFilter.includes(label.id))),
      ),
    [issues, hideDone, assigneeFilter, labelFilter],
  );
  const groups = useMemo(() => groupIssues(filtered, groupBy), [filtered, groupBy]);
  const filterCount = (hideDone ? 1 : 0) + assigneeFilter.length + labelFilter.length;
  const teamHref = team ? `/teams/${team.key}` : "/";
  const cyclesHref = team ? `/teams/${team.key}/cycles` : "/cycles";

  function toggleStar() {
    const next = !starred;
    setStarred(next);
    try {
      const saved = new Set(JSON.parse(window.localStorage.getItem(STAR_KEY) ?? "[]") as string[]);
      if (next) saved.add(cycle.id);
      else saved.delete(cycle.id);
      window.localStorage.setItem(STAR_KEY, JSON.stringify([...saved]));
    } catch {
      /* storage unavailable */
    }
  }

  function toggle(list: string[], value: string, set: (next: string[]) => void) {
    set(list.includes(value) ? list.filter((item) => item !== value) : [...list, value]);
  }

  const keep = (event: Event) => event.preventDefault();

  return (
    <section className="flex h-screen min-w-0 flex-1 flex-col">
      <header className="flex h-11 shrink-0 items-center gap-1 border-b border-white/[0.06] px-4">
        <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-[13px]">
          <Link href={teamHref} className="flex items-center gap-1.5 rounded-md px-1.5 py-1 text-muted-foreground hover:bg-white/[0.05] hover:text-foreground">
            {team ? <TeamSquare name={team.name} color={team.color} /> : null}
            <span className="truncate">{team?.name ?? "Workspace"}</span>
          </Link>
          <ChevronRight className="h-3 w-3 shrink-0 text-muted-foreground/60" />
          <Link href={cyclesHref} className="rounded-md px-1.5 py-1 text-muted-foreground hover:bg-white/[0.05] hover:text-foreground">
            Cycles
          </Link>
          <ChevronRight className="h-3 w-3 shrink-0 text-muted-foreground/60" />
          <span className="flex items-center gap-1.5 px-1.5 py-1 font-medium text-foreground">
            <CycleIcon className="text-foreground/80" />
            {cycleTitle(cycle)}
          </span>
        </nav>
        <HeaderButton label={starred ? "Unfavorite" : "Favorite"} onClick={toggleStar}>
          <Star className={cn("h-3.5 w-3.5", starred && "fill-amber-300 text-amber-300")} />
        </HeaderButton>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" aria-label="More" className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-white/[0.06] hover:text-foreground">
              <MoreHorizontal className="h-3.5 w-3.5" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-48 text-[13px]">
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
            {team ? (
              <DropdownMenuItem asChild>
                <Link href={`/teams/${team.key}/cycles`}>Cycle settings</Link>
              </DropdownMenuItem>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>

        <div className="ml-auto flex items-center gap-0.5">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label="Filter"
                className={cn("relative inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-[12px] text-muted-foreground hover:bg-white/[0.06] hover:text-foreground", filterCount > 0 && "text-foreground")}
              >
                <ListFilter className="h-3.5 w-3.5" />
                {filterCount > 0 ? <span className="tabular-nums">{filterCount}</span> : null}
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56 text-[13px]">
              <DropdownMenuItem onSelect={(event) => (keep(event), setHideDone(!hideDone))}>
                <span className="flex-1">Hide completed</span>
                {hideDone ? <Check className="h-3.5 w-3.5" /> : null}
              </DropdownMenuItem>
              {assignees.length > 0 ? (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuLabel>Assignee</DropdownMenuLabel>
                  {assignees.map(([id, name]) => (
                    <DropdownMenuItem key={id} onSelect={(event) => (keep(event), toggle(assigneeFilter, id, setAssigneeFilter))}>
                      <PersonDot name={name} size={16} />
                      <span className="flex-1 truncate">{name}</span>
                      {assigneeFilter.includes(id) ? <Check className="h-3.5 w-3.5" /> : null}
                    </DropdownMenuItem>
                  ))}
                </>
              ) : null}
              {labels.length > 0 ? (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuLabel>Label</DropdownMenuLabel>
                  {labels.map(([id, label]) => (
                    <DropdownMenuItem key={id} onSelect={(event) => (keep(event), toggle(labelFilter, id, setLabelFilter))}>
                      <span className="h-2 w-2 rounded-full" style={{ background: label.color }} />
                      <span className="flex-1 truncate">{label.name}</span>
                      {labelFilter.includes(id) ? <Check className="h-3.5 w-3.5" /> : null}
                    </DropdownMenuItem>
                  ))}
                </>
              ) : null}
              {filterCount > 0 ? (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onSelect={() => {
                      setHideDone(false);
                      setAssigneeFilter([]);
                      setLabelFilter([]);
                    }}
                  >
                    Clear filters
                  </DropdownMenuItem>
                </>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" aria-label="Display" className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-white/[0.06] hover:text-foreground">
                <SlidersHorizontal className="h-3.5 w-3.5" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48 text-[13px]">
              <DropdownMenuLabel>Grouping</DropdownMenuLabel>
              {(
                [
                  ["status", "Status"],
                  ["assignee", "Assignee"],
                  ["priority", "Priority"],
                ] as const
              ).map(([value, label]) => (
                <DropdownMenuItem key={value} onSelect={() => setGroupBy(value)}>
                  <span className="flex-1">{label}</span>
                  {groupBy === value ? <Check className="h-3.5 w-3.5" /> : null}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <HeaderButton label={railOpen ? "Close sidebar" : "Open sidebar"} onClick={() => setRailOpen(!railOpen)} active={railOpen}>
            <PanelRight className="h-3.5 w-3.5" />
          </HeaderButton>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <div className="min-w-0 flex-1 overflow-y-auto">
          {groups.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-1 text-center">
              <ChevronsUpDown className="mb-2 h-5 w-5 text-muted-foreground/50" />
              <p className="text-[13px] text-foreground">{issues.length === 0 ? "No issues in this cycle" : "No issues match these filters"}</p>
              <p className="text-[12px] text-muted-foreground">{issues.length === 0 ? "Add issues to this cycle from any issue's Cycle property." : "Clear the filters to see everything."}</p>
            </div>
          ) : (
            groups.map((group) => {
              const isCollapsed = collapsed[group.key] === true;
              return (
                <div key={group.key}>
                  <div className="group/head flex h-9 items-center gap-2 border-b border-white/[0.04] bg-white/[0.025] pl-4 pr-6">
                    <button
                      type="button"
                      onClick={() => setCollapsed({ ...collapsed, [group.key]: !isCollapsed })}
                      aria-expanded={!isCollapsed}
                      className="flex min-w-0 flex-1 items-center gap-2 text-left"
                    >
                      <ChevronRight className={cn("h-3 w-3 shrink-0 text-muted-foreground/70 transition-transform", !isCollapsed && "rotate-90")} />
                      {group.icon}
                      <span className="text-[13px] font-medium text-foreground">{group.name}</span>
                      <span className="text-[13px] tabular-nums text-muted-foreground">{group.issues.length}</span>
                    </button>
                    <button
                      type="button"
                      aria-label={`Add issue to ${group.name}`}
                      onClick={() => {
                        setCollapsed({ ...collapsed, [group.key]: false });
                        setAdding(group.key);
                      }}
                      className="inline-flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-white/[0.08] hover:text-foreground"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  {isCollapsed ? null : (
                    <>
                      {adding === group.key ? <QuickAdd cycle={cycle} group={group} by={groupBy} onDone={() => setAdding(null)} /> : null}
                      {group.issues.map((issue) => (
                        <IssueRow key={issue.id} issue={issue} />
                      ))}
                    </>
                  )}
                </div>
              );
            })
          )}
        </div>
        {railOpen ? <CycleRail cycle={cycle} issues={issues} points={points} today={today} /> : null}
      </div>
    </section>
  );
}
