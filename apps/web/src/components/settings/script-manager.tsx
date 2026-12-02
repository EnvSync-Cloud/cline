"use client";

import { bindDeployScriptAction, deleteDeployScriptAction, saveDeployScriptAction, testDeployScriptAction, unbindDeployScriptAction } from "@/lib/actions";
import type { DeployBindingRecord, DeployRunRecord, DeployScriptRecord, TeamItem, WorkflowRecord } from "@cline/db";
import { cn, toast } from "@cline/ui";
import { ChevronRight, FlaskConical, Pencil, Plus, Terminal, Trash2, Zap } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { settingsButtonClass, settingsInputClass, settingsPrimaryButtonClass } from "./settings-card";
import { PropertyPill, RowMenu, SettingsEmpty, SettingsList, SettingsShell, settingsGhostButtonClass, settingsTextareaClass } from "./settings-kit";

type Draft = { id: string | null; name: string; description: string; language: "javascript" | "shell"; source: string; timeoutMs: number };

export function ScriptManager({
  scripts,
  bindings,
  runs,
  workflows,
  teams,
}: {
  scripts: DeployScriptRecord[];
  bindings: DeployBindingRecord[];
  runs: DeployRunRecord[];
  workflows: WorkflowRecord[];
  teams: TeamItem[];
}) {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [binding, setBinding] = useState<{ scriptId: string; trigger: "workflow_stage" | "sprint_complete"; workflowStateId: string; teamId: string } | null>(null);
  const [openRun, setOpenRun] = useState<string | null>(null);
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

  const states = workflows.flatMap((workflow) => workflow.states.map((state) => ({ ...state, workflow: workflow.name })));
  const scriptName = (id: string) => scripts.find((script) => script.id === id)?.name ?? "Script";
  const triggerText = (item: DeployBindingRecord) => {
    if (item.trigger === "sprint_complete") return `Sprint completes${item.teamId ? ` · ${teams.find((team) => team.id === item.teamId)?.name ?? "Team"}` : ""}`;
    const state = states.find((entry) => entry.id === item.workflowStateId);
    return state ? `Issue enters ${state.workflow} → ${state.name}` : "Workflow stage";
  };
  const blank = (): Draft => ({ id: null, name: "", description: "", language: "shell", source: "cat", timeoutMs: 15000 });

  if (draft) {
    return (
      <SettingsShell title={draft.id ? "Edit script" : "New deploy script"} back={{ label: "Deploy scripts", onClick: () => setDraft(null) }}>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            void run(() => saveDeployScriptAction({ id: draft.id ?? undefined, name: draft.name, description: draft.description, language: draft.language, source: draft.source, timeoutMs: draft.timeoutMs }), draft.id ? "Script saved" : "Script created").then(
              (ok) => ok && setDraft(null),
            );
          }}
        >
          <div className="rounded-[8px] border border-[#24252a] bg-[#17181b]">
            <div className="px-5 pb-3 pt-5">
              <input autoFocus required value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} placeholder="Script name" aria-label="Script name" className="w-full bg-transparent text-[18px] font-semibold text-[#e6e6e8] outline-none placeholder:text-[#4b4c52]" />
              <input value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} placeholder="What this script does…" aria-label="Description" className="mt-1 w-full bg-transparent text-[13px] text-[#8a8b91] outline-none placeholder:text-[#4b4c52]" />
            </div>
            <div className="flex items-center gap-1.5 border-t border-[#222327] px-4 py-2.5">
              <PropertyPill
                icon={<Terminal />}
                placeholder="Language"
                value={draft.language}
                options={[
                  { value: "shell", label: "Shell", icon: <Terminal /> },
                  { value: "javascript", label: "JavaScript", icon: <span className="text-[10px] font-bold">JS</span> },
                ]}
                onChange={(language) => setDraft({ ...draft, language: language as Draft["language"] })}
              />
              <label className="ml-1 flex items-center gap-1.5 text-[12px] text-[#8a8b91]">
                Timeout
                <input type="number" min={1000} max={60000} step={1000} value={draft.timeoutMs} onChange={(event) => setDraft({ ...draft, timeoutMs: Number(event.target.value) })} aria-label="Timeout milliseconds" className={cn(settingsInputClass, "h-7 w-[84px] tabular-nums")} />
                ms
              </label>
            </div>
            <div className="border-t border-[#222327] p-3">
              <textarea value={draft.source} onChange={(event) => setDraft({ ...draft, source: event.target.value })} aria-label="Source" rows={12} spellCheck={false} className={cn(settingsTextareaClass, "min-h-[220px] border-[#222327] bg-[#121315] font-mono text-[12px]")} />
              <p className="mt-2 text-[12px] text-[#6b6c72]">JavaScript reads <code className="text-[#a0a1a7]">payload</code>. Shell reads the same JSON on stdin. The runner never receives workspace secrets.</p>
            </div>
          </div>
          <div className="flex items-center justify-end gap-2">
            <button type="button" className={settingsGhostButtonClass} onClick={() => setDraft(null)}>
              Cancel
            </button>
            <button type="submit" className={settingsPrimaryButtonClass} disabled={pending || !draft.name.trim()}>
              {draft.id ? "Save script" : "Create script"}
            </button>
          </div>
        </form>
      </SettingsShell>
    );
  }

  return (
    <SettingsShell
      title="Deploy scripts"
      description="Bind a script to a workflow stage or a sprint completion. A deploy only runs when someone presses Deploy."
      actions={
        <button type="button" className={settingsPrimaryButtonClass} onClick={() => setDraft(blank())}>
          <Plus /> New script
        </button>
      }
    >
      <section>
        <h2 className="mb-2 px-0.5 text-[13px] font-medium text-foreground">Scripts</h2>
        <SettingsList>
          {scripts.length === 0 ? (
            <SettingsEmpty title="No deploy scripts yet" description="Create a script, then bind it to a workflow stage or sprint completion." />
          ) : (
            scripts.map((script) => (
              <div key={script.id} role="button" tabIndex={0} onClick={() => setDraft({ id: script.id, name: script.name, description: script.description, language: script.language, source: script.source, timeoutMs: script.timeoutMs })} className="group flex min-h-[52px] cursor-pointer items-center gap-3 border-t border-[#1f2127] px-3 py-2 first:border-t-0 hover:bg-white/[0.02]">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[#2b2c31] bg-[#1f2024] text-[#8a8b91]">
                  <Terminal className="h-3.5 w-3.5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-medium text-[#e6e6e8]">{script.name}</p>
                  <p className="truncate text-[12px] text-[#8a8b91]">{script.description || "No description"}</p>
                </div>
                <span className="inline-flex h-[22px] items-center rounded-full border border-[#2b2c31] px-2 text-[11px] text-[#a0a1a7]">{script.language === "javascript" ? "JavaScript" : "Shell"}</span>
                <RowMenu
                  label={`${script.name} actions`}
                  actions={[
                    { label: "Edit", icon: <Pencil />, onSelect: () => setDraft({ id: script.id, name: script.name, description: script.description, language: script.language, source: script.source, timeoutMs: script.timeoutMs }) },
                    { label: "Run test", icon: <FlaskConical />, onSelect: () => void run(() => testDeployScriptAction(script.id), "Test finished") },
                    { label: "Add trigger", icon: <Zap />, onSelect: () => setBinding({ scriptId: script.id, trigger: "workflow_stage", workflowStateId: "", teamId: "" }) },
                    { label: "Delete", icon: <Trash2 />, danger: true, separator: true, onSelect: () => window.confirm(`Delete “${script.name}”?`) && void run(() => deleteDeployScriptAction(script.id), "Script deleted") },
                  ]}
                />
              </div>
            ))
          )}
        </SettingsList>
      </section>

      <section>
        <div className="mb-2 flex items-center justify-between px-0.5">
          <h2 className="text-[13px] font-medium text-foreground">Triggers</h2>
          {scripts.length && !binding ? (
            <button type="button" className={cn(settingsButtonClass, "h-7 px-2.5")} onClick={() => setBinding({ scriptId: scripts[0]!.id, trigger: "workflow_stage", workflowStateId: "", teamId: "" })}>
              <Plus /> Add trigger
            </button>
          ) : null}
        </div>
        <SettingsList>
          {binding ? (
            <form
              className="flex flex-wrap items-center gap-1.5 border-b border-[#1f2127] bg-[#1a1b1e] px-3 py-2.5"
              onSubmit={(event) => {
                event.preventDefault();
                void run(() => bindDeployScriptAction({ scriptId: binding.scriptId, trigger: binding.trigger, workflowStateId: binding.workflowStateId || null, teamId: binding.teamId || null }), "Trigger added").then((ok) => ok && setBinding(null));
              }}
            >
              <PropertyPill icon={<Terminal />} placeholder="Script" value={binding.scriptId} options={scripts.map((script) => ({ value: script.id, label: script.name, icon: <Terminal /> }))} onChange={(scriptId) => setBinding({ ...binding, scriptId })} />
              <PropertyPill
                icon={<Zap />}
                placeholder="When"
                value={binding.trigger}
                options={[
                  { value: "workflow_stage", label: "Issue enters a stage", icon: <Zap /> },
                  { value: "sprint_complete", label: "Sprint completes", icon: <Zap /> },
                ]}
                onChange={(trigger) => setBinding({ ...binding, trigger: trigger as "workflow_stage" | "sprint_complete" })}
              />
              {binding.trigger === "workflow_stage" ? (
                <PropertyPill searchable placeholder="Choose a stage" value={binding.workflowStateId} options={states.map((state) => ({ value: state.id, label: `${state.workflow} → ${state.name}` }))} onChange={(workflowStateId) => setBinding({ ...binding, workflowStateId })} />
              ) : (
                <PropertyPill placeholder="Any team" value={binding.teamId} options={[{ value: "", label: "Any team" }, ...teams.map((team) => ({ value: team.id, label: team.name, hint: team.key }))]} onChange={(teamId) => setBinding({ ...binding, teamId })} />
              )}
              <div className="ml-auto flex items-center gap-2">
                <button type="button" className={settingsGhostButtonClass} onClick={() => setBinding(null)}>
                  Cancel
                </button>
                <button type="submit" className={cn(settingsPrimaryButtonClass, "h-7")} disabled={pending || !binding.scriptId || (binding.trigger === "workflow_stage" && !binding.workflowStateId)}>
                  Add
                </button>
              </div>
            </form>
          ) : null}
          {bindings.length === 0 && !binding ? <p className="px-4 py-4 text-[13px] text-muted-foreground">No triggers yet.</p> : null}
          {bindings.map((item) => (
            <div key={item.id} className="group flex h-[44px] items-center gap-3 border-t border-[#1f2127] px-3 text-[13px] first:border-t-0">
              <Zap className="h-3.5 w-3.5 text-[#8a8b91]" />
              <span className="font-medium text-[#e6e6e8]">{scriptName(item.scriptId)}</span>
              <span className="flex-1 truncate text-[#8a8b91]">{triggerText(item)}</span>
              <RowMenu label="Trigger actions" actions={[{ label: "Remove trigger", icon: <Trash2 />, danger: true, onSelect: () => void run(() => unbindDeployScriptAction(item.id), "Trigger removed") }]} />
            </div>
          ))}
        </SettingsList>
      </section>

      <section>
        <h2 className="mb-2 px-0.5 text-[13px] font-medium text-foreground">Recent runs</h2>
        <SettingsList>
          {runs.length === 0 ? <p className="px-4 py-4 text-[13px] text-muted-foreground">No runs yet.</p> : null}
          {runs.map((item) => {
            const ok = item.status === "succeeded" || item.exitCode === 0;
            const open = openRun === item.id;
            return (
              <div key={item.id} className="border-t border-[#1f2127] first:border-t-0">
                <button type="button" onClick={() => setOpenRun(open ? null : item.id)} className="flex h-[40px] w-full items-center gap-3 px-3 text-left text-[13px] hover:bg-white/[0.02]">
                  <ChevronRight className={cn("h-3.5 w-3.5 text-[#6b6c72] transition-transform", open ? "rotate-90" : "")} />
                  <span className="h-2 w-2 rounded-full" style={{ background: ok ? "#4cb782" : item.status === "running" || item.status === "queued" ? "#f2c94c" : "#eb5757" }} />
                  <span className="text-[#e6e6e8]">{item.status}</span>
                  <span className="flex-1 truncate text-[#8a8b91]">{item.trigger}</span>
                  <span className="text-[12px] tabular-nums text-[#6b6c72]">exit {item.exitCode ?? "—"}</span>
                </button>
                {open ? (
                  <div className="px-3 pb-3">
                    {item.stdout ? <pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded-md border border-[#222327] bg-[#121315] p-2 font-mono text-[11px] text-[#a0a1a7]">{item.stdout}</pre> : null}
                    {item.stderr ? <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap rounded-md border border-red-500/20 bg-red-500/[0.04] p-2 font-mono text-[11px] text-red-300">{item.stderr}</pre> : null}
                    {!item.stdout && !item.stderr ? <p className="text-[12px] text-[#6b6c72]">No output.</p> : null}
                  </div>
                ) : null}
              </div>
            );
          })}
        </SettingsList>
      </section>
    </SettingsShell>
  );
}
