"use client";

import { NewIssueDialog } from "@/components/issues/new-issue-dialog";
import { StatusIcon } from "@/components/issues/status-icon";
import { IssueGanttView, type GanttGroupBy } from "@/components/issues/issue-gantt-view";
import { StatusModeToggle, ViewModeSwitcher } from "@/components/issues/view-switcher";
import { CANONICAL_ICON_NAME, CANONICAL_LABEL, CANONICAL_ORDER, normalizeIssueStatus } from "@/lib/canonical-status";
import { useViewPreference } from "@/lib/use-view-preference";
import { useWorkflowMap } from "@/lib/use-workflow-map";
import { Crumb, GhostButton, IconButton, PillTab, SubHeader, TopBar } from "@/components/linear/chrome";
import { PRIORITY_LABEL, PriorityGlyph } from "@/components/linear/glyphs";
import { cn, Popover, PopoverContent, PopoverTrigger, Switch, toast } from "@cline/ui";
import { ChevronDown, ListFilter, PanelRight, Plus, SlidersHorizontal, Triangle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BulkBar } from "./bulk-bar";
import { patchRow, runBulk, type BulkOp } from "./bulk";
import { BulkCommandModal, type BulkStep } from "./command-modal";
import { IssueListRow, type RowTreePosition } from "./issue-row";
import { MY_ISSUES_TABS, type IssueRow, type MyIssuesData } from "./types";

type Display = { backlog: boolean; completed: boolean; canceled: boolean; grouping: "priority" | "status" };
const DEFAULT_DISPLAY: Display = { backlog: false, completed: false, canceled: false, grouping: "priority" };
const STORAGE_KEY = "cline.my-issues.display";

type Group = { id: string; title: string; rows: IssueRow[]; flat: { row: IssueRow; tree: RowTreePosition }[] };

function isHiddenByDisplay(row: IssueRow, display: Display) {
  if (row.statusKind === "done") return !display.completed;
  if (row.statusKind === "canceled") return !display.canceled;
  if (row.statusKind === "backlog") return !display.backlog;
  return false;
}

function buildFlat(rows: IssueRow[], lookup: Map<string, IssueRow>): Group["flat"] {
  const inGroup = new Set(rows.map((row) => row.id));
  const childrenOf = new Map<string, IssueRow[]>();
  const top: IssueRow[] = [];
  for (const row of rows) {
    if (row.parentId && lookup.has(row.parentId)) {
      const list = childrenOf.get(row.parentId) ?? [];
      list.push(row);
      childrenOf.set(row.parentId, list);
      if (!inGroup.has(row.parentId) && !top.some((item) => item.id === row.parentId)) top.push({ ...(lookup.get(row.parentId) as IssueRow), context: true });
    } else {
      top.push(row);
    }
  }
  const flat: Group["flat"] = [];
  const seen = new Set<string>();
  for (const parent of top) {
    if (seen.has(parent.id)) continue;
    seen.add(parent.id);
    flat.push({ row: parent, tree: { depth: 0, last: true } });
    const kids = childrenOf.get(parent.id) ?? [];
    kids.forEach((kid, index) => {
      seen.add(kid.id);
      flat.push({ row: kid, tree: { depth: 1, last: index === kids.length - 1 } });
    });
  }
  return flat;
}

export function MyIssues({ data }: { data: MyIssuesData }) {
  const router = useRouter();
  const [rows, setRows] = useState<IssueRow[]>(data.rows);
  const [display, setDisplay] = useState<Display>(DEFAULT_DISPLAY);
  const [displayOpen, setDisplayOpen] = useState(false);
  const [priorityFilter, setPriorityFilter] = useState<string[]>([]);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [step, setStep] = useState<BulkStep | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [sidePanel, setSidePanel] = useState(false);
  const lastToggled = useRef<string | null>(null);
  const viewPref = useViewPreference("my-issues", { viewMode: "list", statusMode: "unified", groupBy: "status" }, ["list", "gantt"]);
  const unified = viewPref.statusMode === "unified";
  const workflowSeed = useMemo(() => [data.board.workflow], [data.board.workflow]);
  const workflowMap = useWorkflowMap(workflowSeed);
  const statusOf = useCallback((row: IssueRow) => normalizeIssueStatus({ workflowStateId: row.workflowStateId, statusName: row.statusName }, workflowMap), [workflowMap]);

  useEffect(() => setRows(data.rows), [data.rows]);
  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(STORAGE_KEY);
      if (stored) setDisplay({ ...DEFAULT_DISPLAY, ...(JSON.parse(stored) as Partial<Display>) });
    } catch {
      // Ignore malformed stored display options.
    }
  }, []);
  const updateDisplay = (patch: Partial<Display>) =>
    setDisplay((current) => {
      const next = { ...current, ...patch };
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Storage can be unavailable in private mode.
      }
      return next;
    });

  const lookup = useMemo(() => {
    const map = new Map<string, IssueRow>();
    for (const row of data.contextRows) map.set(row.id, row);
    for (const row of rows) map.set(row.id, row);
    return map;
  }, [rows, data.contextRows]);

  const filtered = useMemo(() => rows.filter((row) => priorityFilter.length === 0 || priorityFilter.includes(row.priority)), [rows, priorityFilter]);
  const hidden = useMemo(() => filtered.filter((row) => isHiddenByDisplay(row, display)), [filtered, display]);
  const visible = useMemo(() => filtered.filter((row) => !isHiddenByDisplay(row, display)), [filtered, display]);

  const groups = useMemo<Group[]>(() => {
    const defs: { id: string; title: string; rows: IssueRow[] }[] = [];
    if (data.tab === "activity") {
      defs.push({ id: "recent", title: "Recent activity", rows: visible });
    } else if (display.grouping === "status" && unified) {
      for (const key of CANONICAL_ORDER) defs.push({ id: `c:${key}`, title: CANONICAL_LABEL[key], rows: visible.filter((row) => statusOf(row).canonicalKey === key) });
    } else if (display.grouping === "status") {
      const order: string[] = [];
      const byName = new Map<string, IssueRow[]>();
      for (const row of visible) {
        if (!byName.has(row.statusName)) {
          byName.set(row.statusName, []);
          order.push(row.statusName);
        }
        byName.get(row.statusName)?.push(row);
      }
      for (const name of order) defs.push({ id: `s:${name}`, title: name, rows: byName.get(name) ?? [] });
    } else {
      const active = (row: IssueRow) => row.statusKind === "todo" || row.statusKind === "progress";
      defs.push({ id: "urgent", title: "Urgent issues", rows: visible.filter((row) => active(row) && row.priority === "urgent") });
      defs.push({ id: "active", title: "Other active", rows: visible.filter((row) => active(row) && row.priority !== "urgent") });
      defs.push({ id: "backlog", title: "Backlog", rows: visible.filter((row) => row.statusKind === "backlog") });
      defs.push({ id: "done", title: "Completed", rows: visible.filter((row) => row.statusKind === "done") });
      defs.push({ id: "canceled", title: "Canceled", rows: visible.filter((row) => row.statusKind === "canceled") });
    }
    return defs.filter((group) => group.rows.length > 0).map((group) => ({ ...group, flat: buildFlat(group.rows, lookup) }));
  }, [visible, display.grouping, data.tab, lookup, unified, statusOf]);

  const order = useMemo(() => groups.flatMap((group) => (collapsed.has(group.id) ? [] : group.flat.filter((item) => !item.row.context).map((item) => item.row.id))), [groups, collapsed]);
  const selectedRows = useMemo(() => rows.filter((row) => selected.has(row.id)), [rows, selected]);
  const selectedEstimate = selectedRows.reduce((sum, row) => sum + (row.estimate ?? 0), 0);

  const toggle = useCallback(
    (id: string, next: boolean, shift: boolean) => {
      setSelected((current) => {
        const result = new Set(current);
        const anchor = lastToggled.current;
        if (shift && anchor && anchor !== id) {
          const from = order.indexOf(anchor);
          const to = order.indexOf(id);
          if (from >= 0 && to >= 0) {
            for (const rowId of order.slice(Math.min(from, to), Math.max(from, to) + 1)) {
              if (next) result.add(rowId);
              else result.delete(rowId);
            }
            return result;
          }
        }
        if (next) result.add(id);
        else result.delete(id);
        return result;
      });
      lastToggled.current = id;
    },
    [order],
  );

  const run = useCallback(
    async (op: BulkOp, close = true) => {
      const targets = selectedRows;
      if (targets.length === 0) return;
      const ids = new Set(targets.map((row) => row.id));
      setRows((current) => current.map((row) => (ids.has(row.id) ? patchRow(row, op, data.board, data.userId) : row)));
      if (close) {
        setStep(null);
        setSelected(new Set());
      }
      const result = await runBulk(targets, op, data.userId);
      if (result.failed > 0) toast(`${result.failed} of ${targets.length} issues could not be updated`, result.message ?? undefined);
      else if (close) toast(targets.length === 1 ? "Issue updated" : `${targets.length} issues updated`);
      router.refresh();
    },
    [selectedRows, data.board, data.userId, router],
  );

  /** Inline row popovers: optimistic local patch, then the server action, then refresh. */
  const runInline = useCallback(
    async (target: IssueRow, op: BulkOp) => {
      setRows((current) => current.map((row) => (row.id === target.id ? patchRow(row, op, data.board, data.userId) : row)));
      const result = await runBulk([target], op, data.userId);
      if (result.failed > 0) {
        toast("Issue could not be updated", result.message ?? undefined);
        setRows((current) => current.map((row) => (row.id === target.id ? target : row)));
      }
      router.refresh();
    },
    [data.board, data.userId, router],
  );

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      const typing = target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);
      if (event.key === "Escape" && selected.size > 0 && step === null && !typing) {
        setSelected(new Set());
        return;
      }
      if (selected.size === 0 || typing || step !== null) return;
      const key = event.key.toLowerCase();
      if ((event.metaKey || event.ctrlKey) && key === "k") {
        event.preventDefault();
        setStep("root");
        return;
      }
      if ((event.metaKey || event.ctrlKey) && event.shiftKey && key === "m") {
        event.preventDefault();
        setStep("team");
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const map: Record<string, BulkStep | "unassign" | undefined> = event.shiftKey
        ? { p: "project", e: "estimate" }
        : { a: "assign", i: "unassign", s: "status", p: "priority", l: "labels" };
      const action = map[key];
      if (!action) return;
      event.preventDefault();
      if (action === "unassign") void run({ type: "unassign-me" });
      else setStep(action);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected.size, step, run]);

  // Global ⌘K only opens our palette when there is a selection; otherwise we leave it to the app.
  const anySelected = selected.size > 0;
  const single = selectedRows.length === 1 ? selectedRows[0] : null;

  return (
    <section className="flex min-h-full flex-col">
      <TopBar
        actions={
          <GhostButton onClick={() => setNewOpen(true)}>
            <Plus />
            New issue
          </GhostButton>
        }
      >
        <Crumb current>My issues</Crumb>
      </TopBar>
      <SubHeader
        actions={
          <>
            <StatusModeToggle value={viewPref.statusMode} onChange={viewPref.setStatusMode} className="mr-1.5" />
            <ViewModeSwitcher value={viewPref.viewMode} onChange={viewPref.setViewMode} modes={["list", "gantt"]} showLabels className="mr-1.5" />
            <Popover>
              <PopoverTrigger asChild>
                <IconButton label="Filter" className={cn("rounded-full", priorityFilter.length > 0 && "bg-white/[0.08] text-foreground")}>
                  <ListFilter />
                </IconButton>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-52 rounded-lg border-white/[0.1] bg-surface-hover p-1.5">
                <div className="px-2 py-1 text-[11px] text-muted-foreground">Priority</div>
                {(["urgent", "high", "medium", "low", "none"] as const).map((priority) => {
                  const on = priorityFilter.includes(priority);
                  return (
                    <button
                      key={priority}
                      type="button"
                      onClick={() => setPriorityFilter((current) => (on ? current.filter((item) => item !== priority) : [...current, priority]))}
                      className="flex h-8 w-full items-center gap-2 rounded-md px-2 text-[13px] hover:bg-white/[0.06]"
                    >
                      <PriorityGlyph priority={priority} size={14} />
                      <span className="flex-1 text-left">{PRIORITY_LABEL[priority]}</span>
                      <span className={cn("h-3.5 w-3.5 rounded-[4px] border", on ? "border-[#5e6ad2] bg-[#5e6ad2]" : "border-white/[0.22]")} />
                    </button>
                  );
                })}
                {priorityFilter.length > 0 ? (
                  <button type="button" onClick={() => setPriorityFilter([])} className="mt-1 h-7 w-full rounded-md text-[12px] text-muted-foreground hover:bg-white/[0.06]">
                    Clear filter
                  </button>
                ) : null}
              </PopoverContent>
            </Popover>
            <Popover open={displayOpen} onOpenChange={setDisplayOpen}>
              <PopoverTrigger asChild>
                <IconButton label="Display options" className="rounded-full">
                  <SlidersHorizontal />
                </IconButton>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-64 rounded-lg border-white/[0.1] bg-surface-hover p-2">
                <div className="px-1 pb-1 text-[11px] text-muted-foreground">Grouping</div>
                <div className="mb-2 grid grid-cols-2 gap-1 rounded-md bg-white/[0.04] p-0.5">
                  {(["priority", "status"] as const).map((mode) => (
                    <button key={mode} type="button" onClick={() => updateDisplay({ grouping: mode })} className={cn("h-6 rounded text-[12px] capitalize", display.grouping === mode ? "bg-white/[0.1] text-foreground" : "text-muted-foreground hover:text-foreground")}>
                      {mode === "priority" ? "Urgent first" : "Status"}
                    </button>
                  ))}
                </div>
                <div className="px-1 pb-1 text-[11px] text-muted-foreground">Show</div>
                {(
                  [
                    ["backlog", "Backlog issues"],
                    ["completed", "Completed issues"],
                    ["canceled", "Canceled issues"],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} className="flex h-8 cursor-pointer items-center justify-between rounded-md px-1 text-[13px] hover:bg-white/[0.04]">
                    {label}
                    <Switch checked={display[key]} onCheckedChange={(next) => updateDisplay({ [key]: next })} label={label} />
                  </label>
                ))}
              </PopoverContent>
            </Popover>
            <IconButton label="Toggle side panel" className={cn("rounded-full", sidePanel && "bg-white/[0.08] text-foreground")} onClick={() => setSidePanel((value) => !value)}>
              <PanelRight />
            </IconButton>
          </>
        }
      >
        {MY_ISSUES_TABS.map((tab) => (
          <PillTab key={tab.id} href={tab.id === "assigned" ? "/my-issues" : `/my-issues?tab=${tab.id}`} active={data.tab === tab.id}>
            {tab.label}
          </PillTab>
        ))}
      </SubHeader>

      {viewPref.viewMode === "gantt" ? (
        <div className="flex h-[calc(100vh-5.25rem)] min-h-[24rem] flex-col">
          <IssueGanttView
            issues={visible.map((row) => ({ id: row.id, key: row.key, title: row.title, statusName: row.statusName, workflowStateId: row.workflowStateId, assigneeId: row.assignee?.id ?? null, assigneeName: row.assignee?.name ?? null, dueDate: row.dueDate, createdAt: row.createdAt }))}
            workflowMap={workflowMap}
            statusMode={viewPref.statusMode}
            nativeOrder={data.board.workflow?.states.map((state) => state.name)}
            groupBy={(viewPref.groupBy as GanttGroupBy | null) ?? "status"}
            onGroupByChange={viewPref.setGroupBy}
            onDueDateChange={(id, dueDate) => setRows((current) => current.map((row) => (row.id === id ? { ...row, dueDate } : row)))}
          />
        </div>
      ) : (
      <div className="flex min-h-0 flex-1">
        <div className="min-w-0 flex-1 pb-24">
          {groups.map((group) => {
            const open = !collapsed.has(group.id);
            const count = group.rows.length;
            const estimate = group.rows.reduce((sum, row) => sum + (row.estimate ?? 0), 0);
            return (
              <div key={group.id}>
                <div className="group/header flex items-center gap-2 border-y border-white/[0.05] bg-white/[0.025] px-4 py-1.5 text-[13px]">
                  <button
                    type="button"
                    onClick={() => setCollapsed((current) => { const next = new Set(current); if (next.has(group.id)) next.delete(group.id); else next.add(group.id); return next; })}
                    className="flex items-center gap-2"
                    aria-expanded={open}
                  >
                    <ChevronDown className={cn("h-3.5 w-3.5 text-muted-foreground transition-transform", !open && "-rotate-90")} />
                    {group.flat[0]?.row.statusKind && group.id.startsWith("s:") ? <StatusIcon name={group.title} /> : null}
                    {group.id.startsWith("c:") ? <StatusIcon name={CANONICAL_ICON_NAME[group.id.slice(2) as keyof typeof CANONICAL_ICON_NAME]} /> : null}
                    <span className="font-medium text-foreground">{group.title}</span>
                  </button>
                  <span className="inline-flex items-center gap-1 text-[12px] tabular-nums text-muted-foreground">
                    {estimate > 0 ? <Triangle className="h-2.5 w-2.5" /> : null}
                    {estimate > 0 ? estimate : count}
                  </span>
                  <span className="flex-1" />
                  <button type="button" aria-label={`Add issue to ${group.title}`} onClick={() => setNewOpen(true)} className="inline-flex h-5 w-5 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-white/[0.08] hover:text-foreground">
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
                {open
                  ? group.flat.map(({ row, tree }) => (
                      <IssueListRow
                        key={`${group.id}:${row.id}`}
                        row={row}
                        tree={tree}
                        selected={selected.has(row.id)}
                        anySelected={anySelected}
                        onToggle={toggle}
                        board={data.board}
                        me={data.userId}
                        scale={(row.teamId ? data.teamScales[row.teamId] : undefined) ?? "points"}
                        onOp={runInline}
                        statusBadge={unified && statusOf(row).differs ? statusOf(row).nativeLabel : null}
                      />
                    ))
                  : null}
              </div>
            );
          })}

          {groups.length === 0 ? (
            <div className="flex flex-col items-center gap-1 py-24 text-center">
              <p className="text-[14px] font-medium text-foreground">No issues here</p>
              <p className="text-[13px] text-muted-foreground">{data.tab === "assigned" ? "Issues assigned to you will show up here." : "Nothing to show for this view yet."}</p>
            </div>
          ) : null}

          {hidden.length > 0 ? (
            <div className="flex items-center justify-center gap-1.5 py-6 text-[12.5px] text-muted-foreground">
              <span className="tabular-nums">
                {hidden.length} {hidden.length === 1 ? "issue" : "issues"} hidden by display options
              </span>
              <button type="button" onClick={() => setDisplayOpen(true)} className="rounded px-1 text-foreground/80 underline-offset-2 hover:text-foreground hover:underline">
                Show options
              </button>
            </div>
          ) : null}
        </div>

        {sidePanel ? (
          <aside className="hidden w-[300px] shrink-0 border-l border-white/[0.06] p-4 text-[13px] md:block">
            {single ? (
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-muted-foreground">
                  <span className="font-mono text-[12px]">{single.key}</span>
                </div>
                <p className="font-medium text-foreground">{single.title}</p>
                <dl className="space-y-2 text-muted-foreground">
                  <div className="flex items-center gap-2"><StatusIcon name={single.statusName} />{single.statusName}</div>
                  <div className="flex items-center gap-2"><PriorityGlyph priority={single.priority} />{PRIORITY_LABEL[single.priority] ?? "No priority"}</div>
                  <div>{single.assignee ? single.assignee.name : "Unassigned"}</div>
                </dl>
              </div>
            ) : (
              <p className="text-muted-foreground">
                {selected.size > 1 ? `${selected.size} issues selected` : "Select an issue to see its properties here."}
              </p>
            )}
          </aside>
        ) : null}
      </div>
      )}

      <BulkBar count={selected.size} estimate={selectedEstimate} onActions={() => setStep("root")} onClear={() => setSelected(new Set())} />
      <BulkCommandModal step={step} onStepChange={setStep} rows={selectedRows} board={data.board} userId={data.userId} onRun={(op, close) => void run(op, close)} />
      <NewIssueDialog open={newOpen} onOpenChange={setNewOpen} actorName={data.userName} />
    </section>
  );
}
