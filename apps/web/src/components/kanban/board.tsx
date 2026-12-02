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
import type { BoardData, BoardIssue, BoardItem, BoardLabel, ProjectItem, TeamItem } from "@cline/db";
import { ArrowRight, ChevronDown, Circle, CircleCheck, CircleDashed, CircleDot, Minus, Plus, SignalHigh, SignalLow, SignalMedium, TriangleAlert, type LucideIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  createBoardAction,
  createCycleAction,
  createIssueAction,
  createLabelAction,
  createViewAction,
  moveIssueAction,
  publishBoardAction,
  setIssueLabelsAction,
  updateIssueAction,
} from "@/lib/actions";
import { BlockSuiteWrapper } from "@/components/editor/blocksuite-wrapper";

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

function flatten(columns: Record<WorkflowState, BoardIssue[]>): BoardIssue[] {
  return WORKFLOW_STATES.flatMap((state) => columns[state]);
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
        if (cycleFilter === "none" && issue.cycleId) return false;
        if (cycleFilter !== "all" && cycleFilter !== "none" && issue.cycleId !== cycleFilter) return false;
        if (labelFilter !== "all" && !issue.labels.some((label) => label.id === labelFilter)) return false;
        return true;
      }),
    [issues, cycleFilter, labelFilter],
  );
  const columns = useMemo(() => groupIssues(visible), [visible]);
  const ordered = useMemo(() => flatten(columns), [columns]);
  const selected = issues.find((issue) => issue.id === selectedId) ?? null;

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
    const cleanups = [
      registerShortcut(BOARD_SHORTCUTS.palette, (event) => {
        event.preventDefault();
        setPaletteOpen((value) => !value);
      }),
      registerShortcut(BOARD_SHORTCUTS.create, (event) => {
        if (paletteOpen) return;
        event.preventDefault();
        const state = issuesRef.current.find((issue) => issue.id === selectedId)?.state ?? "Backlog";
        void createIn(state);
      }),
      registerShortcut(BOARD_SHORTCUTS.down, (event) => {
        if (paletteOpen) return;
        event.preventDefault();
        const index = ordered.findIndex((issue) => issue.id === selectedId);
        const next = ordered[Math.min(ordered.length - 1, index + 1)];
        if (next) setSelectedId(next.id);
      }),
      registerShortcut(BOARD_SHORTCUTS.up, (event) => {
        if (paletteOpen) return;
        event.preventDefault();
        const index = Math.max(0, ordered.findIndex((issue) => issue.id === selectedId));
        const next = ordered[Math.max(0, index - 1)];
        if (next) setSelectedId(next.id);
      }),
      registerShortcut(BOARD_SHORTCUTS.status, (event) => {
        if (paletteOpen || !selectedId) return;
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
          if (paletteOpen || !selectedId) return;
          event.preventDefault();
          void setState(selectedId, state);
        }),
      );
    });
    return () => {
      for (const cleanup of cleanups) cleanup();
    };
  });

  const commands: PaletteCommand[] = [
    { id: "new", label: "New issue", shortcut: "C", group: "Issues", onSelect: () => void createIn("Backlog") },
    { id: "docs", label: "Go to docs", group: "Navigate", onSelect: () => router.push("/docs") },
    ...WORKFLOW_STATES.map((state) => ({
      id: `state-${state}`,
      label: selected ? `Set ${displayKey(selected)} to ${state}` : `Create in ${state}`,
      group: "Status",
      onSelect: () => {
        if (selected) void setState(selected.id, state);
        else void createIn(state);
      },
    })),
    ...issues.map((issue) => ({
      id: issue.id,
      label: `${displayKey(issue)} ${issue.title}`,
      group: "Jump",
      onSelect: () => {
        setSelectedId(issue.id);
        setOpen(true);
      },
    })),
  ];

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
      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} commands={commands} />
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
      <Drawer open={open} onOpenChange={setOpen} title={selected ? displayKey(selected) : "Issue"} description={selected?.title}>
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
        <Avatar className="h-5 w-5" title={issue.assigneeName || issue.assigneeEmail || "Unassigned"}>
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
  const [title, setTitle] = useState(issue.title);
  const [points, setPoints] = useState(issue.points?.toString() ?? "");
  useEffect(() => {
    setTitle(issue.title);
    setPoints(issue.points?.toString() ?? "");
  }, [issue.id, issue.title, issue.points]);

  return (
    <div className="flex flex-col gap-4 p-4">
      <input
        autoFocus
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        onBlur={() => {
          if (title.trim() && title !== issue.title) {
            void updateIssueAction({ id: issue.id, title: title.trim() }).then((saved) => saved && onChange(saved));
          }
        }}
        className="w-full bg-transparent text-lg font-medium outline-none"
      />
      <div className="grid grid-cols-2 gap-3 text-xs">
        <label className="flex flex-col gap-1 text-muted-foreground">
          State
          <select
            value={issue.state}
            onChange={(event) => {
              void updateIssueAction({ id: issue.id, state: event.target.value as WorkflowState }).then((saved) => saved && onChange(saved));
            }}
            className="h-8 rounded-md border border-border bg-card px-2 text-foreground"
          >
            {WORKFLOW_STATES.map((state) => (
              <option key={state}>{state}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-muted-foreground">
          Cycle
          <select
            value={issue.cycleId ?? ""}
            onChange={async (event) => {
              const value = event.target.value;
              if (value === "__new") {
                const name = window.prompt("Cycle name");
                if (!name) return;
                const id = await onCycle(name);
                const saved = await updateIssueAction({ id: issue.id, cycleId: id });
                if (saved) onChange({ ...saved, cycleName: name });
                return;
              }
              const saved = await updateIssueAction({ id: issue.id, cycleId: value || null });
              if (saved) onChange(saved);
            }}
            className="h-8 rounded-md border border-border bg-card px-2 text-foreground"
          >
            <option value="">No cycle</option>
            {cycles.map((cycle) => (
              <option key={cycle.id} value={cycle.id}>
                {cycle.name}
              </option>
            ))}
            <option value="__new">New cycle…</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-muted-foreground">
          Board
          <select
            value={issue.boardId ?? ""}
            onChange={(event) => {
              const boardId = event.target.value || null;
              const board = boards.find((item) => item.id === boardId);
              void updateIssueAction({ id: issue.id, boardId, teamId: board?.teamId ?? issue.teamId }).then((saved) => saved && onChange(saved));
            }}
            className="h-8 rounded-md border border-border bg-card px-2 text-foreground"
          >
            <option value="">No board</option>
            {boards.map((board) => (
              <option key={board.id} value={board.id}>
                {board.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-muted-foreground">
          Team
          <select
            value={issue.teamId ?? ""}
            onChange={(event) => {
              void updateIssueAction({ id: issue.id, teamId: event.target.value || null }).then((saved) => saved && onChange(saved));
            }}
            className="h-8 rounded-md border border-border bg-card px-2 text-foreground"
          >
            <option value="">No team</option>
            {teams.map((team) => (
              <option key={team.id} value={team.id}>
                {team.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-muted-foreground">
          Project
          <select
            value={issue.projectId ?? ""}
            onChange={(event) => {
              void updateIssueAction({ id: issue.id, projectId: event.target.value || null }).then((saved) => saved && onChange(saved));
            }}
            className="h-8 rounded-md border border-border bg-card px-2 text-foreground"
          >
            <option value="">No project</option>
            {projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-muted-foreground">
          Assignee
          <select
            value={issue.assigneeId ?? ""}
            onChange={(event) => {
              void updateIssueAction({ id: issue.id, assigneeId: event.target.value || null }).then((saved) => saved && onChange(saved));
            }}
            className="h-8 rounded-md border border-border bg-card px-2 text-foreground"
          >
            <option value="">Unassigned</option>
            {members.map((member) => (
              <option key={member.id} value={member.id}>
                {member.name || member.email}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-muted-foreground">
          Points
          <input
            value={points}
            onChange={(event) => setPoints(event.target.value)}
            onBlur={() => {
              const parsed = points.trim() === "" ? null : Number(points);
              if (parsed !== null && Number.isNaN(parsed)) return;
              void updateIssueAction({ id: issue.id, points: parsed }).then((saved) => saved && onChange(saved));
            }}
            className="h-8 rounded-md border border-border bg-card px-2 text-foreground"
          />
        </label>
      </div>
      <div>
        <div className="mb-2 text-xs text-muted-foreground">Labels</div>
        <div className="flex flex-wrap gap-1.5">
          {labels.map((label) => {
            const active = issue.labels.some((item) => item.id === label.id);
            return (
              <button
                key={label.id}
                type="button"
                onClick={() => {
                  const next = active ? issue.labels.filter((item) => item.id !== label.id) : [...issue.labels, label];
                  void setIssueLabelsAction(issue.id, next.map((item) => item.id)).then((saved) => saved && onChange(saved));
                }}
                className={`rounded-full border px-2 py-0.5 text-[11px] ${active ? "border-transparent" : "border-border text-muted-foreground"}`}
                style={active ? { background: `${label.color}22`, color: label.color } : undefined}
              >
                {label.name}
              </button>
            );
          })}
          <button
            type="button"
            className="rounded-full border border-dashed border-border px-2 py-0.5 text-[11px] text-muted-foreground"
            onClick={() => {
              const name = window.prompt("Label name");
              if (!name) return;
              void onLabel(name).then(async (label) => {
                const saved = await setIssueLabelsAction(issue.id, [...issue.labels.map((item) => item.id), label.id]);
                if (saved) onChange(saved);
              });
            }}
          >
            New label
          </button>
        </div>
      </div>
      {issue.descriptionDocId ? (
        <BlockSuiteWrapper docId={issue.descriptionDocId} ownerType="issue" ownerId={issue.id} />
      ) : null}
    </div>
  );
}
