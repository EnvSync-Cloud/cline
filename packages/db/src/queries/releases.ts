import { displayIssueKey } from "@cline/config";
import type { ReleaseStatus } from "@cline/config/constants";
import { RELEASE_STATUSES } from "@cline/config/constants";
import { RELEASE_ENVIRONMENTS, classifyDeployEnvironment, currentReleaseEnvironment, type ReleaseEnvironment } from "@cline/helpers";
import { and, asc, eq, inArray, ne, sql } from "drizzle-orm";
import { asRows, getDb } from "../client.js";
import { issues } from "../schema/issues.js";
import { releaseIssues, releases } from "../schema/releases.js";
import { resolveWorkflow } from "./workflows.js";

export type ReleaseRecord = {
  id: string;
  name: string;
  version: string;
  tagName: string;
  repoId: string | null;
  targetSha: string | null;
  releaseDate: string | null;
  status: ReleaseStatus;
  notesMd: string;
  createdBy: string | null;
  createdAt: string;
  tagPushedAt: string | null;
  gateReady: boolean;
  publishedAt: string | null;
  publishedNotes: string;
  issueIds: string[];
};

function toRelease(row: typeof releases.$inferSelect, issueIds: string[]): ReleaseRecord {
  return {
    id: row.id,
    name: row.name,
    version: row.version,
    tagName: row.tagName,
    repoId: row.repoId,
    targetSha: row.targetSha,
    releaseDate: row.releaseDate,
    status: row.status,
    notesMd: row.notesMd,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
    tagPushedAt: row.tagPushedAt ? row.tagPushedAt.toISOString() : null,
    gateReady: row.gateReady,
    publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
    publishedNotes: row.publishedNotes,
    issueIds,
  };
}

async function issueMap(releaseIds: string[]): Promise<Map<string, string[]>> {
  const map = new Map<string, string[]>();
  if (releaseIds.length === 0) return map;
  const rows = await getDb().select().from(releaseIssues).where(inArray(releaseIssues.releaseId, releaseIds));
  for (const row of rows) {
    const list = map.get(row.releaseId) ?? [];
    list.push(row.issueId);
    map.set(row.releaseId, list);
  }
  return map;
}

export async function findReleaseByRef(token: string): Promise<ReleaseRecord | null> {
  const trimmed = token.trim();
  const bare = trimmed.replace(/^v/i, "");
  const rows = await listReleases();
  return (
    rows.find((row) => row.version === trimmed) ??
    rows.find((row) => row.version === bare) ??
    rows.find((row) => row.tagName === trimmed || row.tagName === bare) ??
    rows.find((row) => row.name === trimmed) ??
    null
  );
}

export async function listReleases(): Promise<ReleaseRecord[]> {
  const rows = await getDb().select().from(releases).orderBy(asc(releases.createdAt));
  const links = await issueMap(rows.map((row) => row.id));
  return rows.map((row) => toRelease(row, links.get(row.id) ?? []));
}

export async function markReleaseTagPushed(id: string): Promise<void> {
  await getDb().update(releases).set({ tagPushedAt: new Date() }).where(eq(releases.id, id));
}

export async function getRelease(id: string): Promise<ReleaseRecord | null> {
  const [row] = await getDb().select().from(releases).where(eq(releases.id, id)).limit(1);
  if (!row) return null;
  const links = await issueMap([row.id]);
  return toRelease(row, links.get(row.id) ?? []);
}

export async function createRelease(input: {
  name: string;
  version?: string;
  tagName?: string;
  repoId?: string | null;
  targetSha?: string | null;
  releaseDate?: string | null;
  notesMd?: string;
  createdBy?: string | null;
  issueIds?: string[];
}): Promise<ReleaseRecord> {
  const name = input.name.trim();
  if (!name) throw new Error("A release needs a name.");
  const [row] = await getDb()
    .insert(releases)
    .values({
      name,
      version: input.version?.trim() ?? "",
      tagName: input.tagName?.trim() ?? "",
      repoId: input.repoId ?? null,
      targetSha: input.targetSha ?? null,
      releaseDate: input.releaseDate ?? null,
      notesMd: input.notesMd ?? "",
      createdBy: input.createdBy ?? null,
    })
    .returning();
  if (!row) throw new Error("Failed to create the release");
  if (input.issueIds && input.issueIds.length > 0) await addReleaseIssues(row.id, input.issueIds);
  const loaded = await getRelease(row.id);
  if (!loaded) throw new Error("Failed to load the release");
  return loaded;
}

export async function updateRelease(input: {
  id: string;
  name?: string;
  version?: string;
  tagName?: string;
  repoId?: string | null;
  targetSha?: string | null;
  releaseDate?: string | null;
  notesMd?: string;
  status?: ReleaseStatus;
}): Promise<ReleaseRecord> {
  const patch: Partial<typeof releases.$inferInsert> = {};
  if (input.name !== undefined) {
    const name = input.name.trim();
    if (!name) throw new Error("A release needs a name.");
    patch.name = name;
  }
  if (input.version !== undefined) patch.version = input.version.trim();
  if (input.tagName !== undefined) patch.tagName = input.tagName.trim();
  if (input.repoId !== undefined) patch.repoId = input.repoId;
  if (input.targetSha !== undefined) patch.targetSha = input.targetSha;
  if (input.releaseDate !== undefined) patch.releaseDate = input.releaseDate;
  if (input.notesMd !== undefined) patch.notesMd = input.notesMd;
  if (input.status !== undefined) {
    if (!RELEASE_STATUSES.includes(input.status)) throw new Error("Unknown release status.");
    if (input.status === "released") return markReleaseReleased(input.id, { releaseDate: input.releaseDate });
    patch.status = input.status;
  }
  if (Object.keys(patch).length > 0) await getDb().update(releases).set(patch).where(eq(releases.id, input.id));
  const loaded = await getRelease(input.id);
  if (!loaded) throw new Error("Release not found.");
  return loaded;
}

async function refreshGates(ids: string[]) {
  const { refreshReleaseGate } = await import("./release-gate.js");
  for (const id of [...new Set(ids)]) {
    if (id) await refreshReleaseGate(id);
  }
}

export async function addReleaseIssues(releaseId: string, issueIds: string[]): Promise<void> {
  const unique = [...new Set(issueIds)];
  if (unique.length === 0) return;
  const db = getDb();
  const found = await db.select({ id: issues.id }).from(issues).where(inArray(issues.id, unique));
  if (found.length !== unique.length) throw new Error("Issue not found.");
  const previous = await db.select({ releaseId: releaseIssues.releaseId }).from(releaseIssues).where(inArray(releaseIssues.issueId, unique));
  await db.delete(releaseIssues).where(and(inArray(releaseIssues.issueId, unique), ne(releaseIssues.releaseId, releaseId)));
  await db
    .insert(releaseIssues)
    .values(unique.map((issueId) => ({ releaseId, issueId })))
    .onConflictDoNothing();
  await db.update(issues).set({ releaseId, updatedAt: new Date() }).where(inArray(issues.id, unique));
  await refreshGates([releaseId, ...previous.map((row) => row.releaseId)]);
}

export async function setIssueRelease(issueId: string, releaseId: string | null, actorId?: string | null): Promise<void> {
  const db = getDb();
  const [issue] = await db.select({ releaseId: issues.releaseId }).from(issues).where(eq(issues.id, issueId)).limit(1);
  if (!issue) throw new Error("Issue not found.");
  if (releaseId) {
    const [release] = await db.select({ id: releases.id }).from(releases).where(eq(releases.id, releaseId)).limit(1);
    if (!release) throw new Error("Release not found.");
  }
  if (issue.releaseId && issue.releaseId !== releaseId) {
    await db.delete(releaseIssues).where(and(eq(releaseIssues.releaseId, issue.releaseId), eq(releaseIssues.issueId, issueId)));
  }
  await db.update(issues).set({ releaseId, updatedAt: new Date() }).where(eq(issues.id, issueId));
  if (releaseId) await db.insert(releaseIssues).values({ releaseId, issueId }).onConflictDoNothing();
  await refreshGates([issue.releaseId ?? "", releaseId ?? ""]);
  const { recordIssueActivity, notifyIssue } = await import("./issue-activity.js");
  await recordIssueActivity(db, { issueId, actorId, type: "release", fromValue: { id: issue.releaseId }, toValue: { id: releaseId } });
  await notifyIssue(issueId);
}

export async function removeReleaseIssue(releaseId: string, issueId: string): Promise<void> {
  await getDb().delete(releaseIssues).where(and(eq(releaseIssues.releaseId, releaseId), eq(releaseIssues.issueId, issueId)));
  await getDb().update(issues).set({ releaseId: null, updatedAt: new Date() }).where(and(eq(issues.id, issueId), eq(issues.releaseId, releaseId)));
  await refreshGates([releaseId]);
}

/** Marks the release released and moves linked issues into their workflow's release state when one exists. */
export async function markReleaseReleased(releaseId: string, input: { releaseDate?: string | null; actorId?: string | null } = {}): Promise<ReleaseRecord> {
  const release = await getRelease(releaseId);
  if (!release) throw new Error("Release not found.");
  const releaseDate = input.releaseDate !== undefined ? input.releaseDate : release.releaseDate;
  await getDb().update(releases).set({ status: "released", releaseDate }).where(eq(releases.id, releaseId));
  const { transitionIssue } = await import("./issues.js");
  for (const issueId of release.issueIds) {
    const [issue] = await getDb().select({ boardId: issues.boardId, projectId: issues.projectId }).from(issues).where(eq(issues.id, issueId)).limit(1);
    if (!issue) continue;
    await getDb().update(issues).set({ releaseId, releaseDate, updatedAt: new Date() }).where(eq(issues.id, issueId));
    const workflow = await resolveWorkflow({ boardId: issue.boardId, projectId: issue.projectId });
    const target = workflow?.states.find((state) => state.isRelease);
    if (!target) continue;
    try {
      await transitionIssue({ id: issueId, toStateId: target.id, releaseDate, actorId: input.actorId, enforce: false });
    } catch (error) {
      console.warn(`Release ${releaseId} skipped issue ${issueId}: ${error instanceof Error ? error.message : "transition failed"}`);
    }
  }
  const loaded = await getRelease(releaseId);
  if (!loaded) throw new Error("Release not found.");
  return loaded;
}

export type ReleaseTreeEvent = {
  id: string;
  environment: ReleaseEnvironment;
  status: string;
  at: string;
  trigger: string;
  scriptName: string | null;
  issueId: string | null;
  issueKey: string | null;
  issueTitle: string | null;
};

export type ReleaseTreeIssue = { id: string; key: string; title: string };

export type ReleaseTree = {
  releaseId: string;
  name: string;
  version: string;
  status: string;
  current: ReleaseEnvironment | null;
  environments: { id: ReleaseEnvironment; label: string; events: ReleaseTreeEvent[] }[];
  issues: ReleaseTreeIssue[];
};

const ENV_LABEL: Record<ReleaseEnvironment, string> = { dev: "Dev", staging: "Staging", prod: "Prod" };

function payloadText(payload: unknown, key: string, child: string): string {
  if (!payload || typeof payload !== "object") return "";
  const parent = (payload as Record<string, unknown>)[key];
  if (!parent || typeof parent !== "object") return "";
  const value = (parent as Record<string, unknown>)[child];
  return typeof value === "string" ? value : "";
}

/** Environments are derived from deploy run records. No extra schema. */
export async function getReleaseTree(releaseId: string): Promise<ReleaseTree | null> {
  const release = await getRelease(releaseId);
  if (!release) return null;
  const issueRows = asRows<{ id: string; number: number; title: string; team_number: number | null; team_key: string | null }>(await getDb().execute(sql`
    SELECT i.id, i.number, i.title, i.team_number, t.key AS team_key
    FROM issues i
    LEFT JOIN teams t ON t.id = i.team_id
    WHERE i.release_id = ${releaseId}::uuid
       OR i.id IN (SELECT issue_id FROM release_issues WHERE release_id = ${releaseId}::uuid)
    ORDER BY i.number
  `));
  const linked: ReleaseTreeIssue[] = issueRows.map((row) => ({
    id: row.id,
    key: displayIssueKey({ number: row.number, teamKey: row.team_key, teamNumber: row.team_number }),
    title: row.title,
  }));
  const byId = new Map(linked.map((issue) => [issue.id, issue]));
  const ids = linked.map((issue) => issue.id);
  const issueFilter = ids.length > 0 ? sql`OR r.issue_id IN (${sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `)})` : sql``;
  const runs = asRows<{
    id: string;
    status: string;
    trigger: string;
    stdout: string;
    started_at: Date | string;
    issue_id: string | null;
    script_name: string | null;
    payload: unknown;
  }>(await getDb().execute(sql`
    SELECT r.id, r.status, r.trigger, r.stdout, r.started_at, r.issue_id, s.name AS script_name, r.payload
    FROM deploy_runs r
    LEFT JOIN deploy_scripts s ON s.id = r.script_id
    WHERE r.payload #>> '{release,id}' = ${releaseId}
       OR r.payload #>> '{issue,releaseId}' = ${releaseId}
       ${issueFilter}
    ORDER BY r.started_at ASC
    LIMIT 200
  `));
  const events: ReleaseTreeEvent[] = runs.map((run) => {
    const issue = run.issue_id ? byId.get(run.issue_id) : undefined;
    const at = run.started_at instanceof Date ? run.started_at.toISOString() : String(run.started_at);
    return {
      id: run.id,
      environment: classifyDeployEnvironment({
        stateName: payloadText(run.payload, "workflowState", "name"),
        category: payloadText(run.payload, "workflowState", "category"),
        scriptName: run.script_name,
        stdout: run.stdout,
      }),
      status: run.status,
      at,
      trigger: run.trigger,
      scriptName: run.script_name,
      issueId: run.issue_id,
      issueKey: issue?.key ?? null,
      issueTitle: issue?.title ?? null,
    };
  });
  return {
    releaseId: release.id,
    name: release.name,
    version: release.version,
    status: release.status,
    current: currentReleaseEnvironment(events),
    environments: RELEASE_ENVIRONMENTS.map((id) => ({ id, label: ENV_LABEL[id], events: events.filter((event) => event.environment === id) })),
    issues: linked,
  };
}
