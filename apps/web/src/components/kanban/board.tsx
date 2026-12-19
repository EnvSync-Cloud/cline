"use client";

import { WORKFLOW_STATES, categoryToLegacyState, displayIssueKey, type WorkflowState } from "@cline/config/constants";
import { generateKeyBetween } from "@cline/helpers/fractional-index";
import { BOARD_SHORTCUTS, registerShortcut } from "@cline/helpers/keyboard";
import { COMPOSE_EVENT, openCommandMenu } from "@/lib/shortcuts/events";
import {
  Button,
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem as CommandRow,
  CommandList,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Kanban,
  KanbanBoard as DiceBoard,
  KanbanColumn,
  KanbanItem,
  KanbanOverlay,
  Popover,
  PopoverContent,
  PopoverTrigger,
  cn,
} from "@cline/ui";
import type { BoardData, BoardIssue } from "@cline/db";
import { ArrowRight, CalendarDays, ChevronDown, GitPullRequest, ListFilter, Minus, Plus, Search, SignalHigh, SignalLow, SignalMedium, SlidersHorizontal, TriangleAlert, type LucideIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { NewIssueDialog } from "@/components/issues/new-issue-dialog";
import { IssueGanttView, type GanttGroupBy, type GanttIssue } from "@/components/issues/issue-gantt-view";
import { StatusIcon, statusKind } from "@/components/issues/status-icon";
import { StatusModeToggle, ViewModeSwitcher } from "@/components/issues/view-switcher";
import { Crumb, CrumbSep, IconButton, Initials, PillTab, SubHeader, TopBar } from "@/components/linear/chrome";
import { ProjectGlyph } from "@/components/linear/glyphs";
import { columnInSlice, createdLabel, dueTone, type BoardSlice } from "@/components/kanban/board-model";
import { projectAccent } from "@/components/projects/project-color";
import { spansMultipleWorkflows } from "@/lib/canonical-status";
import { useViewPreference } from "@/lib/use-view-preference";
import { useWorkflowMap } from "@/lib/use-workflow-map";
import { viewContextKey } from "@/lib/view-preferences";
import { useDisplayName } from "@/components/providers/preferences-provider";
import { createBoardAction, createIssueAction, createViewAction, getIssueAction, moveIssueAction, publishBoardAction } from "@/lib/actions";
import type { ProjectItem } from "@cline/db";

const PRIORITY_ICON: Record<string, { icon: LucideIcon; className: string }> = {
  urgent: { icon: TriangleAlert, className: "text-orange-400" },
  high: { icon: SignalHigh, className: "text-red-400" },
  medium: { icon: SignalMedium, className: "text-amber-300" },
  low: { icon: SignalLow, className: "text-blue-300" },
  none: { icon: Minus, className: "text-muted-foreground" },
};

function mergeSaved(saved: BoardIssue, previous: BoardIssue | undefined): BoardIssue {
  if (!previous) return saved;
  return {
    ...saved,
    parentTitle: saved.parentTitle ?? previous.parentTitle,
    subIssueDone: saved.subIssueDone ?? previous.subIssueDone,
    subIssueTotal: saved.subIssueTotal ?? previous.subIssueTotal,
    prCount: saved.prCount ?? previous.prCount,
    assigneeAvatarUrl: saved.assigneeAvatarUrl ?? previous.assigneeAvatarUrl,
  };
}

function childProgress(issueId: string, all: BoardIssue[]): { done: number; total: number } {
  let done = 0;
  let total = 0;
  for (const issue of all) {
    if (issue.parentId !== issueId) continue;
    total += 1;
    if (statusKind(issue.workflowStateName ?? issue.state) === "done") done += 1;
  }
  return { done, total };
}

type BoardColumn = { id: string; name: string; legacy: WorkflowState; isRelease: boolean; color: string };

function legacyOf(issue: BoardIssue, columns: BoardColumn[]): WorkflowState {
  const id = columnIdFor(issue, columns);
  return columns.find((column) => column.id === id)?.legacy ?? issue.state;
}

function columnsFor(data: BoardData): BoardColumn[] {
  if (data.workflow && data.workflow.states.length > 0) {
    return data.workflow.states.map((state) => ({
      id: state.id,
      name: state.name,
      legacy: categoryToLegacyState(state.category),
      isRelease: state.isRelease,
      color: state.color,
    }));
  }
  return WORKFLOW_STATES.map((state) => ({ id: state, name: state, legacy: state, isRelease: false, color: "" }));
}

function columnIdFor(issue: BoardIssue, columns: BoardColumn[]): string {
  if (issue.workflowStateId && columns.some((column) => column.id === issue.workflowStateId)) return issue.workflowStateId;
  return (
    columns.find((column) => column.name === issue.workflowStateName || column.id === issue.state || column.name === issue.state || column.legacy === issue.state)?.id ??
    columns[0]?.id ??
    issue.state
  );
}

function groupIssues(issues: BoardIssue[], columns: BoardColumn[]): Record<string, BoardIssue[]> {
  const grouped: Record<string, BoardIssue[]> = {};
  const seen = new Set<string>();
  for (const column of columns) grouped[column.id] = [];
  for (const issue of issues) {
    if (seen.has(issue.id)) continue;
    seen.add(issue.id);
    const id = columnIdFor(issue, columns);
    (grouped[id] ?? (grouped[id] = [])).push(issue);
  }
  for (const column of columns) grouped[column.id]?.sort((a, b) => (a.rank < b.rank ? -1 : a.rank > b.rank ? 1 : 0));
  return grouped;
}

function displayKey(issue: BoardIssue): string {
  return displayIssueKey(issue);
}

export function KanbanBoard({ initial }: { initial: BoardData }) {
  const router = useRouter();
  const [issues, setIssues] = useState(initial.issues);
  const [cycles, setCycles] = useState(initial.cycles);
  const [labels, setLabels] = useState(initial.labels);
  const [selectedId, setSelectedId] = useState<string | null>(initial.issues[0]?.id ?? null);
  const [composer, setComposer] = useState(false);
  const [cycleFilter, setCycleFilter] = useState("all");
  const [labelFilter, setLabelFilter] = useState("all");
  const [error, setError] = useState<string | null>(null);
  const [published, setPublished] = useState<string | null>(null);
  const [boardDialog, setBoardDialog] = useState(false);
  const [viewDialog, setViewDialog] = useState(false);
  const [slice, setSlice] = useState<BoardSlice>("all");
  const [filterOpen, setFilterOpen] = useState(false);
  const [displayOpen, setDisplayOpen] = useState(false);
  const search = useSearchParams();
  const issueParam = search.get("issue");
  const paletteParam = search.get("palette");
  const composeParam = search.get("compose");
  const dragged = useRef(false);
  const boardScrollRef = useRef<HTMLDivElement>(null);
  const stopEdgeScroll = useRef<(() => void) | null>(null);
  const issuesRef = useRef(issues);
  issuesRef.current = issues;
  const [releasePrompt, setReleasePrompt] = useState<{ id: string; columnId: string; beforeId: string | null; afterId: string | null; previous: BoardIssue[] } | null>(null);
  const [releaseDate, setReleaseDate] = useState("");
  const columnDefs = useMemo(() => columnsFor(initial), [initial]);
  const viewPref = useViewPreference(viewContextKey(initial.focus), { viewMode: "board", statusMode: "unified", groupBy: "status" }, ["board", "gantt"]);
  const ganttMode = viewPref.viewMode === "gantt";
  const workflowSeed = useMemo(() => [initial.workflow], [initial.workflow]);
  const workflowMap = useWorkflowMap(workflowSeed);
  const crossBoard = useMemo(() => spansMultipleWorkflows(issues, workflowMap), [issues, workflowMap]);
  const pendingMove = useRef<{
    id: string;
    columnId: string;
    beforeId: string | null;
    afterId: string | null;
    previous: BoardIssue[];
  } | null>(null);

  useEffect(() => {
    setIssues(initial.issues);
    setCycles(initial.cycles);
    setLabels(initial.labels);
  }, [initial]);

  const visible = useMemo(
    () =>
      issues.filter((issue) => {
        if (cycleFilter === "none" && issue.cycleId) return false;
        if (cycleFilter !== "all" && cycleFilter !== "none" && issue.cycleId !== cycleFilter) return false;
        if (labelFilter !== "all" && !issue.labels.some((label) => label.id === labelFilter)) return false;
        return columnInSlice(legacyOf(issue, columnDefs), slice);
      }),
    [issues, cycleFilter, labelFilter, columnDefs, slice],
  );
  const laneColumns = useMemo(() => columnDefs.filter((column) => columnInSlice(column.legacy, slice)), [columnDefs, slice]);
  const columns = useMemo(() => groupIssues(visible, laneColumns), [visible, laneColumns]);
  const projectById = useMemo(() => new Map(initial.projects.map((project) => [project.id, project])), [initial.projects]);
  const team = initial.teams.find((item) => item.id === initial.focus.teamId) ?? null;
  const filtersOn = cycleFilter !== "all" || labelFilter !== "all";
  const ganttIssues = useMemo<GanttIssue[]>(
    () =>
      visible.map((issue) => ({
        id: issue.id,
        key: displayKey(issue),
        title: issue.title,
        statusName: issue.workflowStateName ?? issue.state,
        workflowStateId: issue.workflowStateId,
        boardId: issue.boardId,
        assigneeId: issue.assigneeId,
        assigneeName: issue.assigneeName ?? issue.assigneeEmail,
        dueDate: issue.dueDate,
        createdAt: issue.createdAt,
      })),
    [visible],
  );
  function openIssue(issue: BoardIssue) {
    setSelectedId(issue.id);
    router.push(`/issues/${displayKey(issue)}`);
  }

  async function persistMove(id: string, columnId: string, beforeId: string | null, afterId: string | null, optimistic: BoardIssue[], previous: BoardIssue[], releaseOn?: string | null) {
    const column = columnDefs.find((item) => item.id === columnId);
    if (!column) return;
    setIssues(optimistic);
    try {
      const saved = await moveIssueAction({
        id,
        state: column.legacy,
        toStateId: column.id === column.legacy ? undefined : column.id,
        releaseDate: releaseOn,
        beforeId,
        afterId,
      });
      if (saved) setIssues((current) => current.map((issue) => (issue.id === saved.id ? mergeSaved(saved, issue) : issue)));
      router.refresh();
    } catch (cause) {
      setIssues(previous);
      setError(cause instanceof Error ? cause.message : "Could not move the issue");
    }
  }

  function applyColumnChange(next: Record<string, BoardIssue[]>) {
    const priorPositions = new Map<string, { columnId: string; index: number }>();
    for (const column of columnDefs) {
      (columns[column.id] ?? []).forEach((issue, index) => priorPositions.set(issue.id, { columnId: column.id, index }));
    }
    const moves: { id: string; columnId: string; index: number }[] = [];
    for (const column of columnDefs) {
      (next[column.id] ?? []).forEach((issue, index) => {
        const prior = priorPositions.get(issue.id);
        if (!prior || prior.columnId !== column.id || prior.index !== index) moves.push({ id: issue.id, columnId: column.id, index });
      });
    }
    const move = moves[0];
    if (!move) return;
    const column = next[move.columnId] ?? [];
    const before = column[move.index - 1];
    const after = column[move.index + 1];
    const baseline = pendingMove.current?.previous ?? issuesRef.current;
    const rank = generateKeyBetween(before?.rank ?? null, after?.rank ?? null);
    const target = columnDefs.find((item) => item.id === move.columnId);
    const optimistic = baseline.map((issue) =>
      issue.id === move.id ? { ...issue, state: target?.legacy ?? issue.state, workflowStateId: target && target.id !== target.legacy ? target.id : issue.workflowStateId, workflowStateName: target?.name ?? issue.workflowStateName, rank } : issue,
    );
    setIssues(optimistic);
    pendingMove.current = { id: move.id, columnId: move.columnId, beforeId: before?.id ?? null, afterId: after?.id ?? null, previous: baseline };
  }

  async function createIn(columnId: string) {
    const column = columnDefs.find((item) => item.id === columnId);
    try {
      const issue = await createIssueAction({
        state: column?.legacy ?? "Backlog",
        workflowStateId: column && column.id !== column.legacy ? column.id : undefined,
        boardId: initial.focus.boardId,
        teamId: initial.focus.teamId,
        projectId: initial.focus.projectId,
      });
      setIssues((current) => [...current, issue]);
      setSelectedId(issue.id);
      router.push(`/issues/${displayKey(issue)}`);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not create the issue");
    }
  }

  async function setState(id: string, columnId: string) {
    const column = (columns[columnId] ?? []).filter((issue) => issue.id !== id);
    const before = column[column.length - 1];
    const previous = issuesRef.current;
    const target = columnDefs.find((item) => item.id === columnId);
    const current = previous.find((issue) => issue.id === id);
    const optimistic = previous.map((issue) => (issue.id === id ? { ...issue, state: target?.legacy ?? issue.state, workflowStateId: target && target.id !== target.legacy ? target.id : issue.workflowStateId, workflowStateName: target?.name ?? issue.workflowStateName } : issue));
    if (target?.isRelease && current && columnIdFor(current, columnDefs) !== columnId) {
      setIssues(optimistic);
      setReleaseDate("");
      setReleasePrompt({ id, columnId, beforeId: before?.id ?? null, afterId: null, previous });
      return;
    }
    await persistMove(id, columnId, before?.id ?? null, null, optimistic, previous);
  }

  useEffect(() => {
    if (paletteParam) openCommandMenu();
  }, [paletteParam]);

  useEffect(() => {
    if (!composeParam) return;
    setComposer(true);
  }, [composeParam]);

  useEffect(() => {
    if (!issueParam) return;
    let cancelled = false;
    const existing = issuesRef.current.find((issue) => issue.id === issueParam || displayKey(issue) === issueParam);
    if (existing) {
      router.replace(`/issues/${displayKey(existing)}`);
      return;
    }
    void getIssueAction(issueParam).then((issue) => {
      if (cancelled || !issue) return;
      router.replace(`/issues/${displayKey(issue)}`);
    });
    return () => {
      cancelled = true;
    };
  }, [issueParam, router]);

  // Claim the workspace "new issue" request so the composer opens with this board's team, board and project.
  useEffect(() => {
    const onCompose = (event: Event) => {
      event.preventDefault();
      setComposer(true);
    };
    window.addEventListener(COMPOSE_EVENT, onCompose);
    return () => window.removeEventListener(COMPOSE_EVENT, onCompose);
  }, []);

  useEffect(() => {
    function blocked(ignoreSheet = false) {
      if (ganttMode) return true;
      const dialogs = document.querySelectorAll("[role='dialog']");
      for (const dialog of dialogs) {
        if (ignoreSheet && dialog.hasAttribute("data-sheet")) continue;
        return true;
      }
      return false;
    }
    function moveInColumn(delta: number) {
      let columnId: string | null = null;
      let index = -1;
      for (const column of laneColumns) {
        const found = (columns[column.id] ?? []).findIndex((issue) => issue.id === selectedId);
        if (found >= 0) {
          columnId = column.id;
          index = found;
          break;
        }
      }
      if (!columnId) {
        if (delta < 0) return;
        for (const column of laneColumns) {
          const first = columns[column.id]?.[0];
          if (!first) continue;
          setSelectedId(first.id);
          document.querySelector(`[data-issue-id="${CSS.escape(first.id)}"]`)?.scrollIntoView({ block: "nearest" });
          return;
        }
        return;
      }
      const next = columns[columnId]?.[index + delta];
      if (!next) return;
      setSelectedId(next.id);
      document.querySelector(`[data-issue-id="${CSS.escape(next.id)}"]`)?.scrollIntoView({ block: "nearest" });
    }
    const cleanups = [
      registerShortcut(BOARD_SHORTCUTS.down, (event) => {
        if (blocked()) return;
        event.preventDefault();
        moveInColumn(1);
      }),
      registerShortcut(BOARD_SHORTCUTS.up, (event) => {
        if (blocked()) return;
        event.preventDefault();
        moveInColumn(-1);
      }),
      registerShortcut("enter", (event) => {
        if (blocked() || !selectedId) return;
        event.preventDefault();
        const issue = issuesRef.current.find((item) => item.id === selectedId);
        if (issue) router.push(`/issues/${displayKey(issue)}`);
      }),
      registerShortcut(BOARD_SHORTCUTS.status, (event) => {
        if (blocked(true) || !selectedId) return;
        event.preventDefault();
        const current = issuesRef.current.find((issue) => issue.id === selectedId);
        if (!current) return;
        const index = Math.max(0, columnDefs.findIndex((column) => column.id === columnIdFor(current, columnDefs)));
        const next = columnDefs[(index + 1) % columnDefs.length];
        if (next) void setState(current.id, next.id);
      }),
    ];
    laneColumns.slice(0, 9).forEach((column, index) => {
      cleanups.push(
        registerShortcut(String(index + 1), (event) => {
          if (blocked(true) || !selectedId) return;
          event.preventDefault();
          void setState(selectedId, column.id);
        }),
      );
    });
    return () => {
      for (const cleanup of cleanups) cleanup();
    };
  });

  return (
    <section className="flex min-h-0 flex-1 flex-col">
      <TopBar
        actions={
          <>
            <IconButton label="Search" onClick={openCommandMenu}>
              <Search />
            </IconButton>
            <Button size="sm" onClick={() => setComposer(true)} className="h-7 gap-1 px-2.5">
              <Plus className="h-3.5 w-3.5" />
              New issue
            </Button>
          </>
        }
      >
        {team && !initial.focus.viewId ? (
          <>
            <Crumb href={`/teams/${team.key}/home`}>
              <TeamMark name={team.name} color={team.color} />
              {team.name}
            </Crumb>
            <CrumbSep />
            <Crumb current>Issues</Crumb>
          </>
        ) : (
          <Crumb current>{initial.focus.title}</Crumb>
        )}
      </TopBar>
      <SubHeader
        actions={
          <>
            <Popover open={filterOpen} onOpenChange={setFilterOpen}>
              <PopoverTrigger asChild>
                <IconButton label="Filter" className={cn(filtersOn && "bg-accent text-foreground")}>
                  <ListFilter />
                </IconButton>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-72 p-2">
                <p className="px-1 pb-1.5 text-[11px] font-medium text-muted-foreground">Filters</p>
                <div className="flex flex-col gap-1.5">
                  <FilterPill
                    label="Board"
                    value={initial.focus.boardId ?? ""}
                    options={[{ value: "", label: "All boards" }, ...initial.boards.map((board) => ({ value: board.id, label: board.name }))]}
                    onSelect={(value) => router.push(value ? `/?board=${value}` : "/")}
                    onCreate={() => setBoardDialog(true)}
                    createLabel="New board"
                    className="w-full justify-between"
                  />
                  <FilterPill
                    label="Cycle"
                    value={cycleFilter}
                    options={[{ value: "all", label: "All cycles" }, { value: "none", label: "No cycle" }, ...cycles.map((cycle) => ({ value: cycle.id, label: cycle.name }))]}
                    onSelect={setCycleFilter}
                    className="w-full justify-between"
                  />
                  <FilterPill
                    label="Label"
                    value={labelFilter}
                    options={[{ value: "all", label: "All labels" }, ...labels.map((label) => ({ value: label.id, label: label.name, color: label.color }))]}
                    onSelect={setLabelFilter}
                    className="w-full justify-between"
                  />
                </div>
              </PopoverContent>
            </Popover>
            <Popover open={displayOpen} onOpenChange={setDisplayOpen}>
              <PopoverTrigger asChild>
                <IconButton label="Display">
                  <SlidersHorizontal />
                </IconButton>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-64 p-2">
                <p className="px-1 pb-1.5 text-[11px] font-medium text-muted-foreground">Layout</p>
                <ViewModeSwitcher value={viewPref.viewMode} onChange={viewPref.setViewMode} modes={["board", "gantt"]} showLabels />
                {crossBoard ? <StatusModeToggle value={viewPref.statusMode} onChange={viewPref.setStatusMode} className="mt-2" /> : null}
                <div className="my-2 h-px bg-border" />
                <div className="flex flex-col gap-1">
                  <Button
                    size="sm"
                    variant="outline"
                    className="justify-start"
                    onClick={() => {
                      void publishBoardAction().then((slug) => setPublished(`/p/${slug}`));
                    }}
                  >
                    Publish
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="justify-start"
                    onClick={() => {
                      setDisplayOpen(false);
                      setViewDialog(true);
                    }}
                  >
                    Save view
                  </Button>
                </div>
              </PopoverContent>
            </Popover>
          </>
        }
      >
        <div className="flex items-center gap-1" role="group" aria-label="Issue views">
          {(
            [
              ["active", "Active"],
              ["backlog", "Backlog"],
              ["all", "All issues"],
            ] as const
          ).map(([id, label]) => (
            <PillTab key={id} active={slice === id} onClick={() => setSlice(id)}>
              {label}
            </PillTab>
          ))}
        </div>
      </SubHeader>
      {error ? <p className="border-b border-destructive/40 bg-destructive/10 px-4 py-2 text-xs text-red-200">{error}</p> : null}
      {published ? <p className="border-b border-border px-4 py-2 text-xs text-muted-foreground">Public snapshot: {published}</p> : null}
      {ganttMode ? (
        <div className="flex min-h-0 flex-1 flex-col">
          <IssueGanttView
            issues={ganttIssues}
            workflowMap={workflowMap}
            statusMode={crossBoard ? viewPref.statusMode : "native"}
            nativeOrder={columnDefs.map((column) => column.name)}
            groupBy={(viewPref.groupBy as GanttGroupBy | null) ?? "status"}
            onGroupByChange={viewPref.setGroupBy}
            onOpen={(row) => {
              setSelectedId(row.id);
              router.push(`/issues/${row.key}`);
            }}
            onDueDateChange={(id, dueDate) => setIssues((current) => current.map((issue) => (issue.id === id ? { ...issue, dueDate } : issue)))}
          />
        </div>
      ) : (
      <div ref={boardScrollRef} className="min-h-0 flex-1 overflow-x-auto overflow-y-hidden px-3 py-2">
        {laneColumns.length === 0 ? <p className="px-2 py-8 text-[13px] text-muted-foreground">No statuses in this view</p> : null}
        <Kanban
          value={columns}
          onValueChange={applyColumnChange}
          getItemValue={(issue) => issue.id}
          onDragStart={() => {
            dragged.current = true;
            const pointer = { x: 0, y: 0 };
            const track = (event: PointerEvent) => {
              pointer.x = event.clientX;
              pointer.y = event.clientY;
            };
            let frame = 0;
            const tick = () => {
              if (pointer.x === 0 && pointer.y === 0) {
                frame = window.requestAnimationFrame(tick);
                return;
              }
              const scroller = boardScrollRef.current;
              if (scroller) {
                const rect = scroller.getBoundingClientRect();
                if (pointer.x < rect.left + 88) scroller.scrollLeft -= 18;
                else if (pointer.x > rect.right - 88) scroller.scrollLeft += 18;
              }
              const column = document.elementsFromPoint(pointer.x, pointer.y).map((node) => (node instanceof HTMLElement ? node.closest("[data-column-scroll]") : null)).find((node): node is HTMLElement => node instanceof HTMLElement);
              if (column) {
                const rect = column.getBoundingClientRect();
                if (pointer.y > 0 && pointer.y < rect.top + 56) column.scrollTop -= 14;
                else if (pointer.y > rect.bottom - 56) column.scrollTop += 14;
              }
              frame = window.requestAnimationFrame(tick);
            };
            frame = window.requestAnimationFrame(tick);
            window.addEventListener("pointermove", track);
            stopEdgeScroll.current = () => {
              window.cancelAnimationFrame(frame);
              window.removeEventListener("pointermove", track);
            };
          }}
          onDragEnd={() => {
            stopEdgeScroll.current?.();
            stopEdgeScroll.current = null;
            const pending = pendingMove.current;
            pendingMove.current = null;
            window.setTimeout(() => {
              dragged.current = false;
            }, 40);
            if (!pending) return;
            const target = columnDefs.find((column) => column.id === pending.columnId);
            const current = pending.previous.find((issue) => issue.id === pending.id);
            if (target?.isRelease && current && columnIdFor(current, columnDefs) !== pending.columnId) {
              setReleaseDate("");
              setReleasePrompt(pending);
              return;
            }
            void persistMove(pending.id, pending.columnId, pending.beforeId, pending.afterId, issuesRef.current, pending.previous);
          }}
          onDragCancel={() => {
            stopEdgeScroll.current?.();
            stopEdgeScroll.current = null;
            dragged.current = false;
            if (pendingMove.current) setIssues(pendingMove.current.previous);
            pendingMove.current = null;
          }}
        >
          <DiceBoard className="grid h-full items-stretch gap-2" style={{ gridTemplateColumns: `repeat(${Math.max(laneColumns.length, 1)}, minmax(240px, 1fr))`, minWidth: Math.max(laneColumns.length, 1) * 252 }}>
            {laneColumns.map((column) => {
              const fullIndex = columnDefs.findIndex((item) => item.id === column.id);
              const next = columnDefs[(fullIndex + 1) % columnDefs.length];
              return (
                <KanbanColumn key={column.id} value={column.id} className="h-full min-h-0 min-w-[240px] border-border/40 bg-muted/30 p-2 dark:bg-muted/20">
                  <div className="mb-1.5 flex shrink-0 items-center justify-between px-1">
                    <div className="flex min-w-0 items-center gap-1.5 text-[12px] font-medium">
                      <StatusIcon name={column.name} />
                      <span className="truncate text-foreground/90">{column.name}</span>
                      <span className="tabular-nums text-muted-foreground">{columns[column.id]?.length ?? 0}</span>
                    </div>
                    <button
                      type="button"
                      aria-label={`Add ${column.name} issue`}
                      onClick={() => void createIn(column.id)}
                      className="rounded p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div data-column-scroll className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto">
                    {(columns[column.id] ?? []).map((issue) => (
                      <KanbanItem key={issue.id} value={issue.id} asHandle>
                        <IssueCard
                          issue={issue}
                          issues={issues}
                          projects={projectById}
                          selected={selectedId === issue.id}
                          onOpen={() => {
                            if (dragged.current) return;
                            openIssue(issue);
                          }}
                          onAdvance={() => {
                            if (next) void setState(issue.id, next.id);
                          }}
                        />
                      </KanbanItem>
                    ))}
                  </div>
                </KanbanColumn>
              );
            })}
          </DiceBoard>
          <KanbanOverlay>
            {({ value }) => {
              const issue = issues.find((item) => item.id === value);
              if (!issue) return null;
              return (
                <div className="w-[260px]">
                  <IssueCard issue={issue} issues={issues} projects={projectById} selected={selectedId === issue.id} preview />
                </div>
              );
            }}
          </KanbanOverlay>
        </Kanban>
      </div>
      )}
      <TextDialog
        open={boardDialog}
        onOpenChange={setBoardDialog}
        title="New board"
        description="Boards group a team's issues. Ordering stays on the existing fractional ranks."
        label="Board name"
        confirm="Create board"
        onConfirm={async (name) => {
          const board = await createBoardAction({ name, teamId: initial.focus.teamId });
          router.push(`/?board=${board.id}`);
          router.refresh();
        }}
      />
      <TextDialog
        open={viewDialog}
        onOpenChange={setViewDialog}
        title="Save view"
        description="Saves the current board, team, project, and assignee focus."
        label="View name"
        confirm="Save"
        onConfirm={async (name) => {
          const view = await createViewAction({
            name,
            boardId: initial.focus.boardId,
            teamId: initial.focus.teamId,
            projectId: initial.focus.projectId,
            assigneeId: initial.focus.assigneeId,
          });
          router.push(`/?view=${view.id}`);
          router.refresh();
        }}
      />
      <NewIssueDialog
        open={composer}
        onOpenChange={setComposer}
        teamId={initial.focus.teamId}
        boardId={initial.focus.boardId}
        projectId={initial.focus.projectId}
        state="Backlog"
        actorName="you"
      />
      <Dialog
        open={Boolean(releasePrompt)}
        onOpenChange={(open) => {
          if (open) return;
          if (releasePrompt) setIssues(releasePrompt.previous);
          setReleasePrompt(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Release date</DialogTitle>
            <DialogDescription>Optional. Leave it blank to move the issue without a date.</DialogDescription>
          </DialogHeader>
          <input type="date" value={releaseDate} onChange={(event) => setReleaseDate(event.target.value)} className="h-8 rounded-md border border-border bg-card px-2 text-xs" />
          <DialogFooter>
            <Button
              type="button"
              size="sm"
              onClick={() => {
                const pending = releasePrompt;
                if (!pending) return;
                setReleasePrompt(null);
                void persistMove(pending.id, pending.columnId, pending.beforeId, pending.afterId, issuesRef.current, pending.previous, releaseDate || null);
              }}
            >
              Move
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}

function TeamMark({ name, color }: { name: string; color: string }) {
  return (
    <span className="flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[4px] text-[10px] font-semibold text-white" style={{ background: color || "#5e6ad2" }}>
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}

function IssueCard({
  issue,
  issues,
  projects,
  selected,
  onOpen,
  onAdvance,
  preview = false,
}: {
  issue: BoardIssue;
  issues: BoardIssue[];
  projects: Map<string, ProjectItem>;
  selected: boolean;
  onOpen?: () => void;
  onAdvance?: () => void;
  /** Drag preview. It is not a second copy of the card on the board. */
  preview?: boolean;
}) {
  const nameOf = useDisplayName();
  const assignee = issue.assigneeId ? nameOf({ name: issue.assigneeName, email: issue.assigneeEmail }) : "Unassigned";
  const priority = PRIORITY_ICON[issue.priority] ?? PRIORITY_ICON.none!;
  const PriorityIcon = priority.icon;
  const project = issue.projectId ? projects.get(issue.projectId) : undefined;
  const parentTitle = issue.parentTitle ?? (issue.parentId ? issues.find((item) => item.id === issue.parentId)?.title ?? null : null);
  const progress = issue.subIssueTotal != null ? { done: issue.subIssueDone ?? 0, total: issue.subIssueTotal } : childProgress(issue.id, issues);
  const due = dueTone(issue.dueDate);
  const statusName = issue.workflowStateName ?? issue.state;
  return (
    <article
      data-issue-id={preview ? undefined : issue.id}
      onClick={onOpen}
      className={cn(
        "rounded-md border bg-card px-2 py-1.5",
        onOpen && "group cursor-pointer",
        selected ? "border-primary/25 bg-accent/70 ring-1 ring-primary/25" : "border-border/40 hover:border-border/70 hover:bg-accent/40",
      )}
    >
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="shrink-0 font-mono text-[11px] tabular-nums text-muted-foreground">{displayKey(issue)}</span>
            {parentTitle ? <span className="truncate text-[11px] text-muted-foreground/80">{parentTitle}</span> : null}
          </div>
          <h2 className="mt-1 flex items-start gap-1.5 text-[13px] font-medium leading-[18px] text-foreground">
            <StatusIcon name={statusName} className="mt-0.5" />
            <span className="line-clamp-2 min-w-0">{issue.title}</span>
          </h2>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {onAdvance ? (
            <button
              type="button"
              aria-label="Advance status"
              className="invisible rounded p-0.5 text-muted-foreground hover:bg-background hover:text-foreground group-hover:visible"
              onPointerDown={(event) => event.stopPropagation()}
              onClick={(event) => {
                event.stopPropagation();
                onAdvance();
              }}
            >
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          ) : null}
          {issue.assigneeId ? (
            <Initials name={assignee} url={issue.assigneeAvatarUrl} size={20} />
          ) : (
            <span title="Unassigned" aria-label="Unassigned" className="inline-flex h-5 w-5 rounded-full border border-dashed border-muted-foreground/50" />
          )}
        </div>
      </div>
      <div className="mt-1.5 flex flex-wrap items-center gap-1">
        <PriorityIcon className={cn("h-3.5 w-3.5 shrink-0", priority.className)} aria-label={`Priority ${issue.priority}`} />
        {issue.dueDate && due !== "none" ? (
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded px-1 text-[11px] tabular-nums",
              due === "overdue" && "bg-[#eb5757]/15 text-[#eb5757]",
              due === "soon" && "bg-[#f2994a]/15 text-[#f2994a]",
              due === "later" && "text-muted-foreground",
            )}
          >
            <CalendarDays className="h-3 w-3" />
            {createdLabel(issue.dueDate)}
          </span>
        ) : null}
        {issue.projectName ? (
          <span className="inline-flex max-w-[9.5rem] items-center gap-1 rounded-full bg-muted/80 px-1.5 py-px text-[11px] text-foreground/80">
            <ProjectGlyph icon={project?.icon} color={projectAccent(project?.id ?? issue.projectId ?? issue.id, project?.color, project?.icon)} size={12} />
            <span className="truncate">{issue.projectName}</span>
          </span>
        ) : null}
        {issue.labels.slice(0, 3).map((label) => (
          <span key={label.id} className="inline-flex max-w-[7.5rem] items-center gap-1 rounded-full border border-border/50 bg-muted/40 px-1.5 py-px text-[10px] text-foreground/80">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: label.color }} />
            <span className="truncate">{label.name}</span>
          </span>
        ))}
        {issue.labels.length > 3 ? <span className="text-[10px] tabular-nums text-muted-foreground">+{issue.labels.length - 3}</span> : null}
        {progress.total > 0 ? (
          <span className="text-[11px] tabular-nums text-muted-foreground" title={`${progress.done} of ${progress.total} sub-issues done`}>
            {progress.done}/{progress.total}
          </span>
        ) : null}
        {issue.prCount ? (
          <span className="inline-flex items-center gap-0.5 text-[11px] tabular-nums text-muted-foreground" title={`${issue.prCount} linked pull ${issue.prCount === 1 ? "request" : "requests"}`}>
            <GitPullRequest className="h-3 w-3 text-[#4cb782]" />
            {issue.prCount}
          </span>
        ) : null}
        {issue.cycleName ? <span className="max-w-[7rem] truncate text-[11px] text-muted-foreground">{issue.cycleName}</span> : null}
      </div>
      <p className="mt-1.5 text-[11px] text-muted-foreground/75">Created {createdLabel(issue.createdAt)}</p>
    </article>
  );
}

function FilterPill({
  label,
  value,
  options,
  onSelect,
  onCreate,
  createLabel,
  className,
}: {
  label: string;
  value: string;
  options: { value: string; label: string; color?: string }[];
  onSelect: (value: string) => void;
  onCreate?: () => void;
  createLabel?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const current = options.find((option) => option.value === value);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" className={cn("inline-flex h-7 items-center gap-1.5 rounded-md border border-border bg-card px-2 text-xs text-muted-foreground hover:bg-accent hover:text-foreground", className)}>
          <span className="text-muted-foreground">{label}</span>
          <span className="max-w-32 truncate text-foreground">{current?.label ?? "Any"}</span>
          <ChevronDown className="h-3 w-3" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-56 p-0">
        <Command>
          <CommandInput placeholder={`Filter ${label.toLowerCase()}`} />
          <CommandList>
            <CommandEmpty>No matches</CommandEmpty>
            <CommandGroup>
              {options.map((option) => (
                <CommandRow
                  key={option.value || "all"}
                  value={option.label}
                  onSelect={() => {
                    onSelect(option.value);
                    setOpen(false);
                  }}
                >
                  {option.color ? <span className="h-2 w-2 rounded-full" style={{ background: option.color }} /> : null}
                  <span className="truncate">{option.label}</span>
                  {option.value === value ? <span className="ml-auto text-[10px] text-muted-foreground">Current</span> : null}
                </CommandRow>
              ))}
            </CommandGroup>
          </CommandList>
          {onCreate ? (
            <button
              type="button"
              className="flex w-full items-center gap-2 border-t border-border px-3 py-2 text-left text-sm text-muted-foreground hover:bg-accent hover:text-foreground"
              onClick={() => {
                setOpen(false);
                onCreate();
              }}
            >
              <Plus className="h-3.5 w-3.5" />
              {createLabel}
            </button>
          ) : null}
        </Command>
      </PopoverContent>
    </Popover>
  );
}

function TextDialog({
  open,
  onOpenChange,
  title,
  description,
  label,
  confirm,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  label: string;
  confirm: string;
  onConfirm: (value: string) => Promise<void>;
}) {
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!open) return;
    setValue("");
    setError(null);
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            const name = value.trim();
            if (!name) return;
            setPending(true);
            setError(null);
            void onConfirm(name)
              .then(() => onOpenChange(false))
              .catch((cause: unknown) => {
                setError(cause instanceof Error ? cause.message : "Could not save");
              })
              .finally(() => setPending(false));
          }}
        >
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            {label}
            <input
              value={value}
              onChange={(event) => setValue(event.target.value)}
              required
              autoFocus
              className="h-8 rounded-md border border-border bg-card px-2 text-sm text-foreground outline-none focus:ring-1 focus:ring-ring"
            />
          </label>
          {error ? <p className="text-xs text-red-300">{error}</p> : null}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {confirm}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
