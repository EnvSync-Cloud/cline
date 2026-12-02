"use client";

import { deleteProjectTemplateAction, saveProjectTemplateAction } from "@/lib/actions";
import { HEALTH_VALUES, PROJECT_PRIORITIES } from "@cline/config/constants";
import type { ProjectStatusRecord, ProjectTemplateRecord } from "@cline/db";
import { AlertDialog, PriorityIcon, toast } from "@cline/ui";
import { Activity, Box, Copy, Pencil, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { settingsPrimaryButtonClass } from "./settings-card";
import { HealthDot, PropertyPill, RowMenu, SettingsEmpty, SettingsList, SettingsShell, StatusRing, humanize, settingsGhostButtonClass } from "./settings-kit";

type Form = { id: string; name: string; bodyMd: string; statusId: string; priority: string; health: string; rest: ProjectTemplateRecord["defaults"] };

const healthLabel = (value: string) => (value === "none" ? "No health" : humanize(value));
const priorityLabel = (value: string) => (value === "none" ? "No priority" : humanize(value));

export function ProjectTemplateManager({ templates, statuses }: { templates: ProjectTemplateRecord[]; statuses: ProjectStatusRecord[] }) {
  const router = useRouter();
  const [form, setForm] = useState<Form | null>(null);
  const [pending, setPending] = useState(false);
  const [removing, setRemoving] = useState<ProjectTemplateRecord | null>(null);

  const toForm = (template: ProjectTemplateRecord): Form => ({
    id: template.id,
    name: template.name,
    bodyMd: template.bodyMd,
    statusId: template.defaults.statusId ?? "",
    priority: template.defaults.priority ?? "none",
    health: template.defaults.health ?? "none",
    rest: template.defaults,
  });
  const blank = (): Form => ({ id: "", name: "", bodyMd: "", statusId: "", priority: "none", health: "none", rest: {} });

  async function run(work: () => Promise<unknown>, ok: string) {
    setPending(true);
    try {
      await work();
      toast(ok);
      router.refresh();
      return true;
    } catch (error) {
      toast("Could not save", error instanceof Error ? error.message : "Could not save.");
      return false;
    } finally {
      setPending(false);
    }
  }

  const save = (next: Form, ok: string) =>
    run(() => saveProjectTemplateAction({ id: next.id || undefined, name: next.name, bodyMd: next.bodyMd, defaults: { ...next.rest, statusId: next.statusId || null, priority: next.priority, health: next.health } }), ok);

  const statusOf = (id: string | null | undefined) => statuses.find((status) => status.id === id);

  if (form) {
    return (
      <SettingsShell title={form.id ? "Edit template" : "New project template"} back={{ label: "Project templates", onClick: () => setForm(null) }}>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (pending || !form.name.trim()) return;
            void save(form, form.id ? "Template saved" : "Template created").then((ok) => ok && setForm(null));
          }}
        >
          <div className="rounded-[8px] border border-line bg-surface-raised">
            <div className="px-5 pb-4 pt-5">
              <span className="mb-3 flex h-8 w-8 items-center justify-center rounded-md border border-line-strong bg-surface-hover text-ink-muted">
                <Box className="h-4 w-4" />
              </span>
              <input
                autoFocus
                required
                value={form.name}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
                placeholder="Template name"
                aria-label="Template name"
                className="w-full bg-transparent text-[18px] font-semibold text-ink outline-none placeholder:text-ink-faint"
              />
              <textarea
                value={form.bodyMd}
                onChange={(event) => setForm({ ...form, bodyMd: event.target.value })}
                placeholder="Write a summary that is copied onto new projects… Markdown is supported."
                aria-label="Summary"
                rows={7}
                className="mt-2 w-full resize-y bg-transparent text-[13px] leading-relaxed text-ink outline-none placeholder:text-ink-faint"
              />
            </div>
            <div className="flex flex-wrap items-center gap-1.5 border-t border-surface-hover px-4 py-3">
              <PropertyPill
                icon={<StatusRing category="backlog" />}
                placeholder="Status"
                value={form.statusId}
                options={[{ value: "", label: "Default status", icon: <StatusRing category="backlog" /> }, ...statuses.map((status) => ({ value: status.id, label: status.name, icon: <StatusRing category={status.category} color={status.color} /> }))]}
                onChange={(statusId) => setForm({ ...form, statusId })}
              />
              <PropertyPill
                icon={<PriorityIcon priority="none" />}
                placeholder="Priority"
                value={form.priority === "none" ? "" : form.priority}
                options={PROJECT_PRIORITIES.map((priority) => ({ value: priority === "none" ? "" : priority, label: priorityLabel(priority), icon: <PriorityIcon priority={priority} /> }))}
                onChange={(priority) => setForm({ ...form, priority: priority || "none" })}
              />
              <PropertyPill
                icon={<Activity />}
                placeholder="Health"
                value={form.health === "none" ? "" : form.health}
                options={HEALTH_VALUES.map((health) => ({ value: health === "none" ? "" : health, label: healthLabel(health), icon: <HealthDot value={health} /> }))}
                onChange={(health) => setForm({ ...form, health: health || "none" })}
              />
            </div>
          </div>
          <div className="flex items-center justify-end gap-2">
            <button type="button" className={settingsGhostButtonClass} onClick={() => setForm(null)} disabled={pending}>
              Cancel
            </button>
            <button type="submit" className={settingsPrimaryButtonClass} disabled={pending || !form.name.trim()}>
              {pending ? "Saving…" : form.id ? "Save template" : "Create template"}
            </button>
          </div>
        </form>
      </SettingsShell>
    );
  }

  return (
    <SettingsShell
      title="Project templates"
      description="Templates fill the summary, status, priority and health of new projects."
      actions={
        <button type="button" className={settingsPrimaryButtonClass} onClick={() => setForm(blank())}>
          <Plus /> New template
        </button>
      }
    >
      <SettingsList>
        {templates.length === 0 ? (
          <SettingsEmpty
            title="No project templates yet"
            description="Create a template so new projects start with the right summary and properties."
            action={
              <button type="button" className={settingsPrimaryButtonClass} onClick={() => setForm(blank())}>
                <Plus /> New template
              </button>
            }
          />
        ) : (
          templates.map((template) => {
            const status = statusOf(template.defaults.statusId);
            const priority = template.defaults.priority ?? "none";
            const health = template.defaults.health ?? "none";
            return (
              <div key={template.id} className="group flex min-h-[52px] items-center gap-3 border-t border-surface-hover pl-3 pr-2 first:border-t-0 hover:bg-white/[0.02] focus-within:bg-white/[0.02]">
                <button type="button" aria-label={`Edit ${template.name}`} onClick={() => setForm(toForm(template))} className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 py-2 text-left outline-none">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-line-strong bg-surface-hover text-ink-muted">
                    <Box className="h-3.5 w-3.5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-medium text-ink">{template.name}</span>
                    <span className="block truncate text-[12px] text-ink-muted">{template.bodyMd.split("\n").find((line) => line.trim()) || "No summary"}</span>
                  </span>
                  <span className="hidden shrink-0 items-center gap-1 md:flex">
                    {status ? (
                      <span className="inline-flex h-[22px] items-center gap-1.5 rounded-full border border-line-strong px-2 text-[12px] text-ink-muted">
                        <StatusRing category={status.category} color={status.color} /> {status.name}
                      </span>
                    ) : null}
                    {priority !== "none" ? (
                      <span className="inline-flex h-[22px] items-center gap-1.5 rounded-full border border-line-strong px-2 text-[12px] text-ink-muted">
                        <PriorityIcon priority={priority} /> {priorityLabel(priority)}
                      </span>
                    ) : null}
                    {health !== "none" ? (
                      <span className="inline-flex h-[22px] items-center gap-1.5 rounded-full border border-line-strong px-2 text-[12px] text-ink-muted">
                        <HealthDot value={health} /> {healthLabel(health)}
                      </span>
                    ) : null}
                  </span>
                </button>
                <RowMenu
                  label={`${template.name} actions`}
                  actions={[
                    { label: "Edit", icon: <Pencil />, onSelect: () => setForm(toForm(template)) },
                    { label: "Duplicate", icon: <Copy />, onSelect: () => void save({ ...toForm(template), id: "", name: `${template.name} (copy)` }, "Template duplicated") },
                    {
                      label: "Delete",
                      icon: <Trash2 />,
                      danger: true,
                      separator: true,
                      onSelect: () => setRemoving(template),
                    },
                  ]}
                />
              </div>
            );
          })
        )}
      </SettingsList>
      <AlertDialog
        open={removing !== null}
        onOpenChange={(open) => {
          if (!open && !pending) setRemoving(null);
        }}
        title={removing ? `Delete “${removing.name}”?` : "Delete template"}
        description="Projects already created from this template keep their summary and properties."
        confirmLabel="Delete"
        destructive
        pending={pending}
        onConfirm={() => {
          if (!removing) return;
          void run(() => deleteProjectTemplateAction(removing.id), "Template deleted").then((ok) => ok && setRemoving(null));
        }}
      />
    </SettingsShell>
  );
}
