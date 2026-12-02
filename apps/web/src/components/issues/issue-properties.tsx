"use client";

import type { PickerTarget } from "@/lib/shortcuts/definitions";
import { usePreferences } from "@/components/providers/preferences-provider";
import { listAssignableAgentsAction, loadIssueDeliveryAction, runDeployAction, setIssueDelegateAction, setIssueLabelsAction, setIssueMilestoneAction, setIssueProjectsAction, setIssueReleaseAction, setIssueSprintAction, setRoadmapVisibilityAction, transitionIssueAction, updateIssueAction } from "@/lib/actions";
import { WORKFLOW_STATES, type WorkflowState } from "@cline/config/constants";
import type { BoardIssue, BoardLabel, CycleItem, IssueProjectLink, IssueRelationRecord, IssueResourceRecord, IssueTimeEntryRecord, MemberItem, ProjectItem, TeamItem } from "@cline/db";
import type { EstimateScale } from "@cline/config/constants";
import { PriorityIcon, cn } from "@cline/ui";
import { Bot, ChevronDown, CircleDashed, Diamond, Globe, Lock, Plus, RefreshCcw, Rocket, Zap } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { EstimatePicker } from "./estimate-picker";
import { ProjectMultiSelect } from "./project-multi-select";
import { RailDatePicker } from "./rail-date-picker";
import { RAIL_ROW, RailPicker, type RailOption } from "./rail-picker";
import { RailTimeResources } from "./rail-time-resources";
import { Relations } from "./relations";
import { StatusIcon, UserDot } from "./status-icon";

const PRIORITIES = ["urgent", "high", "medium", "low", "none"] as const;
const ROW = RAIL_ROW;
const NONE = "__none";

function SectionLabel({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-1 flex items-center justify-between">
      <h2 className="text-[11px] font-medium text-muted-foreground">{children}</h2>
      {action}
    </div>
  );
}

function Menu({
  label,
  icon,
  value,
  muted,
  placeholder,
  shortcut,
  action,
  options,
  selected,
  onSelect,
}: {
  label: string;
  icon: ReactNode;
  value: string;
  muted?: boolean;
  placeholder: string;
  shortcut?: string;
  action?: PickerTarget;
  options: RailOption[];
  selected: string[];
  onSelect: (id: string) => void;
}) {
  return (
    <RailPicker
      trigger={
        <button type="button" title={label} className={cn(ROW, muted && "text-muted-foreground")}>
          {icon}
          <span className="truncate">{value}</span>
        </button>
      }
      placeholder={placeholder}
      shortcut={shortcut}
      action={action}
      options={options}
      selected={selected}
      onSelect={onSelect}
    />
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
  const [agents, setAgents] = useState<{ id: string; name: string }[]>([]);
  const [releaseFor, setReleaseFor] = useState<string | null>(null);
  const [releaseDate, setReleaseDate] = useState(issue.releaseDate?.slice(0, 10) ?? "");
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
  useEffect(() => {
    let cancelled = false;
    void listAssignableAgentsAction()
      .then((rows) => {
        if (!cancelled) setAgents(rows);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);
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

  const stateList = delivery?.states.length ? delivery.states : WORKFLOW_STATES.map((state) => ({ id: state, name: state, isRelease: false, legacy: true as const }));

  function pickState(id: string) {
    const state = stateList.find((item) => item.id === id);
    if (!state) return;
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
  }

  const milestoneOptions = (delivery?.milestones ?? []).filter((item) => projectLinks.some((link) => link.projectId === item.projectId));
  const none = (label: string, iconNode?: ReactNode): RailOption => ({ id: NONE, label, icon: iconNode ?? <CircleDashed className="h-3.5 w-3.5" /> });

  const secondary: { key: string; filled: boolean; node: ReactNode }[] = [
    {
      key: "cycle",
      filled: Boolean(issue.cycleName),
      node: (
        <Menu
          label="Cycle"
          icon={<RefreshCcw className="h-3.5 w-3.5 text-muted-foreground" />}
          value={issue.cycleName ?? "Cycle"}
          muted={!issue.cycleName}
          placeholder="Set cycle..."
          options={[none("No cycle", <RefreshCcw className="h-3.5 w-3.5" />), ...cycles.map((cycle) => ({ id: cycle.id, label: cycle.name, icon: <RefreshCcw className="h-3.5 w-3.5" /> }))]}
          selected={[issue.cycleId ?? NONE]}
          onSelect={(id) => void save({ id: issue.id, cycleId: id === NONE ? null : id })}
        />
      ),
    },
    {
      key: "sprint",
      filled: Boolean(issue.sprintName),
      node: (
        <Menu
          label="Sprint"
          icon={<Zap className="h-3.5 w-3.5 text-muted-foreground" />}
          value={issue.sprintName ?? "Sprint"}
          muted={!issue.sprintName}
          placeholder="Set sprint..."
          options={[none("No sprint", <Zap className="h-3.5 w-3.5" />), ...(delivery?.sprints ?? []).map((sprint) => ({ id: sprint.id, label: sprint.name, icon: <Zap className="h-3.5 w-3.5" /> }))]}
          selected={[issue.sprintId ?? NONE]}
          onSelect={(id) => void setIssueSprintAction(issue.id, id === NONE ? null : id).then(onRefresh)}
        />
      ),
    },
    {
      key: "release",
      filled: Boolean(issue.releaseName),
      node: (
        <Menu
          label="Release"
          icon={<Rocket className="h-3.5 w-3.5 text-muted-foreground" />}
          value={issue.releaseName ?? "Release"}
          muted={!issue.releaseName}
          placeholder="Set release..."
          options={[none("No release", <Rocket className="h-3.5 w-3.5" />), ...(delivery?.releases ?? []).map((release) => ({ id: release.id, label: release.name, icon: <Rocket className="h-3.5 w-3.5" /> }))]}
          selected={[issue.releaseId ?? NONE]}
          onSelect={(id) => void setIssueReleaseAction(issue.id, id === NONE ? null : id).then(onRefresh)}
        />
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
      filled: Boolean(issue.delegateAppId),
      node: (
        <Menu
          label="Delegate"
          icon={<Bot className="h-3.5 w-3.5 text-muted-foreground" />}
          value={issue.delegateAppName ?? "Delegate"}
          muted={!issue.delegateAppId}
          placeholder="Delegate to an agent..."
          options={[none("No agent", <Bot className="h-3.5 w-3.5" />), ...agents.map((agent) => ({ id: agent.id, label: agent.name, icon: <Bot className="h-3.5 w-3.5" /> }))]}
          selected={[issue.delegateAppId ?? NONE]}
          onSelect={(id) => void setIssueDelegateAction(issue.id, id === NONE ? null : id).then((saved) => { onIssue(saved); onRefresh(); }).catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not delegate the issue"))}
        />
      ),
    },
  ];
  const hiddenCount = secondary.filter((row) => !row.filled).length;

  return (
    <aside className="w-full shrink-0 space-y-5 border-t border-white/[0.06] px-5 py-5 lg:w-[264px] lg:overflow-y-auto lg:border-l lg:border-t-0">
      <section>
        <SectionLabel>Properties</SectionLabel>
        <div className="-mx-1.5 flex flex-col">
          <Menu
            label="Status"
            icon={<StatusIcon name={statusName} />}
            value={statusName}
            placeholder="Change status..."
            shortcut="S"
            action="status"
            options={stateList.map((state) => ({ id: state.id, label: state.name, icon: <StatusIcon name={state.name} /> }))}
            selected={stateList.filter((state) => state.name === statusName || state.id === issue.workflowStateId).map((state) => state.id)}
            onSelect={pickState}
          />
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
          <Menu
            label="Priority"
            icon={<PriorityIcon priority={issue.priority} />}
            value={issue.priority === "none" ? "No priority" : issue.priority.charAt(0).toUpperCase() + issue.priority.slice(1)}
            muted={issue.priority === "none"}
            placeholder="Set priority..."
            shortcut="P"
            action="priority"
            options={PRIORITIES.map((priority) => ({ id: priority, label: priority === "none" ? "No priority" : priority.charAt(0).toUpperCase() + priority.slice(1), icon: <PriorityIcon priority={priority} /> }))}
            selected={[issue.priority]}
            onSelect={(id) => void save({ id: issue.id, priority: id as (typeof PRIORITIES)[number] })}
          />
          <RailPicker
            trigger={
              <button type="button" title="Assignee" className={cn(ROW, !issue.assigneeId && "text-muted-foreground")}>
                {issue.assigneeId ? <UserDot name={nameOf({ name: issue.assigneeName, email: issue.assigneeEmail ?? "" })} /> : <CircleDashed className="h-3.5 w-3.5" />}
                <span className="truncate">{issue.assigneeId ? nameOf({ name: issue.assigneeName, email: issue.assigneeEmail ?? "" }) : "Assign"}</span>
              </button>
            }
            placeholder="Assign to..."
            shortcut="A"
            action="assignee"
            options={[none("No assignee"), ...members.map((member) => ({ id: member.id, label: member.name || member.email, icon: <UserDot name={member.name || member.email} />, keywords: [member.email] }))]}
            selected={[issue.assigneeId ?? NONE]}
            onSelect={(id) => void save({ id: issue.id, assigneeId: id === NONE ? null : id })}
          />
          <Menu
            label="Team"
            icon={<span className="inline-flex h-3.5 w-3.5 items-center justify-center rounded bg-indigo-500/80 text-[8px] font-semibold uppercase text-white">{(issue.teamName ?? "-").slice(0, 1)}</span>}
            value={issue.teamName ?? "No team"}
            muted={!issue.teamName}
            placeholder="Set team..."
            options={[none("No team"), ...teams.map((team) => ({ id: team.id, label: team.name, icon: <span className="inline-flex h-3.5 w-3.5 items-center justify-center rounded bg-indigo-500/80 text-[8px] font-semibold uppercase text-white">{team.name.slice(0, 1)}</span> }))]}
            selected={[issue.teamId ?? NONE]}
            onSelect={(id) => void save({ id: issue.id, teamId: id === NONE ? null : id })}
          />
          <EstimatePicker scale={scale} value={issue.estimate} onChange={(estimate) => void save({ id: issue.id, estimate })} />
          <RailDatePicker value={issue.dueDate} weekStartsOn={preferences.firstDayOfWeek} onChange={(dueDate) => void save({ id: issue.id, dueDate })} />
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
          <RailPicker
            trigger={
              <button type="button" aria-label="Add label" className="inline-flex h-6 w-6 items-center justify-center rounded-full text-muted-foreground hover:bg-white/[0.06] hover:text-foreground">
                <Plus className="h-3.5 w-3.5" />
              </button>
            }
            placeholder="Add labels..."
            shortcut="L"
            action="labels"
            multi
            options={labels.map((label) => ({ id: label.id, label: label.name, icon: <span className="h-2 w-2 rounded-full" style={{ background: label.color }} /> }))}
            selected={issue.labels.map((label) => label.id)}
            onSelect={(id) => {
              const on = issue.labels.some((item) => item.id === id);
              const ids = on ? issue.labels.filter((item) => item.id !== id).map((item) => item.id) : [...issue.labels.map((item) => item.id), id];
              void setIssueLabelsAction(issue.id, ids)
                .then((saved) => {
                  if (saved) onIssue(saved);
                  onRefresh();
                })
                .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not update labels"));
            }}
          />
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
              <Menu
                label="Milestone"
                icon={<Diamond className="h-3.5 w-3.5 text-muted-foreground" />}
                value={milestoneName ?? "Milestone"}
                muted={!milestoneName}
                placeholder="Set milestone..."
                options={[none("No milestone", <Diamond className="h-3.5 w-3.5" />), ...milestoneOptions.map((item) => ({ id: item.id, label: item.name, icon: <Diamond className="h-3.5 w-3.5" /> }))]}
                selected={[primaryLink.milestoneId ?? NONE]}
                onSelect={(id) =>
                  void setIssueMilestoneAction(issue.id, id === NONE ? primaryLink.projectId : milestoneOptions.find((item) => item.id === id)?.projectId ?? primaryLink.projectId, id === NONE ? null : id, projectLinks).then((saved) => {
                    if (saved) onIssue(saved);
                    onRefresh();
                  })
                }
              />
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
