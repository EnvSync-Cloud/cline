import type { AgentCommentKind } from "@cline/config";
import { AGENT_COMMENT_KINDS } from "@cline/config";
import { asc, eq } from "drizzle-orm";
import { getDb } from "../client.js";
import { emitAgentComment, emitMentionScan } from "../hooks.js";
import { issueComments, issues, users } from "../schema/index.js";
import { oauthApps } from "../schema/oauth.js";
import type { IssueCommentRecord } from "../view.js";
import { notifyIssue, recordIssueActivity } from "./issue-activity.js";
import { notifyIssueAudience, notifyMentions } from "./notifications.js";
import { noteUsageSoon } from "./usage.js";

const columns = {
  id: issueComments.id,
  issueId: issueComments.issueId,
  authorId: issueComments.authorId,
  authorName: users.name,
  authorEmail: users.email,
  authorAppId: issueComments.authorAppId,
  authorAppName: oauthApps.name,
  kind: issueComments.kind,
  body: issueComments.body,
  createdAt: issueComments.createdAt,
  updatedAt: issueComments.updatedAt,
};

function toRecord(row: {
  id: string;
  issueId: string;
  authorId: string | null;
  authorName: string | null;
  authorEmail: string | null;
  authorAppId: string | null;
  authorAppName: string | null;
  kind: string;
  body: string;
  createdAt: Date;
  updatedAt: Date;
}): IssueCommentRecord {
  return {
    ...row,
    authorName: row.authorAppName || row.authorName,
    kind: row.kind || "comment",
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listIssueComments(issueId: string): Promise<IssueCommentRecord[]> {
  const rows = await getDb()
    .select(columns)
    .from(issueComments)
    .leftJoin(users, eq(issueComments.authorId, users.id))
    .leftJoin(oauthApps, eq(issueComments.authorAppId, oauthApps.id))
    .where(eq(issueComments.issueId, issueId))
    .orderBy(asc(issueComments.createdAt));
  return rows.map(toRecord);
}

export async function getIssueComment(id: string): Promise<IssueCommentRecord | null> {
  const rows = await getDb()
    .select(columns)
    .from(issueComments)
    .leftJoin(users, eq(issueComments.authorId, users.id))
    .leftJoin(oauthApps, eq(issueComments.authorAppId, oauthApps.id))
    .where(eq(issueComments.id, id))
    .limit(1);
  return rows[0] ? toRecord(rows[0]) : null;
}

export async function createIssueComment(input: {
  issueId: string;
  authorId: string;
  body: string;
  authorAppId?: string | null;
  kind?: AgentCommentKind | string | null;
}): Promise<IssueCommentRecord> {
  const body = input.body.trim();
  if (!body) throw new Error("Comment cannot be empty");
  const kind = input.kind && (AGENT_COMMENT_KINDS as readonly string[]).includes(input.kind) ? input.kind : input.kind ? null : "comment";
  if (!kind) throw new Error("Unknown comment kind.");
  const authorAppId = input.authorAppId ?? null;
  const agentKind = kind !== "comment";
  const row = await getDb().transaction(async (tx) => {
    const [inserted] = await tx
      .insert(issueComments)
      .values({ issueId: input.issueId, authorId: input.authorId, authorAppId, kind, body })
      .returning({ id: issueComments.id });
    if (!inserted) throw new Error("Failed to create the comment");
    await recordIssueActivity(tx, {
      issueId: input.issueId,
      actorId: input.authorId,
      actorAppId: authorAppId,
      type: "comment",
      toValue: { commentId: inserted.id, excerpt: body.slice(0, 140), kind },
    });
    return inserted;
  });
  await notifyIssue(input.issueId);
  if (!authorAppId) {
    await notifyMentions({ body, actorId: input.authorId, issueId: input.issueId, eventId: `comment:${row.id}:mention` }).catch(() => undefined);
    await emitMentionScan({ issueId: input.issueId, body, actorId: input.authorId, source: "comment", commentId: row.id });
  }
  if (kind === "question") {
    const [issue] = await getDb().select({ assigneeId: issues.assigneeId, delegatedBy: issues.delegatedBy }).from(issues).where(eq(issues.id, input.issueId)).limit(1);
    const onlyUserIds = [issue?.assigneeId, issue?.delegatedBy].filter((id): id is string => Boolean(id));
    await notifyIssueAudience({
      issueId: input.issueId,
      actorId: null,
      type: "comment",
      title: "An agent asked a question",
      body: body.slice(0, 240),
      onlyUserIds,
      isPriority: true,
      eventId: `agent-question:${row.id}`,
    }).catch(() => undefined);
  } else if (!agentKind) {
    await notifyIssueAudience({
      issueId: input.issueId,
      actorId: input.authorId,
      type: "comment",
      title: "New comment",
      body: body.slice(0, 240),
      eventId: `comment:${row.id}`,
    }).catch(() => undefined);
  }
  if (authorAppId) {
    await emitAgentComment({ commentId: row.id, issueId: input.issueId, authorId: input.authorId, appId: authorAppId, kind });
  }
  const created = await getIssueComment(row.id);
  if (!created) throw new Error("Failed to load the new comment");
  noteUsageSoon("comments_created", input.authorId);
  return created;
}

export async function updateIssueComment(id: string, body: string): Promise<IssueCommentRecord | null> {
  const next = body.trim();
  if (!next) throw new Error("Comment cannot be empty");
  const rows = await getDb().update(issueComments).set({ body: next, updatedAt: new Date() }).where(eq(issueComments.id, id)).returning({ id: issueComments.id });
  if (rows.length === 0) return null;
  return getIssueComment(id);
}

export async function deleteIssueComment(id: string): Promise<boolean> {
  const rows = await getDb().delete(issueComments).where(eq(issueComments.id, id)).returning({ id: issueComments.id });
  return rows.length > 0;
}
