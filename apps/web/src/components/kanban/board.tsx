"use client";

import { WORKFLOW_STATES, issueKey, type WorkflowState } from "@cline/config/constants";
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
  Drawer,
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
import type { BoardData, BoardIssue, BoardItem, BoardLabel, ProjectItem, SearchHit, TeamItem } from "@cline/db";
import { ArrowRight, ChevronDown, Circle, CircleCheck, CircleDashed, CircleDot, FileText, FolderKanban, Hash, Minus, Plus, Repeat, Search, SignalHigh, SignalLow, SignalMedium, SquareKanban, Tag, TriangleAlert, UserRound, Users, type LucideIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useDisplayName } from "@/components/providers/preferences-provider";
import {
  createBoardAction,
  createCycleAction,
  createIssueAction,
  createLabelAction,
  createViewAction,
  getIssueAction,
  moveIssueAction,
  publishBoardAction,
  searchWorkspaceAction,
  setIssueLabelsAction,
  updateIssueAction,
} from "@/lib/actions";
import { IssueComments } from "./issue-comments";
import { IssueDescription } from "./issue-description";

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

function groupIssues(issues: BoardIssue[]): Record<WorkflowState, BoardIssue[]> {
  const columns = {
    Backlog: [],
    Todo: [],
    "In Progress": [],
    Done: [],
  } as Record<WorkflowState, BoardIssue[]>;
  for (const issue of issues) columns[issue.state].push(issue);
  for (const state of WORKFLOW_STATES) {
    columns[state].sort((a, b) => (a.rank < b.rank ? -1 : a.rank > b.rank ? 1 : 0));
  }
  return columns;
}

function displayKey(issue: BoardIssue): string {
  return issue.teamKey ? `${issue.teamKey}-${issue.number}` : issueKey(issue.number);
}

export function KanbanBoard({ initial }: { initial: BoardData }) {
  const router = useRouter();
  const [issues, setIssues] = useState(initial.issues);
  const [cycles, setCycles] = useState(initial.cycles);
  const [labels, setLabels] = useState(initial.labels);
  const [members] = useState(initial.members);
  const [selectedId, setSelectedId] = useState<string | null>(initial.issues[0]?.id ?? null);
  const [open, setOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [cycleFilter, setCycleFilter] = useState("all");
  const [labelFilter, setLabelFilter] = useState("all");
  const [error, setError] = useState<string | null>(null);
  const [published, setPublished] = useState<string | null>(null);
  const [boardDialog, setBoardDialog] = useState(false);
  const [viewDialog, setViewDialog] = useState(false);
  const [spotlightId, setSpotlightId] = useState<string | null>(null);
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
  const pendingMove = useRef<{
    id: string;
    state: WorkflowState;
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
        if (issue.id === spotlightId) return true;
        if (cycleFilter === "none" && issue.cycleId) return false;
        if (cycleFilter !== "all" && cycleFilter !== "none" && issue.cycleId !== cycleFilter) return false;
        if (labelFilter !== "all" && !issue.labels.some((label) => label.id === labelFilter)) return false;
        return true;
      }),
    [issues, cycleFilter, labelFilter, spotlightId],
  );
  const columns = useMemo(() => groupIssues(visible), [visible]);
  const selected = issues.find((issue) => issue.id === selectedId) ?? null;

  function revealIssue(id: string) {
    setSpotlightId(id);
    setSelectedId(id);
    setOpen(true);
    window.requestAnimationFrame(() => {
      document.querySelector(`[data-issue-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: "nearest" });
    });
  }

  async function persistMove(id: string, state: WorkflowState, beforeId: string | null, afterId: string | null, optimistic: BoardIssue[], previous: BoardIssue[]) {
    setIssues(optimistic);
    try {
      const saved = await moveIssueAction({ id, state, beforeId, afterId });
      if (saved) {
        setIssues((current) => current.map((issue) => (issue.id === saved.id ? saved : issue)));
      }
      router.refresh();
    } catch (cause) {
      setIssues(previous);
      setError(cause instanceof Error ? cause.message : "Could not move the issue");
    }
  }

  function applyColumnChange(next: Record<WorkflowState, BoardIssue[]>) {
    const priorPositions = new Map<string, { state: WorkflowState; index: number }>();
    for (const state of WORKFLOW_STATES) {
      columns[state].forEach((issue, index) => priorPositions.set(issue.id, { state, index }));
    }
    const moves: { id: string; state: WorkflowState; index: number }[] = [];
    for (const state of WORKFLOW_STATES) {
      next[state].forEach((issue, index) => {
        const prior = priorPositions.get(issue.id);
        if (!prior || prior.state !== state || prior.index !== index) moves.push({ id: issue.id, state, index });
      });
    }
    const move = moves[0];
    if (!move) return;
    const column = next[move.state];
    const before = column[move.index - 1];
    const after = column[move.index + 1];
    const baseline = pendingMove.current?.previous ?? issuesRef.current;
    const rank = generateKeyBetween(before?.rank ?? null, after?.rank ?? null);
    const optimistic = baseline.map((issue) => (issue.id === move.id ? { ...issue, state: move.state, rank } : issue));
    setIssues(optimistic);
    pendingMove.current = { id: move.id, state: move.state, beforeId: before?.id ?? null, afterId: after?.id ?? null, previous: baseline };
  }

  async function createIn(state: WorkflowState) {
    try {
      const issue = await createIssueAction({
        state,
        boardId: initial.focus.boardId,
        teamId: initial.focus.teamId,
        projectId: initial.focus.projectId,
      });
      setIssues((current) => [...current, issue]);
      setSelectedId(issue.id);
      setOpen(true);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not create the issue");
    }
  }

  async function setState(id: string, state: WorkflowState) {
    const column = columns[state].filter((issue) => issue.id !== id);
    const before = column[column.length - 1];
    const rank = generateKeyBetween(before?.rank ?? null, null);
    const previous = issuesRef.current;
    const optimistic = previous.map((issue) => (issue.id === id ? { ...issue, state, rank } : issue));
    await persistMove(id, state, before?.id ?? null, null, optimistic, previous);
  }

  useEffect(() => {
    if (paletteParam) setPaletteOpen(true);
  }, [paletteParam]);

  useEffect(() => {
    if (!composeParam) return;
    const state = issuesRef.current.find((issue) => issue.id === selectedId)?.state ?? "Backlog";
    void createIn(state);
  }, [composeParam]);

  useEffect(() => {
    if (!issueParam) return;
    let cancelled = false;
    const existing = issuesRef.current.find((issue) => issue.id === issueParam);
    if (existing) {
      setSpotlightId(issueParam);
      setSelectedId(issueParam);
      setOpen(true);
      return;
    }
    void getIssueAction(issueParam).then((issue) => {
      if (cancelled || !issue) return;
      setIssues((current) => (current.some((item) => item.id === issue.id) ? current : [issue, ...current]));
      setSpotlightId(issue.id);
      setSelectedId(issue.id);
      setOpen(true);
    });
    return () => {
      cancelled = true;
    };
  }, [issueParam]);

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
    const onCompose = () => {
      const state = issuesRef.current.find((issue) => issue.id === selectedId)?.state ?? "Backlog";
      void createIn(state);
    };
    window.addEventListener("cline:open-palette", onPalette);
    window.addEventListener("cline:compose", onCompose);
    return () => {
      window.removeEventListener("cline:open-palette", onPalette);
      window.removeEventListener("cline:compose", onCompose);
    };
  }, [selectedId]);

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
      let columnState: WorkflowState | null = null;
      let index = -1;
      for (const state of WORKFLOW_STATES) {
        const found = columns[state].findIndex((issue) => issue.id === selectedId);
        if (found >= 0) {
          columnState = state;
          index = found;
          break;
        }
      }
      if (!columnState) {
        if (delta < 0) return;
        for (const state of WORKFLOW_STATES) {
          const first = columns[state][0];
          if (!first) continue;
          setSelectedId(first.id);
          document.querySelector(`[data-issue-id="${CSS.escape(first.id)}"]`)?.scrollIntoView({ block: "nearest" });
          return;
        }
        return;
      }
      const next = columns[columnState][index + delta];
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
        const state = issuesRef.current.find((issue) => issue.id === selectedId)?.state ?? "Backlog";
        void createIn(state);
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
        setOpen(true);
      }),
      registerShortcut(BOARD_SHORTCUTS.status, (event) => {
        if (blocked(true) || !selectedId) return;
        event.preventDefault();
        const current = issuesRef.current.find((issue) => issue.id === selectedId);
        if (!current) return;
        const index = WORKFLOW_STATES.indexOf(current.state);
        const next = WORKFLOW_STATES[(index + 1) % WORKFLOW_STATES.length] ?? "Todo";
        void setState(current.id, next);
      }),
    ];
    WORKFLOW_STATES.forEach((state, index) => {
      cleanups.push(
        registerShortcut(String(index + 1), (event) => {
          if (blocked(true) || !selectedId) return;
          event.preventDefault();
          void setState(selectedId, state);
        }),
      );
    });
    return () => {
      for (const cleanup of cleanups) cleanup();
    };
  });

  const actionCommands: PaletteCommand[] = [
    { id: "new", label: "New issue", shortcut: "C", group: "Issues", icon: <Plus className="h-3.5 w-3.5" />, onSelect: () => void createIn("Backlog") },
    { id: "docs", label: "Go to documents", group: "Navigate", icon: <FileText className="h-3.5 w-3.5" />, onSelect: () => router.push("/docs") },
    { id: "search-page", label: "Open search", group: "Navigate", icon: <Search className="h-3.5 w-3.5" />, onSelect: () => router.push("/search") },
    ...WORKFLOW_STATES.map((state) => {
      const status = STATE_ICON[state];
      const StatusIcon = status.icon;
      return {
        id: `state-${state}`,
        label: selected ? `Set ${displayKey(selected)} to ${state}` : `Create in ${state}`,
        shortcut: String(WORKFLOW_STATES.indexOf(state) + 1),
        group: "Status",
        icon: <StatusIcon className={cn("h-3.5 w-3.5", status.className)} />,
        onSelect: () => {
          if (selected) void setState(selected.id, state);
          else void createIn(state);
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
      const existing = issuesRef.current.find((issue) => issue.id === hit.id);
      if (existing) {
        revealIssue(existing.id);
        return;
      }
      void getIssueAction(hit.id).then((issue) => {
        if (!issue) return;
        setIssues((current) => (current.some((item) => item.id === issue.id) ? current : [issue, ...current]));
        revealIssue(issue.id);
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
          <Button size="sm" onClick={() => void createIn("Backlog")}>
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
            void persistMove(pending.id, pending.state, pending.beforeId, pending.afterId, issuesRef.current, pending.previous);
          }}
          onDragCancel={() => {
            dragged.current = false;
            if (pendingMove.current) setIssues(pendingMove.current.previous);
            pendingMove.current = null;
          }}
        >
          <DiceBoard className="grid h-full auto-rows-fr grid-cols-4 items-start gap-3">
            {WORKFLOW_STATES.map((state) => {
              const status = STATE_ICON[state];
              const StatusIcon = status.icon;
              return (
                <KanbanColumn key={state} value={state} className="min-h-[70vh] border-border/70 bg-muted/30 dark:bg-sidebar">
                  <div className="mb-1 flex items-center justify-between px-0.5">
                    <div className="flex items-center gap-1.5 text-xs font-medium">
                      <StatusIcon className={cn("h-3.5 w-3.5", status.className)} />
                      <span>{state}</span>
                      <Badge variant="outline">{columns[state].length}</Badge>
                    </div>
                    <button
                      type="button"
                      aria-label={`Add ${state} issue`}
                      onClick={() => void createIn(state)}
                      className="rounded p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="flex flex-col gap-2">
                    {columns[state].map((issue) => (
                      <KanbanItem key={issue.id} value={issue.id} asHandle>
                        <IssueCard
                          issue={issue}
                          selected={selectedId === issue.id}
                          onOpen={() => {
                            if (dragged.current) return;
                            setSelectedId(issue.id);
                            setOpen(true);
                          }}
                          onAdvance={() => {
                            const index = WORKFLOW_STATES.indexOf(issue.state);
                            const next = WORKFLOW_STATES[(index + 1) % WORKFLOW_STATES.length] ?? "Todo";
                            void setState(issue.id, next);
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
      <Drawer open={open} onOpenChange={setOpen} title={selected ? displayKey(selected) : "Issue"} className="max-w-2xl">
        {selected ? (
          <IssueForm
            issue={selected}
            cycles={cycles}
            labels={labels}
            members={members}
            boards={initial.boards}
            teams={initial.teams}
            projects={initial.projects}
            onChange={(issue) => setIssues((current) => current.map((item) => (item.id === issue.id ? issue : item)))}
            onCycle={async (name) => {
              const cycle = await createCycleAction(name);
              setCycles((current) => [cycle, ...current]);
              return cycle.id;
            }}
            onLabel={async (name) => {
              const label = await createLabelAction(name);
              setLabels((current) => [...current, label].sort((a, b) => a.name.localeCompare(b.name)));
              return label;
            }}
          />
        ) : null}
      </Drawer>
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

function IssueForm({
  issue,
  cycles,
  labels,
  members,
  boards,
  teams,
  projects,
  onChange,
  onCycle,
  onLabel,
}: {
  issue: BoardIssue;
  cycles: BoardData["cycles"];
  labels: BoardLabel[];
  members: BoardData["members"];
  boards: BoardItem[];
  teams: TeamItem[];
  projects: ProjectItem[];
  onChange: (issue: BoardIssue) => void;
  onCycle: (name: string) => Promise<string>;
  onLabel: (name: string) => Promise<BoardLabel>;
}) {
  const nameOf = useDisplayName();
  const [title, setTitle] = useState(issue.title);
  const [points, setPoints] = useState(issue.points?.toString() ?? "");
  useEffect(() => {
    setTitle(issue.title);
    setPoints(issue.points?.toString() ?? "");
  }, [issue.id, issue.title, issue.points]);

  async function commit(patch: {
    title?: string;
    state?: WorkflowState;
    cycleId?: string | null;
    assigneeId?: string | null;
    points?: number | null;
    priority?: string | null;
    boardId?: string | null;
    teamId?: string | null;
    projectId?: string | null;
  }) {
    const saved = await updateIssueAction({ id: issue.id, ...patch });
    if (saved) onChange(saved);
  }

  const priority = PRIORITY_ICON[issue.priority] ?? PRIORITY_ICON.none!;
  const PriorityIcon = priority.icon;
  const status = STATE_ICON[issue.state];
  const StatusIcon = status.icon;

  return (
    <div className="flex flex-col gap-4 px-5 py-4">
      <input
        autoFocus
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        onBlur={() => {
          if (title.trim() && title !== issue.title) void commit({ title: title.trim() });
        }}
        className="w-full bg-transparent text-xl font-medium tracking-tight outline-none"
      />
      <div className="flex flex-col">
        <PropertyMenu icon={<StatusIcon className={cn("h-3.5 w-3.5", status.className)} />} label="Status" value={issue.state}>
          {(close) => (
            <OptionList
              placeholder="Set status"
              options={WORKFLOW_STATES.map((state) => {
                const item = STATE_ICON[state];
                const Icon = item.icon;
                return { id: state, label: state, icon: <Icon className={cn("h-3.5 w-3.5", item.className)} /> };
              })}
              onPick={(state) => {
                close();
                void commit({ state: state as WorkflowState });
              }}
            />
          )}
        </PropertyMenu>
        <PropertyMenu
          icon={<PriorityIcon className={cn("h-3.5 w-3.5", priority.className)} />}
          label="Priority"
          value={<span className="capitalize">{issue.priority === "none" ? "No priority" : issue.priority}</span>}
        >
          {(close) => (
            <OptionList
              placeholder="Set priority"
              options={["urgent", "high", "medium", "low", "none"].map((value) => {
                const item = PRIORITY_ICON[value] ?? PRIORITY_ICON.none!;
                const Icon = item.icon;
                return {
                  id: value,
                  label: value === "none" ? "No priority" : value[0]!.toUpperCase() + value.slice(1),
                  icon: <Icon className={cn("h-3.5 w-3.5", item.className)} />,
                };
              })}
              onPick={(value) => {
                close();
                void commit({ priority: value });
              }}
            />
          )}
        </PropertyMenu>
        <PropertyMenu
          icon={<UserRound className="h-3.5 w-3.5" />}
          label="Assignee"
          value={
            issue.assigneeId ? (
              <span className="inline-flex items-center gap-1.5">
                <Avatar className="h-4 w-4">
                  <AvatarFallback>{personInitials(issue.assigneeName, issue.assigneeEmail)}</AvatarFallback>
                </Avatar>
                {nameOf({ name: issue.assigneeName, email: issue.assigneeEmail })}
              </span>
            ) : (
              <Muted>Unassigned</Muted>
            )
          }
        >
          {(close) => (
            <OptionList
              placeholder="Assign"
              options={[
                { id: "", label: "Unassigned" },
                ...members.map((member) => ({
                  id: member.id,
                  label: nameOf(member),
                  icon: (
                    <Avatar className="h-4 w-4">
                      <AvatarFallback>{personInitials(member.name, member.email)}</AvatarFallback>
                    </Avatar>
                  ),
                })),
              ]}
              onPick={(id) => {
                close();
                void commit({ assigneeId: id || null });
              }}
            />
          )}
        </PropertyMenu>
        <PropertyMenu icon={<Repeat className="h-3.5 w-3.5" />} label="Cycle" value={issue.cycleName ?? <Muted>No cycle</Muted>}>
          {(close) => (
            <CreateOptionList
              placeholder="Set cycle"
              createLabel="New cycle"
              options={[{ id: "", label: "No cycle" }, ...cycles.map((cycle) => ({ id: cycle.id, label: cycle.name }))]}
              onPick={(id) => {
                close();
                void commit({ cycleId: id || null });
              }}
              onCreate={async (name) => {
                const id = await onCycle(name);
                await commit({ cycleId: id });
                close();
              }}
            />
          )}
        </PropertyMenu>
        <PropertyMenu
          icon={<Tag className="h-3.5 w-3.5" />}
          label="Labels"
          value={
            issue.labels.length ? (
              <span className="flex flex-wrap gap-1">
                {issue.labels.map((label) => (
                  <span key={label.id} className="inline-flex items-center gap-1 rounded-full bg-secondary px-1.5 py-0.5 text-[10px]">
                    <span className="h-1.5 w-1.5 rounded-full" style={{ background: label.color }} />
                    {label.name}
                  </span>
                ))}
              </span>
            ) : (
              <Muted>No labels</Muted>
            )
          }
        >
          {() => (
            <CreateOptionList
              placeholder="Labels"
              createLabel="New label"
              options={labels.map((label) => ({
                id: label.id,
                label: label.name,
                icon: <span className="h-2 w-2 rounded-full" style={{ background: label.color }} />,
                active: issue.labels.some((item) => item.id === label.id),
              }))}
              onPick={(id) => {
                const active = issue.labels.some((item) => item.id === id);
                const next = active ? issue.labels.filter((item) => item.id !== id) : [...issue.labels, ...labels.filter((item) => item.id === id)];
                void setIssueLabelsAction(
                  issue.id,
                  next.map((item) => item.id),
                ).then((saved) => saved && onChange(saved));
              }}
              onCreate={async (name) => {
                const label = await onLabel(name);
                const saved = await setIssueLabelsAction(issue.id, [...issue.labels.map((item) => item.id), label.id]);
                if (saved) onChange(saved);
              }}
            />
          )}
        </PropertyMenu>
        <PropertyMenu icon={<FolderKanban className="h-3.5 w-3.5" />} label="Project" value={issue.projectName ?? <Muted>No project</Muted>}>
          {(close) => (
            <OptionList
              placeholder="Set project"
              options={[{ id: "", label: "No project" }, ...projects.map((project) => ({ id: project.id, label: project.name }))]}
              onPick={(id) => {
                close();
                void commit({ projectId: id || null });
              }}
            />
          )}
        </PropertyMenu>
        <PropertyMenu icon={<Users className="h-3.5 w-3.5" />} label="Team" value={issue.teamName ?? <Muted>No team</Muted>}>
          {(close) => (
            <OptionList
              placeholder="Set team"
              options={[{ id: "", label: "No team" }, ...teams.map((team) => ({ id: team.id, label: team.name }))]}
              onPick={(id) => {
                close();
                void commit({ teamId: id || null });
              }}
            />
          )}
        </PropertyMenu>
        <PropertyMenu icon={<SquareKanban className="h-3.5 w-3.5" />} label="Board" value={boards.find((board) => board.id === issue.boardId)?.name ?? <Muted>No board</Muted>}>
          {(close) => (
            <OptionList
              placeholder="Set board"
              options={[{ id: "", label: "No board" }, ...boards.map((board) => ({ id: board.id, label: board.name }))]}
              onPick={(id) => {
                close();
                const board = boards.find((item) => item.id === id);
                void commit({ boardId: id || null, teamId: board?.teamId ?? issue.teamId });
              }}
            />
          )}
        </PropertyMenu>
        <div className="flex items-center gap-2 py-0.5">
          <div className="flex w-28 shrink-0 items-center gap-2 text-xs text-muted-foreground">
            <Hash className="h-3.5 w-3.5" />
            Points
          </div>
          <input
            value={points}
            inputMode="numeric"
            onChange={(event) => setPoints(event.target.value)}
            onBlur={() => {
              const parsed = points.trim() === "" ? null : Number(points);
              if (parsed !== null && Number.isNaN(parsed)) return;
              if (parsed === issue.points) return;
              void commit({ points: parsed });
            }}
            placeholder="Empty"
            className="h-7 w-24 rounded-md bg-transparent px-2 text-xs outline-none hover:bg-accent focus:bg-accent"
          />
        </div>
      </div>
      <IssueDescription issue={issue} onChange={onChange} />
      <IssueComments issueId={issue.id} />
    </div>
  );
}

function Muted({ children }: { children: ReactNode }) {
  return <span className="text-muted-foreground">{children}</span>;
}

function PropertyMenu({ icon, label, value, children }: { icon: ReactNode; label: string; value: ReactNode; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex items-start gap-2 py-0.5">
      <div className="flex h-7 w-28 shrink-0 items-center gap-2 text-xs text-muted-foreground">
        {icon}
        {label}
      </div>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button type="button" className="inline-flex min-h-7 max-w-full items-center rounded-md px-2 py-1 text-left text-xs hover:bg-accent">
            {value}
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-64 p-0">{children(() => setOpen(false))}</PopoverContent>
      </Popover>
    </div>
  );
}

function OptionList({
  options,
  onPick,
  placeholder,
}: {
  options: { id: string; label: string; icon?: ReactNode; active?: boolean }[];
  onPick: (id: string) => void;
  placeholder: string;
}) {
  return (
    <Command>
      <CommandInput placeholder={placeholder} />
      <CommandList>
        <CommandEmpty>No matches</CommandEmpty>
        <CommandGroup>
          {options.map((option) => (
            <CommandRow key={option.id || "none"} value={`${option.label} ${option.id}`} onSelect={() => onPick(option.id)}>
              {option.icon}
              <span className="truncate">{option.label}</span>
              {option.active ? <span className="ml-auto text-[10px] text-muted-foreground">On</span> : null}
            </CommandRow>
          ))}
        </CommandGroup>
      </CommandList>
    </Command>
  );
}

function CreateOptionList({
  options,
  onPick,
  onCreate,
  placeholder,
  createLabel,
}: {
  options: { id: string; label: string; icon?: ReactNode; active?: boolean }[];
  onPick: (id: string) => void;
  onCreate: (name: string) => Promise<void>;
  placeholder: string;
  createLabel: string;
}) {
  const [name, setName] = useState("");
  const [pending, setPending] = useState(false);
  return (
    <div>
      <OptionList options={options} onPick={onPick} placeholder={placeholder} />
      <form
        className="flex items-center gap-1 border-t border-border p-2"
        onSubmit={(event) => {
          event.preventDefault();
          const next = name.trim();
          if (!next || pending) return;
          setPending(true);
          void onCreate(next)
            .then(() => setName(""))
            .finally(() => setPending(false));
        }}
      >
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder={createLabel}
          className="h-7 min-w-0 flex-1 rounded-md border border-border bg-card px-2 text-xs outline-none focus:ring-1 focus:ring-ring"
        />
        <Button type="submit" size="sm" disabled={pending || !name.trim()}>
          Add
        </Button>
      </form>
    </div>
  );
}
