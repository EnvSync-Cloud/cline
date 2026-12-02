"use client";

import { deleteWorkflowStateAction, saveWorkflowStateAction } from "@/lib/actions";
import { createTeamWorkflowAction } from "@/lib/actions/team-settings";
import { WORKFLOW_CATEGORIES, type WorkflowCategory } from "@cline/config/constants";
import { toast } from "@cline/ui";
import { Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { SettingsRow, SettingsSection, settingsButtonClass, settingsInputClass, settingsPrimaryButtonClass } from "./settings-card";
import { TeamSubpage, type TeamLite } from "./team-settings-ui";

export type StatusRow = { id: string; name: string; category: WorkflowCategory; color: string; position: number; isInitial: boolean };

const TITLES: Record<WorkflowCategory, string> = { backlog: "Backlog", unstarted: "Unstarted", started: "Started", completed: "Completed", canceled: "Canceled" };

/** Linear-style status glyph per workflow category, tinted with the status colour. */
export function StatusGlyph({ category, color }: { category: WorkflowCategory; color: string }) {
  const common = { width: 14, height: 14, viewBox: "0 0 14 14", fill: "none", "aria-hidden": true } as const;
  if (category === "backlog")
    return (
      <svg {...common}>
        <circle cx="7" cy="7" r="5.5" stroke="hsl(var(--ink-muted))" strokeWidth="1.5" strokeDasharray="1.6 2" />
      </svg>
    );
  if (category === "unstarted")
    return (
      <svg {...common}>
        <circle cx="7" cy="7" r="5.5" stroke={color} strokeWidth="1.5" />
      </svg>
    );
  if (category === "started")
    return (
      <svg {...common}>
        <circle cx="7" cy="7" r="5.5" stroke={color} strokeWidth="1.5" />
        <path d="M7 3.5a3.5 3.5 0 0 1 0 7z" fill={color} />
      </svg>
    );
  if (category === "completed")
    return (
      <svg {...common}>
        <circle cx="7" cy="7" r="6.25" fill={color} />
        <path d="M4.3 7.2l1.8 1.8 3.6-3.8" stroke="#fff" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  return (
    <svg {...common}>
      <circle cx="7" cy="7" r="6.25" fill="hsl(var(--ink-muted))" />
      <path d="M4.8 4.8l4.4 4.4M9.2 4.8L4.8 9.2" stroke="#fff" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

export function TeamStatuses({ team, workflowId, workflowName, own, states, isAdmin }: { team: TeamLite; workflowId: string | null; workflowName: string; own: boolean; states: StatusRow[]; isAdmin: boolean }) {
  const router = useRouter();
  const [adding, setAdding] = useState<WorkflowCategory | null>(null);
  const [name, setName] = useState("");
  const [pending, setPending] = useState(false);
  const editable = own && isAdmin && Boolean(workflowId);

  async function run(task: () => Promise<unknown>, ok: string) {
    setPending(true);
    try {
      await task();
      toast(ok);
      router.refresh();
    } catch (error) {
      toast("Could not save", error instanceof Error ? error.message : "Could not save.");
    } finally {
      setPending(false);
    }
  }

  return (
    <TeamSubpage team={team} title="Issue statuses" description="Issue statuses define the workflow that issues go through from start to completion.">
      <div className="rounded-lg border border-white/[0.07] bg-white/[0.025] p-2">
        {WORKFLOW_CATEGORIES.map((category) => {
          const rows = states.filter((state) => state.category === category).sort((a, b) => a.position - b.position);
          return (
            <div key={category} className="mb-1 last:mb-0">
              <div className="flex h-9 items-center justify-between rounded-md bg-surface-overlay px-3">
                <span className="text-[13px] font-medium text-foreground">{TITLES[category]}</span>
                {editable ? (
                  <button
                    type="button"
                    aria-label={`Add ${TITLES[category]} status`}
                    onClick={() => {
                      setAdding(adding === category ? null : category);
                      setName("");
                    }}
                    className="flex h-6 w-6 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-white/[0.08] hover:text-foreground"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>
              {rows.map((state) => (
                <div key={state.id} className="group flex h-12 items-center gap-3 px-3">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-white/[0.07] bg-white/[0.04]">
                    <StatusGlyph category={state.category} color={state.color} />
                  </span>
                  <span className="min-w-0 flex-1 truncate text-[13px] text-foreground">
                    {state.name}
                    {state.isInitial ? <span className="text-muted-foreground"> · Default</span> : null}
                  </span>
                  {editable ? (
                    <button
                      type="button"
                      aria-label={`Remove ${state.name}`}
                      disabled={pending}
                      onClick={() => void run(() => deleteWorkflowStateAction(state.id), "Status removed")}
                      className="rounded p-1 text-muted-foreground opacity-0 transition-opacity hover:bg-white/[0.08] hover:text-foreground group-hover:opacity-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                </div>
              ))}
              {rows.length === 0 && adding !== category ? <div className="px-3 py-3 text-[12px] text-muted-foreground">No {TITLES[category].toLowerCase()} statuses.</div> : null}
              {adding === category && workflowId ? (
                <form
                  className="flex h-12 items-center gap-2 px-3"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void run(async () => {
                      await saveWorkflowStateAction({ workflowId, name, category });
                      setName("");
                      setAdding(null);
                    }, "Status added");
                  }}
                >
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-white/[0.07] bg-white/[0.04]">
                    <StatusGlyph category={category} color="#5e6ad2" />
                  </span>
                  <input autoFocus className={`${settingsInputClass} flex-1`} value={name} onChange={(event) => setName(event.target.value)} placeholder="Status name" aria-label="Status name" required />
                  <button type="submit" className={settingsPrimaryButtonClass} disabled={pending || !name.trim()}>
                    Add
                  </button>
                  <button type="button" className={settingsButtonClass} onClick={() => setAdding(null)}>
                    Cancel
                  </button>
                </form>
              ) : null}
            </div>
          );
        })}
      </div>
      {!own ? (
        <SettingsSection>
          <SettingsRow label="Customize statuses" description={`These statuses come from the ${workflowName} workflow shared by the workspace. Give this team its own copy to add or remove statuses.`}>
            {isAdmin ? (
              <button type="button" className={settingsPrimaryButtonClass} disabled={pending} onClick={() => void run(() => createTeamWorkflowAction(team.id), "Team statuses created")}>
                Create team statuses
              </button>
            ) : null}
          </SettingsRow>
        </SettingsSection>
      ) : null}
    </TeamSubpage>
  );
}
