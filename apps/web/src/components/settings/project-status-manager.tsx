"use client";

import { deleteProjectStatusAction, saveProjectStatusAction } from "@/lib/actions";
import { PROJECT_STATUS_CATEGORIES, type ProjectStatusCategory } from "@cline/config/constants";
import type { ProjectStatusRecord } from "@cline/db";
import { cn, toast } from "@cline/ui";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { settingsInputClass, settingsPrimaryButtonClass } from "./settings-card";
import { ColorPicker, PropertyPill, RowMenu, SettingsList, SettingsShell, StatusRing, settingsGhostButtonClass } from "./settings-kit";

const CATEGORY_LABEL: Record<ProjectStatusCategory, string> = { backlog: "Backlog", planned: "Planned", started: "In Progress", completed: "Completed", canceled: "Canceled" };
const CATEGORY_COLOR: Record<ProjectStatusCategory, string> = { backlog: "#95a2b3", planned: "#e2e2e2", started: "#f2c94c", completed: "#5e6ad2", canceled: "#95a2b3" };

type Draft = { id: string | null; name: string; category: ProjectStatusCategory; color: string };

export function ProjectStatusManager({ statuses, readOnly }: { statuses: ProjectStatusRecord[]; readOnly?: boolean }) {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [pending, setPending] = useState(false);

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

  async function submit() {
    if (!draft || !draft.name.trim()) return;
    const ok = await run(() => saveProjectStatusAction({ id: draft.id ?? undefined, name: draft.name.trim(), category: draft.category, color: draft.color }), draft.id ? "Status updated" : "Status created");
    if (ok) setDraft(null);
  }

  const editor = (current: Draft) => (
    <form
      className="flex h-[44px] items-center gap-2 border-t border-[#1f2127] bg-[#1a1b1e] px-3 first:border-t-0"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <ColorPicker value={current.color} onChange={(color) => setDraft({ ...current, color })} />
      <input autoFocus required value={current.name} onChange={(event) => setDraft({ ...current, name: event.target.value })} placeholder="Status name" aria-label="Status name" className={cn(settingsInputClass, "min-w-0 flex-1")} />
      {current.id ? (
        <PropertyPill
          placeholder="Category"
          value={current.category}
          options={PROJECT_STATUS_CATEGORIES.map((category) => ({ value: category, label: CATEGORY_LABEL[category], icon: <StatusRing category={category} color={CATEGORY_COLOR[category]} /> }))}
          onChange={(category) => setDraft({ ...current, category: category as ProjectStatusCategory })}
        />
      ) : null}
      <button type="button" className={settingsGhostButtonClass} onClick={() => setDraft(null)}>
        Cancel
      </button>
      <button type="submit" className={cn(settingsPrimaryButtonClass, "h-7")} disabled={pending || !current.name.trim()}>
        {current.id ? "Save" : "Create"}
      </button>
    </form>
  );

  return (
    <SettingsShell title="Project statuses" description="Statuses describe where each project is in its lifecycle. A status in use cannot be deleted.">
      <SettingsList>
        {PROJECT_STATUS_CATEGORIES.map((category, index) => {
          const rows = statuses.filter((status) => status.category === category).sort((a, b) => a.position - b.position);
          const adding = draft && !draft.id && draft.category === category;
          return (
            <div key={category} className={index ? "border-t border-[#24252a]" : ""}>
              <div className="flex h-9 items-center justify-between bg-[#1a1b1e] px-3">
                <span className="text-[12px] font-medium text-[#8a8b91]">
                  {CATEGORY_LABEL[category]} <span className="ml-1 text-[#6b6c72]">{rows.length}</span>
                </span>
                {!readOnly ? (
                  <button
                    type="button"
                    aria-label={`Add ${CATEGORY_LABEL[category]} status`}
                    className="flex h-6 w-6 items-center justify-center rounded-md text-[#8a8b91] hover:bg-[#26272c] hover:text-[#e6e6e8]"
                    onClick={() => setDraft({ id: null, name: "", category, color: CATEGORY_COLOR[category] })}
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>
              {rows.map((status) =>
                draft?.id === status.id ? (
                  <div key={status.id}>{editor(draft)}</div>
                ) : (
                  <div key={status.id} className="group flex h-[40px] items-center gap-2.5 border-t border-[#1f2127] px-3 text-[13px] hover:bg-white/[0.02]" onDoubleClick={() => !readOnly && setDraft({ id: status.id, name: status.name, category: status.category, color: status.color })}>
                    <StatusRing category={status.category} color={status.color} />
                    <span className="flex-1 truncate text-[#e6e6e8]">{status.name}</span>
                    {status.inUse ? <span className="text-[12px] text-[#6b6c72]">In use</span> : null}
                    {!readOnly ? (
                      <RowMenu
                        label={`${status.name} actions`}
                        actions={[
                          { label: "Edit", icon: <Pencil />, onSelect: () => setDraft({ id: status.id, name: status.name, category: status.category, color: status.color }) },
                          {
                            label: "Delete",
                            icon: <Trash2 />,
                            danger: true,
                            separator: true,
                            disabled: status.inUse,
                            hint: status.inUse ? "In use" : undefined,
                            onSelect: () => void run(() => deleteProjectStatusAction(status.id), "Status deleted"),
                          },
                        ]}
                      />
                    ) : null}
                  </div>
                ),
              )}
              {adding ? editor(draft) : null}
              {rows.length === 0 && !adding ? <p className="border-t border-[#1f2127] px-3 py-2.5 text-[12px] text-[#6b6c72]">No statuses</p> : null}
            </div>
          );
        })}
      </SettingsList>
      {readOnly ? <p className="text-[12px] text-[#6b6c72]">Only admins can change project statuses.</p> : null}
    </SettingsShell>
  );
}
