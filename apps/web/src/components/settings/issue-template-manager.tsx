"use client";

import { archiveIssueTemplateAction, saveIssueTemplateAction } from "@/lib/actions";
import { applyIssueTemplate } from "@cline/helpers/template";
import { WORKFLOW_STATES } from "@cline/config/constants";
import type { BoardLabel, IssueTemplateRecord, MemberItem, ProjectItem, TeamItem } from "@cline/db";
import { Button, Input, Textarea } from "@cline/ui";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";

const empty = {
  id: "",
  name: "",
  description: "",
  teamId: "",
  titleTemplate: "",
  bodyMd: "",
  labelIds: [] as string[],
  state: "",
  priority: "",
  estimate: "",
  assigneeId: "",
  projectId: "",
  dueOffsetDays: "",
};

export function IssueTemplateManager({
  templates,
  labels,
  teams,
  members,
  projects,
  actorName,
  defaultTeamId = "",
}: {
  templates: IssueTemplateRecord[];
  labels: BoardLabel[];
  teams: TeamItem[];
  members: MemberItem[];
  projects: ProjectItem[];
  actorName: string;
  defaultTeamId?: string;
}) {
  const router = useRouter();
  const [form, setForm] = useState({ ...empty, teamId: defaultTeamId });
  const [error, setError] = useState<string | null>(null);
  const preview = useMemo(
    () => applyIssueTemplate({ titleTemplate: form.titleTemplate, bodyMd: form.bodyMd, defaults: { dueOffsetDays: form.dueOffsetDays === "" ? null : Number(form.dueOffsetDays) } }, { userName: actorName }),
    [form.titleTemplate, form.bodyMd, form.dueOffsetDays, actorName],
  );

  function load(template: IssueTemplateRecord) {
    setForm({
      id: template.id,
      name: template.name,
      description: template.description,
      teamId: template.teamId ?? "",
      titleTemplate: template.titleTemplate,
      bodyMd: template.bodyMd,
      labelIds: template.labelIds,
      state: template.defaults.state ?? "",
      priority: template.defaults.priority ?? "",
      estimate: template.defaults.estimate == null ? "" : String(template.defaults.estimate),
      assigneeId: template.defaults.assigneeId ?? "",
      projectId: template.defaults.projectId ?? "",
      dueOffsetDays: template.defaults.dueOffsetDays == null ? "" : String(template.defaults.dueOffsetDays),
    });
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[280px_minmax(0,1fr)]">
      <div>
        <button type="button" className="mb-2 text-xs text-muted-foreground hover:text-foreground" onClick={() => setForm({ ...empty, teamId: defaultTeamId })}>
          + New template
        </button>
        <ul className="flex flex-col">
          {templates.map((template) => (
            <li key={template.id}>
              <button type="button" className="w-full rounded px-2 py-1.5 text-left text-sm hover:bg-accent" onClick={() => load(template)}>
                {template.name}
                {template.archivedAt ? <span className="ml-2 text-[10px] text-muted-foreground">Archived</span> : null}
              </button>
            </li>
          ))}
        </ul>
      </div>
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          void saveIssueTemplateAction({
            id: form.id || undefined,
            name: form.name,
            description: form.description,
            teamId: form.teamId || null,
            titleTemplate: form.titleTemplate,
            bodyMd: form.bodyMd,
            labelIds: form.labelIds,
            defaults: {
              state: form.state || null,
              priority: form.priority || null,
              estimate: form.estimate === "" ? null : Number(form.estimate),
              assigneeId: form.assigneeId || null,
              projectId: form.projectId || null,
              dueOffsetDays: form.dueOffsetDays === "" ? null : Number(form.dueOffsetDays),
            },
          })
            .then(() => {
              setError(null);
              router.refresh();
            })
            .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not save the template"));
        }}
      >
        <Input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="Template name" aria-label="Template name" required />
        <Input value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} placeholder="Description" aria-label="Description" />
        <select value={form.teamId} onChange={(event) => setForm({ ...form, teamId: event.target.value })} className="h-8 rounded-md border border-border bg-card px-2 text-xs" aria-label="Team">
          <option value="">Workspace</option>
          {teams.map((team) => (
            <option key={team.id} value={team.id}>
              {team.key} · {team.name}
            </option>
          ))}
        </select>
        <Input value={form.titleTemplate} onChange={(event) => setForm({ ...form, titleTemplate: event.target.value })} placeholder="Title template. Tokens: {{date}} {{user}}" aria-label="Title template" />
        <Textarea value={form.bodyMd} onChange={(event) => setForm({ ...form, bodyMd: event.target.value })} placeholder="Body markdown" aria-label="Body" rows={6} />
        <div className="grid gap-2 md:grid-cols-2">
          <select value={form.state} onChange={(event) => setForm({ ...form, state: event.target.value })} className="h-8 rounded-md border border-border bg-card px-2 text-xs" aria-label="Default status">
            <option value="">Default status</option>
            {WORKFLOW_STATES.map((state) => (
              <option key={state}>{state}</option>
            ))}
          </select>
          <select value={form.priority} onChange={(event) => setForm({ ...form, priority: event.target.value })} className="h-8 rounded-md border border-border bg-card px-2 text-xs" aria-label="Default priority">
            <option value="">Default priority</option>
            {["urgent", "high", "medium", "low", "none"].map((priority) => (
              <option key={priority}>{priority}</option>
            ))}
          </select>
          <Input value={form.estimate} onChange={(event) => setForm({ ...form, estimate: event.target.value })} placeholder="Estimate" aria-label="Estimate" />
          <Input value={form.dueOffsetDays} onChange={(event) => setForm({ ...form, dueOffsetDays: event.target.value })} placeholder="Due in days" aria-label="Due offset" />
          <select value={form.assigneeId} onChange={(event) => setForm({ ...form, assigneeId: event.target.value })} className="h-8 rounded-md border border-border bg-card px-2 text-xs" aria-label="Default assignee">
            <option value="">Assignee</option>
            {members.map((member) => (
              <option key={member.id} value={member.id}>
                {member.name || member.email}
              </option>
            ))}
          </select>
          <select value={form.projectId} onChange={(event) => setForm({ ...form, projectId: event.target.value })} className="h-8 rounded-md border border-border bg-card px-2 text-xs" aria-label="Default project">
            <option value="">Project</option>
            {projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-wrap gap-2">
          {labels.map((label) => {
            const on = form.labelIds.includes(label.id);
            return (
              <button
                key={label.id}
                type="button"
                className={`rounded-full border px-2 py-0.5 text-xs ${on ? "border-foreground" : "border-border text-muted-foreground"}`}
                onClick={() => setForm({ ...form, labelIds: on ? form.labelIds.filter((id) => id !== label.id) : [...form.labelIds, label.id] })}
              >
                {label.name}
              </button>
            );
          })}
        </div>
        <div className="rounded-md border border-border p-3 text-xs">
          <p className="font-medium">{preview.title}</p>
          <p className="mt-2 whitespace-pre-wrap text-muted-foreground">{preview.description || "Body preview"}</p>
          {preview.dueDate ? <p className="mt-2 text-muted-foreground">Due {preview.dueDate}</p> : null}
        </div>
        {error ? <p className="text-xs text-destructive">{error}</p> : null}
        <div className="flex gap-2">
          <Button type="submit">Save template</Button>
          {form.id ? (
            <Button type="button" variant="outline" onClick={() => void archiveIssueTemplateAction(form.id, true).then(() => router.refresh())}>
              Archive
            </Button>
          ) : null}
        </div>
      </form>
    </div>
  );
}
