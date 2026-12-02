"use client";

import { assignWorkflowAction, deleteWorkflowStateAction, saveWorkflowAction, saveWorkflowStateAction, setWorkflowTransitionsAction } from "@/lib/actions";
import { WORKFLOW_CATEGORIES, type WorkflowCategory } from "@cline/config/constants";
import type { BoardItem, ProjectItem, WorkflowRecord } from "@cline/db";
import { Button, Input, toast } from "@cline/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";

const field = "h-8 rounded-md border border-border bg-card px-2 text-xs";

export function WorkflowManager({ workflows, projects, boards }: { workflows: WorkflowRecord[]; projects: ProjectItem[]; boards: BoardItem[] }) {
  const router = useRouter();
  const [selectedId, setSelectedId] = useState(workflows.find((workflow) => !workflow.isDefault)?.id ?? workflows[0]?.id ?? "");
  const [name, setName] = useState("");
  const [stateName, setStateName] = useState("");
  const [category, setCategory] = useState<WorkflowCategory>("unstarted");
  const [isRelease, setIsRelease] = useState(false);
  const [projectId, setProjectId] = useState("");
  const [boardId, setBoardId] = useState("");
  const selected = workflows.find((workflow) => workflow.id === selectedId) ?? null;
  const [edges, setEdges] = useState(() => new Set((selected?.transitions ?? []).map((edge) => `${edge.fromStateId}:${edge.toStateId}`)));

  function choose(id: string) {
    const workflow = workflows.find((item) => item.id === id);
    setSelectedId(id);
    setEdges(new Set((workflow?.transitions ?? []).map((edge) => `${edge.fromStateId}:${edge.toStateId}`)));
  }

  async function run(work: () => Promise<unknown>, ok = "Saved") {
    try {
      await work();
      toast(ok);
      router.refresh();
    } catch (error) {
      toast("Could not save", error instanceof Error ? error.message : "Could not save.");
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void run(async () => {
            const id = await saveWorkflowAction({ name, scope: "workspace" });
            setName("");
            setSelectedId(id);
          }, "Workflow created");
        }}
      >
        <Input value={name} onChange={(event) => setName(event.target.value)} placeholder="Workflow name" required />
        <Button type="submit">Create</Button>
      </form>
      <select className={field} value={selectedId} onChange={(event) => choose(event.target.value)} aria-label="Workflow">
        {workflows.map((workflow) => (
          <option key={workflow.id} value={workflow.id}>
            {workflow.name}
            {workflow.isDefault ? " (default)" : ""}
          </option>
        ))}
      </select>
      {selected?.isDefault ? <p className="text-xs text-muted-foreground">The default workflow stays open so existing moves keep working. Create another workflow for a custom pipeline.</p> : null}
      {selected && !selected.isDefault ? (
        <>
          <form
            className="flex flex-wrap items-center gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              void run(async () => {
                await saveWorkflowStateAction({ workflowId: selected.id, name: stateName, category, isRelease });
                setStateName("");
                setIsRelease(false);
              }, "State added");
            }}
          >
            <Input value={stateName} onChange={(event) => setStateName(event.target.value)} placeholder="State name" required />
            <select className={field} value={category} onChange={(event) => setCategory(event.target.value as WorkflowCategory)}>
              {WORKFLOW_CATEGORIES.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
            <label className="flex items-center gap-1 text-xs">
              <input type="checkbox" checked={isRelease} onChange={(event) => setIsRelease(event.target.checked)} /> Release stage
            </label>
            <Button type="submit">Add state</Button>
          </form>
          <ul className="text-sm">
            {selected.states.map((state) => (
              <li key={state.id} className="flex items-center justify-between border-b border-border py-1">
                <span>
                  {state.name} <span className="text-xs text-muted-foreground">{state.category}{state.isRelease ? " · release" : ""}</span>
                </span>
                <Button size="sm" variant="ghost" onClick={() => void run(() => deleteWorkflowStateAction(state.id), "State removed")}>
                  Remove
                </Button>
              </li>
            ))}
          </ul>
          <div className="overflow-x-auto">
            <table className="text-xs">
              <thead>
                <tr>
                  <th className="p-1 text-left">From \ To</th>
                  {selected.states.map((state) => (
                    <th key={state.id} className="p-1 text-left">
                      {state.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {selected.states.map((from) => (
                  <tr key={from.id}>
                    <td className="p-1">{from.name}</td>
                    {selected.states.map((to) => (
                      <td key={to.id} className="p-1">
                        {from.id === to.id ? null : (
                          <input
                            type="checkbox"
                            aria-label={`${from.name} to ${to.name}`}
                            checked={edges.has(`${from.id}:${to.id}`)}
                            onChange={(event) => {
                              const key = `${from.id}:${to.id}`;
                              setEdges((current) => {
                                const next = new Set(current);
                                if (event.target.checked) next.add(key);
                                else next.delete(key);
                                return next;
                              });
                            }}
                          />
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-muted-foreground">Edges into a release stage ask for a release date. Leaving the date blank still moves the issue.</p>
          <Button
            className="w-fit"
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
          </Button>
          <div className="flex flex-wrap gap-2">
            <select className={field} value={projectId} onChange={(event) => setProjectId(event.target.value)}>
              <option value="">Assign to a project</option>
              {projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.name}
                </option>
              ))}
            </select>
            <Button disabled={!projectId} onClick={() => void run(() => assignWorkflowAction({ workflowId: selected.id, projectId }), "Assigned to project")}>
              Assign project
            </Button>
            <select className={field} value={boardId} onChange={(event) => setBoardId(event.target.value)}>
              <option value="">Assign to a board</option>
              {boards.map((board) => (
                <option key={board.id} value={board.id}>
                  {board.name}
                </option>
              ))}
            </select>
            <Button disabled={!boardId} onClick={() => void run(() => assignWorkflowAction({ workflowId: selected.id, boardId }), "Assigned to board")}>
              Assign board
            </Button>
          </div>
        </>
      ) : null}
    </div>
  );
}
