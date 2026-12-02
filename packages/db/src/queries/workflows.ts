import type { WorkflowCategory, WorkflowScope } from "@cline/config/constants";
import { WORKFLOW_CATEGORIES, WORKFLOW_SCOPES } from "@cline/config/constants";
import { asc, eq } from "drizzle-orm";
import { getDb } from "../client.js";
import { projects } from "../schema/projects.js";
import { boards } from "../schema/workspace.js";
import { workflowStates, workflowTransitions, workflows } from "../schema/workflows.js";
import type { WorkflowBoard } from "../view.js";

export type WorkflowRecord = WorkflowBoard & { scope: WorkflowScope; teamId: string | null; isDefault: boolean };

function toBoard(workflow: typeof workflows.$inferSelect, states: (typeof workflowStates.$inferSelect)[], transitions: (typeof workflowTransitions.$inferSelect)[]): WorkflowRecord {
  return {
    id: workflow.id,
    name: workflow.name,
    scope: workflow.scope,
    teamId: workflow.teamId,
    isDefault: workflow.isDefault,
    states: states
      .filter((state) => state.workflowId === workflow.id)
      .sort((a, b) => a.position - b.position)
      .map((state) => ({
        id: state.id,
        name: state.name,
        category: state.category,
        color: state.color,
        position: state.position,
        isInitial: state.isInitial,
        isRelease: state.isRelease,
      })),
    transitions: transitions
      .filter((edge) => edge.workflowId === workflow.id)
      .map((edge) => ({ fromStateId: edge.fromStateId, toStateId: edge.toStateId, name: edge.name, requiresReleaseDate: edge.requiresReleaseDate })),
  };
}

export async function listWorkflows(): Promise<WorkflowRecord[]> {
  const db = getDb();
  const [workflowRows, stateRows, transitionRows] = await Promise.all([
    db.select().from(workflows).orderBy(asc(workflows.name)),
    db.select().from(workflowStates).orderBy(asc(workflowStates.position)),
    db.select().from(workflowTransitions),
  ]);
  return workflowRows.map((workflow) => toBoard(workflow, stateRows, transitionRows));
}

export async function getWorkflow(id: string): Promise<WorkflowRecord | null> {
  return (await listWorkflows()).find((workflow) => workflow.id === id) ?? null;
}

export async function resolveWorkflow(input: { boardId?: string | null; projectId?: string | null }): Promise<WorkflowRecord | null> {
  const db = getDb();
  let workflowId: string | null = null;
  if (input.boardId) {
    const [board] = await db.select({ workflowId: boards.workflowId }).from(boards).where(eq(boards.id, input.boardId)).limit(1);
    workflowId = board?.workflowId ?? null;
  }
  if (!workflowId && input.projectId) {
    const [project] = await db.select({ workflowId: projects.workflowId }).from(projects).where(eq(projects.id, input.projectId)).limit(1);
    workflowId = project?.workflowId ?? null;
  }
  const all = await listWorkflows();
  return all.find((workflow) => workflow.id === workflowId) ?? all.find((workflow) => workflow.isDefault) ?? all[0] ?? null;
}

export async function createWorkflow(input: { name: string; scope?: WorkflowScope; teamId?: string | null }): Promise<WorkflowRecord> {
  const name = input.name.trim();
  if (!name) throw new Error("A workflow needs a name.");
  const scope = input.scope ?? "workspace";
  if (!WORKFLOW_SCOPES.includes(scope)) throw new Error("Unknown workflow scope.");
  const [row] = await getDb().insert(workflows).values({ name, scope, teamId: input.teamId ?? null, isDefault: false }).returning();
  if (!row) throw new Error("Failed to create the workflow");
  const loaded = await getWorkflow(row.id);
  if (!loaded) throw new Error("Failed to load the workflow");
  return loaded;
}

export async function updateWorkflow(input: { id: string; name?: string; scope?: WorkflowScope; teamId?: string | null }): Promise<void> {
  const current = await getWorkflow(input.id);
  if (!current) throw new Error("Workflow not found.");
  const patch: Partial<typeof workflows.$inferInsert> = {};
  if (input.name !== undefined) patch.name = input.name.trim();
  if (input.scope !== undefined) patch.scope = input.scope;
  if (input.teamId !== undefined) patch.teamId = input.teamId;
  await getDb().update(workflows).set(patch).where(eq(workflows.id, input.id));
}

export async function addWorkflowState(input: { workflowId: string; name: string; category: WorkflowCategory; color?: string; isInitial?: boolean; isRelease?: boolean }): Promise<void> {
  const name = input.name.trim();
  if (!name) throw new Error("A state needs a name.");
  if (!WORKFLOW_CATEGORIES.includes(input.category)) throw new Error("Unknown workflow category.");
  const workflow = await getWorkflow(input.workflowId);
  if (!workflow) throw new Error("Workflow not found.");
  if (workflow.isDefault) throw new Error("The default workflow keeps the four built-in states.");
  await getDb().insert(workflowStates).values({
    workflowId: input.workflowId,
    name,
    category: input.category,
    color: input.color || "#5e6ad2",
    position: workflow.states.length,
    isInitial: input.isInitial ?? workflow.states.length === 0,
    isRelease: input.isRelease ?? false,
  });
}

export async function updateWorkflowState(input: { id: string; name?: string; category?: WorkflowCategory; color?: string; position?: number; isInitial?: boolean; isRelease?: boolean }): Promise<void> {
  const patch: Partial<typeof workflowStates.$inferInsert> = {};
  if (input.name !== undefined) patch.name = input.name.trim();
  if (input.category !== undefined) {
    if (!WORKFLOW_CATEGORIES.includes(input.category)) throw new Error("Unknown workflow category.");
    patch.category = input.category;
  }
  if (input.color !== undefined) patch.color = input.color;
  if (input.position !== undefined) patch.position = input.position;
  if (input.isInitial !== undefined) patch.isInitial = input.isInitial;
  if (input.isRelease !== undefined) patch.isRelease = input.isRelease;
  await getDb().update(workflowStates).set(patch).where(eq(workflowStates.id, input.id));
}

export async function deleteWorkflowState(id: string): Promise<void> {
  const [state] = await getDb().select().from(workflowStates).where(eq(workflowStates.id, id)).limit(1);
  if (!state) return;
  const workflow = await getWorkflow(state.workflowId);
  if (workflow?.isDefault) throw new Error("The default workflow keeps the four built-in states.");
  await getDb().delete(workflowStates).where(eq(workflowStates.id, id));
}

export async function setWorkflowTransitions(workflowId: string, edges: { fromStateId: string; toStateId: string; name?: string; requiresReleaseDate?: boolean }[]): Promise<void> {
  const workflow = await getWorkflow(workflowId);
  if (!workflow) throw new Error("Workflow not found.");
  if (workflow.isDefault) throw new Error("The default workflow stays open.");
  const ids = new Set(workflow.states.map((state) => state.id));
  const db = getDb();
  await db.delete(workflowTransitions).where(eq(workflowTransitions.workflowId, workflowId));
  const unique = new Map<string, { fromStateId: string; toStateId: string; name: string; requiresReleaseDate: boolean }>();
  for (const edge of edges) {
    if (!ids.has(edge.fromStateId) || !ids.has(edge.toStateId) || edge.fromStateId === edge.toStateId) continue;
    unique.set(`${edge.fromStateId}:${edge.toStateId}`, {
      fromStateId: edge.fromStateId,
      toStateId: edge.toStateId,
      name: edge.name?.trim() || "",
      requiresReleaseDate: Boolean(edge.requiresReleaseDate),
    });
  }
  const values = [...unique.values()];
  if (values.length === 0) return;
  await db.insert(workflowTransitions).values(values.map((edge) => ({ workflowId, ...edge })));
}

export async function assignWorkflow(input: { workflowId: string; projectId?: string | null; boardId?: string | null }): Promise<void> {
  const workflow = await getWorkflow(input.workflowId);
  if (!workflow) throw new Error("Workflow not found.");
  if (input.projectId) await getDb().update(projects).set({ workflowId: input.workflowId, updatedAt: new Date() }).where(eq(projects.id, input.projectId));
  if (input.boardId) await getDb().update(boards).set({ workflowId: input.workflowId }).where(eq(boards.id, input.boardId));
}
