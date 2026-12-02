import { and, desc, eq, inArray, isNotNull } from "drizzle-orm";
import { getDb } from "../client.js";
import { emitAgentEvent } from "../hooks.js";
import { issueComments, issues } from "../schema/index.js";
import type { BoardIssue } from "../view.js";
import { getIssueById, listIssues } from "./issues.js";
import { recordIssueActivity } from "./issue-activity.js";
import { getOAuthAppById } from "./oauth.js";

export type DelegatedIssue = BoardIssue & { latestAgentKind: string | null };

export async function delegateIssue(input: { issueId: string; appId: string; actorId: string; actorIsAgent?: boolean }): Promise<BoardIssue> {
  if (input.actorIsAgent) throw new Error("Agents cannot delegate or reassign an issue.");
  const app = await getOAuthAppById(input.appId);
  if (!app || !app.enabled || !app.isAgent || !app.scopes.includes("app:assignable")) throw new Error("That agent cannot be assigned.");
  const existing = await getIssueById(input.issueId);
  if (!existing || existing.trashedAt) throw new Error("Issue not found.");
  const assigneeId = existing.assigneeId;
  await getDb()
    .update(issues)
    .set({ delegateAppId: app.id, delegatedBy: input.actorId, delegatedAt: new Date(), updatedAt: new Date() })
    .where(eq(issues.id, input.issueId));
  await recordIssueActivity(getDb(), {
    issueId: input.issueId,
    actorId: input.actorId,
    type: "delegate",
    toValue: { appId: app.id, name: app.name },
  });
  const saved = await getIssueById(input.issueId);
  if (!saved) throw new Error("Issue not found.");
  if (saved.assigneeId !== assigneeId) throw new Error("Delegation must leave the assignee unchanged.");
  await emitAgentEvent({ type: "issue.delegated", issueId: saved.id, appId: app.id, actorId: input.actorId });
  return saved;
}

export async function undelegateIssue(input: { issueId: string; actorId: string; actorIsAgent?: boolean }): Promise<BoardIssue> {
  if (input.actorIsAgent) throw new Error("Agents cannot delegate or reassign an issue.");
  const existing = await getIssueById(input.issueId);
  if (!existing) throw new Error("Issue not found.");
  const previous = existing.delegateAppId;
  await getDb().update(issues).set({ delegateAppId: null, delegatedBy: null, delegatedAt: null, updatedAt: new Date() }).where(eq(issues.id, input.issueId));
  await recordIssueActivity(getDb(), {
    issueId: input.issueId,
    actorId: input.actorId,
    type: "delegate",
    fromValue: previous ? { appId: previous, name: existing.delegateAppName } : null,
    toValue: null,
  });
  const saved = await getIssueById(input.issueId);
  if (!saved) throw new Error("Issue not found.");
  if (previous) await emitAgentEvent({ type: "issue.undelegated", issueId: saved.id, appId: previous, actorId: input.actorId });
  return saved;
}

export async function listDelegatedIssues(filter: { appId?: string | null; userId?: string | null } = {}): Promise<DelegatedIssue[]> {
  const rows = await listIssues({ delegated: true, delegateAppId: filter.appId ?? undefined, includeTrashed: false });
  const mine = filter.userId ? rows.filter((issue) => issue.delegatedBy === filter.userId || issue.assigneeId === filter.userId) : rows;
  if (mine.length === 0) return [];
  const comments = await getDb()
    .select({ issueId: issueComments.issueId, kind: issueComments.kind, createdAt: issueComments.createdAt })
    .from(issueComments)
    .where(and(inArray(issueComments.issueId, mine.map((issue) => issue.id)), isNotNull(issueComments.authorAppId)))
    .orderBy(desc(issueComments.createdAt));
  const latest = new Map<string, string>();
  for (const comment of comments) {
    if (!latest.has(comment.issueId)) latest.set(comment.issueId, comment.kind);
  }
  return mine.map((issue) => ({ ...issue, latestAgentKind: latest.get(issue.id) ?? null }));
}