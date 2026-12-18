import { displayIssueKey } from "@cline/config/constants";
import { and, eq } from "drizzle-orm";
import { getDb } from "../client.js";
import { agentApprovals, type AgentApprovalAction, type AgentApprovalStatus } from "../schema/agent-threads.js";
import { getIssueById, getIssueByKey } from "./issues.js";
import { createNotifications } from "./notifications.js";
import { findReleaseByRef, getRelease } from "./releases.js";
import { getRepoByFullName } from "./repos.js";

export type AgentApprovalRecord = {
  id: string;
  userId: string;
  threadId: string | null;
  action: AgentApprovalAction;
  payload: Record<string, unknown>;
  status: AgentApprovalStatus;
};

const ACTIONS = new Set<AgentApprovalAction>(["link_pr", "add_release", "github_reply", "publish_notes"]);

/** An agent may ask for these. It may not complete, cancel, or reassign an issue. */
export function isForbiddenAgentTool(name: string): boolean {
  return /complete|cancel|reassign|unassign|assign_issue|set_state|transition|update_issue/.test(name);
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function toRecord(row: typeof agentApprovals.$inferSelect): AgentApprovalRecord {
  return {
    id: row.id,
    userId: row.userId,
    threadId: row.threadId,
    action: row.action,
    payload: row.payload ?? {},
    status: row.status,
  };
}

async function issueFrom(ref: string) {
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(ref)) return getIssueById(ref);
  return getIssueByKey(ref);
}

export async function proposeAgentAction(input: {
  userId: string;
  threadId?: string | null;
  name: string;
  args: Record<string, unknown>;
}): Promise<{ label: string; data: Record<string, unknown> }> {
  if (isForbiddenAgentTool(input.name)) {
    return { label: "Refused", data: { error: "An agent cannot complete, cancel, or reassign an issue." } };
  }
  const action = input.name.replace(/^propose_/, "") as AgentApprovalAction;
  const mapped: AgentApprovalAction | "" = action === "link_pr" || action === "add_release" || action === "github_reply" || action === "publish_notes" ? action : "";
  if (!ACTIONS.has(mapped as AgentApprovalAction) || !mapped) {
    return { label: "Unknown action", data: { error: "That action needs a person. The agent cannot do it." } };
  }
  const args = input.args;
  let payload: Record<string, unknown> = {};
  let summary = "";
  if (mapped === "link_pr") {
    const issue = await issueFrom(text(args.issue) || text(args.issueId) || text(args.key));
    const repo = await getRepoByFullName(text(args.repo) || text(args.fullName));
    const number = Number(args.number);
    if (!issue || issue.trashedAt) return { label: "Could not ask", data: { error: "No matching issue." } };
    if (!repo) return { label: "Could not ask", data: { error: "No matching repository." } };
    if (!Number.isInteger(number) || number < 1) return { label: "Could not ask", data: { error: "The pull request number is missing." } };
    payload = { issueId: issue.id, repoId: repo.id, fullName: repo.fullName, number, issueKey: displayIssueKey(issue) };
    summary = `Link ${repo.fullName}#${number} to ${displayIssueKey(issue)}.`;
  } else if (mapped === "add_release") {
    const issue = await issueFrom(text(args.issue) || text(args.issueId) || text(args.key));
    const releaseRef = text(args.release) || text(args.version) || text(args.releaseId);
    const release = releaseRef ? await findReleaseByRef(releaseRef) : null;
    if (!issue || issue.trashedAt) return { label: "Could not ask", data: { error: "No matching issue." } };
    if (!release) return { label: "Could not ask", data: { error: "No matching release." } };
    payload = { issueId: issue.id, releaseId: release.id, issueKey: displayIssueKey(issue), version: release.version || release.name };
    summary = `Add ${displayIssueKey(issue)} to release ${release.version || release.name}.`;
  } else if (mapped === "github_reply") {
    const repo = await getRepoByFullName(text(args.repo) || text(args.fullName));
    const number = Number(args.number);
    const body = text(args.body).slice(0, 4000);
    if (!repo) return { label: "Could not ask", data: { error: "No matching repository." } };
    if (!Number.isInteger(number) || number < 1) return { label: "Could not ask", data: { error: "The issue or pull request number is missing." } };
    if (!body) return { label: "Could not ask", data: { error: "The reply is empty." } };
    payload = { fullName: repo.fullName, number, body };
    summary = `Post a reply on ${repo.fullName}#${number}.`;
  } else {
    const releaseRef = text(args.release) || text(args.version) || text(args.releaseId);
    const release = releaseRef ? ((await findReleaseByRef(releaseRef)) ?? (/^[0-9a-f-]{36}$/i.test(releaseRef) ? await getRelease(releaseRef) : null)) : null;
    if (!release) return { label: "Could not ask", data: { error: "No matching release." } };
    payload = { releaseId: release.id, version: release.version || release.name };
    summary = `Publish notes for ${release.version || release.name}.`;
  }
  const [row] = await getDb()
    .insert(agentApprovals)
    .values({ userId: input.userId, threadId: input.threadId ?? null, action: mapped, payload: { ...payload, summary } })
    .returning();
  if (!row) return { label: "Could not ask", data: { error: "The confirmation could not be saved." } };
  await createNotifications([
    {
      userId: input.userId,
      type: "agent_approval",
      actorId: input.userId,
      issueId: typeof payload.issueId === "string" ? payload.issueId : null,
      isPriority: true,
      forceInApp: true,
      payload: { title: "Confirm an agent action", body: summary, approvalId: row.id, action: mapped },
    },
  ]);
  return { label: "Waiting for confirmation", data: { approvalId: row.id, summary, pending: true } };
}

export async function getAgentApproval(userId: string, id: string): Promise<AgentApprovalRecord | null> {
  const [row] = await getDb().select().from(agentApprovals).where(and(eq(agentApprovals.id, id), eq(agentApprovals.userId, userId))).limit(1);
  return row ? toRecord(row) : null;
}

export async function setAgentApprovalStatus(userId: string, id: string, status: "approved" | "rejected"): Promise<AgentApprovalRecord | null> {
  const [row] = await getDb()
    .update(agentApprovals)
    .set({ status, resolvedAt: new Date() })
    .where(and(eq(agentApprovals.id, id), eq(agentApprovals.userId, userId), eq(agentApprovals.status, "pending")))
    .returning();
  return row ? toRecord(row) : null;
}
