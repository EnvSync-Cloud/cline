import type { EstimateScale } from "@cline/config/constants";
import { eq } from "drizzle-orm";
import { getDb } from "../client.js";
import { teams } from "../schema/index.js";
import type { BoardIssue, IssueCommentRecord } from "../view.js";
import { listIssueActivity, type IssueActivityRecord } from "./issue-activity.js";
import { listIssueComments } from "./issue-comments.js";
import { getIssueById, getIssueByKey, listIssueProjectLinks, listSubIssues, type IssueProjectLink } from "./issues.js";
import { listDocsForIssue } from "./doc-links.js";
import { listIssueRelations, type IssueRelationRecord } from "./relations.js";
import { listIssueResources, type IssueResourceRecord } from "./resources.js";
import { issueTimeRollup, listIssueTimeEntries, type IssueTimeEntryRecord } from "./time.js";

export type IssueFeedItem = {
  id: string;
  kind: "activity" | "comment";
  createdAt: string;
  activityType: string | null;
  actorId: string | null;
  actorName: string | null;
  actorEmail: string | null;
  fromValue: unknown;
  toValue: unknown;
  comment: IssueCommentRecord | null;
};

export type IssueDetail = {
  issue: BoardIssue;
  estimateScale: EstimateScale;
  parent: BoardIssue | null;
  subIssues: BoardIssue[];
  projects: IssueProjectLink[];
  relations: IssueRelationRecord[];
  resources: IssueResourceRecord[];
  time: IssueTimeEntryRecord[];
  rollupSeconds: number;
  feed: IssueFeedItem[];
  docs: { id: string; title: string; href: string }[];
};

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

function commentIdOf(value: unknown): string | null {
  if (!value || typeof value !== "object") return null;
  const id = (value as { commentId?: unknown }).commentId;
  return typeof id === "string" ? id : null;
}

export async function listIssueFeed(issueId: string): Promise<IssueFeedItem[]> {
  const [activity, comments] = await Promise.all([listIssueActivity(issueId), listIssueComments(issueId)]);
  const commentById = new Map(comments.map((comment) => [comment.id, comment]));
  const attached = new Set<string>();
  const items: IssueFeedItem[] = activity.map((row: IssueActivityRecord) => {
    const comment = row.type === "comment" ? commentById.get(commentIdOf(row.toValue) ?? "") ?? null : null;
    if (comment) attached.add(comment.id);
    return {
      id: row.id,
      kind: comment ? "comment" : "activity",
      createdAt: row.createdAt,
      activityType: row.type,
      actorId: row.actorId,
      actorName: row.actorName,
      actorEmail: row.actorEmail,
      fromValue: row.fromValue,
      toValue: row.toValue,
      comment,
    };
  });
  for (const comment of comments) {
    if (attached.has(comment.id)) continue;
    items.push({
      id: comment.id,
      kind: "comment",
      createdAt: comment.createdAt,
      activityType: "comment",
      actorId: comment.authorId,
      actorName: comment.authorName,
      actorEmail: comment.authorEmail,
      fromValue: null,
      toValue: { excerpt: comment.body.slice(0, 140) },
      comment,
    });
  }
  items.sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0));
  return items;
}

export async function getIssueDetail(keyOrId: string, userId?: string | null): Promise<IssueDetail | null> {
  const ref = keyOrId.trim();
  const issue = isUuid(ref) ? await getIssueById(ref) : await getIssueByKey(ref);
  if (!issue) return null;
  const [parent, subIssues, projectLinks, relations, resources, time, feed, scaleRows, rollup, docs] = await Promise.all([
    issue.parentId ? getIssueById(issue.parentId) : Promise.resolve(null),
    listSubIssues(issue.id),
    listIssueProjectLinks(issue.id),
    listIssueRelations(issue.id),
    listIssueResources(issue.id),
    listIssueTimeEntries(issue.id),
    listIssueFeed(issue.id),
    issue.teamId ? getDb().select({ estimateScale: teams.estimateScale }).from(teams).where(eq(teams.id, issue.teamId)).limit(1) : Promise.resolve([]),
    issueTimeRollup({ issueId: issue.id }),
    userId ? listDocsForIssue(issue.id, userId) : Promise.resolve([]),
  ]);
  return {
    issue,
    estimateScale: scaleRows[0]?.estimateScale ?? "points",
    parent,
    subIssues,
    projects: projectLinks,
    relations,
    resources,
    time,
    rollupSeconds: rollup.seconds,
    feed,
    docs,
  };
}
