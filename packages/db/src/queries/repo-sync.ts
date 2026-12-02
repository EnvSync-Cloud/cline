import type { WorkflowState } from "@cline/config";
import { eq } from "drizzle-orm";
import { getDb } from "../client.js";
import { issues } from "../schema/issues.js";
import { notifyIssueAudience } from "./notifications.js";
import { applyExternalStateTransition, createIssue } from "./issues.js";
import { recordIssueActivity } from "./issue-activity.js";

export async function getIssueSyncRow(id: string) {
  const [row] = await getDb()
    .select({
      id: issues.id,
      title: issues.title,
      description: issues.description,
      state: issues.state,
      source: issues.source,
      externalKey: issues.externalKey,
      updatedAt: issues.updatedAt,
      teamId: issues.teamId,
    })
    .from(issues)
    .where(eq(issues.id, id))
    .limit(1);
  return row ?? null;
}

export async function findIssueIdByExternalKey(externalKey: string): Promise<string | null> {
  const [row] = await getDb().select({ id: issues.id }).from(issues).where(eq(issues.externalKey, externalKey)).limit(1);
  return row?.id ?? null;
}

/** Inbound GitHub issue sync. Does not push back to GitHub. */
export async function applySyncedIssue(input: {
  externalKey: string;
  title: string;
  description: string;
  state: WorkflowState;
  teamId?: string | null;
  boardId?: string | null;
  projectId?: string | null;
  githubUpdatedAt?: Date | null;
  eventId?: string | null;
}): Promise<{ issueId: string; created: boolean; skipped: boolean }> {
  const db = getDb();
  const [existing] = await db.select().from(issues).where(eq(issues.externalKey, input.externalKey)).limit(1);
  if (!existing) {
    const issue = await createIssue({
      title: input.title,
      description: input.description,
      state: input.state,
      source: "github",
      externalKey: input.externalKey,
      teamId: input.teamId ?? null,
      boardId: input.boardId ?? null,
      projectId: input.projectId ?? null,
    });
    await notifyIssueAudience({
      issueId: issue.id,
      type: "webhook_event",
      title: `GitHub issue synced · ${input.title}`,
      eventId: input.eventId,
    });
    return { issueId: issue.id, created: true, skipped: false };
  }
  if (input.githubUpdatedAt && existing.updatedAt.getTime() > input.githubUpdatedAt.getTime()) {
    return { issueId: existing.id, created: false, skipped: true };
  }
  const same = existing.title === input.title && (existing.description ?? "") === input.description && existing.state === input.state;
  if (same) return { issueId: existing.id, created: false, skipped: true };
  if (existing.title !== input.title || (existing.description ?? "") !== input.description) {
    await db
      .update(issues)
      .set({ title: input.title, description: input.description, source: "github", updatedAt: input.githubUpdatedAt ?? new Date() })
      .where(eq(issues.id, existing.id));
    if (existing.title !== input.title) {
      await recordIssueActivity(db, { issueId: existing.id, type: "title", fromValue: { value: existing.title }, toValue: { value: input.title } });
      await notifyIssueAudience({
        issueId: existing.id,
        type: "team_update",
        title: `Title updated from GitHub · ${input.title}`,
        eventId: input.eventId ? `${input.eventId}:title` : null,
      });
    }
  }
  if (existing.state !== input.state) await applyExternalStateTransition(existing.id, input.state);
  return { issueId: existing.id, created: false, skipped: false };
}
