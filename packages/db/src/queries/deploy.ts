import type { DeployLanguage, DeployTrigger } from "@cline/config/constants";
import { DEPLOY_LANGUAGES, DEPLOY_TRIGGERS } from "@cline/config/constants";
import { executeScript } from "@cline/helpers";
import { and, desc, eq } from "drizzle-orm";
import { getDb } from "../client.js";
import { deployBindings, deployRuns, deployScripts } from "../schema/deploy.js";
import { issues } from "../schema/issues.js";
import { projects } from "../schema/projects.js";
import { releases } from "../schema/releases.js";
import { sprints } from "../schema/sprints.js";
import { teams } from "../schema/workspace.js";
import { workflowStates } from "../schema/workflows.js";

export type DeployPayload = {
  trigger: "workflow_stage" | "sprint_complete" | "test";
  issuedAt: string;
  issue: Record<string, unknown> | null;
  sprint: Record<string, unknown> | null;
  project: Record<string, unknown> | null;
  release: Record<string, unknown> | null;
  workflowState: Record<string, unknown> | null;
};

export type DeployScriptRecord = {
  id: string;
  name: string;
  description: string;
  language: DeployLanguage;
  source: string;
  timeoutMs: number;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
};

export type DeployBindingRecord = {
  id: string;
  scriptId: string;
  trigger: DeployTrigger;
  workflowStateId: string | null;
  teamId: string | null;
  enabled: boolean;
  createdAt: string;
};

export type DeployRunRecord = {
  id: string;
  scriptId: string | null;
  bindingId: string | null;
  trigger: string;
  status: string;
  payload: DeployPayload;
  stdout: string;
  stderr: string;
  exitCode: number | null;
  actorId: string | null;
  issueId: string | null;
  sprintId: string | null;
  startedAt: string;
  finishedAt: string | null;
};

function toScript(row: typeof deployScripts.$inferSelect): DeployScriptRecord {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    language: row.language,
    source: row.source,
    timeoutMs: row.timeoutMs,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toBinding(row: typeof deployBindings.$inferSelect): DeployBindingRecord {
  return {
    id: row.id,
    scriptId: row.scriptId,
    trigger: row.trigger,
    workflowStateId: row.workflowStateId,
    teamId: row.teamId,
    enabled: row.enabled,
    createdAt: row.createdAt.toISOString(),
  };
}

function toRun(row: typeof deployRuns.$inferSelect): DeployRunRecord {
  return {
    id: row.id,
    scriptId: row.scriptId,
    bindingId: row.bindingId,
    trigger: row.trigger,
    status: row.status,
    payload: row.payload as DeployPayload,
    stdout: row.stdout,
    stderr: row.stderr,
    exitCode: row.exitCode,
    actorId: row.actorId,
    issueId: row.issueId,
    sprintId: row.sprintId,
    startedAt: row.startedAt.toISOString(),
    finishedAt: row.finishedAt ? row.finishedAt.toISOString() : null,
  };
}

export async function listDeployScripts(): Promise<DeployScriptRecord[]> {
  const rows = await getDb().select().from(deployScripts).orderBy(desc(deployScripts.updatedAt));
  return rows.map(toScript);
}

export async function getDeployScript(id: string): Promise<DeployScriptRecord | null> {
  const [row] = await getDb().select().from(deployScripts).where(eq(deployScripts.id, id)).limit(1);
  return row ? toScript(row) : null;
}

export async function createDeployScript(input: {
  name: string;
  description?: string;
  language: DeployLanguage;
  source: string;
  timeoutMs?: number;
  createdBy?: string | null;
}): Promise<DeployScriptRecord> {
  const name = input.name.trim();
  if (!name) throw new Error("A script needs a name.");
  if (!DEPLOY_LANGUAGES.includes(input.language)) throw new Error("Unsupported script language.");
  if (!input.source.trim()) throw new Error("Script is empty.");
  const [row] = await getDb()
    .insert(deployScripts)
    .values({
      name,
      description: input.description?.trim() ?? "",
      language: input.language,
      source: input.source,
      timeoutMs: Math.min(Math.max(input.timeoutMs ?? 15_000, 1_000), 60_000),
      createdBy: input.createdBy ?? null,
    })
    .returning();
  if (!row) throw new Error("Failed to create the script");
  return toScript(row);
}

export async function updateDeployScript(input: {
  id: string;
  name?: string;
  description?: string;
  language?: DeployLanguage;
  source?: string;
  timeoutMs?: number;
}): Promise<DeployScriptRecord> {
  const patch: Partial<typeof deployScripts.$inferInsert> = { updatedAt: new Date() };
  if (input.name !== undefined) {
    const name = input.name.trim();
    if (!name) throw new Error("A script needs a name.");
    patch.name = name;
  }
  if (input.description !== undefined) patch.description = input.description;
  if (input.language !== undefined) {
    if (!DEPLOY_LANGUAGES.includes(input.language)) throw new Error("Unsupported script language.");
    patch.language = input.language;
  }
  if (input.source !== undefined) {
    if (!input.source.trim()) throw new Error("Script is empty.");
    patch.source = input.source;
  }
  if (input.timeoutMs !== undefined) patch.timeoutMs = Math.min(Math.max(input.timeoutMs, 1_000), 60_000);
  await getDb().update(deployScripts).set(patch).where(eq(deployScripts.id, input.id));
  const loaded = await getDeployScript(input.id);
  if (!loaded) throw new Error("Script not found.");
  return loaded;
}

export async function deleteDeployScript(id: string): Promise<void> {
  await getDb().delete(deployScripts).where(eq(deployScripts.id, id));
}

export async function listDeployBindings(scriptId?: string): Promise<DeployBindingRecord[]> {
  const rows = await getDb()
    .select()
    .from(deployBindings)
    .where(scriptId ? eq(deployBindings.scriptId, scriptId) : undefined)
    .orderBy(desc(deployBindings.createdAt));
  return rows.map(toBinding);
}

export async function bindDeployScript(input: {
  scriptId: string;
  trigger: DeployTrigger;
  workflowStateId?: string | null;
  teamId?: string | null;
  enabled?: boolean;
}): Promise<DeployBindingRecord> {
  if (!DEPLOY_TRIGGERS.includes(input.trigger)) throw new Error("Unknown deploy trigger.");
  const script = await getDeployScript(input.scriptId);
  if (!script) throw new Error("Script not found.");
  if (input.trigger === "workflow_stage" && !input.workflowStateId) throw new Error("A workflow stage binding needs a status.");
  const [row] = await getDb()
    .insert(deployBindings)
    .values({
      scriptId: input.scriptId,
      trigger: input.trigger,
      workflowStateId: input.trigger === "workflow_stage" ? input.workflowStateId ?? null : null,
      teamId: input.teamId ?? null,
      enabled: input.enabled ?? true,
    })
    .returning();
  if (!row) throw new Error("Failed to bind the script");
  return toBinding(row);
}

export async function unbindDeployScript(id: string): Promise<void> {
  await getDb().delete(deployBindings).where(eq(deployBindings.id, id));
}

export async function bindingsForWorkflowState(workflowStateId: string | null): Promise<DeployBindingRecord[]> {
  if (!workflowStateId) return [];
  const rows = await getDb()
    .select()
    .from(deployBindings)
    .where(and(eq(deployBindings.trigger, "workflow_stage"), eq(deployBindings.workflowStateId, workflowStateId), eq(deployBindings.enabled, true)));
  return rows.map(toBinding);
}

export async function bindingsForSprintComplete(teamId: string | null): Promise<DeployBindingRecord[]> {
  const rows = await getDb()
    .select()
    .from(deployBindings)
    .where(and(eq(deployBindings.trigger, "sprint_complete"), eq(deployBindings.enabled, true)));
  return rows.map(toBinding).filter((binding) => !binding.teamId || binding.teamId === teamId);
}

async function issuePayload(issueId: string): Promise<Pick<DeployPayload, "issue" | "project" | "release" | "workflowState" | "sprint">> {
  const [issue] = await getDb()
    .select({
      id: issues.id,
      number: issues.number,
      title: issues.title,
      state: issues.state,
      teamId: issues.teamId,
      teamKey: teams.key,
      projectId: issues.projectId,
      workflowStateId: issues.workflowStateId,
      releaseDate: issues.releaseDate,
      sprintId: issues.sprintId,
      releaseId: issues.releaseId,
    })
    .from(issues)
    .leftJoin(teams, eq(issues.teamId, teams.id))
    .where(eq(issues.id, issueId))
    .limit(1);
  if (!issue) return { issue: null, project: null, release: null, workflowState: null, sprint: null };
  const [project] = issue.projectId
    ? await getDb().select({ id: projects.id, name: projects.name, status: projects.status }).from(projects).where(eq(projects.id, issue.projectId)).limit(1)
    : [];
  const [release] = issue.releaseId
    ? await getDb().select({ id: releases.id, name: releases.name, version: releases.version, tagName: releases.tagName, status: releases.status }).from(releases).where(eq(releases.id, issue.releaseId)).limit(1)
    : [];
  const [state] = issue.workflowStateId
    ? await getDb().select({ id: workflowStates.id, name: workflowStates.name, category: workflowStates.category }).from(workflowStates).where(eq(workflowStates.id, issue.workflowStateId)).limit(1)
    : [];
  const [sprint] = issue.sprintId
    ? await getDb().select({ id: sprints.id, name: sprints.name, status: sprints.status, goal: sprints.goal }).from(sprints).where(eq(sprints.id, issue.sprintId)).limit(1)
    : [];
  return {
    issue: { ...issue },
    project: project ? { ...project } : null,
    release: release ? { ...release } : null,
    workflowState: state ? { ...state } : null,
    sprint: sprint ? { ...sprint } : null,
  };
}

export async function buildDeployPayload(input: { trigger: DeployPayload["trigger"]; issueId?: string | null; sprintId?: string | null }): Promise<DeployPayload> {
  const base: DeployPayload = {
    trigger: input.trigger,
    issuedAt: new Date().toISOString(),
    issue: null,
    sprint: null,
    project: null,
    release: null,
    workflowState: null,
  };
  if (input.trigger === "test") {
    return {
      ...base,
      issue: { id: null, number: 0, title: "Sample issue", state: "Todo" },
      workflowState: { name: "Ready to Release", category: "started" },
      project: { name: "Sample project" },
    };
  }
  if (input.issueId) {
    const parts = await issuePayload(input.issueId);
    Object.assign(base, parts);
  }
  if (input.sprintId) {
    const [sprint] = await getDb().select().from(sprints).where(eq(sprints.id, input.sprintId)).limit(1);
    if (sprint) {
      base.sprint = { id: sprint.id, name: sprint.name, status: sprint.status, goal: sprint.goal, teamId: sprint.teamId, boardId: sprint.boardId };
    }
  }
  return base;
}

export async function listDeployRuns(limit = 40): Promise<DeployRunRecord[]> {
  const rows = await getDb().select().from(deployRuns).orderBy(desc(deployRuns.startedAt)).limit(Math.min(limit, 100));
  return rows.map(toRun);
}

export async function runDeploy(input: {
  scriptId?: string;
  bindingId?: string;
  issueId?: string | null;
  sprintId?: string | null;
  actorId?: string | null;
  trigger?: DeployPayload["trigger"];
}): Promise<DeployRunRecord> {
  let scriptId = input.scriptId ?? null;
  let trigger: DeployPayload["trigger"] = input.trigger ?? "workflow_stage";
  if (input.bindingId) {
    const [binding] = await getDb().select().from(deployBindings).where(eq(deployBindings.id, input.bindingId)).limit(1);
    if (!binding || !binding.enabled) throw new Error("Deploy binding not found.");
    scriptId = binding.scriptId;
    trigger = binding.trigger === "sprint_complete" ? "sprint_complete" : "workflow_stage";
  }
  if (!scriptId) throw new Error("Script not found.");
  const script = await getDeployScript(scriptId);
  if (!script) throw new Error("Script not found.");
  const payload = await buildDeployPayload({ trigger, issueId: input.issueId, sprintId: input.sprintId });
  const result = await executeScript({ language: script.language, source: script.source, payload, timeoutMs: script.timeoutMs });
  const [finished] = await getDb()
    .insert(deployRuns)
    .values({
      scriptId: script.id,
      bindingId: input.bindingId ?? null,
      trigger,
      status: result.ok ? "succeeded" : "failed",
      payload,
      stdout: result.stdout,
      stderr: result.stderr,
      exitCode: result.exitCode,
      actorId: input.actorId ?? null,
      issueId: input.issueId ?? null,
      sprintId: input.sprintId ?? null,
      finishedAt: new Date(),
    })
    .returning();
  if (!finished) throw new Error("Failed to record the deploy run");
  return toRun(finished);
}

export async function testDeployScript(scriptId: string, actorId?: string | null): Promise<DeployRunRecord> {
  return runDeploy({ scriptId, actorId, trigger: "test" });
}
