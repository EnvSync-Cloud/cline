"use client";

import { usePreferences } from "@/components/providers/preferences-provider";
import { setIssueLabelsAction, setIssueProjectsAction, updateIssueAction } from "@/lib/actions";
import { WORKFLOW_STATES, type WorkflowState } from "@cline/config/constants";
import type { BoardIssue, BoardLabel, CycleItem, IssueProjectLink, MemberItem, ProjectItem, TeamItem } from "@cline/db";
import type { EstimateScale } from "@cline/config/constants";
import { Button, Combobox, DatePicker, Popover, PopoverContent, PopoverTrigger, PriorityIcon, PropertyRow } from "@cline/ui";
import { useState, type ReactNode } from "react";
import { EstimatePicker } from "./estimate-picker";
import { ProjectMultiSelect } from "./project-multi-select";

const PRIORITIES = ["urgent", "high", "medium", "low", "none"] as const;

function Menu({ label, value, children }: { label: string; value: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button type="button" variant="ghost" size="sm" className="h-7 max-w-full justify-start px-1.5 font-normal">
          <span className="truncate">{value}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-56 p-1">
        <p className="px-2 py-1 text-[10px] uppercase tracking-wide text-muted-foreground">{label}</p>
        {typeof children === "function" ? null : <div onClick={() => setOpen(false)}>{children}</div>}
      </PopoverContent>
    </Popover>
  );
}

export function IssueProperties({
  issue,
  scale,
  labels,
  teams,
  members,
  projects,
  projectLinks,
  cycles,
  onIssue,
  onRefresh,
}: {
  issue: BoardIssue;
  scale: EstimateScale;
  labels: BoardLabel[];
  teams: TeamItem[];
  members: MemberItem[];
  projects: ProjectItem[];
  projectLinks: IssueProjectLink[];
  cycles: CycleItem[];
  onIssue: (issue: BoardIssue) => void;
  onRefresh: () => void;
}) {
  const { preferences } = usePreferences();
  const [error, setError] = useState<string | null>(null);
  const nameOf = (member: { name: string | null; email: string } | undefined) => member?.name || member?.email || "No assignee";

  async function save(patch: Parameters<typeof updateIssueAction>[0]) {
    try {
      const saved = await updateIssueAction(patch);
      if (saved) onIssue(saved);
      setError(null);
      onRefresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update the issue");
    }
  }

  return (
    <aside className="border-border px-4 py-4 lg:border-l">
      <h2 className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">Properties</h2>
      <PropertyRow label="Status">
        <Menu label="Status" value={issue.state}>
          {WORKFLOW_STATES.map((state) => (
            <button key={state} type="button" className="block w-full rounded px-2 py-1.5 text-left text-xs hover:bg-accent" onClick={() => void save({ id: issue.id, state: state as WorkflowState })}>
              {state}
            </button>
          ))}
        </Menu>
      </PropertyRow>
      <PropertyRow label="Team">
        <Menu label="Team" value={issue.teamName ?? "No team"}>
          <button type="button" className="block w-full rounded px-2 py-1.5 text-left text-xs hover:bg-accent" onClick={() => void save({ id: issue.id, teamId: null })}>
            No team
          </button>
          {teams.map((team) => (
            <button key={team.id} type="button" className="block w-full rounded px-2 py-1.5 text-left text-xs hover:bg-accent" onClick={() => void save({ id: issue.id, teamId: team.id })}>
              {team.name}
            </button>
          ))}
        </Menu>
      </PropertyRow>
      <PropertyRow label="Priority">
        <Menu label="Priority" value={issue.priority === "none" ? "No priority" : issue.priority}>
          {PRIORITIES.map((priority) => (
            <button key={priority} type="button" className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-xs capitalize hover:bg-accent" onClick={() => void save({ id: issue.id, priority })}>
              <PriorityIcon priority={priority} />
              {priority === "none" ? "No priority" : priority}
            </button>
          ))}
        </Menu>
      </PropertyRow>
      <PropertyRow label="Assignee">
        <Popover>
          <PopoverTrigger asChild>
            <Button type="button" variant="ghost" size="sm" className="h-7 px-1.5 font-normal">
              {issue.assigneeId ? nameOf({ name: issue.assigneeName, email: issue.assigneeEmail ?? "" }) : "No assignee"}
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-64 p-2">
            <Combobox
              value={issue.assigneeId}
              placeholder="Assignee"
              options={[{ value: "", label: "No assignee" }, ...members.map((member) => ({ value: member.id, label: member.name || member.email, hint: member.email }))]}
              onSelect={(value) => void save({ id: issue.id, assigneeId: value || null })}
            />
          </PopoverContent>
        </Popover>
      </PropertyRow>
      <PropertyRow label="Delegate">
        <span className="text-xs text-muted-foreground">Agents arrive in Phase 7</span>
      </PropertyRow>
      <PropertyRow label="Estimate">
        <EstimatePicker scale={scale} value={issue.estimate} onChange={(estimate) => void save({ id: issue.id, estimate })} />
      </PropertyRow>
      <PropertyRow label="Due date">
        <DatePicker value={issue.dueDate} weekStartsOn={preferences.firstDayOfWeek} onChange={(dueDate) => void save({ id: issue.id, dueDate })} />
      </PropertyRow>
      <PropertyRow label="Labels">
        <Popover>
          <PopoverTrigger asChild>
            <Button type="button" variant="ghost" size="sm" className="h-auto min-h-7 justify-start px-1.5 py-1 font-normal">
              {issue.labels.length === 0 ? <span className="text-muted-foreground">No labels</span> : issue.labels.map((label) => label.name).join(", ")}
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-64 p-1">
            {labels.map((label) => {
              const on = issue.labels.some((item) => item.id === label.id);
              return (
                <button
                  key={label.id}
                  type="button"
                  className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-xs hover:bg-accent"
                  onClick={() => {
                    const ids = on ? issue.labels.filter((item) => item.id !== label.id).map((item) => item.id) : [...issue.labels.map((item) => item.id), label.id];
                    void setIssueLabelsAction(issue.id, ids)
                      .then((saved) => {
                        if (saved) onIssue(saved);
                        onRefresh();
                      })
                      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not update labels"));
                  }}
                >
                  <span className="h-2 w-2 rounded-full" style={{ background: label.color }} />
                  {on ? "✓ " : ""}
                  {label.name}
                </button>
              );
            })}
          </PopoverContent>
        </Popover>
      </PropertyRow>
      <PropertyRow label="Project">
        <ProjectMultiSelect
          projects={projects}
          links={projectLinks}
          onChange={(links) =>
            void setIssueProjectsAction(issue.id, links)
              .then((saved) => {
                if (saved) onIssue(saved);
                onRefresh();
              })
              .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not update projects"))
          }
        />
      </PropertyRow>
      <PropertyRow label="Milestone">
        <span className="text-xs text-muted-foreground">Arrives in Phase 4</span>
      </PropertyRow>
      <PropertyRow label="Cycle">
        <Menu label="Cycle" value={issue.cycleName ?? "No cycle"}>
          <button type="button" className="block w-full rounded px-2 py-1.5 text-left text-xs hover:bg-accent" onClick={() => void save({ id: issue.id, cycleId: null })}>
            No cycle
          </button>
          {cycles.map((cycle) => (
            <button key={cycle.id} type="button" className="block w-full rounded px-2 py-1.5 text-left text-xs hover:bg-accent" onClick={() => void save({ id: issue.id, cycleId: cycle.id })}>
              {cycle.name}
            </button>
          ))}
        </Menu>
      </PropertyRow>
      <PropertyRow label="Sprint">
        <span className="text-xs text-muted-foreground">Arrives in Phase 4</span>
      </PropertyRow>
      <PropertyRow label="Release">
        <span className="text-xs text-muted-foreground">Arrives in Phase 4</span>
      </PropertyRow>
      {error ? <p className="mt-3 text-xs text-destructive">{error}</p> : null}
    </aside>
  );
}
