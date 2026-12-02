import type { AnnouncementScope } from "@cline/config";
import { ANNOUNCEMENT_SCOPES } from "@cline/config";
import { and, desc, eq, isNull } from "drizzle-orm";
import { getDb } from "../client.js";
import { users } from "../schema/auth.js";
import { announcementReads, announcements } from "../schema/announcements.js";
import { getWorkspaceSettings } from "./settings.js";
import { listTeamMembers } from "./teams.js";
import { createNotifications, projectAudience } from "./notifications.js";

export type AnnouncementRecord = {
  id: string;
  scope: AnnouncementScope;
  teamId: string | null;
  projectId: string | null;
  title: string;
  bodyMd: string;
  authorId: string | null;
  authorName: string | null;
  pinned: boolean;
  createdAt: string;
  read: boolean;
};

export async function listAnnouncements(input: { userId: string; scope?: AnnouncementScope; teamId?: string | null; projectId?: string | null }): Promise<AnnouncementRecord[]> {
  const filters = [];
  if (input.scope) filters.push(eq(announcements.scope, input.scope));
  if (input.teamId) filters.push(eq(announcements.teamId, input.teamId));
  if (input.projectId) filters.push(eq(announcements.projectId, input.projectId));
  const rows = await getDb()
    .select({
      id: announcements.id,
      scope: announcements.scope,
      teamId: announcements.teamId,
      projectId: announcements.projectId,
      title: announcements.title,
      bodyMd: announcements.bodyMd,
      authorId: announcements.authorId,
      authorName: users.name,
      pinned: announcements.pinned,
      createdAt: announcements.createdAt,
      readAt: announcementReads.readAt,
    })
    .from(announcements)
    .leftJoin(users, eq(announcements.authorId, users.id))
    .leftJoin(announcementReads, and(eq(announcementReads.announcementId, announcements.id), eq(announcementReads.userId, input.userId)))
    .where(filters.length > 0 ? and(...filters) : undefined)
    .orderBy(desc(announcements.pinned), desc(announcements.createdAt))
    .limit(100);
  return rows.map((row) => ({
    id: row.id,
    scope: row.scope,
    teamId: row.teamId,
    projectId: row.projectId,
    title: row.title,
    bodyMd: row.bodyMd,
    authorId: row.authorId,
    authorName: row.authorName,
    pinned: row.pinned,
    createdAt: row.createdAt.toISOString(),
    read: Boolean(row.readAt),
  }));
}

async function audience(scope: AnnouncementScope, teamId: string | null, projectId: string | null, actorId: string | null): Promise<string[]> {
  if (scope === "workspace") {
    const people = await getDb().select({ id: users.id }).from(users).where(and(eq(users.status, "active"), isNull(users.removedAt)));
    return people.map((person) => person.id).filter((id) => id !== actorId);
  }
  if (scope === "team") {
    if (!teamId) return [];
    const members = await listTeamMembers(teamId);
    return members.filter((member) => member.status === "active" && member.userId !== actorId).map((member) => member.userId);
  }
  if (!projectId) return [];
  return (await projectAudience(projectId)).filter((id) => id !== actorId);
}

export async function createAnnouncement(input: {
  scope: AnnouncementScope;
  teamId?: string | null;
  projectId?: string | null;
  title: string;
  bodyMd?: string;
  authorId?: string | null;
  pinned?: boolean;
}): Promise<AnnouncementRecord> {
  if (!ANNOUNCEMENT_SCOPES.includes(input.scope)) throw new Error("Unknown announcement scope.");
  const title = input.title.trim();
  if (!title) throw new Error("An announcement needs a title.");
  if (input.scope === "team" && !input.teamId) throw new Error("A team announcement needs a team.");
  if (input.scope === "project" && !input.projectId) throw new Error("A project announcement needs a project.");
  if (input.scope === "workspace") {
    const settings = await getWorkspaceSettings();
    if (!settings.announcementChannelEnabled) throw new Error("The workspace announcement channel is off.");
  }
  const [row] = await getDb()
    .insert(announcements)
    .values({
      scope: input.scope,
      teamId: input.scope === "team" ? input.teamId ?? null : null,
      projectId: input.scope === "project" ? input.projectId ?? null : null,
      title,
      bodyMd: input.bodyMd?.trim() ?? "",
      authorId: input.authorId ?? null,
      pinned: input.pinned ?? false,
    })
    .returning();
  if (!row) throw new Error("Failed to post the announcement");
  const recipients = await audience(input.scope, row.teamId, row.projectId, input.authorId ?? null);
  await createNotifications(
    recipients.map((userId) => ({
      userId,
      type: "announcement" as const,
      projectId: row.projectId,
      actorId: input.authorId ?? null,
      eventId: `announcement:${row.id}`,
      payload: { title, body: row.bodyMd, announcementId: row.id, url: "/announcements" },
    })),
  );
  const loaded = (await listAnnouncements({ userId: input.authorId ?? row.id, scope: input.scope })).find((item) => item.id === row.id);
  return (
    loaded ?? {
      id: row.id,
      scope: row.scope,
      teamId: row.teamId,
      projectId: row.projectId,
      title: row.title,
      bodyMd: row.bodyMd,
      authorId: row.authorId,
      authorName: null,
      pinned: row.pinned,
      createdAt: row.createdAt.toISOString(),
      read: false,
    }
  );
}

export async function setAnnouncementPinned(id: string, pinned: boolean): Promise<void> {
  const rows = await getDb().update(announcements).set({ pinned }).where(eq(announcements.id, id)).returning({ id: announcements.id });
  if (rows.length === 0) throw new Error("Announcement not found.");
}

export async function markAnnouncementRead(id: string, userId: string): Promise<void> {
  await getDb().insert(announcementReads).values({ announcementId: id, userId }).onConflictDoNothing();
}
