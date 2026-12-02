"use client";

import { archiveIssueTemplateAction, saveIssueTemplateAction } from "@/lib/actions";
import { applyIssueTemplate } from "@cline/helpers/template";
import { WORKFLOW_STATES } from "@cline/config/constants";
import type { BoardLabel, IssueTemplateRecord, MemberItem, ProjectItem, TeamItem } from "@cline/db";
import { PriorityIcon, cn, toast } from "@cline/ui";
import { Archive, ArchiveRestore, Box, CalendarClock, ChevronDown, Copy, Eye, FileText, Pencil, Plus, Tag, Triangle, UserRound, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { settingsPrimaryButtonClass } from "./settings-card";
import { PropertyPill, RowMenu, SettingsEmpty, SettingsList, SettingsShell, humanize, settingsGhostButtonClass } from "./settings-kit";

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
type Form = typeof empty;

const PRIORITIES = ["urgent", "high", "medium", "low", "none"];
const ESTIMATES = ["0", "1", "2", "3", "5", "8", "13"];
const DUE = ["1", "3", "7", "14", "30"];

function StateIcon({ state }: { state: string }) {
  const done = state === "Done";
  const progress = state === "In Progress";
  return (
    <svg viewBox="0 0 14 14" className="h-3.5 w-3.5">
      <circle cx="7" cy="7" r="5.5" fill={done ? "#5e6ad2" : "none"} stroke={done ? "#5e6ad2" : progress ? "#f2c94c" : "hsl(var(--ink-muted))"} strokeWidth="1.5" strokeDasharray={state === "Backlog" ? "2 1.6" : undefined} />
      {progress ? <path d="M7 3.5 A3.5 3.5 0 0 1 7 10.5 Z" fill="#f2c94c" /> : null}
      {done ? <path d="M4.4 7.1 6.2 8.9 9.7 5.3" stroke="hsl(var(--surface-panel))" strokeWidth="1.6" fill="none" strokeLinecap="round" /> : null}
    </svg>
  );
}

function withCurrent(list: string[], current: string) {
  return current && !list.includes(current) ? [...list, current].sort((a, b) => Number(a) - Number(b)) : list;
}

export function IssueTemplateManager({
  templates,
  labels,
  teams,
  members,
  projects,
  actorName,
  defaultTeamId = "",
  embedded,
}: {
  templates: IssueTemplateRecord[];
  labels: BoardLabel[];
  teams: TeamItem[];
  members: MemberItem[];
  projects: ProjectItem[];
  actorName: string;
  defaultTeamId?: string;
  /** Render without the page header (used inside the team settings subpage). */
  embedded?: boolean;
}) {
  const router = useRouter();
  const inline = embedded ?? Boolean(defaultTeamId);
  const [form, setForm] = useState<Form | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const [pending, setPending] = useState(false);
  const [showArchived, setShowArchived] = useState(false);

  const preview = useMemo(
    () =>
      form
        ? applyIssueTemplate({ titleTemplate: form.titleTemplate, bodyMd: form.bodyMd, defaults: { dueOffsetDays: form.dueOffsetDays === "" ? null : Number(form.dueOffsetDays) } }, { userName: actorName })
        : null,
    [form, actorName],
  );

  const toForm = (template: IssueTemplateRecord): Form => ({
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

  async function save(next: Form, ok: string) {
    setPending(true);
    try {
      await saveIssueTemplateAction({
        id: next.id || undefined,
        name: next.name,
        description: next.description,
        teamId: next.teamId || null,
        titleTemplate: next.titleTemplate,
        bodyMd: next.bodyMd,
        labelIds: next.labelIds,
        defaults: {
          state: next.state || null,
          priority: next.priority || null,
          estimate: next.estimate === "" ? null : Number(next.estimate),
          assigneeId: next.assigneeId || null,
          projectId: next.projectId || null,
          dueOffsetDays: next.dueOffsetDays === "" ? null : Number(next.dueOffsetDays),
        },
      });
      toast(ok);
      router.refresh();
      return true;
    } catch (cause) {
      toast("Could not save", cause instanceof Error ? cause.message : "Could not save the template");
      return false;
    } finally {
      setPending(false);
    }
  }

  async function archive(template: IssueTemplateRecord) {
    try {
      await archiveIssueTemplateAction(template.id, !template.archivedAt);
      toast(template.archivedAt ? "Template restored" : "Template archived");
      router.refresh();
    } catch (cause) {
      toast("Could not update", cause instanceof Error ? cause.message : "Could not update the template");
    }
  }

  const teamLabel = (id: string | null) => {
    const team = teams.find((item) => item.id === id);
    return team ? team.name : "Workspace";
  };

  function badges(template: IssueTemplateRecord) {
    const out: { key: string; icon: React.ReactNode; text: string }[] = [];
    if (template.defaults.state) out.push({ key: "s", icon: <StateIcon state={template.defaults.state} />, text: template.defaults.state });
    if (template.defaults.priority) out.push({ key: "p", icon: <PriorityIcon priority={template.defaults.priority} className="h-3 w-3" />, text: humanize(template.defaults.priority) });
    if (template.defaults.estimate != null) out.push({ key: "e", icon: <Triangle className="h-3 w-3" />, text: `${template.defaults.estimate} pts` });
    if (template.defaults.assigneeId) {
      const member = members.find((item) => item.id === template.defaults.assigneeId);
      out.push({ key: "a", icon: <UserRound className="h-3 w-3" />, text: member?.name || member?.email || "Assignee" });
    }
    if (template.labelIds.length) {
      const first = labels.find((label) => label.id === template.labelIds[0]);
      out.push({ key: "l", icon: <span className="h-2 w-2 rounded-full" style={{ background: first?.color ?? "hsl(var(--ink-muted))" }} />, text: template.labelIds.length === 1 ? first?.name ?? "1 label" : `${template.labelIds.length} labels` });
    }
    return out;
  }

  if (form) {
    const editor = (
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          void save(form, form.id ? "Template saved" : "Template created").then((ok) => ok && setForm(null));
        }}
      >
        <div className="rounded-[8px] border border-line bg-surface-raised">
          <div className="px-5 pb-3 pt-5">
            <input
              autoFocus
              required
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
              placeholder="Template name"
              aria-label="Template name"
              className="w-full bg-transparent text-[18px] font-semibold text-ink outline-none placeholder:text-ink-faint"
            />
            <input
              value={form.description}
              onChange={(event) => setForm({ ...form, description: event.target.value })}
              placeholder="Add a short description…"
              aria-label="Description"
              className="mt-1 w-full bg-transparent text-[13px] text-ink-muted outline-none placeholder:text-ink-faint"
            />
          </div>
          <div className="border-t border-surface-hover px-5 py-4">
            <input
              value={form.titleTemplate}
              onChange={(event) => setForm({ ...form, titleTemplate: event.target.value })}
              placeholder="Issue title"
              aria-label="Title template"
              className="w-full bg-transparent text-[15px] font-medium text-ink outline-none placeholder:text-ink-faint"
            />
            <textarea
              value={form.bodyMd}
              onChange={(event) => setForm({ ...form, bodyMd: event.target.value })}
              placeholder={"Add description… Markdown is supported. Use {{date}} and {{user}} tokens."}
              aria-label="Body"
              rows={8}
              className="mt-2 w-full resize-y bg-transparent text-[13px] leading-relaxed text-ink outline-none placeholder:text-ink-faint"
            />
          </div>
          <div className="flex flex-wrap items-center gap-1.5 border-t border-surface-hover px-4 py-3">
            {!defaultTeamId ? (
              <PropertyPill
                icon={<Users />}
                placeholder="Workspace"
                value={form.teamId}
                options={[{ value: "", label: "Workspace", icon: <Box className="h-3.5 w-3.5" /> }, ...teams.map((team) => ({ value: team.id, label: team.name, hint: team.key }))]}
                onChange={(teamId) => setForm({ ...form, teamId })}
              />
            ) : null}
            <PropertyPill
              icon={<StateIcon state="Backlog" />}
              placeholder="Status"
              value={form.state}
              options={[{ value: "", label: "No default status" }, ...WORKFLOW_STATES.map((state) => ({ value: state, label: state, icon: <StateIcon state={state} /> }))]}
              onChange={(state) => setForm({ ...form, state })}
            />
            <PropertyPill
              icon={<PriorityIcon priority="none" />}
              placeholder="Priority"
              value={form.priority}
              options={[{ value: "", label: "No default priority" }, ...PRIORITIES.map((priority) => ({ value: priority, label: priority === "none" ? "No priority" : humanize(priority), icon: <PriorityIcon priority={priority} /> }))]}
              onChange={(priority) => setForm({ ...form, priority })}
            />
            <PropertyPill
              icon={<Triangle />}
              placeholder="Estimate"
              value={form.estimate}
              options={[{ value: "", label: "No estimate" }, ...withCurrent(ESTIMATES, form.estimate).map((value) => ({ value, label: `${value} ${value === "1" ? "point" : "points"}`, icon: <Triangle /> }))]}
              onChange={(estimate) => setForm({ ...form, estimate })}
            />
            <PropertyPill
              icon={<CalendarClock />}
              placeholder="Due date"
              value={form.dueOffsetDays}
              options={[{ value: "", label: "No due date" }, ...withCurrent(DUE, form.dueOffsetDays).map((value) => ({ value, label: `Due in ${value} ${value === "1" ? "day" : "days"}`, icon: <CalendarClock /> }))]}
              onChange={(dueOffsetDays) => setForm({ ...form, dueOffsetDays })}
            />
            <PropertyPill
              icon={<UserRound />}
              placeholder="Assignee"
              searchable
              value={form.assigneeId}
              options={[{ value: "", label: "No assignee" }, ...members.map((member) => ({ value: member.id, label: member.name || member.email, icon: <UserRound /> }))]}
              onChange={(assigneeId) => setForm({ ...form, assigneeId })}
            />
            <PropertyPill
              icon={<Box />}
              placeholder="Project"
              searchable
              value={form.projectId}
              options={[{ value: "", label: "No project" }, ...projects.map((project) => ({ value: project.id, label: project.name, icon: <Box /> }))]}
              onChange={(projectId) => setForm({ ...form, projectId })}
            />
            <PropertyPill
              icon={<Tag />}
              placeholder="Labels"
              multiple
              searchable
              values={form.labelIds}
              options={labels.map((label) => ({ value: label.id, label: label.name, icon: <span className="h-2 w-2 rounded-full" style={{ background: label.color }} /> }))}
              onValuesChange={(labelIds) => setForm({ ...form, labelIds })}
            />
          </div>
        </div>

        <div>
          <button type="button" className={cn(settingsGhostButtonClass, "-ml-2")} onClick={() => setShowPreview((value) => !value)}>
            <Eye className="h-3.5 w-3.5" /> Preview
            <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", showPreview ? "rotate-180" : "")} />
          </button>
          {showPreview && preview ? (
            <div className="mt-2 rounded-[8px] border border-line bg-surface-raised px-4 py-3 text-[13px]">
              <p className="font-medium text-ink">{preview.title || "Untitled issue"}</p>
              <p className="mt-1.5 whitespace-pre-wrap text-ink-muted">{preview.description || "No description"}</p>
              {preview.dueDate ? <p className="mt-2 text-[12px] text-ink-faint">Due {preview.dueDate}</p> : null}
            </div>
          ) : null}
        </div>

        <div className="flex items-center justify-end gap-2">
          <button type="button" className={settingsGhostButtonClass} onClick={() => setForm(null)}>
            Cancel
          </button>
          <button type="submit" className={settingsPrimaryButtonClass} disabled={pending || !form.name.trim()}>
            {form.id ? "Save template" : "Create template"}
          </button>
        </div>
      </form>
    );
    return inline ? (
      <div className="flex flex-col gap-4">
        <button type="button" className="-ml-1 inline-flex w-fit items-center gap-0.5 rounded px-1 text-[13px] text-muted-foreground hover:text-foreground" onClick={() => setForm(null)}>
          ‹ Templates
        </button>
        {editor}
      </div>
    ) : (
      <SettingsShell wide title={form.id ? "Edit template" : "New issue template"} back={{ label: "Issue templates", onClick: () => setForm(null) }}>
        {editor}
      </SettingsShell>
    );
  }

  const active = templates.filter((template) => !template.archivedAt);
  const archived = templates.filter((template) => template.archivedAt);
  const scopes = [
    ...(active.some((template) => !template.teamId) || !defaultTeamId ? [{ id: null as string | null, name: "Workspace templates" }] : []),
    ...teams.filter((team) => active.some((template) => template.teamId === team.id) || team.id === defaultTeamId).map((team) => ({ id: team.id as string | null, name: defaultTeamId ? "Team templates" : team.name })),
  ];
  const newTemplate = () => setForm({ ...empty, teamId: defaultTeamId });

  const renderRow = (template: IssueTemplateRecord) => (
    <div key={template.id} role="button" tabIndex={0} onClick={() => setForm(toForm(template))} onKeyDown={(event) => event.key === "Enter" && setForm(toForm(template))} className="group flex min-h-[52px] cursor-pointer items-center gap-3 border-t border-surface-hover px-3 py-2 first:border-t-0 hover:bg-white/[0.02]">
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-line-strong bg-surface-hover text-ink-muted">
        <FileText className="h-3.5 w-3.5" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="truncate text-[13px] font-medium text-ink">{template.name}</span>
          {template.archivedAt ? <span className="rounded-full border border-line-strong px-1.5 text-[11px] text-ink-muted">Archived</span> : null}
        </div>
        <p className="truncate text-[12px] text-ink-muted">{template.description || template.titleTemplate || template.bodyMd.split("\n")[0] || "No description"}</p>
      </div>
      <div className="hidden shrink-0 items-center gap-1 md:flex">
        {badges(template).map((badge) => (
          <span key={badge.key} className="inline-flex h-[22px] items-center gap-1 rounded-full border border-line-strong px-2 text-[11px] text-ink-muted">
            {badge.icon}
            <span className="max-w-[100px] truncate">{badge.text}</span>
          </span>
        ))}
      </div>
      <RowMenu
        label={`${template.name} actions`}
        actions={[
          { label: "Edit", icon: <Pencil />, onSelect: () => setForm(toForm(template)) },
          { label: "Duplicate", icon: <Copy />, onSelect: () => void save({ ...toForm(template), id: "", name: `${template.name} (copy)` }, "Template duplicated") },
          { label: template.archivedAt ? "Unarchive" : "Archive", icon: template.archivedAt ? <ArchiveRestore /> : <Archive />, separator: true, danger: !template.archivedAt, onSelect: () => void archive(template) },
        ]}
      />
    </div>
  );

  const content = (
    <div className="flex flex-col gap-6">
      {active.length === 0 ? (
        <SettingsList>
          <SettingsEmpty
            title="No issue templates yet"
            description="Templates pre-fill the title, description and properties of new issues so your team files them consistently."
            action={
              <button type="button" className={settingsPrimaryButtonClass} onClick={newTemplate}>
                <Plus /> New template
              </button>
            }
          />
        </SettingsList>
      ) : (
        scopes.map((scope) => {
          const rows = active.filter((template) => (template.teamId ?? null) === scope.id);
          return (
            <section key={scope.id ?? "workspace"}>
              <h2 className="mb-2 px-0.5 text-[13px] font-medium text-ink">{scope.name}</h2>
              <SettingsList>
                {rows.length ? rows.map(renderRow) : <p className="px-4 py-4 text-[12px] text-ink-muted">No templates in {scope.id ? teamLabel(scope.id) : "the workspace"} yet.</p>}
              </SettingsList>
            </section>
          );
        })
      )}
      {archived.length ? (
        <div>
          <button type="button" className={cn(settingsGhostButtonClass, "-ml-2")} onClick={() => setShowArchived((value) => !value)}>
            <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", showArchived ? "" : "-rotate-90")} /> {archived.length} archived
          </button>
          {showArchived ? <SettingsList className="mt-2">{archived.map(renderRow)}</SettingsList> : null}
        </div>
      ) : null}
    </div>
  );

  if (inline)
    return (
      <div className="flex flex-col gap-4">
        <div className="flex justify-end">
          <button type="button" className={settingsPrimaryButtonClass} onClick={newTemplate}>
            <Plus /> New template
          </button>
        </div>
        {content}
      </div>
    );

  return (
    <SettingsShell
      title="Issue templates"
      description="Pre-filled issues for repeatable work. Title and description can use {{date}} and {{user}}."
      actions={
        <button type="button" className={settingsPrimaryButtonClass} onClick={newTemplate}>
          <Plus /> New template
        </button>
      }
    >
      {content}
    </SettingsShell>
  );
}

