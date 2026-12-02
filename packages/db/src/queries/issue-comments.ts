import { asc, eq } from "drizzle-orm";
import { getDb } from "../client.js";
import { issueComments, users } from "../schema/index.js";
import type { IssueCommentRecord } from "../view.js";
import { notifyIssue, recordIssueActivity } from "./issue-activity.js";
import { notifyIssueAudience, notifyMentions } from "./notifications.js";

const columns = {
  id: issueComments.id,
  issueId: issueComments.issueId,
  authorId: issueComments.authorId,
  authorName: users.name,
  authorEmail: users.email,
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
  body: string;
  createdAt: Date;
  updatedAt: Date;
}): IssueCommentRecord {
  return { ...row, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() };
}

export async function listIssueComments(issueId: string): Promise<IssueCommentRecord[]> {
  const rows = await getDb()
    .select(columns)
    .from(issueComments)
    .leftJoin(users, eq(issueComments.authorId, users.id))
    .where(eq(issueComments.issueId, issueId))
    .orderBy(asc(issueComments.createdAt));
  return rows.map(toRecord);
}

export async function getIssueComment(id: string): Promise<IssueCommentRecord | null> {
  const rows = await getDb()
    .select(columns)
    .from(issueComments)
    .leftJoin(users, eq(issueComments.authorId, users.id))
    .where(eq(issueComments.id, id))
    .limit(1);
  return rows[0] ? toRecord(rows[0]) : null;
}

export async function createIssueComment(input: { issueId: string; authorId: string; body: string }): Promise<IssueCommentRecord> {
  const body = input.body.trim();
  if (!body) throw new Error("Comment cannot be empty");
  const row = await getDb().transaction(async (tx) => {
    const [inserted] = await tx
      .insert(issueComments)
      .values({ issueId: input.issueId, authorId: input.authorId, body })
      .returning({ id: issueComments.id });
    if (!inserted) throw new Error("Failed to create the comment");
    await recordIssueActivity(tx, {
      issueId: input.issueId,
      actorId: input.authorId,
      type: "comment",
      toValue: { commentId: inserted.id, excerpt: body.slice(0, 140) },
    });
    return inserted;
  });
  await notifyIssue(input.issueId);
  await notifyMentions({ body, actorId: input.authorId, issueId: input.issueId, eventId: `comment:${row.id}:mention` }).catch(() => undefined);
  await notifyIssueAudience({
    issueId: input.issueId,
    actorId: input.authorId,
    type: "comment",
    title: "New comment",
    body: body.slice(0, 240),
    eventId: `comment:${row.id}`,
  }).catch(() => undefined);
  const created = await getIssueComment(row.id);
  if (!created) throw new Error("Failed to load the new comment");
  return created;
}

export async function deleteIssueComment(id: string): Promise<boolean> {
  const rows = await getDb().delete(issueComments).where(eq(issueComments.id, id)).returning({ id: issueComments.id });
  return rows.length > 0;
}
