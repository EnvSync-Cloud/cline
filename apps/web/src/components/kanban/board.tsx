"use client";

import { WORKFLOW_STATES, issueKey, type WorkflowState } from "@cline/config/constants";
import { generateKeyBetween } from "@cline/helpers/fractional-index";
import { BOARD_SHORTCUTS, registerShortcut } from "@cline/helpers/keyboard";
import { Button, CommandPalette, Drawer, Kanban, KanbanBoard as DiceBoard, KanbanColumn, KanbanItem, KanbanOverlay, type CommandItem } from "@cline/ui";
import type { BoardData, BoardIssue, BoardItem, BoardLabel, ProjectItem, TeamItem } from "@cline/db";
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

const STATE_DOT: Record<WorkflowState, string> = {
  Backlog: "bg-zinc-500",
  Todo: "bg-blue-400",
  "In Progress": "bg-amber-400",
  Done: "bg-emerald-400",
};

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

  const commands: CommandItem[] = [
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
        <div className="flex items-center gap-2">
          <h1 className="text-sm font-medium">{initial.focus.title}</h1>
          <select
            aria-label="Board"
            value={initial.focus.boardId ?? ""}
            onChange={(event) => {
              const value = event.target.value;
              if (value === "__new") {
                const name = window.prompt("Board name");
                if (!name) return;
                void createBoardAction({ name, teamId: initial.focus.teamId }).then((board) => {
                  router.push(`/?board=${board.id}`);
                  router.refresh();
                });
                return;
              }
              router.push(value ? `/?board=${value}` : "/");
            }}
            className="h-7 rounded-md border border-border bg-card px-2 text-xs text-muted-foreground"
          >
            <option value="">All boards</option>
            {initial.boards.map((board) => (
              <option key={board.id} value={board.id}>
                {board.name}
              </option>
            ))}
            <option value="__new">New board…</option>
          </select>
          <select
            aria-label="Filter by cycle"
            value={cycleFilter}
            onChange={(event) => setCycleFilter(event.target.value)}
            className="h-7 rounded-md border border-border bg-card px-2 text-xs text-muted-foreground"
          >
            <option value="all">All cycles</option>
            <option value="none">No cycle</option>
            {cycles.map((cycle) => (
              <option key={cycle.id} value={cycle.id}>
                {cycle.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by label"
            value={labelFilter}
            onChange={(event) => setLabelFilter(event.target.value)}
            className="h-7 rounded-md border border-border bg-card px-2 text-xs text-muted-foreground"
          >
            <option value="all">All labels</option>
            {labels.map((label) => (
              <option key={label.id} value={label.id}>
                {label.name}
              </option>
            ))}
          </select>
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
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              const name = window.prompt("View name");
              if (!name) return;
              void createViewAction({
                name,
                boardId: initial.focus.boardId,
                teamId: initial.focus.teamId,
                projectId: initial.focus.projectId,
                assigneeId: initial.focus.assigneeId,
              }).then((view) => {
                router.push(`/?view=${view.id}`);
                router.refresh();
              });
            }}
          >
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
            {WORKFLOW_STATES.map((state) => (
              <KanbanColumn key={state} value={state} className="min-h-[70vh] bg-card/70">
                <div className="mb-1 flex items-center justify-between px-1">
                  <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                    <span className={`h-2 w-2 rounded-full ${STATE_DOT[state]}`} />
                    {state}
                  </div>
                  <span className="text-[11px] text-muted-foreground">{columns[state].length}</span>
                </div>
                <div className="flex flex-col gap-2">
                  {columns[state].map((issue) => (
                    <KanbanItem key={issue.id} value={issue.id} asHandle>
                      <article
                        onClick={() => {
                          if (dragged.current) return;
                          setSelectedId(issue.id);
                          setOpen(true);
                        }}
                        className={`cursor-pointer rounded-md border bg-background px-3 py-2 shadow-sm ${selectedId === issue.id ? "border-primary/70" : "border-border"}`}
                      >
                        <div className="mb-1 font-mono text-[10px] text-muted-foreground">{displayKey(issue)}</div>
                        <h2 className="text-sm leading-snug">{issue.title}</h2>
                        <div className="mt-2 flex flex-wrap items-center gap-1">
                          {issue.projectName ? (
                            <span className="rounded-full bg-secondary px-1.5 py-0.5 text-[10px] text-secondary-foreground">{issue.projectName}</span>
                          ) : null}
                          {issue.labels.map((label) => (
                            <span key={label.id} className="rounded-full px-1.5 py-0.5 text-[10px]" style={{ background: `${label.color}22`, color: label.color }}>
                              {label.name}
                            </span>
                          ))}
                          {issue.points !== null ? <span className="text-[10px] text-muted-foreground">{issue.points} pts</span> : null}
                          {issue.cycleName ? <span className="text-[10px] text-muted-foreground">{issue.cycleName}</span> : null}
                        </div>
                      </article>
                    </KanbanItem>
                  ))}
                </div>
              </KanbanColumn>
            ))}
          </DiceBoard>
          <KanbanOverlay>
            {({ value }) => {
              const issue = issues.find((item) => item.id === value);
              if (!issue) return null;
              return <div className="rounded-md border border-border bg-background px-3 py-2 text-sm shadow-lg">{issue.title}</div>;
            }}
          </KanbanOverlay>
        </Kanban>
      </div>
      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} commands={commands} />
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
