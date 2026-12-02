"use client";

import { assignWorkflowAction, deleteWorkflowStateAction, saveWorkflowAction, saveWorkflowStateAction, setWorkflowTransitionsAction } from "@/lib/actions";
import { WORKFLOW_CATEGORIES, type WorkflowCategory } from "@cline/config/constants";
import type { BoardItem, ProjectItem, WorkflowRecord } from "@cline/db";
import { Popover, PopoverContent, PopoverTrigger, cn, toast } from "@cline/ui";
import { Box, Check, ChevronsUpDown, GitBranch, KanbanSquare, Plus, Rocket, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { SettingsRow, SettingsSection, SettingsSwitch, settingsButtonClass, settingsInputClass, settingsPrimaryButtonClass } from "./settings-card";
import { PropertyPill, RowMenu, SettingsList, SettingsShell, StatusRing, humanize, settingsGhostButtonClass, settingsMenuClass, settingsMenuHintClass, settingsMenuItemClass } from "./settings-kit";

const CATEGORY_COLOR: Record<string, string> = { backlog: "#95a2b3", unstarted: "#e2e2e2", started: "#f2c94c", completed: "#5e6ad2", canceled: "#95a2b3" };

export function WorkflowManager({ workflows, projects, boards }: { workflows: WorkflowRecord[]; projects: ProjectItem[]; boards: BoardItem[] }) {
  const router = useRouter();
  const [selectedId, setSelectedId] = useState(workflows.find((workflow) => !workflow.isDefault)?.id ?? workflows[0]?.id ?? "");
  const [creating, setCreating] = useState<string | null>(null);
  const [adding, setAdding] = useState<{ name: string; category: WorkflowCategory; isRelease: boolean } | null>(null);
  const [projectId, setProjectId] = useState("");
  const [boardId, setBoardId] = useState("");
  const [pending, setPending] = useState(false);
  const selected = workflows.find((workflow) => workflow.id === selectedId) ?? null;
  const edgeSet = (workflow: WorkflowRecord | null) => new Set((workflow?.transitions ?? []).map((edge) => `${edge.fromStateId}:${edge.toStateId}`));
  const [edges, setEdges] = useState(() => edgeSet(selected));
  const savedEdges = edgeSet(selected);
  const edgesDirty = edges.size !== savedEdges.size || [...edges].some((key) => !savedEdges.has(key));

  function choose(id: string) {
    setSelectedId(id);
    setEdges(edgeSet(workflows.find((item) => item.id === id) ?? null));
    setAdding(null);
  }

  async function run(work: () => Promise<unknown>, ok = "Saved") {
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

  return (
    <SettingsShell
      wide
      title="Workflows"
      description="A board uses its own workflow when one is assigned. Otherwise it uses the project workflow, then the default."
      actions={
        creating === null ? (
          <button type="button" className={settingsPrimaryButtonClass} onClick={() => setCreating("")}>
            <Plus /> New workflow
          </button>
        ) : (
          <form
            className="flex items-center gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              void run(async () => {
                const id = await saveWorkflowAction({ name: creating, scope: "workspace" });
                setCreating(null);
                choose(id);
              }, "Workflow created");
            }}
          >
            <input autoFocus required value={creating} onChange={(event) => setCreating(event.target.value)} placeholder="Workflow name" aria-label="Workflow name" className={cn(settingsInputClass, "w-48")} />
            <button type="button" className={settingsGhostButtonClass} onClick={() => setCreating(null)}>
              Cancel
            </button>
            <button type="submit" className={settingsPrimaryButtonClass} disabled={pending || !creating.trim()}>
              Create
            </button>
          </form>
        )
      }
    >
      <div className="flex items-center gap-2">
        <span className="text-[13px] text-ink-muted">Workflow</span>
        <WorkflowSelect workflows={workflows} selectedId={selectedId} onChange={choose} />
      </div>

      {selected?.isDefault ? (
        <SettingsSection>
          <SettingsRow label="Default workflow" description="The default workflow stays open so existing moves keep working. Create another workflow for a custom pipeline." />
        </SettingsSection>
      ) : null}

      {selected && !selected.isDefault ? (
        <>
          <section>
            <div className="mb-2 flex items-center justify-between px-0.5">
              <h2 className="text-[13px] font-medium text-foreground">States</h2>
              {!adding ? (
                <button type="button" className={cn(settingsButtonClass, "h-7 px-2.5")} onClick={() => setAdding({ name: "", category: "unstarted", isRelease: false })}>
                  <Plus /> Add state
                </button>
              ) : null}
            </div>
            <SettingsList>
              {selected.states.map((state) => (
                <div key={state.id} className="group flex h-[40px] items-center gap-2.5 border-t border-surface-hover px-3 text-[13px] first:border-t-0">
                  <StatusRing category={state.category === "unstarted" ? "planned" : state.category} color={CATEGORY_COLOR[state.category]} />
                  <span className="text-ink">{state.name}</span>
                  <span className="text-[12px] text-ink-faint">{humanize(state.category)}</span>
                  {state.isRelease ? (
                    <span className="inline-flex h-[20px] items-center gap-1 rounded-full border border-line-strong px-1.5 text-[11px] text-ink-muted">
                      <Rocket className="h-3 w-3" /> Release
                    </span>
                  ) : null}
                  <span className="flex-1" />
                  <RowMenu label={`${state.name} actions`} actions={[{ label: "Remove state", icon: <Trash2 />, danger: true, onSelect: () => void run(() => deleteWorkflowStateAction(state.id), "State removed") }]} />
                </div>
              ))}
              {adding ? (
                <form
                  className="flex h-[44px] items-center gap-2 border-t border-surface-hover bg-surface-raised px-3 first:border-t-0"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void run(() => saveWorkflowStateAction({ workflowId: selected.id, name: adding.name, category: adding.category, isRelease: adding.isRelease }), "State added").then((ok) => ok && setAdding(null));
                  }}
                >
                  <input autoFocus required value={adding.name} onChange={(event) => setAdding({ ...adding, name: event.target.value })} placeholder="State name" aria-label="State name" className={cn(settingsInputClass, "min-w-0 flex-1")} />
                  <PropertyPill
                    placeholder="Category"
                    value={adding.category}
                    options={WORKFLOW_CATEGORIES.map((item) => ({ value: item, label: humanize(item), icon: <StatusRing category={item === "unstarted" ? "planned" : item} color={CATEGORY_COLOR[item]} /> }))}
                    onChange={(category) => setAdding({ ...adding, category: category as WorkflowCategory })}
                  />
                  <span className="flex items-center gap-1.5 text-[12px] text-ink-muted">
                    Release <SettingsSwitch label="Release stage" checked={adding.isRelease} onCheckedChange={(isRelease) => setAdding({ ...adding, isRelease })} />
                  </span>
                  <button type="button" className={settingsGhostButtonClass} onClick={() => setAdding(null)}>
                    Cancel
                  </button>
                  <button type="submit" className={cn(settingsPrimaryButtonClass, "h-7")} disabled={pending || !adding.name.trim()}>
                    Add
                  </button>
                </form>
              ) : null}
              {selected.states.length === 0 && !adding ? <p className="px-4 py-4 text-[13px] text-muted-foreground">No states yet.</p> : null}
            </SettingsList>
          </section>

          {selected.states.length > 1 ? (
            <section>
              <div className="mb-2 px-0.5">
                <h2 className="text-[13px] font-medium text-foreground">Transitions</h2>
                <p className="mt-0.5 text-[12px] text-muted-foreground">Allowed moves from a state (row) to another (column). Moves into a release stage ask for a release date.</p>
              </div>
              <SettingsList className="overflow-x-auto">
                <table className="w-full text-[12px]">
                  <thead>
                    <tr className="border-b border-surface-hover text-ink-faint">
                      <th className="h-[34px] px-3 text-left font-normal">From → To</th>
                      {selected.states.map((state) => (
                        <th key={state.id} className="h-[34px] px-2 text-center font-normal">
                          {state.name}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {selected.states.map((from) => (
                      <tr key={from.id} className="border-t border-surface-hover first:border-t-0">
                        <td className="h-[38px] px-3 text-[13px] text-ink">{from.name}</td>
                        {selected.states.map((to) => {
                          const key = `${from.id}:${to.id}`;
                          const on = edges.has(key);
                          return (
                            <td key={to.id} className="px-2 text-center">
                              {from.id === to.id ? (
                                <span className="text-line-strong">—</span>
                              ) : (
                                <button
                                  type="button"
                                  role="checkbox"
                                  aria-checked={on}
                                  aria-label={`${from.name} to ${to.name}`}
                                  onClick={() =>
                                    setEdges((current) => {
                                      const next = new Set(current);
                                      if (on) next.delete(key);
                                      else next.add(key);
                                      return next;
                                    })
                                  }
                                  className={cn("mx-auto flex h-4 w-4 items-center justify-center rounded-[4px] border transition-colors", on ? "border-[#5e6ad2] bg-[#5e6ad2] text-white" : "border-line-strong hover:border-line-strong")}
                                >
                                  {on ? <Check className="h-3 w-3" strokeWidth={3} /> : null}
                                </button>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="flex items-center justify-end gap-2 border-t border-surface-hover px-3 py-2.5">
                  {edgesDirty ? (
                    <button type="button" className={settingsGhostButtonClass} onClick={() => setEdges(edgeSet(selected))}>
                      Reset
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className={cn(settingsPrimaryButtonClass, "h-7")}
                    disabled={pending || !edgesDirty}
                    onClick={() =>
                      void run(() => {
                        const releaseTargets = new Set(selected.states.filter((state) => state.isRelease).map((state) => state.id));
                        return setWorkflowTransitionsAction(
                          selected.id,
                          [...edges].map((key) => {
                            const [fromStateId, toStateId] = key.split(":");
                            return { fromStateId: fromStateId ?? "", toStateId: toStateId ?? "", requiresReleaseDate: releaseTargets.has(toStateId ?? "") };
                          }),
                        );
                      }, "Transitions saved")
                    }
                  >
                    Save transitions
                  </button>
                </div>
              </SettingsList>
            </section>
          ) : null}

          <SettingsSection title="Used by" description="Assign this workflow to a project or a single board.">
            <SettingsRow label="Project" description="Boards in the project use this workflow unless they have their own">
              <PropertyPill searchable icon={<Box />} placeholder="Choose project" value={projectId} options={projects.map((project) => ({ value: project.id, label: project.name, icon: <Box /> }))} onChange={setProjectId} />
              <button type="button" className={cn(settingsButtonClass, "h-7 px-2.5")} disabled={!projectId || pending} onClick={() => void run(() => assignWorkflowAction({ workflowId: selected.id, projectId }), "Assigned to project")}>
                Assign
              </button>
            </SettingsRow>
            <SettingsRow label="Board" description="Overrides the project workflow for one board">
              <PropertyPill searchable icon={<KanbanSquare />} placeholder="Choose board" value={boardId} options={boards.map((board) => ({ value: board.id, label: board.name, icon: <KanbanSquare /> }))} onChange={setBoardId} />
              <button type="button" className={cn(settingsButtonClass, "h-7 px-2.5")} disabled={!boardId || pending} onClick={() => void run(() => assignWorkflowAction({ workflowId: selected.id, boardId }), "Assigned to board")}>
                Assign
              </button>
            </SettingsRow>
          </SettingsSection>
        </>
      ) : null}
    </SettingsShell>
  );
}

function WorkflowSelect({
  workflows,
  selectedId,
  onChange,
}: {
  workflows: WorkflowRecord[];
  selectedId: string;
  onChange: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const current = workflows.find((workflow) => workflow.id === selectedId);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="Choose a workflow"
          aria-expanded={open}
          aria-haspopup="listbox"
          className={cn(
            settingsInputClass,
            "inline-flex min-w-[220px] max-w-[320px] items-center justify-between gap-2 pr-2",
            open && "border-[#5e6ad2] ring-1 ring-[#5e6ad2]/40",
          )}
        >
          <span className="flex min-w-0 items-center gap-2">
            <GitBranch className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
            <span className="truncate text-[13px] text-ink">{current?.name ?? "Choose a workflow"}</span>
            {current?.isDefault ? (
              <span className="shrink-0 rounded-full border border-line-strong px-1.5 text-[11px] leading-[16px] text-ink-muted">Default</span>
            ) : null}
          </span>
          <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-ink-faint" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className={cn(settingsMenuClass, "w-64")}>
        <div role="listbox" aria-label="Workflows" className="max-h-64 overflow-y-auto">
          {workflows.map((workflow) => {
            const on = workflow.id === selectedId;
            return (
              <button
                key={workflow.id}
                type="button"
                role="option"
                aria-selected={on}
                className={cn(settingsMenuItemClass, "w-full")}
                onClick={() => {
                  onChange(workflow.id);
                  setOpen(false);
                }}
              >
                <GitBranch className="text-muted-foreground" />
                <span className="min-w-0 flex-1 truncate text-left">{workflow.name}</span>
                {workflow.isDefault ? <span className={settingsMenuHintClass}>Default</span> : null}
                {on ? <Check className="text-ink" /> : null}
              </button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}
