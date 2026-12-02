import type { ResourceKind } from "@cline/config/constants";
import { RESOURCE_KINDS } from "@cline/config/constants";
import { asc, eq } from "drizzle-orm";
import { getDb } from "../client.js";
import { issueResources, mediaObjects } from "../schema/index.js";
import { notifyIssue, recordIssueActivity } from "./issue-activity.js";

export type IssueResourceRecord = {
  id: string;
  issueId: string;
  kind: ResourceKind;
  title: string;
  url: string | null;
  mediaId: string | null;
  createdBy: string | null;
  createdAt: string;
  removed?: boolean;
};

export async function listIssueResources(issueId: string): Promise<IssueResourceRecord[]> {
  const rows = await getDb()
    .select({ resource: issueResources, deletedAt: mediaObjects.deletedAt })
    .from(issueResources)
    .leftJoin(mediaObjects, eq(issueResources.mediaId, mediaObjects.id))
    .where(eq(issueResources.issueId, issueId))
    .orderBy(asc(issueResources.createdAt));
  return rows.map((row) => ({
    id: row.resource.id,
    issueId: row.resource.issueId,
    kind: row.resource.kind,
    title: row.resource.title,
    url: row.resource.url,
    mediaId: row.resource.mediaId,
    createdBy: row.resource.createdBy,
    createdAt: row.resource.createdAt.toISOString(),
    removed: Boolean(row.deletedAt),
  }));
}

export async function addIssueResource(input: {
  issueId: string;
  kind: ResourceKind;
  title?: string;
  url?: string | null;
  mediaId?: string | null;
  actorId?: string | null;
}): Promise<IssueResourceRecord> {
  if (!RESOURCE_KINDS.includes(input.kind)) throw new Error("Unknown resource kind.");
  const title = input.title?.trim() || input.url?.trim() || input.kind;
  const db = getDb();
  const [row] = await db.transaction(async (tx) => {
    const inserted = await tx
      .insert(issueResources)
      .values({
        issueId: input.issueId,
        kind: input.kind,
        title,
        url: input.url?.trim() || null,
        mediaId: input.mediaId ?? null,
        createdBy: input.actorId ?? null,
      })
      .returning();
    const created = inserted[0];
    if (!created) throw new Error("Failed to add the resource");
    await recordIssueActivity(tx, {
      issueId: input.issueId,
      actorId: input.actorId,
      type: input.kind === "link" ? "link_added" : input.kind === "pr" ? "pr_linked" : input.kind === "branch" ? "branch_linked" : "link_added",
      toValue: { id: created.id, kind: input.kind, title, url: created.url },
    });
    return inserted;
  });
  if (!row) throw new Error("Failed to add the resource");
  await notifyIssue(input.issueId);
  return {
    id: row.id,
    issueId: row.issueId,
    kind: row.kind,
    title: row.title,
    url: row.url,
    mediaId: row.mediaId,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function removeIssueResource(id: string, actorId?: string | null): Promise<void> {
  const db = getDb();
  const [row] = await db.select().from(issueResources).where(eq(issueResources.id, id)).limit(1);
  if (!row) throw new Error("Resource not found.");
  await db.delete(issueResources).where(eq(issueResources.id, id));
  await recordIssueActivity(db, {
    issueId: row.issueId,
    actorId,
    type: "link_added",
    fromValue: { id: row.id, kind: row.kind, title: row.title, removed: true },
  });
  await notifyIssue(row.issueId);
}
