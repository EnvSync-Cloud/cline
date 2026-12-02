"use client";

import { usePreferences } from "@/components/providers/preferences-provider";
import { loadIssueDeliveryAction, runDeployAction, setIssueLabelsAction, setIssueMilestoneAction, setIssueProjectsAction, setIssueReleaseAction, setIssueSprintAction, setRoadmapVisibilityAction, transitionIssueAction, updateIssueAction } from "@/lib/actions";
import { WORKFLOW_STATES, type WorkflowState } from "@cline/config/constants";
import type { BoardIssue, BoardLabel, CycleItem, IssueProjectLink, IssueRelationRecord, IssueResourceRecord, IssueTimeEntryRecord, MemberItem, ProjectItem, TeamItem } from "@cline/db";
import type { EstimateScale } from "@cline/config/constants";
import { Combobox, DatePicker, Popover, PopoverContent, PopoverTrigger, PriorityIcon, cn } from "@cline/ui";
import { Bot, Calendar, ChevronDown, CircleDashed, Diamond, Globe, Lock, Plus, RefreshCcw, Rocket, Zap } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { EstimatePicker } from "./estimate-picker";
import { ProjectMultiSelect } from "./project-multi-select";
import { RailTimeResources } from "./rail-time-resources";
import { Relations } from "./relations";
import { StatusIcon, UserDot } from "./status-icon";

const PRIORITIES = ["urgent", "high", "medium", "low", "none"] as const;
const ROW = "flex h-7 w-full items-center gap-2 rounded-md px-1.5 text-left text-[13px] font-normal transition-colors hover:bg-white/[0.04]";
const ITEM = "flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-[13px] hover:bg-accent";

function SectionLabel({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-1 flex items-center justify-between">
      <h2 className="text-[11px] font-medium text-muted-foreground">{children}</h2>
      {action}
    </div>
  );
}

function Menu({ label, icon, value, muted, children }: { label: string; icon: ReactNode; value: string; muted?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" title={label} className={cn(ROW, muted && "text-muted-foreground")}>
          {icon}
          <span className="truncate">{value}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-56 p-1">
        <p className="px-2 py-1 text-[11px] text-muted-foreground">{label}</p>
        <div onClick={() => setOpen(false)}>{children}</div>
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
  relations,
  resources,
  time,
  rollupSeconds,
  onLogTime,
  onAddResource,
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
  relations: IssueRelationRecord[];
  resources: IssueResourceRecord[];
  time: IssueTimeEntryRecord[];
  rollupSeconds: number;
  onLogTime: () => void;
  onAddResource: () => void;
  onIssue: (issue: BoardIssue) => void;
  onRefresh: () => void;
}) {
  const { preferences } = usePreferences();
  const [error, setError] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const [delivery, setDelivery] = useState<Awaited<ReturnType<typeof loadIssueDeliveryAction>>>(null);
  const [releaseFor, setReleaseFor] = useState<string | null>(null);
  const [releaseDate, setReleaseDate] = useState(issue.releaseDate?.slice(0, 10) ?? "");
  const [labelsOpen, setLabelsOpen] = useState(false);
  useEffect(() => {
    let cancelled = false;
    void loadIssueDeliveryAction(issue.id)
      .then((next) => {
        if (!cancelled) setDelivery(next);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [issue.id, issue.workflowStateId, issue.projectId, issue.teamId, issue.sprintId, issue.releaseId]);
  const nameOf = (member: { name: string | null; email: string } | undefined) => member?.name || member?.email || "No assignee";
  const statusName = issue.workflowStateName || issue.state;
  const primaryLink = projectLinks.find((link) => link.isPrimary) ?? projectLinks[0];
  const milestoneName = primaryLink?.milestoneId ? delivery?.milestones.find((item) => item.id === primaryLink.milestoneId)?.name ?? "Milestone" : null;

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

  const secondary: { key: string; filled: boolean; node: ReactNode }[] = [
    {
      key: "cycle",
      filled: Boolean(issue.cycleName),
      node: (
        <Menu label="Cycle" icon={<RefreshCcw className="h-3.5 w-3.5 text-muted-foreground" />} value={issue.cycleName ?? "Cycle"} muted={!issue.cycleName}>
          <button type="button" className={ITEM} onClick={() => void save({ id: issue.id, cycleId: null })}>
            No cycle
          </button>
          {cycles.map((cycle) => (
            <button key={cycle.id} type="button" className={ITEM} onClick={() => void save({ id: issue.id, cycleId: cycle.id })}>
              {cycle.name}
            </button>
          ))}
        </Menu>
      ),
    },
    {
      key: "sprint",
      filled: Boolean(issue.sprintName),
      node: (
        <Menu label="Sprint" icon={<Zap className="h-3.5 w-3.5 text-muted-foreground" />} value={issue.sprintName ?? "Sprint"} muted={!issue.sprintName}>
          <button type="button" className={ITEM} onClick={() => void setIssueSprintAction(issue.id, null).then(onRefresh)}>
            No sprint
          </button>
          {(delivery?.sprints ?? []).map((sprint) => (
            <button key={sprint.id} type="button" className={ITEM} onClick={() => void setIssueSprintAction(issue.id, sprint.id).then(onRefresh)}>
              {sprint.name}
            </button>
          ))}
        </Menu>
      ),
    },
    {
      key: "release",
      filled: Boolean(issue.releaseName),
      node: (
        <Menu label="Release" icon={<Rocket className="h-3.5 w-3.5 text-muted-foreground" />} value={issue.releaseName ?? "Release"} muted={!issue.releaseName}>
          <button type="button" className={ITEM} onClick={() => void setIssueReleaseAction(issue.id, null).then(onRefresh)}>
            No release
          </button>
          {(delivery?.releases ?? []).map((release) => (
            <button key={release.id} type="button" className={ITEM} onClick={() => void setIssueReleaseAction(issue.id, release.id).then(onRefresh)}>
              {release.name}
            </button>
          ))}
        </Menu>
      ),
    },
    {
      key: "roadmap",
      filled: issue.publicOnRoadmap,
      node: (
        <button type="button" title="Roadmap" className={cn(ROW, !issue.publicOnRoadmap && "text-muted-foreground")} onClick={() => void setRoadmapVisibilityAction({ kind: "issue", id: issue.id, visible: !issue.publicOnRoadmap }).then(onRefresh)}>
          {issue.publicOnRoadmap ? <Globe className="h-3.5 w-3.5 text-muted-foreground" /> : <Lock className="h-3.5 w-3.5 text-muted-foreground" />}
          {issue.publicOnRoadmap ? "Public on roadmap" : "Roadmap"}
        </button>
      ),
    },
    {
      key: "delegate",
      filled: false,
      node: (
        <div title="Agents arrive in Phase 7" className={cn(ROW, "cursor-default text-muted-foreground hover:bg-transparent")}>
          <Bot className="h-3.5 w-3.5" />
          Delegate
        </div>
      ),
    },
  ];
  const hiddenCount = secondary.filter((row) => !row.filled).length;

  return (
    <aside className="w-full shrink-0 space-y-5 border-t border-white/[0.06] px-5 py-5 lg:w-[264px] lg:overflow-y-auto lg:border-l lg:border-t-0">
      <section>
        <SectionLabel>Properties</SectionLabel>
        <div className="-mx-1.5 flex flex-col">
          <Menu label="Status" icon={<StatusIcon name={statusName} />} value={statusName}>
            {(delivery?.states.length ? delivery.states : WORKFLOW_STATES.map((state) => ({ id: state, name: state, isRelease: false, legacy: true }))).map((state) => (
              <button
                key={state.id}
                type="button"
                className={ITEM}
                onClick={() => {
                  if ("legacy" in state) {
                    void save({ id: issue.id, state: state.name as WorkflowState });
                    return;
                  }
                  if (state.isRelease && issue.workflowStateId !== state.id) {
                    setReleaseFor(state.id);
                    return;
                  }
                  void transitionIssueAction({ id: issue.id, toStateId: state.id })
                    .then((saved) => {
                      if (saved) onIssue(saved);
                      setError(null);
                      onRefresh();
                    })
                    .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not move the issue"));
                }}
              >
                <StatusIcon name={state.name} />
                {state.name}
              </button>
            ))}
          </Menu>
          {releaseFor ? (
            <form
              className="my-1 flex gap-1 px-1.5"
              onSubmit={(event) => {
                event.preventDefault();
                const toStateId = releaseFor;
                setReleaseFor(null);
                void transitionIssueAction({ id: issue.id, toStateId, releaseDate: releaseDate || null })
                  .then((saved) => {
                    if (saved) onIssue(saved);
                    setError(null);
                    onRefresh();
                  })
                  .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not move the issue"));
              }}
            >
              <input type="date" value={releaseDate} onChange={(event) => setReleaseDate(event.target.value)} aria-label="Release date" className="h-7 min-w-0 flex-1 rounded-md bg-white/[0.05] px-1.5 text-[12px] outline-none" />
              <button type="submit" className="h-7 rounded-md bg-white/[0.08] px-2 text-[12px] hover:bg-white/[0.12]">
                Move
              </button>
            </form>
          ) : null}
          <Menu label="Priority" icon={<PriorityIcon priority={issue.priority} />} value={issue.priority === "none" ? "No priority" : issue.priority.charAt(0).toUpperCase() + issue.priority.slice(1)} muted={issue.priority === "none"}>
            {PRIORITIES.map((priority) => (
              <button key={priority} type="button" className={cn(ITEM, "capitalize")} onClick={() => void save({ id: issue.id, priority })}>
                <PriorityIcon priority={priority} />
                {priority === "none" ? "No priority" : priority}
              </button>
            ))}
          </Menu>
          <Popover>
            <PopoverTrigger asChild>
              <button type="button" title="Assignee" className={cn(ROW, !issue.assigneeId && "text-muted-foreground")}>
                {issue.assigneeId ? <UserDot name={nameOf({ name: issue.assigneeName, email: issue.assigneeEmail ?? "" })} /> : <CircleDashed className="h-3.5 w-3.5" />}
                <span className="truncate">{issue.assigneeId ? nameOf({ name: issue.assigneeName, email: issue.assigneeEmail ?? "" }) : "Assign"}</span>
              </button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-64 p-2">
              <Combobox
                value={issue.assigneeId}
                placeholder="Assignee"
                options={[{ value: "", label: "No assignee" }, ...members.map((member) => ({ value: member.id, label: member.name || member.email, hint: member.email }))]}
                onSelect={(value) => void save({ id: issue.id, assigneeId: value || null })}
              />
            </PopoverContent>
          </Popover>
          <Menu label="Team" icon={<span className="inline-flex h-3.5 w-3.5 items-center justify-center rounded bg-indigo-500/80 text-[8px] font-semibold uppercase text-white">{(issue.teamName ?? "-").slice(0, 1)}</span>} value={issue.teamName ?? "No team"} muted={!issue.teamName}>
            <button type="button" className={ITEM} onClick={() => void save({ id: issue.id, teamId: null })}>
              No team
            </button>
            {teams.map((team) => (
              <button key={team.id} type="button" className={ITEM} onClick={() => void save({ id: issue.id, teamId: team.id })}>
                {team.name}
              </button>
            ))}
          </Menu>
          <EstimatePicker scale={scale} value={issue.estimate} onChange={(estimate) => void save({ id: issue.id, estimate })} />
          <div className="flex h-7 items-center gap-2 rounded-md px-1.5 text-[13px] hover:bg-white/[0.04]" title="Due date">
            <Calendar className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            <div className="min-w-0 [&_button]:h-7 [&_button]:px-0 [&_button]:text-[13px] [&_button]:hover:bg-transparent">
              <DatePicker value={issue.dueDate} weekStartsOn={preferences.firstDayOfWeek} placeholder="Due date" onChange={(dueDate) => void save({ id: issue.id, dueDate })} />
            </div>
          </div>
          {secondary.filter((row) => row.filled || more).map((row) => (
            <div key={row.key}>{row.node}</div>
          ))}
          {hiddenCount > 0 ? (
            <button type="button" onClick={() => setMore((value) => !value)} className="flex h-7 items-center gap-2 rounded-md px-1.5 text-[12px] text-muted-foreground hover:bg-white/[0.04] hover:text-foreground">
              <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", more && "rotate-180")} />
              {more ? "Show less" : "More"}
            </button>
          ) : null}
        </div>
        {(delivery?.bindings.length ?? 0) > 0 ? (
          <div className="mt-2 flex flex-col">
            {delivery?.bindings.map((binding) => (
              <button
                key={binding.id}
                type="button"
                className="-mx-1.5 flex h-7 items-center gap-2 rounded-md px-1.5 text-[13px] text-muted-foreground hover:bg-white/[0.04] hover:text-foreground"
                onClick={() =>
                  void runDeployAction({ bindingId: binding.id, issueId: issue.id, trigger: "workflow_stage" })
                    .then(() => setError(null))
                    .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Deploy failed"))
                }
              >
                <Rocket className="h-3.5 w-3.5" />
                Deploy
              </button>
            ))}
          </div>
        ) : null}
      </section>

      <section>
        <SectionLabel>Labels</SectionLabel>
        <div className="flex flex-wrap items-center gap-1.5">
          {issue.labels.map((label) => (
            <span key={label.id} className="inline-flex h-6 items-center gap-1.5 rounded-full border border-white/[0.08] px-2 text-[12px]">
              <span className="h-2 w-2 rounded-full" style={{ background: label.color }} />
              {label.name}
            </span>
          ))}
          <Popover open={labelsOpen} onOpenChange={setLabelsOpen}>
            <PopoverTrigger asChild>
              <button type="button" aria-label="Add label" className="inline-flex h-6 w-6 items-center justify-center rounded-full text-muted-foreground hover:bg-white/[0.06] hover:text-foreground">
                <Plus className="h-3.5 w-3.5" />
              </button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-64 p-1">
              {labels.map((label) => {
                const on = issue.labels.some((item) => item.id === label.id);
                return (
                  <button
                    key={label.id}
                    type="button"
                    className={ITEM}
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
                    <span className="flex-1 truncate">{label.name}</span>
                    {on ? <span className="text-muted-foreground">✓</span> : null}
                  </button>
                );
              })}
            </PopoverContent>
          </Popover>
        </div>
      </section>

      <section>
        <SectionLabel>Project</SectionLabel>
        <div className="-mx-1.5 flex flex-col">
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
          {primaryLink ? (
            <div className="pl-5">
              <Menu label="Milestone" icon={<Diamond className="h-3.5 w-3.5 text-muted-foreground" />} value={milestoneName ?? "Milestone"} muted={!milestoneName}>
                <button
                  type="button"
                  className={ITEM}
                  onClick={() =>
                    void setIssueMilestoneAction(issue.id, primaryLink.projectId, null, projectLinks).then((saved) => {
                      if (saved) onIssue(saved);
                      onRefresh();
                    })
                  }
                >
                  No milestone
                </button>
                {(delivery?.milestones ?? [])
                  .filter((item) => projectLinks.some((link) => link.projectId === item.projectId))
                  .map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className={ITEM}
                      onClick={() =>
                        void setIssueMilestoneAction(issue.id, item.projectId, item.id, projectLinks).then((saved) => {
                          if (saved) onIssue(saved);
                          onRefresh();
                        })
                      }
                    >
                      {item.name}
                    </button>
                  ))}
              </Menu>
            </div>
          ) : null}
        </div>
      </section>

      <Relations issueId={issue.id} relations={relations} onRefresh={onRefresh} />

      <RailTimeResources issueId={issue.id} entries={time} rollupSeconds={rollupSeconds} resources={resources} onLogTime={onLogTime} onAddResource={onAddResource} onRefresh={onRefresh} />

      {error ? <p className="text-xs text-destructive">{error}</p> : null}
    </aside>
  );
}
