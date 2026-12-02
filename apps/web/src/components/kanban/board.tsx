"use client";

import { WORKFLOW_STATES, categoryToLegacyState, displayIssueKey, type WorkflowState } from "@cline/config/constants";
import { generateKeyBetween } from "@cline/helpers/fractional-index";
import { BOARD_SHORTCUTS, registerShortcut } from "@cline/helpers/keyboard";
import {
  Avatar,
  AvatarFallback,
  Badge,
  Button,
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem as CommandRow,
  CommandList,
  CommandPalette,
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
  type PaletteCommand,
} from "@cline/ui";
import type { BoardData, BoardIssue, SearchHit } from "@cline/db";
import { ArrowRight, ChevronDown, Circle, CircleCheck, CircleDashed, CircleDot, FileText, Minus, Plug, Plus, Search, SignalHigh, SignalLow, SignalMedium, TriangleAlert, type LucideIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { NewIssueDialog } from "@/components/issues/new-issue-dialog";
import { useDisplayName } from "@/components/providers/preferences-provider";
import { createBoardAction, createIssueAction, createViewAction, getIssueAction, moveIssueAction, publishBoardAction, searchWorkspaceAction } from "@/lib/actions";

const STATE_ICON: Record<WorkflowState, { icon: LucideIcon; className: string }> = {
  Backlog: { icon: CircleDashed, className: "text-zinc-400" },
  Todo: { icon: Circle, className: "text-blue-400" },
  "In Progress": { icon: CircleDot, className: "text-amber-400" },
  Done: { icon: CircleCheck, className: "text-emerald-400" },
};

const PRIORITY_ICON: Record<string, { icon: LucideIcon; className: string }> = {
  urgent: { icon: TriangleAlert, className: "text-orange-400" },
  high: { icon: SignalHigh, className: "text-red-400" },
  medium: { icon: SignalMedium, className: "text-amber-300" },
  low: { icon: SignalLow, className: "text-blue-300" },
  none: { icon: Minus, className: "text-muted-foreground" },
};

function personInitials(name: string | null, email: string | null): string {
  const source = (name || email || "").trim();
  if (!source) return "–";
  const parts = source.split(/[\s@._-]+/).filter(Boolean);
  return (`${parts[0]?.[0] ?? ""}${parts[1]?.[0] ?? ""}` || source.slice(0, 1)).toUpperCase();
}

type BoardColumn = { id: string; name: string; legacy: WorkflowState; isRelease: boolean; color: string };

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
  for (const column of columns) grouped[column.id] = [];
  for (const issue of issues) {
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
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [cycleFilter, setCycleFilter] = useState("all");
  const [labelFilter, setLabelFilter] = useState("all");
  const [error, setError] = useState<string | null>(null);
  const [published, setPublished] = useState<string | null>(null);
  const [boardDialog, setBoardDialog] = useState(false);
  const [viewDialog, setViewDialog] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState("");
  const [searchHits, setSearchHits] = useState<SearchHit[]>([]);
  const [searching, setSearching] = useState(false);
  const search = useSearchParams();
  const issueParam = search.get("issue");
  const paletteParam = search.get("palette");
  const composeParam = search.get("compose");
  const dragged = useRef(false);
  const issuesRef = useRef(issues);
  issuesRef.current = issues;
  const [releasePrompt, setReleasePrompt] = useState<{ id: string; columnId: string; beforeId: string | null; afterId: string | null; previous: BoardIssue[] } | null>(null);
  const [releaseDate, setReleaseDate] = useState("");
  const columnDefs = useMemo(() => columnsFor(initial), [initial]);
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
        return true;
      }),
    [issues, cycleFilter, labelFilter],
  );
  const columns = useMemo(() => groupIssues(visible, columnDefs), [visible, columnDefs]);
  const selected = issues.find((issue) => issue.id === selectedId) ?? null;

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
      if (saved) setIssues((current) => current.map((issue) => (issue.id === saved.id ? saved : issue)));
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
    if (paletteParam) setPaletteOpen(true);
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

  useEffect(() => {
    if (!paletteOpen) return;
    const query = paletteQuery.trim();
    if (!query) {
      setSearchHits([]);
      setSearching(false);
      return;
    }
    let stale = false;
    setSearching(true);
    const handle = window.setTimeout(() => {
      void searchWorkspaceAction(query)
        .then((hits) => {
          if (!stale) setSearchHits(hits);
        })
        .catch(() => {
          if (!stale) setSearchHits([]);
        })
        .finally(() => {
          if (!stale) setSearching(false);
        });
    }, 160);
    return () => {
      stale = true;
      window.clearTimeout(handle);
    };
  }, [paletteOpen, paletteQuery]);

  useEffect(() => {
    const onPalette = () => setPaletteOpen(true);
    const onCompose = () => setComposer(true);
    window.addEventListener("cline:open-palette", onPalette);
    window.addEventListener("cline:compose", onCompose);
    return () => {
      window.removeEventListener("cline:open-palette", onPalette);
      window.removeEventListener("cline:compose", onCompose);
    };
  }, []);

  useEffect(() => {
    function blocked(ignoreSheet = false) {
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
      for (const column of columnDefs) {
        const found = (columns[column.id] ?? []).findIndex((issue) => issue.id === selectedId);
        if (found >= 0) {
          columnId = column.id;
          index = found;
          break;
        }
      }
      if (!columnId) {
        if (delta < 0) return;
        for (const column of columnDefs) {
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
      registerShortcut(BOARD_SHORTCUTS.palette, (event) => {
        event.preventDefault();
        setPaletteOpen((value) => !value);
      }),
      registerShortcut(BOARD_SHORTCUTS.create, (event) => {
        if (blocked()) return;
        event.preventDefault();
        setComposer(true);
      }),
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
    columnDefs.slice(0, 9).forEach((column, index) => {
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

  const actionCommands: PaletteCommand[] = [
    { id: "new", label: "New issue", shortcut: "C", group: "Issues", icon: <Plus className="h-3.5 w-3.5" />, onSelect: () => setComposer(true) },
    {
      id: "mcp",
      label: "Run MCP tool…",
      group: "Issues",
      icon: <Plug className="h-3.5 w-3.5" />,
      onSelect: () => {
        if (selected) router.push(`/issues/${displayKey(selected)}?mcp=1`);
        else router.push("/settings/account/connections");
      },
    },
    { id: "docs", label: "Go to documents", group: "Navigate", icon: <FileText className="h-3.5 w-3.5" />, onSelect: () => router.push("/docs") },
    { id: "search-page", label: "Open search", group: "Navigate", icon: <Search className="h-3.5 w-3.5" />, onSelect: () => router.push("/search") },
    ...columnDefs.slice(0, 9).map((column, index) => {
      const status = STATE_ICON[column.legacy];
      const StatusIcon = status.icon;
      return {
        id: `state-${column.id}`,
        label: selected ? `Set ${displayKey(selected)} to ${column.name}` : `Create in ${column.name}`,
        shortcut: String(index + 1),
        group: "Status",
        icon: <StatusIcon className={cn("h-3.5 w-3.5", status.className)} />,
        onSelect: () => {
          if (selected) void setState(selected.id, column.id);
          else void createIn(column.id);
        },
      };
    }),
  ];
  const searchCommands: PaletteCommand[] = searchHits.map((hit) => ({
    id: `${hit.kind}-${hit.id}`,
    label: hit.title,
    hint: hit.kind === "issue" ? (hit.key ?? "Issue") : "Doc",
    group: hit.kind === "issue" ? "Issues" : "Documents",
    icon: hit.kind === "issue" ? <Circle className="h-3.5 w-3.5" /> : <FileText className="h-3.5 w-3.5" />,
    onSelect: () => {
      if (hit.kind === "doc") {
        router.push(`/docs/${hit.id}`);
        return;
      }
      if (hit.key) {
        router.push(`/issues/${hit.key}`);
        return;
      }
      const existing = issuesRef.current.find((issue) => issue.id === hit.id);
      if (existing) {
        openIssue(existing);
        return;
      }
      void getIssueAction(hit.id).then((issue) => {
        if (!issue) return;
        openIssue(issue);
      });
    },
  }));
  const commands = paletteQuery.trim() ? searchCommands : actionCommands;

  return (
    <section className="flex min-h-screen flex-col">
      <header className="flex h-12 items-center justify-between gap-3 border-b border-border px-4">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <h1 className="text-sm font-medium">{initial.focus.title}</h1>
          <FilterPill
            label="Board"
            value={initial.focus.boardId ?? ""}
            options={[{ value: "", label: "All boards" }, ...initial.boards.map((board) => ({ value: board.id, label: board.name }))]}
            onSelect={(value) => router.push(value ? `/?board=${value}` : "/")}
            onCreate={() => setBoardDialog(true)}
            createLabel="New board"
          />
          <FilterPill
            label="Cycle"
            value={cycleFilter}
            options={[{ value: "all", label: "All cycles" }, { value: "none", label: "No cycle" }, ...cycles.map((cycle) => ({ value: cycle.id, label: cycle.name }))]}
            onSelect={setCycleFilter}
          />
          <FilterPill
            label="Label"
            value={labelFilter}
            options={[{ value: "all", label: "All labels" }, ...labels.map((label) => ({ value: label.id, label: label.name, color: label.color }))]}
            onSelect={setLabelFilter}
          />
        </div>
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" onClick={() => setPaletteOpen(true)}>
            Search
            <span className="text-muted-foreground">⌘K</span>
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              void publishBoardAction().then((slug) => setPublished(`/p/${slug}`));
            }}
          >
            Publish
          </Button>
          <Button size="sm" variant="outline" onClick={() => setViewDialog(true)}>
            Save view
          </Button>
          <Button size="sm" onClick={() => setComposer(true)}>
            New issue
          </Button>
        </div>
      </header>
      {error ? <p className="border-b border-destructive/40 bg-destructive/10 px-4 py-2 text-xs text-red-200">{error}</p> : null}
      {published ? <p className="border-b border-border px-4 py-2 text-xs text-muted-foreground">Public snapshot: {published}</p> : null}
      <div className="min-h-0 flex-1 overflow-x-auto p-4">
        <Kanban
          value={columns}
          onValueChange={applyColumnChange}
          getItemValue={(issue) => issue.id}
          onDragStart={() => {
            dragged.current = true;
          }}
          onDragEnd={() => {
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
            dragged.current = false;
            if (pendingMove.current) setIssues(pendingMove.current.previous);
            pendingMove.current = null;
          }}
        >
          <DiceBoard className="grid h-full auto-rows-fr items-start gap-3" style={{ gridTemplateColumns: `repeat(${Math.max(columnDefs.length, 1)}, minmax(240px, 1fr))` }}>
            {columnDefs.map((column, index) => {
              const status = STATE_ICON[column.legacy];
              const StatusIcon = status.icon;
              const next = columnDefs[(index + 1) % columnDefs.length];
              return (
                <KanbanColumn key={column.id} value={column.id} className="min-h-[70vh] min-w-[240px] border-border/70 bg-muted/30 dark:bg-sidebar">
                  <div className="mb-1 flex items-center justify-between px-0.5">
                    <div className="flex items-center gap-1.5 text-xs font-medium">
                      <StatusIcon className={cn("h-3.5 w-3.5", status.className)} style={column.color ? { color: column.color } : undefined} />
                      <span>{column.name}</span>
                      <Badge variant="outline">{columns[column.id]?.length ?? 0}</Badge>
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
                  <div className="flex flex-col gap-2">
                    {(columns[column.id] ?? []).map((issue) => (
                      <KanbanItem key={issue.id} value={issue.id} asHandle>
                        <IssueCard
                          issue={issue}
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
                  <IssueCard issue={issue} selected={selectedId === issue.id} />
                </div>
              );
            }}
          </KanbanOverlay>
        </Kanban>
      </div>
      <CommandPalette
        open={paletteOpen}
        onOpenChange={(next) => {
          setPaletteOpen(next);
          if (!next) setPaletteQuery("");
        }}
        commands={commands}
        onQueryChange={setPaletteQuery}
        shouldFilter={!paletteQuery.trim()}
        loading={searching}
        placeholder="Search issues, docs, and commands"
      />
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

function IssueCard({
  issue,
  selected,
  onOpen,
  onAdvance,
}: {
  issue: BoardIssue;
  selected: boolean;
  onOpen?: () => void;
  onAdvance?: () => void;
}) {
  const nameOf = useDisplayName();
  const assignee = issue.assigneeId ? nameOf({ name: issue.assigneeName, email: issue.assigneeEmail }) : "Unassigned";
  const priority = PRIORITY_ICON[issue.priority] ?? PRIORITY_ICON.none!;
  const PriorityIcon = priority.icon;
  return (
    <article
      data-issue-id={issue.id}
      onClick={onOpen}
      className={cn(
        "rounded-md border bg-background px-2.5 py-2 shadow-sm",
        onOpen && "group cursor-pointer",
        selected ? "border-primary/60 bg-accent shadow-[inset_2px_0_0_0_hsl(var(--primary))] ring-1 ring-primary/45" : "border-border hover:bg-accent/40",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[10px] tracking-tight text-muted-foreground">{displayKey(issue)}</span>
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
      </div>
      <h2 className="mt-0.5 line-clamp-2 text-[13px] font-medium leading-snug">{issue.title}</h2>
      <div className="mt-2 flex items-center gap-1.5">
        <PriorityIcon className={cn("h-3.5 w-3.5 shrink-0", priority.className)} aria-label={`Priority ${issue.priority}`} />
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
          {issue.labels.slice(0, 3).map((label) => (
            <span key={label.id} className="inline-flex max-w-full items-center gap-1 rounded-full bg-secondary px-1.5 py-0.5 text-[10px] text-secondary-foreground">
              <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: label.color }} />
              <span className="truncate">{label.name}</span>
            </span>
          ))}
          {issue.cycleName ? <Badge variant="outline">{issue.cycleName}</Badge> : null}
        </div>
        <Avatar className="h-5 w-5" title={assignee}>
          <AvatarFallback>{personInitials(issue.assigneeName, issue.assigneeEmail)}</AvatarFallback>
        </Avatar>
      </div>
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
}: {
  label: string;
  value: string;
  options: { value: string; label: string; color?: string }[];
  onSelect: (value: string) => void;
  onCreate?: () => void;
  createLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const current = options.find((option) => option.value === value);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" className="inline-flex h-7 items-center gap-1.5 rounded-md border border-border bg-card px-2 text-xs text-muted-foreground hover:bg-accent hover:text-foreground">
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
