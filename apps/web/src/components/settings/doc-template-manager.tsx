"use client";

import { saveDocTemplateAction } from "@/lib/actions";
import type { DocTemplateRecord, TeamItem } from "@cline/db";
import { toast } from "@cline/ui";
import { Box, Copy, FileText, Pencil, Plus, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { settingsPrimaryButtonClass } from "./settings-card";
import { PropertyPill, RowMenu, SettingsEmpty, SettingsList, SettingsShell, relativeDate, settingsGhostButtonClass } from "./settings-kit";

type Form = { id: string; name: string; description: string; icon: string; teamId: string; plainText: string; hasSnapshot: boolean };
const blank: Form = { id: "", name: "", description: "", icon: "", teamId: "", plainText: "", hasSnapshot: false };

export function DocTemplateManager({ templates, teams }: { templates: DocTemplateRecord[]; teams: TeamItem[] }) {
  const router = useRouter();
  const [form, setForm] = useState<Form | null>(null);
  const [pending, setPending] = useState(false);

  const toForm = (template: DocTemplateRecord): Form => ({
    id: template.id,
    name: template.name,
    description: template.description,
    icon: template.icon ?? "",
    teamId: template.teamId ?? "",
    plainText: template.plainText,
    hasSnapshot: template.hasSnapshot,
  });

  async function save(next: Form, ok: string) {
    setPending(true);
    try {
      await saveDocTemplateAction({ id: next.id || undefined, name: next.name, description: next.description, icon: next.icon || null, teamId: next.teamId || null, plainText: next.plainText });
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

  const teamName = (id: string | null) => teams.find((team) => team.id === id)?.name ?? "Workspace";
  const glyph = (icon: string | null) => (icon ? <span className="text-[14px] leading-none">{icon}</span> : <FileText className="h-3.5 w-3.5" />);

  if (form) {
    return (
      <SettingsShell title={form.id ? "Edit document template" : "New document template"} back={{ label: "Documents", onClick: () => setForm(null) }}>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            void save(form, form.id ? "Template saved" : "Template created").then((ok) => ok && setForm(null));
          }}
        >
          <div className="rounded-[8px] border border-line bg-surface-raised">
            <div className="px-5 pb-4 pt-5">
              <input
                value={form.icon}
                onChange={(event) => setForm({ ...form, icon: event.target.value.slice(0, 4) })}
                placeholder="📄"
                aria-label="Icon"
                className="mb-3 h-9 w-9 rounded-md border border-line-strong bg-surface-hover text-center text-[16px] outline-none placeholder:opacity-50 focus:border-[#5e6ad2]"
              />
              <input
                autoFocus
                required
                value={form.name}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
                placeholder="Template name"
                aria-label="Name"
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
              {form.hasSnapshot ? (
                <p className="mb-2 rounded-md border border-line-strong bg-surface-hover px-2.5 py-1.5 text-[12px] text-ink-muted">This template was saved from a document and keeps its rich layout. The text below is the plain-text fallback.</p>
              ) : null}
              <textarea
                value={form.plainText}
                onChange={(event) => setForm({ ...form, plainText: event.target.value })}
                placeholder="Write the document body… Markdown is supported."
                aria-label="Body"
                rows={12}
                className="w-full resize-y bg-transparent font-[inherit] text-[13px] leading-relaxed text-ink outline-none placeholder:text-ink-faint"
              />
            </div>
            <div className="flex flex-wrap items-center gap-1.5 border-t border-surface-hover px-4 py-3">
              <PropertyPill
                icon={<Users />}
                placeholder="Workspace"
                value={form.teamId}
                options={[{ value: "", label: "Workspace", icon: <Box /> }, ...teams.map((team) => ({ value: team.id, label: team.name, hint: team.key }))]}
                onChange={(teamId) => setForm({ ...form, teamId })}
              />
            </div>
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
      </SettingsShell>
    );
  }

  return (
    <SettingsShell
      title="Documents"
      description="Document templates are copied into new docs. You can also save any open document as a template from its header."
      actions={
        <button type="button" className={settingsPrimaryButtonClass} onClick={() => setForm(blank)}>
          <Plus /> New template
        </button>
      }
    >
      <section>
        <h2 className="mb-2 px-0.5 text-[13px] font-medium text-ink">Document templates</h2>
        <SettingsList>
          {templates.length === 0 ? (
            <SettingsEmpty
              title="No document templates yet"
              description="Templates give specs, RFCs and meeting notes a consistent starting point."
              action={
                <button type="button" className={settingsPrimaryButtonClass} onClick={() => setForm(blank)}>
                  <Plus /> New template
                </button>
              }
            />
          ) : (
            templates.map((template) => (
              <div
                key={template.id}
                role="button"
                tabIndex={0}
                onClick={() => setForm(toForm(template))}
                onKeyDown={(event) => event.key === "Enter" && setForm(toForm(template))}
                className="group flex min-h-[52px] cursor-pointer items-center gap-3 border-t border-surface-hover px-3 py-2 first:border-t-0 hover:bg-white/[0.02]"
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-line-strong bg-surface-hover text-ink-muted">{glyph(template.icon)}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-medium text-ink">{template.name}</p>
                  <p className="truncate text-[12px] text-ink-muted">{template.description || template.plainText.split("\n").find((line) => line.trim()) || "No description"}</p>
                </div>
                <div className="hidden shrink-0 items-center gap-1 md:flex">
                  <span className="inline-flex h-[22px] items-center rounded-full border border-line-strong px-2 text-[11px] text-ink-muted">{teamName(template.teamId)}</span>
                  {template.hasSnapshot ? <span className="inline-flex h-[22px] items-center rounded-full border border-line-strong px-2 text-[11px] text-ink-muted">From document</span> : null}
                  <span className="w-20 text-right text-[12px] text-ink-faint">{relativeDate(template.updatedAt)}</span>
                </div>
                <RowMenu
                  label={`${template.name} actions`}
                  actions={[
                    { label: "Edit", icon: <Pencil />, onSelect: () => setForm(toForm(template)) },
                    { label: "Duplicate", icon: <Copy />, onSelect: () => void save({ ...toForm(template), id: "", name: `${template.name} (copy)` }, "Template duplicated") },
                  ]}
                />
              </div>
            ))
          )}
        </SettingsList>
      </section>
    </SettingsShell>
  );
}
