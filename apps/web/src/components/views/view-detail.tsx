"use client";

import { NewIssueDialog } from "@/components/issues/new-issue-dialog";
import { StatusIcon, statusKind } from "@/components/issues/status-icon";
import { IssueGanttView, type GanttGroupBy } from "@/components/issues/issue-gantt-view";
import { NativeStatusBadge, StatusModeToggle, ViewModeSwitcher } from "@/components/issues/view-switcher";
import { CANONICAL_ICON_NAME, CANONICAL_LABEL, CANONICAL_ORDER, isCanonicalKey, normalizeIssueStatus, resolveCanonicalTransition, resolveNativeTransition } from "@/lib/canonical-status";
import { useViewPreference } from "@/lib/use-view-preference";
import { useWorkflowMap } from "@/lib/use-workflow-map";
import { Crumb, CrumbSep, GhostButton, IconButton, TopBar } from "@/components/linear/chrome";
import { PRIORITY_LABEL, PriorityGlyph } from "@/components/linear/glyphs";
import { Picker, propertyPillClass } from "@/components/linear/picker";
import { patchRow, runBulk, type BulkOp } from "@/components/my-issues/bulk";
import { IssueListRow, type RowTreePosition } from "@/components/my-issues/issue-row";
import type { IssueRow } from "@/components/my-issues/types";
import { deleteViewAction, saveViewAction, transitionIssueAction } from "@/lib/actions";
import type { WorkflowState } from "@cline/config/constants";
import type { ViewItem } from "@cline/db";
import { Popover, PopoverContent, PopoverTrigger, Switch, cn, toast } from "@cline/ui";
import { ChevronDown, Copy, LayoutGrid, Layers, List, MoreHorizontal, Pencil, Plus, SlidersHorizontal, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { ViewBoard, ViewDetailData, ViewListRow } from "./load";
import {
  FIELD_LABEL,
  FILTER_FIELD_OPTIONS,
  clausesFromView,
  implicitClauses,
  rowMatchesView,
  toViewFilter,
  windowLabel,
  type DraftClause,
  type FilterField,
} from "./view-match";

type Grouping = "status" | "priority" | "none";
type Ordering = "rank" | "created" | "updated" | "priority";
type Layout = "list" | "board";

type Group = { id: string; title: string; rows: ViewListRow[]; flat: { row: ViewListRow; tree: RowTreePosition }[] };

const PRIORITY_ORDER = ["urgent", "high", "medium", "low", "none"];
const STATUS_FALLBACK = ["In Progress", "Todo", "Backlog", "Done", "Canceled"];
const WINDOW_OPTIONS = [
  { id: "1d", label: "1 day" },
  { id: "7d", label: "7 days" },
  { id: "14d", label: "14 days" },
  { id: "30d", label: "30 days" },
  { id: "90d", label: "90 days" },
];

function groupingOf(view: ViewItem): Grouping {
  if (view.groupBy === "priority" || view.groupBy === "none" || view.groupBy === "status") return view.groupBy;
  return "status";
}

function legacyState(name: string): WorkflowState {
  const value = name.toLowerCase();
  if (value.includes("progress") || value.includes("review")) return "In Progress";
  if (value.includes("done") || value.includes("complete") || value.includes("ship")) return "Done";
  if (value.includes("backlog")) return "Backlog";
  return "Todo";
}

function buildFlat(rows: ViewListRow[], lookup: Map<string, ViewListRow>): Group["flat"] {
  const inGroup = new Set(rows.map((row) => row.id));
  const childrenOf = new Map<string, ViewListRow[]>();
  const top: ViewListRow[] = [];
  for (const row of rows) {
    if (row.parentId && lookup.has(row.parentId)) {
      const list = childrenOf.get(row.parentId) ?? [];
      list.push(row);
      childrenOf.set(row.parentId, list);
      if (!inGroup.has(row.parentId) && !top.some((item) => item.id === row.parentId)) {
        top.push({ ...(lookup.get(row.parentId) as ViewListRow), context: true });
      }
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

function sortRows(rows: ViewListRow[], ordering: Ordering): ViewListRow[] {
  const copy = [...rows];
  copy.sort((a, b) => {
    if (ordering === "created") return b.createdAt.localeCompare(a.createdAt);
    if (ordering === "updated") return b.updatedAt.localeCompare(a.updatedAt);
    if (ordering === "priority") return PRIORITY_ORDER.indexOf(a.priority) - PRIORITY_ORDER.indexOf(b.priority);
    return a.createdAt.localeCompare(b.createdAt);
  });
  return copy;
}

function defaultValue(field: FilterField, view: ViewItem): { op: DraftClause["op"]; value: string } {
  if (field === "createdWithin" || field === "updatedWithin") return { op: "within", value: "7d" };
  if (field === "dueBefore") return { op: "before", value: "" };
  if (field === "hasAssignee") return { op: "is", value: "true" };
  if (field === "team") return { op: "eq", value: view.teamId ?? "" };
  return { op: "eq", value: "" };
}

function snapshot(view: ViewItem, name: string, description: string, scope: ViewItem["scope"], teamId: string, layout: Layout, shared: boolean, grouping: Grouping, clauses: DraftClause[]) {
  return JSON.stringify({
    name: name.trim(),
    description,
    scope,
    teamId: teamId || null,
    layout,
    shared,
    groupBy: grouping,
    filters: toViewFilter(clauses),
  });
}

export function ViewDetail({ data }: { data: ViewDetailData }) {
  const router = useRouter();
  const view = data.view;
  const locked = view.scope === "workspace" && view.name === "All issues";
  const savedClauses = useMemo(() => clausesFromView(view), [view]);

  const [rows, setRows] = useState<ViewListRow[]>(data.rows);
  const [name, setName] = useState(view.name);
  const [description, setDescription] = useState(view.description);
  const [scope, setScope] = useState(view.scope);
  const [teamId, setTeamId] = useState(view.teamId ?? "");
  const [layout, setLayout] = useState<Layout>(view.layout);
  const [shared, setShared] = useState(view.shared);
  const [grouping, setGrouping] = useState<Grouping>(groupingOf(view));
  const [ordering, setOrdering] = useState<Ordering>("rank");
  const [clauses, setClauses] = useState<DraftClause[]>(savedClauses);
  const [pending, setPending] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [displayOpen, setDisplayOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [newOpen, setNewOpen] = useState(false);
  const [composeState, setComposeState] = useState<WorkflowState>("Backlog");
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const lastToggled = useRef<string | null>(null);
  // Per-user display mode for this view (PLAN §B.12B); the view's saved `layout` stays the shared default.
  const viewPref = useViewPreference(`view:${view.id}`, { viewMode: view.layout, statusMode: "unified", groupBy: "status" });
  const shown = viewPref.viewMode;
  const unified = viewPref.statusMode === "unified";
  const workflowSeed = useMemo(() => [data.board.workflow], [data.board.workflow]);
  const workflowMap = useWorkflowMap(workflowSeed);
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);

  useEffect(() => {
    setRows(data.rows);
    setName(view.name);
    setDescription(view.description);
    setScope(view.scope);
    setTeamId(view.teamId ?? "");
    setLayout(view.layout);
    setShared(view.shared);
    setGrouping(groupingOf(view));
    setClauses(clausesFromView(view));
  }, [data.rows, view]);

  const dirty = snapshot(view, name, description, scope, teamId, layout, shared, grouping, clauses) !== snapshot(view, view.name, view.description, view.scope, view.teamId ?? "", view.layout, view.shared, groupingOf(view), savedClauses);

  const lookup = useMemo(() => {
    const map = new Map<string, ViewListRow>();
    for (const row of data.contextRows) map.set(row.id, row);
    for (const row of rows) map.set(row.id, row);
    return map;
  }, [rows, data.contextRows]);

  const matched = useMemo(
    () => sortRows(rows.filter((row) => rowMatchesView(row, view, clauses, data.userId) && !row.context), ordering),
    [rows, view, clauses, data.userId, ordering],
  );

  const groups = useMemo<Group[]>(() => {
    if (shown !== "list") return [];
    const defs: { id: string; title: string; rows: ViewListRow[] }[] = [];
    if (grouping === "none") {
      defs.push({ id: "all", title: "Issues", rows: matched });
    } else if (grouping === "priority") {
      for (const priority of PRIORITY_ORDER) {
        defs.push({ id: `p:${priority}`, title: PRIORITY_LABEL[priority] ?? priority, rows: matched.filter((row) => row.priority === priority) });
      }
    } else if (unified) {
      for (const key of CANONICAL_ORDER) {
        defs.push({ id: `c:${key}`, title: CANONICAL_LABEL[key], rows: matched.filter((row) => normalizeIssueStatus(row, workflowMap).canonicalKey === key) });
      }
    } else {
      const order: string[] = [];
      const seen = new Set<string>();
      for (const state of data.board.workflow?.states ?? []) {
        order.push(state.name);
        seen.add(state.name.toLowerCase());
      }
      for (const name of STATUS_FALLBACK) {
        if (!seen.has(name.toLowerCase())) {
          order.push(name);
          seen.add(name.toLowerCase());
        }
      }
      for (const row of matched) {
        if (!seen.has(row.statusName.toLowerCase())) {
          order.push(row.statusName);
          seen.add(row.statusName.toLowerCase());
        }
      }
      const byName = new Map<string, ViewListRow[]>();
      for (const row of matched) {
        const list = byName.get(row.statusName) ?? [];
        list.push(row);
        byName.set(row.statusName, list);
      }
      for (const title of order) {
        const bucket = [...byName.entries()].find(([key]) => key.toLowerCase() === title.toLowerCase());
        defs.push({ id: `s:${bucket?.[0] ?? title}`, title: bucket?.[0] ?? title, rows: bucket?.[1] ?? [] });
      }
    }
    return defs.filter((group) => group.rows.length > 0).map((group) => ({ ...group, flat: buildFlat(group.rows, lookup) }));
  }, [shown, grouping, matched, lookup, data.board.workflow, unified, workflowMap]);

  const boardColumns = useMemo(() => {
    if (unified) {
      return CANONICAL_ORDER.map((key) => ({ id: `c:${key}`, title: CANONICAL_LABEL[key], rows: matched.filter((row) => normalizeIssueStatus(row, workflowMap).canonicalKey === key) }));
    }
    const order: { id: string; title: string }[] = [];
    const seen = new Set<string>();
    for (const state of data.board.workflow?.states ?? []) {
      order.push({ id: state.id, title: state.name });
      seen.add(state.name.toLowerCase());
    }
    for (const title of STATUS_FALLBACK) {
      if (!seen.has(title.toLowerCase())) {
        order.push({ id: title, title });
        seen.add(title.toLowerCase());
      }
    }
    for (const row of matched) {
      if (!seen.has(row.statusName.toLowerCase())) {
        order.push({ id: row.statusName, title: row.statusName });
        seen.add(row.statusName.toLowerCase());
      }
    }
    return order.map((column) => ({
      ...column,
      rows: matched.filter((row) => row.statusName.toLowerCase() === column.title.toLowerCase() || row.workflowStateId === column.id),
    }));
  }, [data.board.workflow, matched, unified, workflowMap]);

  const orderIds = useMemo(
    () => (shown !== "list" ? matched.map((row) => row.id) : groups.flatMap((group) => (collapsed.has(group.id) ? [] : group.flat.filter((item) => !item.row.context).map((item) => item.row.id)))),
    [shown, matched, groups, collapsed],
  );

  const toggle = useCallback(
    (id: string, next: boolean, shift: boolean) => {
      setSelected((current) => {
        const result = new Set(current);
        const anchor = lastToggled.current;
        if (shift && anchor && anchor !== id) {
          const from = orderIds.indexOf(anchor);
          const to = orderIds.indexOf(id);
          if (from >= 0 && to >= 0) {
            for (const rowId of orderIds.slice(Math.min(from, to), Math.max(from, to) + 1)) {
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
    [orderIds],
  );

  const runInline = useCallback(
    async (target: IssueRow, op: BulkOp) => {
      setRows((current) => current.map((row) => (row.id === target.id ? { ...row, ...patchRow(row, op, data.board, data.userId) } : row)));
      const result = await runBulk([target], op, data.userId);
      if (result.failed > 0) {
        toast("Issue could not be updated", result.message ?? undefined);
        setRows((current) => current.map((row) => (row.id === target.id ? (target as ViewListRow) : row)));
      }
      router.refresh();
    },
    [data.board, data.userId, router],
  );

  async function save() {
    if (!data.canEdit) return;
    setPending(true);
    try {
      await saveViewAction({
        id: view.id,
        name,
        description,
        scope,
        teamId: teamId || null,
        layout,
        groupBy: grouping,
        shared,
        filters: toViewFilter(clauses),
      });
      toast("View saved");
      setEditOpen(false);
      router.refresh();
    } catch (error) {
      toast("Could not save", error instanceof Error ? error.message : "Could not save.");
    } finally {
      setPending(false);
    }
  }

  /** Cross-board safe status drop: canonical columns resolve the issue's own workflow state; impossible moves are rejected. */
  async function dropOnColumn(columnId: string, rowId: string) {
    const row = rows.find((item) => item.id === rowId);
    if (!row) return;
    const key = columnId.startsWith("c:") ? columnId.slice(2) : null;
    const resolution = key && isCanonicalKey(key) ? resolveCanonicalTransition(row, key, workflowMap) : resolveNativeTransition(row, columnId, workflowMap);
    if (!resolution.ok) {
      toast("Can't move issue there", resolution.reason);
      return;
    }
    if (resolution.toStateId && resolution.toStateId === row.workflowStateId) return;
    if (!resolution.toStateId && row.statusName === resolution.nativeLabel) return;
    const previous = row;
    setRows((current) => current.map((item) => (item.id === rowId ? { ...item, workflowStateId: resolution.toStateId ?? item.workflowStateId, statusName: resolution.nativeLabel, statusKind: statusKind(resolution.nativeLabel), state: resolution.legacyState } : item)));
    try {
      await transitionIssueAction(resolution.toStateId ? { id: rowId, toStateId: resolution.toStateId } : { id: rowId, state: resolution.legacyState });
      router.refresh();
    } catch (error) {
      setRows((current) => current.map((item) => (item.id === rowId ? previous : item)));
      toast("Status change rejected", error instanceof Error ? error.message : "That transition isn't allowed by the board's workflow.");
    }
  }

  function openComposer(state?: string) {
    setComposeState(state ? legacyState(state) : "Backlog");
    setNewOpen(true);
  }

  function copyLink() {
    void navigator.clipboard.writeText(`${window.location.origin}/views/${view.id}`).then(
      () => toast("Link copied"),
      () => toast("Could not copy link"),
    );
  }

  async function remove() {
    if (locked || !data.canEdit) return;
    if (!window.confirm(`Delete “${view.name}”? This cannot be undone.`)) return;
    setPending(true);
    try {
      await deleteViewAction(view.id);
      router.push("/views");
    } catch (error) {
      toast("Could not delete", error instanceof Error ? error.message : "Could not delete.");
      setPending(false);
    }
  }

  const team = data.teams.find((item) => item.id === teamId);
  const visibleChips = clauses.length > 0 ? clauses : implicitClauses({ ...view, teamId: teamId || null, scope });
  const countLabel = `${matched.length} ${matched.length === 1 ? "issue" : "issues"}`;

  return (
    <section className="flex min-h-full flex-col bg-surface-base" data-testid="view-detail">
      <TopBar
        className="h-11 border-surface-hover bg-surface-base"
        actions={
          <>
            <GhostButton onClick={() => openComposer()}>
              <Plus />
              New issue
            </GhostButton>
            {data.canEdit ? (
              <GhostButton onClick={() => setEditOpen(true)} data-testid="view-edit-button">
                <Pencil />
                Edit
              </GhostButton>
            ) : null}
            <Popover open={displayOpen} onOpenChange={setDisplayOpen}>
              <PopoverTrigger asChild>
                <GhostButton>
                  <SlidersHorizontal />
                  Display
                </GhostButton>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-64 rounded-lg border-white/[0.1] bg-surface-overlay p-2">
                <div className="px-1 pb-1 text-[11px] text-muted-foreground">Layout</div>
                <div className="mb-2 grid grid-cols-2 gap-1 rounded-md bg-white/[0.04] p-0.5">
                  {(["list", "board"] as const).map((mode) => (
                    <button key={mode} type="button" onClick={() => { setLayout(mode); viewPref.setViewMode(mode); }} className={cn("inline-flex h-6 items-center justify-center gap-1 rounded text-[12px] capitalize", layout === mode ? "bg-white/[0.1] text-foreground" : "text-muted-foreground hover:text-foreground")}>
                      {mode === "list" ? <List className="h-3 w-3" /> : <LayoutGrid className="h-3 w-3" />}
                      {mode}
                    </button>
                  ))}
                </div>
                <div className="px-1 pb-1 text-[11px] text-muted-foreground">Grouping</div>
                <div className="mb-2 grid grid-cols-3 gap-1 rounded-md bg-white/[0.04] p-0.5">
                  {(["status", "priority", "none"] as const).map((mode) => (
                    <button key={mode} type="button" onClick={() => setGrouping(mode)} className={cn("h-6 rounded text-[12px] capitalize", grouping === mode ? "bg-white/[0.1] text-foreground" : "text-muted-foreground hover:text-foreground")}>
                      {mode === "none" ? "None" : mode === "priority" ? "Priority" : "Status"}
                    </button>
                  ))}
                </div>
                <div className="px-1 pb-1 text-[11px] text-muted-foreground">Ordering</div>
                <div className="grid grid-cols-2 gap-1 rounded-md bg-white/[0.04] p-0.5">
                  {([
                    ["rank", "Manual"],
                    ["created", "Created"],
                    ["updated", "Updated"],
                    ["priority", "Priority"],
                  ] as const).map(([mode, label]) => (
                    <button key={mode} type="button" onClick={() => setOrdering(mode)} className={cn("h-6 rounded text-[12px]", ordering === mode ? "bg-white/[0.1] text-foreground" : "text-muted-foreground hover:text-foreground")}>
                      {label}
                    </button>
                  ))}
                </div>
              </PopoverContent>
            </Popover>
          </>
        }
      >
        <Crumb href="/views">Views</Crumb>
        <CrumbSep />
        <Layers className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        <Crumb current>
          <span title={description || undefined}>{name || view.name}</span>
        </Crumb>
        {description ? <span className="hidden max-w-[280px] truncate text-[12px] text-muted-foreground/80 sm:inline">{description}</span> : null}
        <Popover open={menuOpen} onOpenChange={setMenuOpen}>
          <PopoverTrigger asChild>
            <IconButton label="View menu" className="ml-0.5 h-6 w-6">
              <MoreHorizontal />
            </IconButton>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-48 rounded-lg border-white/[0.1] bg-surface-overlay p-1">
            {data.canEdit ? (
              <MenuItem
                icon={<Pencil className="h-3.5 w-3.5" />}
                onClick={() => {
                  setMenuOpen(false);
                  setEditOpen(true);
                }}
              >
                Edit view
              </MenuItem>
            ) : null}
            <MenuItem
              icon={<Copy className="h-3.5 w-3.5" />}
              onClick={() => {
                setMenuOpen(false);
                copyLink();
              }}
            >
              Copy link
            </MenuItem>
            {locked || !data.canEdit ? null : (
              <MenuItem
                icon={<X className="h-3.5 w-3.5" />}
                danger
                onClick={() => {
                  setMenuOpen(false);
                  void remove();
                }}
              >
                Delete view
              </MenuItem>
            )}
          </PopoverContent>
        </Popover>
      </TopBar>

      <div className="flex h-10 shrink-0 items-center justify-between gap-3 border-b border-surface-hover px-4" data-testid="view-filter-bar">
        <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto">
          <FilterPopover view={view} board={data.board} teams={data.teams} clauses={clauses} onChange={setClauses} />
          {visibleChips.map((clause, index) => (
            <FilterChip
              key={`${clause.field}-${index}`}
              clause={clause}
              board={data.board}
              teams={data.teams}
              implicit={clauses.length === 0}
              onRemove={clauses.length === 0 ? undefined : () => setClauses((current) => current.filter((_, itemIndex) => itemIndex !== index))}
            />
          ))}
          <button
            type="button"
            onClick={() =>
              setClauses([
                { field: "team", op: "eq", value: teamId || data.teams[0]?.id || "" },
                { field: "createdWithin", op: "within", value: "7d" },
              ])
            }
            className="inline-flex h-6 shrink-0 items-center rounded-md px-2 text-[12px] text-muted-foreground hover:bg-white/[0.06] hover:text-foreground"
          >
            Team, created in 7 days
          </button>
          {dirty && data.canEdit ? (
            <button type="button" onClick={() => void save()} disabled={pending} className="inline-flex h-6 shrink-0 items-center rounded-full bg-[#5e6ad2] px-2.5 text-[12px] font-medium text-white hover:bg-[#5e6ad2]/90 disabled:opacity-50" data-testid="view-save-changes">
              Save changes
            </button>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span className="rounded-full bg-white/[0.05] px-2 py-0.5 text-[12px] tabular-nums text-muted-foreground">{countLabel}</span>
          <StatusModeToggle value={viewPref.statusMode} onChange={viewPref.setStatusMode} />
          <ViewModeSwitcher value={shown} onChange={viewPref.setViewMode} />
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto pb-16">
        {shown === "gantt" ? (
          <div className="flex h-[calc(100vh-7.5rem)] min-h-[24rem] flex-col">
            <IssueGanttView
              issues={matched.map((row) => ({ id: row.id, key: row.key, title: row.title, statusName: row.statusName, workflowStateId: row.workflowStateId, assigneeId: row.assignee?.id ?? null, assigneeName: row.assignee?.name ?? null, dueDate: row.dueDate, createdAt: row.createdAt }))}
              workflowMap={workflowMap}
              statusMode={viewPref.statusMode}
              nativeOrder={data.board.workflow?.states.map((state) => state.name)}
              groupBy={(viewPref.groupBy as GanttGroupBy | null) ?? "status"}
              onGroupByChange={viewPref.setGroupBy}
              onDueDateChange={(id, dueDate) => setRows((current) => current.map((row) => (row.id === id ? { ...row, dueDate } : row)))}
            />
          </div>
        ) : shown === "board" ? (
          <div className="flex h-full min-h-[28rem] gap-3 overflow-x-auto px-4 py-3">
            {boardColumns.map((column) => (
              <div
                key={column.id}
                onDragOver={(event) => {
                  if (!dragId) return;
                  event.preventDefault();
                  setDropTarget(column.id);
                }}
                onDragLeave={() => setDropTarget((current) => (current === column.id ? null : current))}
                onDrop={(event) => {
                  event.preventDefault();
                  const id = dragId ?? event.dataTransfer.getData("text/issue-id");
                  setDragId(null);
                  setDropTarget(null);
                  if (id) void dropOnColumn(column.id, id);
                }}
                className={cn("flex w-[280px] shrink-0 flex-col rounded-lg bg-white/[0.02] transition-colors", dropTarget === column.id && "bg-[#5e6ad2]/[0.08] ring-1 ring-[#5e6ad2]/40")}
                data-testid="view-board-column"
              >
                <div className="flex items-center gap-2 px-2 py-2">
                  <StatusIcon name={column.id.startsWith("c:") ? CANONICAL_ICON_NAME[column.id.slice(2) as keyof typeof CANONICAL_ICON_NAME] : column.title} />
                  <span className="text-[13px] font-medium">{column.title}</span>
                  <span className="text-[12px] tabular-nums text-muted-foreground">{column.rows.length}</span>
                  <span className="flex-1" />
                  <button type="button" aria-label={`Add issue to ${column.title}`} onClick={() => openComposer(column.title)} className="inline-flex h-5 w-5 items-center justify-center rounded text-muted-foreground hover:bg-white/[0.08] hover:text-foreground">
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="flex flex-col gap-1.5 px-1.5 pb-2">
                  {column.rows.map((row) => (
                    <button
                      key={row.id}
                      type="button"
                      draggable
                      onDragStart={(event) => {
                        event.dataTransfer.setData("text/issue-id", row.id);
                        event.dataTransfer.effectAllowed = "move";
                        setDragId(row.id);
                      }}
                      onDragEnd={() => {
                        setDragId(null);
                        setDropTarget(null);
                      }}
                      onClick={() => router.push(`/issues/${row.key}`)}
                      className={cn("flex flex-col gap-1.5 rounded-md border border-white/[0.06] bg-surface-panel px-2.5 py-2 text-left hover:border-white/[0.12]", dragId === row.id && "opacity-50")}
                    >
                      <div className="flex items-center gap-1.5">
                        <PriorityGlyph priority={row.priority} size={12} />
                        <span className="font-mono text-[11px] text-muted-foreground">{row.key}</span>
                        <span className="flex-1" />
                        {row.assignee ? <span className="truncate text-[11px] text-muted-foreground">{row.assignee.name}</span> : null}
                      </div>
                      <p className="line-clamp-2 text-[13px] font-medium leading-snug">{row.title}</p>
                      {unified && normalizeIssueStatus(row, workflowMap).differs ? <NativeStatusBadge label={row.statusName} className="self-start" /> : null}
                      {row.labels.length > 0 || row.project ? (
                        <div className="flex flex-wrap gap-1">
                          {row.project ? <span className="truncate text-[11px] text-muted-foreground">{row.project.name}</span> : null}
                          {row.labels.slice(0, 2).map((label) => (
                            <span key={label.id} className="rounded px-1 text-[10px]" style={{ background: `${label.color}22`, color: label.color }}>
                              {label.name}
                            </span>
                          ))}
                        </div>
                      ) : null}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <>
            {groups.map((group) => {
              const open = !collapsed.has(group.id);
              return (
                <div key={group.id}>
                  <div className="group/header flex items-center gap-2 border-y border-white/[0.05] bg-white/[0.025] px-4 py-1.5 text-[13px]">
                    <button
                      type="button"
                      onClick={() =>
                        setCollapsed((current) => {
                          const next = new Set(current);
                          if (next.has(group.id)) next.delete(group.id);
                          else next.add(group.id);
                          return next;
                        })
                      }
                      className="flex items-center gap-2"
                      aria-expanded={open}
                    >
                      <ChevronDown className={cn("h-3.5 w-3.5 text-muted-foreground transition-transform", !open && "-rotate-90")} />
                      {group.id.startsWith("s:") ? <StatusIcon name={group.title} /> : group.id.startsWith("c:") ? <StatusIcon name={CANONICAL_ICON_NAME[group.id.slice(2) as keyof typeof CANONICAL_ICON_NAME]} /> : group.id.startsWith("p:") ? <PriorityGlyph priority={group.id.slice(2)} size={14} /> : null}
                      <span className="font-medium text-foreground">{group.title}</span>
                    </button>
                    <span className="text-[12px] tabular-nums text-muted-foreground">{group.rows.length}</span>
                    <span className="flex-1" />
                    <button type="button" aria-label={`Add issue to ${group.title}`} onClick={() => openComposer(group.title)} className="inline-flex h-5 w-5 items-center justify-center rounded text-muted-foreground hover:bg-white/[0.08] hover:text-foreground">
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
                          anySelected={selected.size > 0}
                          onToggle={toggle}
                          board={data.board}
                          me={data.userId}
                          scale={(row.teamId ? data.teamScales[row.teamId] : undefined) ?? "points"}
                          onOp={runInline}
                          statusBadge={unified && normalizeIssueStatus(row, workflowMap).differs ? row.statusName : null}
                        />
                      ))
                    : null}
                </div>
              );
            })}
            {groups.length === 0 ? (
              <div className="flex flex-col items-center gap-1 py-24 text-center">
                <p className="text-[14px] font-medium text-foreground">No issues match this view</p>
                <p className="text-[13px] text-muted-foreground">Try adjusting the filters, or create a new issue.</p>
              </div>
            ) : null}
          </>
        )}
      </div>

      {editOpen ? (
        <div className="fixed inset-0 z-50 flex justify-end" data-testid="view-edit-panel">
          <button type="button" aria-label="Close edit view" className="absolute inset-0 bg-black/50" onClick={() => setEditOpen(false)} />
          <aside className="relative flex h-full w-[min(22rem,100vw)] flex-col border-l border-surface-hover bg-surface-panel shadow-2xl">
          <div className="flex h-11 shrink-0 items-center justify-between border-b border-surface-hover px-4">
            <h2 className="text-[13px] font-medium">Edit view</h2>
            <button type="button" onClick={() => setEditOpen(false)} className="text-muted-foreground hover:text-foreground" aria-label="Close">
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="flex flex-1 flex-col gap-4 overflow-auto px-4 py-4">
            <label className="flex flex-col gap-1.5 text-[12px] text-muted-foreground">
              Name
              <input value={name} onChange={(event) => setName(event.target.value)} disabled={locked} className="h-8 rounded-md border border-white/[0.08] bg-surface-overlay px-2.5 text-[13px] text-foreground outline-none focus:border-white/20 disabled:opacity-60" />
            </label>
            <label className="flex flex-col gap-1.5 text-[12px] text-muted-foreground">
              Description
              <textarea value={description} onChange={(event) => setDescription(event.target.value)} rows={3} className="rounded-md border border-white/[0.08] bg-surface-overlay px-2.5 py-2 text-[13px] text-foreground outline-none focus:border-white/20" />
            </label>
            <div className="flex flex-wrap gap-1.5">
              <Picker
                trigger={
                  <button type="button" className={propertyPillClass} disabled={locked || (!data.isAdmin && scope === "workspace")}>
                    <Layers className="h-3.5 w-3.5 text-muted-foreground" />
                    {scope === "personal" ? "Personal" : scope === "team" ? "Team" : "Workspace"}
                  </button>
                }
                placeholder="Visibility..."
                selected={[scope]}
                groups={[{ options: [
                  { id: "personal", label: "Personal" },
                  { id: "team", label: "Team" },
                  ...(data.isAdmin || scope === "workspace" ? [{ id: "workspace", label: "Workspace" }] : []),
                ] }]}
                onSelect={(id) => setScope(id as ViewItem["scope"])}
              />
              {scope === "team" ? (
                <Picker
                  trigger={
                    <button type="button" className={propertyPillClass}>
                      <span className="h-2.5 w-2.5 rounded-sm" style={{ background: team?.color ?? "hsl(var(--ink-muted))" }} />
                      {team?.name ?? "Team"}
                    </button>
                  }
                  placeholder="Change team..."
                  selected={[teamId]}
                  groups={[{ options: data.teams.map((item) => ({ id: item.id, label: item.name, icon: <span className="h-2.5 w-2.5 rounded-sm" style={{ background: item.color }} /> })) }]}
                  onSelect={setTeamId}
                />
              ) : null}
            </div>
            <label className="flex h-8 cursor-pointer items-center justify-between rounded-md px-0.5 text-[13px]">
              Shared
              <Switch checked={shared} onCheckedChange={setShared} label="Shared" />
            </label>
          </div>
          <div className="flex justify-end gap-2 border-t border-surface-hover px-4 py-3">
            <GhostButton onClick={() => setEditOpen(false)}>Cancel</GhostButton>
            <button type="button" disabled={pending || !data.canEdit} onClick={() => void save()} className="inline-flex h-7 items-center rounded-md bg-[#5e6ad2] px-3 text-[12px] font-medium text-white hover:bg-[#5e6ad2]/90 disabled:opacity-50">
              Save
            </button>
          </div>
          </aside>
        </div>
      ) : null}

      <NewIssueDialog open={newOpen} onOpenChange={setNewOpen} actorName={data.userName} teamId={teamId || view.teamId} projectId={view.projectId} state={composeState} />
    </section>
  );
}

function MenuItem({ icon, children, onClick, danger }: { icon: ReactNode; children: ReactNode; onClick: () => void; danger?: boolean }) {
  return (
    <button type="button" onClick={onClick} className={cn("flex h-8 w-full items-center gap-2 rounded-md px-2 text-[13px] hover:bg-white/[0.06]", danger ? "text-red-400 hover:text-red-300" : "text-foreground")}>
      <span className="text-muted-foreground">{icon}</span>
      {children}
    </button>
  );
}

function FilterChip({
  clause,
  board,
  teams,
  implicit,
  onRemove,
}: {
  clause: DraftClause;
  board: ViewBoard;
  teams: ViewDetailData["teams"];
  implicit?: boolean;
  onRemove?: () => void;
}) {
  return (
    <span className="inline-flex h-6 shrink-0 items-center gap-1 rounded-full border border-white/[0.08] bg-white/[0.04] pl-2 pr-1 text-[12px]">
      <span className="text-muted-foreground">{FIELD_LABEL[clause.field]}</span>
      <span className="text-foreground">{chipValue(clause, board, teams)}</span>
      {onRemove && !implicit ? (
        <button type="button" aria-label="Remove filter" onClick={onRemove} className="rounded-full p-0.5 text-muted-foreground hover:bg-white/[0.08] hover:text-foreground">
          <X className="h-3 w-3" />
        </button>
      ) : null}
    </span>
  );
}

function chipValue(clause: DraftClause, board: ViewBoard, teams: ViewDetailData["teams"]): string {
  const value = clause.value;
  if (clause.field === "createdWithin" || clause.field === "updatedWithin") return windowLabel(value);
  if (clause.field === "hasAssignee") return value === "false" || value === "no" || value === "unassigned" ? "is not set" : "is set";
  if (clause.field === "priority") return PRIORITY_LABEL[value] ?? value;
  if (clause.field === "team") return teams.find((item) => item.id === value)?.name ?? board.teams.find((item) => item.id === value)?.name ?? value;
  if (clause.field === "assignee") {
    if (!value || value === "none" || value === "unassigned") return "is not set";
    const member = board.members.find((item) => item.id === value);
    return member?.name || member?.email || value;
  }
  if (clause.field === "project") return board.projects.find((item) => item.id === value)?.name ?? value;
  if (clause.field === "label") return board.labels.find((item) => item.id === value)?.name ?? value;
  if (clause.field === "cycle") return board.cycles.find((item) => item.id === value)?.name ?? value;
  if (clause.op === "neq") return `is not ${value}`;
  return value || "…";
}

function FilterPopover({
  view,
  board,
  teams,
  clauses,
  onChange,
}: {
  view: ViewItem;
  board: ViewBoard;
  teams: ViewDetailData["teams"];
  clauses: DraftClause[];
  onChange: (clauses: DraftClause[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [field, setField] = useState<FilterField | null>(null);
  const [query, setQuery] = useState("");

  function add(next: DraftClause) {
    onChange([...clauses, next]);
    setField(null);
    setQuery("");
    setOpen(false);
  }

  const options = field ? valueOptions(field, board, teams, view) : [];
  const filtered = options.filter((option) => option.label.toLowerCase().includes(query.toLowerCase()) || option.id.toLowerCase().includes(query.toLowerCase()));

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) {
          setField(null);
          setQuery("");
        }
      }}
    >
      <PopoverTrigger asChild>
        <button type="button" className="inline-flex h-6 shrink-0 items-center gap-1 rounded-md px-1.5 text-[12px] text-muted-foreground hover:bg-white/[0.06] hover:text-foreground" data-testid="view-add-filter">
          <Plus className="h-3.5 w-3.5" />
          Filter
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 overflow-hidden rounded-lg border-white/[0.1] bg-surface-overlay p-0">
        <div className="border-b border-white/[0.06] px-2 py-1.5">
          <input
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={field ? `${FIELD_LABEL[field]}...` : "Filter..."}
            className="h-7 w-full bg-transparent text-[13px] outline-none placeholder:text-muted-foreground"
          />
        </div>
        <div className="max-h-72 overflow-auto p-1">
          {field ? (
            <>
              <button type="button" onClick={() => { setField(null); setQuery(""); }} className="mb-1 h-7 w-full rounded-md px-2 text-left text-[12px] text-muted-foreground hover:bg-white/[0.06]">
                ← Fields
              </button>
              {field === "dueBefore" || field === "estimate" ? (
                <form
                  className="flex gap-1 p-1"
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (!query.trim()) return;
                    const defaults = defaultValue(field, view);
                    add({ field, op: defaults.op, value: query.trim() });
                  }}
                >
                  <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={field === "dueBefore" ? "YYYY-MM-DD" : "Estimate"} className="h-7 flex-1 rounded-md border border-white/[0.08] bg-surface-panel px-2 text-[12px] outline-none" />
                  <button type="submit" className="h-7 rounded-md bg-[#5e6ad2] px-2 text-[12px] text-white">
                    Add
                  </button>
                </form>
              ) : null}
              {filtered.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => {
                    const defaults = defaultValue(field, view);
                    add({ field, op: option.op ?? defaults.op, value: option.id });
                  }}
                  className="flex h-8 w-full items-center gap-2 rounded-md px-2 text-[13px] hover:bg-white/[0.06]"
                >
                  {option.icon}
                  <span className="truncate">{option.label}</span>
                </button>
              ))}
              {filtered.length === 0 && field !== "dueBefore" && field !== "estimate" ? <p className="px-2 py-3 text-[12px] text-muted-foreground">No results</p> : null}
            </>
          ) : (
            FILTER_FIELD_OPTIONS.filter((option) => option.label.toLowerCase().includes(query.toLowerCase())).map((option) => (
              <button key={option.id} type="button" onClick={() => { setField(option.id); setQuery(""); }} className="flex h-8 w-full items-center rounded-md px-2 text-[13px] hover:bg-white/[0.06]">
                {option.label}
              </button>
            ))
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function valueOptions(field: FilterField, board: ViewBoard, teams: ViewDetailData["teams"], view: ViewItem): { id: string; label: string; icon?: ReactNode; op?: DraftClause["op"] }[] {
  if (field === "state") {
    const names = board.workflow?.states.map((state) => state.name) ?? STATUS_FALLBACK;
    const unique = [...new Set(names)];
    return unique.map((name) => ({ id: name, label: name, icon: <StatusIcon name={name} /> }));
  }
  if (field === "category") {
    return [
      { id: "backlog", label: "Backlog" },
      { id: "todo", label: "Todo" },
      { id: "progress", label: "In Progress" },
      { id: "done", label: "Done" },
      { id: "canceled", label: "Canceled" },
    ];
  }
  if (field === "assignee") {
    return [
      { id: "unassigned", label: "No assignee", op: "eq" as const },
      ...board.members.map((member) => ({ id: member.id, label: member.name || member.email })),
    ];
  }
  if (field === "team") return (teams.length > 0 ? teams : board.teams).map((team) => ({ id: team.id, label: team.name, icon: <span className="h-2.5 w-2.5 rounded-sm" style={{ background: team.color }} /> }));
  if (field === "project") return board.projects.map((project) => ({ id: project.id, label: project.name }));
  if (field === "label") return board.labels.map((label) => ({ id: label.id, label: label.name, icon: <span className="h-2.5 w-2.5 rounded-full" style={{ background: label.color }} /> }));
  if (field === "priority") return PRIORITY_ORDER.map((priority) => ({ id: priority, label: PRIORITY_LABEL[priority] ?? priority, icon: <PriorityGlyph priority={priority} size={14} /> }));
  if (field === "createdWithin" || field === "updatedWithin") return WINDOW_OPTIONS.map((option) => ({ id: option.id, label: option.label, op: "within" }));
  if (field === "cycle") return board.cycles.map((cycle) => ({ id: cycle.id, label: cycle.name }));
  if (field === "hasAssignee") return [
    { id: "true", label: "Is set", op: "is" },
    { id: "false", label: "Is not set", op: "is" },
  ];
  void view;
  return [];
}
