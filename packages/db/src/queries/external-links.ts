import type { ExternalLinkKind, ExternalLinkState } from "@cline/config";
import { EXTERNAL_LINK_KINDS, EXTERNAL_LINK_STATES } from "@cline/config";
import { and, desc, eq } from "drizzle-orm";
import { getDb } from "../client.js";
import { users } from "../schema/auth.js";
import { externalLinks, repos } from "../schema/repos.js";
import { recordIssueActivity } from "./issue-activity.js";
import { addIssueResource, listIssueResources } from "./resources.js";

export type ExternalLinkRecord = {
  id: string;
  issueId: string;
  repoId: string;
  repoFullName: string;
  kind: ExternalLinkKind;
  externalId: string;
  url: string | null;
  title: string;
  state: ExternalLinkState;
  authorLogin: string | null;
  reviewerLogins: string[];
  commentId: string | null;
  lastSyncedAt: string | null;
  issueKey: string | null;
};

function asState(value: string): ExternalLinkState {
  return EXTERNAL_LINK_STATES.includes(value as ExternalLinkState) ? (value as ExternalLinkState) : "open";
}

export async function listExternalLinks(issueId?: string): Promise<ExternalLinkRecord[]> {
  const rows = await getDb()
    .select({
      id: externalLinks.id,
      issueId: externalLinks.issueId,
      repoId: externalLinks.repoId,
      repoFullName: repos.fullName,
      kind: externalLinks.kind,
      externalId: externalLinks.externalId,
      url: externalLinks.url,
      title: externalLinks.title,
      state: externalLinks.state,
      authorLogin: externalLinks.authorLogin,
      reviewerLogins: externalLinks.reviewerLogins,
      commentId: externalLinks.commentId,
      lastSyncedAt: externalLinks.lastSyncedAt,
    })
    .from(externalLinks)
    .innerJoin(repos, eq(externalLinks.repoId, repos.id))
    .where(issueId ? eq(externalLinks.issueId, issueId) : undefined)
    .orderBy(desc(externalLinks.createdAt))
    .limit(200);
  return rows.map((row) => ({
    ...row,
    kind: EXTERNAL_LINK_KINDS.includes(row.kind) ? row.kind : "branch",
    state: asState(row.state),
    reviewerLogins: row.reviewerLogins ?? [],
    lastSyncedAt: row.lastSyncedAt ? row.lastSyncedAt.toISOString() : null,
    issueKey: null,
  }));
}

export async function listLinkedPrs(issueId: string): Promise<ExternalLinkRecord[]> {
  const rows = await listExternalLinks(issueId);
  return rows.filter((row) => row.kind === "pr");
}

export async function listOpenReviews(userId: string): Promise<ExternalLinkRecord[]> {
  const [user] = await getDb().select({ githubLogin: users.githubLogin }).from(users).where(eq(users.id, userId)).limit(1);
  const login = user?.githubLogin?.trim().toLowerCase();
  if (!login) return [];
  const rows = await listExternalLinks();
  return rows.filter((row) => {
    if (row.kind !== "pr" || (row.state !== "open" && row.state !== "draft")) return false;
    if (row.authorLogin?.toLowerCase() === login) return true;
    return row.reviewerLogins.some((reviewer) => reviewer.toLowerCase() === login);
  });
}

export async function upsertExternalLink(input: {
  issueId: string;
  repoId: string;
  kind: ExternalLinkKind;
  externalId: string;
  url?: string | null;
  title?: string;
  state?: ExternalLinkState;
  authorLogin?: string | null;
  reviewerLogin?: string | null;
  actorId?: string | null;
}): Promise<{ link: ExternalLinkRecord; created: boolean }> {
  if (!EXTERNAL_LINK_KINDS.includes(input.kind)) throw new Error("Unknown link kind.");
  const state = input.state && EXTERNAL_LINK_STATES.includes(input.state) ? input.state : "open";
  const db = getDb();
  const [inserted] = await db
    .insert(externalLinks)
    .values({
      issueId: input.issueId,
      repoId: input.repoId,
      kind: input.kind,
      externalId: input.externalId,
      url: input.url ?? null,
      title: input.title?.trim() || input.externalId,
      state,
      authorLogin: input.authorLogin ?? null,
      reviewerLogins: input.reviewerLogin ? [input.reviewerLogin] : [],
    })
    .onConflictDoNothing({ target: [externalLinks.repoId, externalLinks.kind, externalLinks.externalId, externalLinks.issueId] })
    .returning({ id: externalLinks.id });
  if (!inserted) {
    const [existing] = await db
      .select()
      .from(externalLinks)
      .where(and(eq(externalLinks.repoId, input.repoId), eq(externalLinks.kind, input.kind), eq(externalLinks.externalId, input.externalId), eq(externalLinks.issueId, input.issueId)))
      .limit(1);
    if (!existing) throw new Error("Failed to save the link");
    const reviewers = new Set(existing.reviewerLogins ?? []);
    if (input.reviewerLogin) reviewers.add(input.reviewerLogin);
    await db
      .update(externalLinks)
      .set({
        url: input.url ?? existing.url,
        title: input.title?.trim() || existing.title,
        state,
        authorLogin: input.authorLogin ?? existing.authorLogin,
        reviewerLogins: [...reviewers],
        lastSyncedAt: new Date(),
      })
      .where(eq(externalLinks.id, existing.id));
    const matched = (await listExternalLinks(input.issueId)).find((row) => row.id === existing.id);
    if (!matched) throw new Error("Failed to load the link");
    const { refreshReleaseGatesForIssue } = await import("./release-gate.js");
    await refreshReleaseGatesForIssue(input.issueId);
    return { link: matched, created: false };
  }
  const resources = await listIssueResources(input.issueId);
  const url = input.url ?? null;
  const kind = input.kind === "pr" || input.kind === "branch" ? input.kind : "link";
  if (!resources.some((resource) => resource.url && url && resource.url === url)) {
    await addIssueResource({
      issueId: input.issueId,
      kind,
      title: input.title?.trim() || input.externalId,
      url,
      actorId: input.actorId,
    });
  } else if (input.kind === "pr" || input.kind === "branch") {
    await recordIssueActivity(db, {
      issueId: input.issueId,
      actorId: input.actorId,
      type: input.kind === "pr" ? "pr_linked" : "branch_linked",
      toValue: { externalId: input.externalId, url, title: input.title ?? input.externalId },
    });
  }
  await db.update(externalLinks).set({ lastSyncedAt: new Date() }).where(eq(externalLinks.id, inserted.id));
  const created = (await listExternalLinks(input.issueId)).find((row) => row.id === inserted.id);
  if (!created) throw new Error("Failed to load the link");
  const { refreshReleaseGatesForIssue } = await import("./release-gate.js");
  await refreshReleaseGatesForIssue(input.issueId);
  return { link: created, created: true };
}

export async function listExternalLinksForTarget(repoId: string, kind: ExternalLinkKind, externalId: string): Promise<ExternalLinkRecord[]> {
  const rows = await getDb()
    .select({
      id: externalLinks.id,
      issueId: externalLinks.issueId,
      repoId: externalLinks.repoId,
      repoFullName: repos.fullName,
      kind: externalLinks.kind,
      externalId: externalLinks.externalId,
      url: externalLinks.url,
      title: externalLinks.title,
      state: externalLinks.state,
      authorLogin: externalLinks.authorLogin,
      reviewerLogins: externalLinks.reviewerLogins,
      commentId: externalLinks.commentId,
      lastSyncedAt: externalLinks.lastSyncedAt,
    })
    .from(externalLinks)
    .innerJoin(repos, eq(externalLinks.repoId, repos.id))
    .where(and(eq(externalLinks.repoId, repoId), eq(externalLinks.kind, kind), eq(externalLinks.externalId, externalId)));
  return rows.map((row) => ({
    ...row,
    kind: EXTERNAL_LINK_KINDS.includes(row.kind) ? row.kind : "branch",
    state: asState(row.state),
    reviewerLogins: row.reviewerLogins ?? [],
    lastSyncedAt: row.lastSyncedAt ? row.lastSyncedAt.toISOString() : null,
    issueKey: null,
  }));
}

export async function removeExternalLink(input: { issueId: string; repoId: string; kind: ExternalLinkKind; externalId: string }): Promise<boolean> {
  const rows = await getDb()
    .delete(externalLinks)
    .where(and(eq(externalLinks.issueId, input.issueId), eq(externalLinks.repoId, input.repoId), eq(externalLinks.kind, input.kind), eq(externalLinks.externalId, input.externalId)))
    .returning({ id: externalLinks.id });
  if (rows.length > 0) {
    const { refreshReleaseGatesForIssue } = await import("./release-gate.js");
    await refreshReleaseGatesForIssue(input.issueId);
  }
  return rows.length > 0;
}

export async function setExternalLinkComment(id: string, commentId: string): Promise<void> {
  await getDb().update(externalLinks).set({ commentId }).where(eq(externalLinks.id, id));
}

export async function listSyncRepos() {
  return getDb().select().from(repos).where(eq(repos.syncEnabled, true));
}