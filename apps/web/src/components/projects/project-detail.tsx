"use client";

import {
  assignWorkflowAction,
  createProjectUpdateAction,
  deleteMilestoneAction,
  saveMilestoneAction,
  setProjectLabelsAction,
  setProjectStatusAction,
  setProjectTeamsAction,
  updateProjectAction,
} from "@/lib/actions";
import { HEALTH_VALUES, PROJECT_PRIORITIES } from "@cline/config/constants";
import type { LabelRecord, MemberItem, ProjectDetail, ProjectStatusRecord, TeamItem, WorkflowRecord } from "@cline/db";
import { Button, HealthBadge, Input, ProgressRing, Sparkline, Textarea, toast } from "@cline/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

const field = "h-8 rounded-md border border-border bg-card px-2 text-xs";

export function ProjectDetailView({
  project,
  statuses,
  teams,
  members,
  labels,
  workflows,
  isAdmin,
}: {
  project: ProjectDetail;
  statuses: ProjectStatusRecord[];
  teams: TeamItem[];
  members: MemberItem[];
  labels: LabelRecord[];
  workflows: WorkflowRecord[];
  isAdmin: boolean;
}) {
  const router = useRouter();
  const [name, setName] = useState(project.name);
  const [summary, setSummary] = useState(project.summary);
  const [leadId, setLeadId] = useState(project.leadId ?? "");
  const [priority, setPriority] = useState(project.priority);
  const [health, setHealth] = useState(project.health);
  const [startDate, setStartDate] = useState(project.startDate ?? "");
  const [targetDate, setTargetDate] = useState(project.targetDate ?? "");
  const [teamIds, setTeamIds] = useState(project.teamIds);
  const [labelIds, setLabelIds] = useState(project.labelIds);
  const [updateBody, setUpdateBody] = useState("");
  const [updateHealth, setUpdateHealth] = useState(project.health === "none" ? "on_track" : project.health);
  const [milestone, setMilestone] = useState("");
  const [milestoneDate, setMilestoneDate] = useState("");
  const [publicOnRoadmap, setPublicOnRoadmap] = useState(project.publicOnRoadmap);
  const [pending, setPending] = useState(false);

  async function run(work: () => Promise<unknown>, ok: string) {
    setPending(true);
    try {
      await work();
      toast(ok);
      router.refresh();
    } catch (error) {
      toast("Could not save", error instanceof Error ? error.message : "Could not save.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-8 px-6 py-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <Input value={name} onChange={(event) => setName(event.target.value)} aria-label="Project name" />
          <Textarea value={summary} onChange={(event) => setSummary(event.target.value)} aria-label="Summary" />
        </div>
        <div className="flex items-center gap-3">
          <ProgressRing value={project.percentComplete} size={36} />
          <div>
            <p className="text-sm tabular-nums">
              {project.doneCount}/{project.issueCount}
            </p>
            <p className="text-xs text-muted-foreground">{project.percentComplete}%</p>
          </div>
          <Sparkline values={project.sparkline} />
        </div>
      </div>
      <div className="flex flex-wrap gap-2 text-xs">
        <Link href={`/?project=${project.id}`} className="rounded-md border border-border px-2 py-1 hover:bg-accent">
          Issues
        </Link>
        <Link href={`/projects/${project.id}/docs`} className="rounded-md border border-border px-2 py-1 hover:bg-accent">
          Documents
        </Link>
        <Link href={`/announcements?scope=project&project=${project.id}`} className="rounded-md border border-border px-2 py-1 hover:bg-accent">
          Announcements
        </Link>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Status
          <select className={field} value={project.statusId ?? ""} onChange={(event) => void run(() => setProjectStatusAction(project.id, event.target.value), "Status updated")}>
            {statuses.map((status) => (
              <option key={status.id} value={status.id}>
                {status.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Health
          <span className="text-sm">
            <HealthBadge health={project.health} />
          </span>
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Priority
          <select className={field} value={priority} onChange={(event) => setPriority(event.target.value)}>
            {PROJECT_PRIORITIES.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Lead
          <select className={field} value={leadId} onChange={(event) => setLeadId(event.target.value)}>
            <option value="">No lead</option>
            {members.map((member) => (
              <option key={member.id} value={member.id}>
                {member.name || member.email}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Start
          <input type="date" className={field} value={startDate} onChange={(event) => setStartDate(event.target.value)} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Target
          <input type="date" className={field} value={targetDate} onChange={(event) => setTargetDate(event.target.value)} />
        </label>
      </div>
      <fieldset className="flex flex-wrap gap-3 text-xs">
        <legend className="mb-1 text-muted-foreground">Teams</legend>
        {teams.map((team) => (
          <label key={team.id} className="flex items-center gap-1">
            <input
              type="checkbox"
              checked={teamIds.includes(team.id)}
              onChange={(event) => setTeamIds((current) => (event.target.checked ? [...current, team.id] : current.filter((id) => id !== team.id)))}
            />
            {team.name}
          </label>
        ))}
      </fieldset>
      <fieldset className="flex flex-wrap gap-3 text-xs">
        <legend className="mb-1 text-muted-foreground">Labels</legend>
        {labels.length === 0 ? <span className="text-muted-foreground">No project labels yet.</span> : null}
        {labels.map((label) => (
          <label key={label.id} className="flex items-center gap-1">
            <input
              type="checkbox"
              checked={labelIds.includes(label.id)}
              onChange={(event) => setLabelIds((current) => (event.target.checked ? [...current, label.id] : current.filter((id) => id !== label.id)))}
            />
            {label.name}
          </label>
        ))}
      </fieldset>
      <label className="flex items-center gap-2 text-xs">
        <input type="checkbox" checked={publicOnRoadmap} onChange={(event) => setPublicOnRoadmap(event.target.checked)} />
        Show on the public roadmap
      </label>
      {isAdmin ? (
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Workflow
          <select
            className={field}
            value={project.workflowId ?? ""}
            onChange={(event) => {
              if (!event.target.value) return;
              void run(() => assignWorkflowAction({ workflowId: event.target.value, projectId: project.id }), "Workflow assigned");
            }}
          >
            <option value="">Workspace default</option>
            {workflows.map((workflow) => (
              <option key={workflow.id} value={workflow.id}>
                {workflow.name}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <Button
        disabled={pending}
        className="w-fit"
        onClick={() =>
          void run(
            () =>
              Promise.all([
                updateProjectAction({
                  id: project.id,
                  name,
                  summary,
                  leadId: leadId || null,
                  priority,
                  health,
                  startDate: startDate || null,
                  targetDate: targetDate || null,
                  publicOnRoadmap,
                }),
                setProjectTeamsAction(project.id, teamIds),
                setProjectLabelsAction(project.id, labelIds),
              ]),
            "Project saved",
          )
        }
      >
        Save
      </Button>
      <section>
        <h2 className="text-sm font-medium">Milestones</h2>
        <ul className="mt-2 flex flex-col gap-2">
          {project.milestones.map((item) => (
            <li key={item.id} className="flex items-center justify-between gap-2 text-sm">
              <span>
                {item.name}
                {item.targetDate ? <span className="ml-2 text-xs text-muted-foreground">{item.targetDate.slice(0, 10)}</span> : null}
                {item.completedAt ? <span className="ml-2 text-xs text-muted-foreground">Done</span> : null}
              </span>
              <span className="flex gap-2">
                <Button size="sm" variant="ghost" onClick={() => void run(() => saveMilestoneAction({ id: item.id, name: item.name, completed: !item.completedAt }), item.completedAt ? "Reopened" : "Completed")}>
                  {item.completedAt ? "Reopen" : "Complete"}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => void run(() => deleteMilestoneAction(item.id), "Milestone removed")}>
                  Remove
                </Button>
              </span>
            </li>
          ))}
        </ul>
        <form
          className="mt-3 flex flex-wrap gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void run(async () => {
              await saveMilestoneAction({ projectId: project.id, name: milestone, targetDate: milestoneDate || null });
              setMilestone("");
              setMilestoneDate("");
            }, "Milestone added");
          }}
        >
          <Input value={milestone} onChange={(event) => setMilestone(event.target.value)} placeholder="Milestone" required />
          <input type="date" className={field} value={milestoneDate} onChange={(event) => setMilestoneDate(event.target.value)} aria-label="Milestone date" />
          <Button type="submit" size="sm" disabled={pending}>
            Add
          </Button>
        </form>
      </section>
      <section>
        <h2 className="text-sm font-medium">Updates</h2>
        <form
          className="mt-2 flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void run(async () => {
              await createProjectUpdateAction({ projectId: project.id, health: updateHealth, bodyMd: updateBody });
              setUpdateBody("");
              setHealth(updateHealth);
            }, "Update posted");
          }}
        >
          <select className={field} value={updateHealth} onChange={(event) => setUpdateHealth(event.target.value)} aria-label="Update health">
            {HEALTH_VALUES.filter((item) => item !== "none").map((item) => (
              <option key={item} value={item}>
                {item.replaceAll("_", " ")}
              </option>
            ))}
          </select>
          <Textarea value={updateBody} onChange={(event) => setUpdateBody(event.target.value)} placeholder="What changed" required />
          <Button type="submit" size="sm" className="w-fit" disabled={pending}>
            Post update
          </Button>
        </form>
        <ul className="mt-4 flex flex-col gap-3">
          {project.updates.map((update) => (
            <li key={update.id} className="rounded-md border border-border px-3 py-2">
              <p className="text-xs text-muted-foreground">
                <HealthBadge health={update.health} /> · {update.authorName || "Someone"} · {update.createdAt.slice(0, 10)}
              </p>
              <p className="mt-1 whitespace-pre-wrap text-sm">{update.bodyMd}</p>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
