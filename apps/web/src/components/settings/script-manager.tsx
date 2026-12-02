"use client";

import { bindDeployScriptAction, deleteDeployScriptAction, saveDeployScriptAction, testDeployScriptAction, unbindDeployScriptAction } from "@/lib/actions";
import type { DeployBindingRecord, DeployRunRecord, DeployScriptRecord, TeamItem, WorkflowRecord } from "@cline/db";
import { Button, Input, Textarea, toast } from "@cline/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";

const field = "h-8 rounded-md border border-border bg-card px-2 text-xs";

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
  const [editing, setEditing] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [language, setLanguage] = useState<"javascript" | "shell">("shell");
  const [source, setSource] = useState("cat");
  const [timeoutMs, setTimeoutMs] = useState(15000);
  const [scriptId, setScriptId] = useState(scripts[0]?.id ?? "");
  const [trigger, setTrigger] = useState<"workflow_stage" | "sprint_complete">("workflow_stage");
  const [workflowStateId, setWorkflowStateId] = useState("");
  const [teamId, setTeamId] = useState("");

  async function run(work: () => Promise<unknown>, ok: string) {
    try {
      await work();
      toast(ok);
      router.refresh();
    } catch (error) {
      toast("Could not save", error instanceof Error ? error.message : "Could not save.");
    }
  }

  const states = workflows.flatMap((workflow) => workflow.states.map((state) => ({ ...state, workflow: workflow.name })));

  return (
    <div className="flex flex-col gap-6">
      <form
        className="flex flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void run(async () => {
            await saveDeployScriptAction({ id: editing ?? undefined, name, description, language, source, timeoutMs });
            setEditing(null);
            setName("");
          }, editing ? "Script saved" : "Script created");
        }}
      >
        <Input value={name} onChange={(event) => setName(event.target.value)} placeholder="Script name" required />
        <Input value={description} onChange={(event) => setDescription(event.target.value)} placeholder="What this script does" />
        <div className="flex flex-wrap gap-2">
          <select className={field} value={language} onChange={(event) => setLanguage(event.target.value as typeof language)}>
            <option value="shell">Shell</option>
            <option value="javascript">JavaScript</option>
          </select>
          <input className={field} type="number" min={1000} max={60000} value={timeoutMs} onChange={(event) => setTimeoutMs(Number(event.target.value))} aria-label="Timeout milliseconds" />
        </div>
        <Textarea value={source} onChange={(event) => setSource(event.target.value)} aria-label="Source" className="min-h-32 font-mono text-xs" />
        <p className="text-xs text-muted-foreground">JavaScript reads `payload`. Shell reads the same JSON on stdin. The runner does not receive workspace secrets.</p>
        <Button type="submit" className="w-fit">
          {editing ? "Save script" : "Create script"}
        </Button>
      </form>
      <ul>
        {scripts.map((script) => (
          <li key={script.id} className="flex items-center justify-between border-b border-border py-2 text-sm">
            <button
              type="button"
              className="text-left"
              onClick={() => {
                setEditing(script.id);
                setName(script.name);
                setDescription(script.description);
                setLanguage(script.language);
                setSource(script.source);
                setTimeoutMs(script.timeoutMs);
                setScriptId(script.id);
              }}
            >
              {script.name} <span className="text-xs text-muted-foreground">{script.language}</span>
            </button>
            <span className="flex gap-1">
              <Button size="sm" variant="ghost" onClick={() => void run(() => testDeployScriptAction(script.id), "Test finished")}>
                Test
              </Button>
              <Button size="sm" variant="ghost" onClick={() => void run(() => deleteDeployScriptAction(script.id), "Script deleted")}>
                Delete
              </Button>
            </span>
          </li>
        ))}
      </ul>
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void run(
            () => bindDeployScriptAction({ scriptId, trigger, workflowStateId: workflowStateId || null, teamId: teamId || null }),
            "Script bound",
          );
        }}
      >
        <select className={field} value={scriptId} onChange={(event) => setScriptId(event.target.value)} aria-label="Script">
          {scripts.map((script) => (
            <option key={script.id} value={script.id}>
              {script.name}
            </option>
          ))}
        </select>
        <select className={field} value={trigger} onChange={(event) => setTrigger(event.target.value as typeof trigger)}>
          <option value="workflow_stage">Workflow stage</option>
          <option value="sprint_complete">Sprint completion</option>
        </select>
        {trigger === "workflow_stage" ? (
          <select className={field} value={workflowStateId} onChange={(event) => setWorkflowStateId(event.target.value)} aria-label="Stage">
            <option value="">Choose a stage</option>
            {states.map((state) => (
              <option key={state.id} value={state.id}>
                {state.workflow}: {state.name}
              </option>
            ))}
          </select>
        ) : (
          <select className={field} value={teamId} onChange={(event) => setTeamId(event.target.value)} aria-label="Team">
            <option value="">Any team</option>
            {teams.map((team) => (
              <option key={team.id} value={team.id}>
                {team.name}
              </option>
            ))}
          </select>
        )}
        <Button type="submit">Bind</Button>
      </form>
      <ul className="text-sm">
        {bindings.map((binding) => (
          <li key={binding.id} className="flex items-center justify-between border-b border-border py-1">
            <span>
              {scripts.find((script) => script.id === binding.scriptId)?.name ?? "Script"} · {binding.trigger}
            </span>
            <Button size="sm" variant="ghost" onClick={() => void run(() => unbindDeployScriptAction(binding.id), "Binding removed")}>
              Unbind
            </Button>
          </li>
        ))}
      </ul>
      <section>
        <h2 className="text-sm font-medium">Recent runs</h2>
        <ul className="mt-2 text-xs">
          {runs.map((run) => (
            <li key={run.id} className="border-b border-border py-2">
              <span>
                {run.status} · {run.trigger} · exit {run.exitCode ?? "—"}
              </span>
              {run.stdout ? <pre className="mt-1 whitespace-pre-wrap text-muted-foreground">{run.stdout}</pre> : null}
              {run.stderr ? <pre className="mt-1 whitespace-pre-wrap text-destructive">{run.stderr}</pre> : null}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
