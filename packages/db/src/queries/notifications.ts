import { inboxChannel, getPubSub } from "@cline/cache";
import type { DigestFrequency, InboxNotificationType, NotificationEvent } from "@cline/config";
import { displayIssueKey } from "@cline/config";
import { isPriorityType, preferenceEvent, resolveDelivery, type ChannelToggles, type QuietHoursInput } from "@cline/helpers";
import { and, desc, eq, inArray, isNull, lte, or, sql } from "drizzle-orm";
import { getDb } from "../client.js";
import { flushDeliveries } from "../hooks.js";
import { users } from "../schema/auth.js";
import { notifications, notificationDeliveries } from "../schema/inbox.js";
import { issues } from "../schema/issues.js";
import { notificationPreferences, userNotificationSettings, userPreferences } from "../schema/preferences.js";
import { projectTeams, projects } from "../schema/projects.js";
import { teams } from "../schema/workspace.js";
import { listTeamMembers } from "./teams.js";

export type NotificationDraft = {
  userId: string;
  type: InboxNotificationType;
  issueId?: string | null;
  projectId?: string | null;
  actorId?: string | null;
  eventId?: string | null;
  payload?: Record<string, unknown>;
  isPriority?: boolean;
  /** Confirmation cards stay in the inbox even when team updates are muted. */
  forceInApp?: boolean;
};

export type InboxItem = {
  id: string;
  type: InboxNotificationType;
  issueId: string | null;
  projectId: string | null;
  actorId: string | null;
  actorName: string | null;
  actorEmail: string | null;
  isPriority: boolean;
  readAt: string | null;
  snoozedUntil: string | null;
  createdAt: string;
  payload: Record<string, unknown>;
  issueKey: string | null;
  issueTitle: string | null;
};

function isUnique(error: unknown): boolean {
  const seen = new Set<unknown>();
  let current: unknown = error;
  while (current && typeof current === "object" && !seen.has(current)) {
    seen.add(current);
    if ("code" in current && (current as { code?: string }).code === "23505") return true;
    current = "cause" in current ? (current as { cause?: unknown }).cause : null;
  }
  return false;
}

function togglesFor(rows: { eventType: string; inApp: boolean; email: boolean; slack: boolean }[], event: NotificationEvent): ChannelToggles {
  const row = rows.find((item) => item.eventType === event);
  return { inApp: row?.inApp ?? true, email: row?.email ?? false, slack: row?.slack ?? false };
}

async function publishInbox(userIds: string[]): Promise<void> {
  if (userIds.length === 0) return;
  try {
    const pubsub = await getPubSub();
    await Promise.all(userIds.map((userId) => pubsub.publish(inboxChannel(userId), JSON.stringify({ userId, at: new Date().toISOString() }))));
  } catch {
    // Redis is optional. The inbox is stored in Postgres and the badge polls.
  }
}

export async function createNotifications(drafts: NotificationDraft[]): Promise<string[]> {
  if (drafts.length === 0) return [];
  const db = getDb();
  const userIds = [...new Set(drafts.map((draft) => draft.userId))];
  const [prefRows, settingRows] = await Promise.all([
    db.select().from(notificationPreferences).where(inArray(notificationPreferences.userId, userIds)),
    db.select().from(userNotificationSettings).where(inArray(userNotificationSettings.userId, userIds)),
  ]);
  const ids: string[] = [];
  const visible: string[] = [];
  for (const draft of drafts) {
    const event = preferenceEvent(draft.type);
    const settings = settingRows.find((row) => row.userId === draft.userId);
    const quiet: QuietHoursInput = {
      enabled: settings?.quietHoursEnabled ?? false,
      start: settings?.quietStart ?? null,
      end: settings?.quietEnd ?? null,
      tz: settings?.quietTz ?? null,
    };
    const digest = (settings?.digest ?? "off") as DigestFrequency;
    const plan = draft.forceInApp
      ? { channels: ["in_app" as const], digestChannels: [], deferUntil: null }
      : resolveDelivery({ toggles: togglesFor(prefRows, event), quiet, digest });
    if (plan.channels.length === 0 && plan.digestChannels.length === 0) continue;
    if (draft.eventId) {
      const [existing] = await db
        .select({ id: notifications.id })
        .from(notifications)
        .where(and(eq(notifications.userId, draft.userId), eq(notifications.eventId, draft.eventId)))
        .limit(1);
      if (existing) continue;
    }
    const inApp = plan.channels.includes("in_app");
    const now = new Date();
    let inserted: { id: string } | undefined;
    try {
      const rows = await db
        .insert(notifications)
        .values({
          userId: draft.userId,
          type: draft.type,
          issueId: draft.issueId ?? null,
          projectId: draft.projectId ?? null,
          actorId: draft.actorId ?? null,
          eventId: draft.eventId ?? null,
          payload: draft.payload ?? {},
          isPriority: draft.isPriority ?? isPriorityType(draft.type),
          readAt: inApp ? null : now,
          doneAt: inApp ? null : now,
          snoozedUntil: inApp ? plan.deferUntil : null,
        })
        .returning({ id: notifications.id });
      inserted = rows[0];
    } catch (error) {
      if (!isUnique(error)) throw error;
      continue;
    }
    if (!inserted) continue;
    ids.push(inserted.id);
    const deliveries = [
      ...plan.channels.map((channel) => ({
        notificationId: inserted.id,
        channel,
        status: plan.deferUntil ? ("deferred" as const) : channel === "in_app" ? ("sent" as const) : ("pending" as const),
        attemptedAt: plan.deferUntil,
      })),
      ...plan.digestChannels.map((channel) => ({
        notificationId: inserted.id,
        channel,
        status: "digest" as const,
        attemptedAt: null,
      })),
    ];
    if (deliveries.length > 0) await db.insert(notificationDeliveries).values(deliveries);
    if (inApp && !plan.deferUntil) visible.push(draft.userId);
  }
  await publishInbox([...new Set(visible)]);
  await flushDeliveries(ids);
  return ids;
}

export async function listInbox(userId: string, tab: "priority" | "other"): Promise<InboxItem[]> {
  const now = new Date();
  const rows = await getDb()
    .select({
      id: notifications.id,
      type: notifications.type,
      issueId: notifications.issueId,
      projectId: notifications.projectId,
      actorId: notifications.actorId,
      actorName: users.name,
      actorEmail: users.email,
      isPriority: notifications.isPriority,
      readAt: notifications.readAt,
      snoozedUntil: notifications.snoozedUntil,
      createdAt: notifications.createdAt,
      payload: notifications.payload,
      issueTitle: issues.title,
      issueNumber: issues.number,
      teamNumber: issues.teamNumber,
      teamKey: teams.key,
    })
    .from(notifications)
    .leftJoin(users, eq(notifications.actorId, users.id))
    .leftJoin(issues, eq(notifications.issueId, issues.id))
    .leftJoin(teams, eq(issues.teamId, teams.id))
    .where(
      and(
        eq(notifications.userId, userId),
        isNull(notifications.doneAt),
        eq(notifications.isPriority, tab === "priority"),
        or(isNull(notifications.snoozedUntil), lte(notifications.snoozedUntil, now)),
      ),
    )
    .orderBy(desc(notifications.createdAt))
    .limit(100);
  return rows.map((row) => ({
    id: row.id,
    type: row.type,
    issueId: row.issueId,
    projectId: row.projectId,
    actorId: row.actorId,
    actorName: row.actorName,
    actorEmail: row.actorEmail,
    isPriority: row.isPriority,
    readAt: row.readAt ? row.readAt.toISOString() : null,
    snoozedUntil: row.snoozedUntil ? row.snoozedUntil.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    payload: row.payload ?? {},
    issueTitle: row.issueTitle,
    issueKey: row.issueNumber ? displayIssueKey({ number: row.issueNumber, teamKey: row.teamKey, teamNumber: row.teamNumber }) : null,
  }));
}

export async function unreadCount(userId: string): Promise<number> {
  const now = new Date();
  const rows = await getDb()
    .select({ total: sql<number>`count(*)` })
    .from(notifications)
    .where(
      and(
        eq(notifications.userId, userId),
        isNull(notifications.readAt),
        isNull(notifications.doneAt),
        or(isNull(notifications.snoozedUntil), lte(notifications.snoozedUntil, now)),
      ),
    );
  return Number(rows[0]?.total ?? 0);
}

async function ownNotification(id: string, userId: string) {
  const [row] = await getDb().select().from(notifications).where(and(eq(notifications.id, id), eq(notifications.userId, userId))).limit(1);
  if (!row) throw new Error("Notification not found.");
  return row;
}

export async function markNotificationRead(id: string, userId: string, read: boolean): Promise<void> {
  await ownNotification(id, userId);
  await getDb().update(notifications).set({ readAt: read ? new Date() : null }).where(and(eq(notifications.id, id), eq(notifications.userId, userId)));
  await publishInbox([userId]);
}

export async function markNotificationDone(id: string, userId: string): Promise<void> {
  await ownNotification(id, userId);
  const now = new Date();
  await getDb().update(notifications).set({ doneAt: now, readAt: now }).where(and(eq(notifications.id, id), eq(notifications.userId, userId)));
  await publishInbox([userId]);
}

export async function snoozeNotification(id: string, userId: string, until: Date): Promise<void> {
  await ownNotification(id, userId);
  if (Number.isNaN(until.getTime()) || until.getTime() <= Date.now()) throw new Error("Snooze until a later time.");
  await getDb().update(notifications).set({ snoozedUntil: until }).where(and(eq(notifications.id, id), eq(notifications.userId, userId)));
  await publishInbox([userId]);
}

export function mentionHandles(body: string): string[] {
  const found = new Set<string>();
  for (const match of body.matchAll(/@([A-Za-z0-9._%+-]+(?:@[A-Za-z0-9.-]+\.[A-Za-z]{2,})?)/g)) {
    const handle = match[1]?.replace(/[._%+-]+$/, "");
    if (handle) found.add(handle.toLowerCase());
  }
  return [...found];
}

async function activeUsers() {
  return getDb().select({ id: users.id, email: users.email, name: users.name, status: users.status }).from(users).where(eq(users.status, "active"));
}

export async function mentionUserIds(body: string, actorId?: string | null): Promise<string[]> {
  const handles = mentionHandles(body);
  if (handles.length === 0) return [];
  const people = await activeUsers();
  return people
    .filter((person) => {
      if (person.id === actorId) return false;
      const email = person.email.toLowerCase();
      const local = email.split("@")[0] ?? "";
      const name = (person.name ?? "").toLowerCase().replace(/\s+/g, "");
      return handles.some((handle) => handle === email || handle === local || (name.length > 1 && handle === name));
    })
    .map((person) => person.id);
}

async function teamRecipientIds(teamId: string | null, assigneeId: string | null): Promise<string[]> {
  if (!teamId) return assigneeId ? [assigneeId] : [];
  const [team] = await getDb().select({ visibility: teams.visibility }).from(teams).where(eq(teams.id, teamId)).limit(1);
  const members = (await listTeamMembers(teamId)).filter((member) => member.status === "active").map((member) => member.userId);
  if (!team || team.visibility === "public") {
    return [...new Set([...members, ...(assigneeId ? [assigneeId] : [])])];
  }
  return members;
}

export async function notifyIssueAudience(input: {
  issueId: string;
  actorId?: string | null;
  type: InboxNotificationType;
  title: string;
  body?: string;
  eventId?: string | null;
  onlyUserIds?: string[];
  isPriority?: boolean;
}): Promise<string[]> {
  const [issue] = await getDb()
    .select({
      id: issues.id,
      title: issues.title,
      number: issues.number,
      teamNumber: issues.teamNumber,
      teamId: issues.teamId,
      assigneeId: issues.assigneeId,
      projectId: issues.projectId,
      teamKey: teams.key,
    })
    .from(issues)
    .leftJoin(teams, eq(issues.teamId, teams.id))
    .where(eq(issues.id, input.issueId))
    .limit(1);
  if (!issue) return [];
  let recipientIds = input.onlyUserIds ? [...input.onlyUserIds] : await teamRecipientIds(issue.teamId, issue.assigneeId);
  if (input.onlyUserIds && issue.teamId) {
    const [team] = await getDb().select({ visibility: teams.visibility }).from(teams).where(eq(teams.id, issue.teamId)).limit(1);
    if (team && team.visibility !== "public") {
      const members = new Set((await listTeamMembers(issue.teamId)).map((member) => member.userId));
      recipientIds = recipientIds.filter((id) => members.has(id));
    }
  }
  recipientIds = [...new Set(recipientIds)].filter((id) => id && id !== input.actorId);
  const issueKey = displayIssueKey({ number: issue.number, teamKey: issue.teamKey, teamNumber: issue.teamNumber });
  return createNotifications(
    recipientIds.map((userId) => ({
      userId,
      type: input.type,
      issueId: issue.id,
      projectId: issue.projectId,
      actorId: input.actorId ?? null,
      eventId: input.eventId ?? null,
      isPriority: input.isPriority,
      payload: { title: input.title, body: input.body ?? "", issueKey, url: `/issues/${issueKey}` },
    })),
  );
}

export async function projectAudience(projectId: string): Promise<string[]> {
  const [project] = await getDb().select({ leadId: projects.leadId, teamId: projects.teamId }).from(projects).where(eq(projects.id, projectId)).limit(1);
  if (!project) return [];
  const links = await getDb().select({ teamId: projectTeams.teamId }).from(projectTeams).where(eq(projectTeams.projectId, projectId));
  const teamIds = [...new Set([project.teamId, ...links.map((link) => link.teamId)].filter((id): id is string => Boolean(id)))];
  const ids = new Set<string>();
  if (project.leadId) ids.add(project.leadId);
  for (const teamId of teamIds) {
    const members = await listTeamMembers(teamId);
    for (const member of members) if (member.status === "active") ids.add(member.userId);
  }
  return [...ids];
}

export async function notifyProjectAudience(input: {
  projectId: string;
  actorId?: string | null;
  type?: InboxNotificationType;
  title: string;
  body?: string;
  eventId?: string | null;
}): Promise<string[]> {
  const recipients = (await projectAudience(input.projectId)).filter((id) => id !== input.actorId);
  return createNotifications(
    recipients.map((userId) => ({
      userId,
      type: input.type ?? "project_update",
      projectId: input.projectId,
      actorId: input.actorId ?? null,
      eventId: input.eventId ?? null,
      payload: { title: input.title, body: input.body ?? "", url: `/projects/${input.projectId}` },
    })),
  );
}

export async function notifyMentions(input: { body: string; actorId: string; issueId?: string | null; docId?: string | null; projectId?: string | null; eventId?: string | null }): Promise<string[]> {
  const ids = await mentionUserIds(input.body, input.actorId);
  if (ids.length === 0) return [];
  if (input.issueId) {
    return notifyIssueAudience({
      issueId: input.issueId,
      actorId: input.actorId,
      type: "mention",
      title: "You were mentioned",
      body: input.body.slice(0, 240),
      onlyUserIds: ids,
      eventId: input.eventId,
      isPriority: true,
    });
  }
  return createNotifications(
    ids.map((userId) => ({
      userId,
      type: "mention" as const,
      actorId: input.actorId,
      projectId: input.projectId ?? null,
      eventId: input.eventId ?? null,
      isPriority: true,
      payload: { title: "You were mentioned", body: input.body.slice(0, 240), docId: input.docId ?? null, ...(input.projectId ? { url: `/projects/${input.projectId}` } : {}) },
    })),
  );
}

export async function listDueDigestUsers(): Promise<{ userId: string; digest: DigestFrequency; hour: number; weekday: number; tz: string | null }[]> {
  const rows = await getDb()
    .select({
      userId: userNotificationSettings.userId,
      digest: userNotificationSettings.digest,
      hour: userNotificationSettings.digestHour,
      tz: userNotificationSettings.quietTz,
      weekday: userPreferences.firstDayOfWeek,
    })
    .from(userNotificationSettings)
    .leftJoin(userPreferences, eq(userPreferences.userId, userNotificationSettings.userId))
    .where(sql`${userNotificationSettings.digest} <> 'off'`);
  return rows.map((row) => ({
    userId: row.userId,
    digest: row.digest === "weekly" ? "weekly" : "daily",
    hour: row.hour,
    weekday: row.weekday ?? 1,
    tz: row.tz,
  }));
}

export async function listDeliveries(statuses: Array<"pending" | "deferred" | "digest">) {
  return getDb()
    .select({
      id: notificationDeliveries.id,
      notificationId: notificationDeliveries.notificationId,
      channel: notificationDeliveries.channel,
      status: notificationDeliveries.status,
      attemptedAt: notificationDeliveries.attemptedAt,
      userId: notifications.userId,
      payload: notifications.payload,
      type: notifications.type,
      email: users.email,
      slackWebhookEnc: userNotificationSettings.slackWebhookEnc,
    })
    .from(notificationDeliveries)
    .leftJoin(notifications, eq(notificationDeliveries.notificationId, notifications.id))
    .leftJoin(users, eq(notifications.userId, users.id))
    .leftJoin(userNotificationSettings, eq(userNotificationSettings.userId, notifications.userId))
    .where(inArray(notificationDeliveries.status, statuses))
    .limit(500);
}

export async function logDeliveryFailure(channel: "discord" | "slack" | "email" | "airtable", error: string): Promise<void> {
  await getDb().insert(notificationDeliveries).values({ channel, status: "failed", error: error.slice(0, 500), attemptedAt: new Date() });
}

export async function markDelivery(id: string, status: "sent" | "failed" | "skipped" | "pending", error?: string | null): Promise<void> {
  await getDb()
    .update(notificationDeliveries)
    .set({ status, error: error ?? null, attemptedAt: new Date() })
    .where(eq(notificationDeliveries.id, id));
}
