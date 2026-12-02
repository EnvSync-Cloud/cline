import { customEmojis as customEmojisKey, getPubSub, getRedis, userPreferences as userPreferencesKey } from "@cline/cache";
import {
  COMMENT_SEND_KEYS,
  DIAGRAM_STYLES,
  DIGEST_FREQUENCIES,
  DISPLAY_NAME_MODES,
  FONT_SIZES,
  HOME_VIEWS,
  NOTIFICATION_EVENTS,
  type CommentSendKey,
  type DiagramStyle,
  type DigestFrequency,
  type DisplayNameMode,
  type FontSize,
  type HomeView,
  type NotificationEvent,
} from "@cline/config";
import { eq } from "drizzle-orm";
import { getDb } from "../client.js";
import { users } from "../schema/auth.js";
import { notificationPreferences, userNotificationSettings, userPreferences } from "../schema/preferences.js";
import { findUserById } from "./auth.js";
import { assertTimeZone } from "./settings.js";

const CACHE_TTL_SECONDS = 60;

export type UserPreferencesRecord = {
  userId: string;
  displayNameMode: DisplayNameMode;
  firstDayOfWeek: 0 | 1 | 6;
  defaultHomeView: HomeView;
  convertEmoticons: boolean;
  commentSendKey: CommentSendKey;
  fontSize: FontSize;
  pointerCursors: boolean;
  underlineLinks: boolean;
  disableAnimated: boolean;
  theme: "dark";
  diagramStyle: DiagramStyle;
  uiState: Record<string, unknown>;
  updatedAt: string;
};

export type NotificationPrefRecord = {
  eventType: NotificationEvent;
  inApp: boolean;
  email: boolean;
  slack: boolean;
};

export type NotificationSettingsRecord = {
  userId: string;
  quietHoursEnabled: boolean;
  quietStart: string | null;
  quietEnd: string | null;
  quietTz: string | null;
  digest: DigestFrequency;
  digestHour: number;
  updatedAt: string;
};

export type ProfileRecord = {
  id: string;
  email: string;
  name: string | null;
  avatarUrl: string | null;
  timezone: string | null;
  role: "admin" | "member";
};

const PREFERENCE_DEFAULTS = {
  displayNameMode: "full" as const,
  firstDayOfWeek: 1,
  defaultHomeView: "my_issues" as const,
  convertEmoticons: true,
  commentSendKey: "cmd_enter" as const,
  fontSize: "default" as const,
  pointerCursors: false,
  underlineLinks: false,
  disableAnimated: false,
  theme: "dark" as const,
  diagramStyle: "mermaid" as const,
  uiState: {} as Record<string, unknown>,
};

function oneOf<T extends string>(values: readonly T[], value: string, fallback: T): T {
  return values.includes(value as T) ? (value as T) : fallback;
}

function asUiState(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

/** The agent API key ciphertext stays in Postgres. Preference reads never return it. */
export function redactAgentKey(uiState: Record<string, unknown>): Record<string, unknown> {
  const agent = asRecord(uiState.agentProvider);
  if (!agent || !Object.prototype.hasOwnProperty.call(agent, "apiKeyEnc")) return uiState;
  const next = { ...agent };
  delete next.apiKeyEnc;
  return { ...uiState, agentProvider: next };
}

function mergeUiState(current: Record<string, unknown>, patch: Record<string, unknown>): Record<string, unknown> {
  const merged = { ...current, ...patch };
  const currentAgent = asRecord(current.agentProvider);
  const nextAgent = asRecord(merged.agentProvider);
  if (!currentAgent || !nextAgent) return merged;
  if (Object.prototype.hasOwnProperty.call(nextAgent, "apiKeyEnc")) return merged;
  if (typeof currentAgent.apiKeyEnc !== "string" || !currentAgent.apiKeyEnc) return merged;
  return { ...merged, agentProvider: { ...currentAgent, ...nextAgent, apiKeyEnc: currentAgent.apiKeyEnc } };
}

function toPreferences(row: typeof userPreferences.$inferSelect): UserPreferencesRecord {
  const day = row.firstDayOfWeek === 0 || row.firstDayOfWeek === 6 ? row.firstDayOfWeek : 1;
  return {
    userId: row.userId,
    displayNameMode: oneOf(DISPLAY_NAME_MODES, row.displayNameMode, "full"),
    firstDayOfWeek: day,
    defaultHomeView: oneOf(HOME_VIEWS, row.defaultHomeView, "my_issues"),
    convertEmoticons: row.convertEmoticons,
    commentSendKey: oneOf(COMMENT_SEND_KEYS, row.commentSendKey, "cmd_enter"),
    fontSize: oneOf(FONT_SIZES, row.fontSize, "default"),
    pointerCursors: row.pointerCursors,
    underlineLinks: row.underlineLinks,
    disableAnimated: row.disableAnimated,
    theme: "dark",
    diagramStyle: oneOf(DIAGRAM_STYLES, row.diagramStyle, "mermaid"),
    uiState: redactAgentKey(asUiState(row.uiState)),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function ensureRow(userId: string) {
  await getDb().insert(userPreferences).values({ userId }).onConflictDoNothing();
  const rows = await getDb().select().from(userPreferences).where(eq(userPreferences.userId, userId)).limit(1);
  const row = rows[0];
  if (!row) throw new Error("Could not load preferences.");
  return row;
}

async function ensurePreferences(userId: string): Promise<UserPreferencesRecord> {
  return toPreferences(await ensureRow(userId));
}

/** Raw `ui_state`, including the encrypted agent key. Server-only. */
export async function readUserUiState(userId: string): Promise<Record<string, unknown>> {
  return asUiState((await ensureRow(userId)).uiState);
}

export async function getPreferences(userId: string): Promise<UserPreferencesRecord> {
  try {
    const redis = await getRedis();
    if (redis.available) {
      const cached = await redis.get(userPreferencesKey(userId));
      if (cached) {
        try {
          const parsed = JSON.parse(cached) as UserPreferencesRecord;
          if (parsed.userId === userId && parsed.theme === "dark") {
            return { ...parsed, uiState: redactAgentKey(asUiState(parsed.uiState)) };
          }
        } catch {
          // Fall through to Postgres.
        }
      }
    }
    const record = await ensurePreferences(userId);
    if (redis.available) await redis.set(userPreferencesKey(userId), JSON.stringify(record), CACHE_TTL_SECONDS);
    return record;
  } catch (error) {
    try {
      return await ensurePreferences(userId);
    } catch {
      throw error;
    }
  }
}

async function invalidatePreferences(userId: string): Promise<void> {
  try {
    const redis = await getRedis();
    await redis.del(userPreferencesKey(userId));
    const pubsub = await getPubSub();
    await pubsub.publish(userPreferencesKey(userId), "invalidate");
  } catch {
    // Cache is optional.
  }
}

export type PreferencesPatch = {
  displayNameMode?: DisplayNameMode;
  firstDayOfWeek?: 0 | 1 | 6;
  defaultHomeView?: HomeView;
  convertEmoticons?: boolean;
  commentSendKey?: CommentSendKey;
  fontSize?: FontSize;
  pointerCursors?: boolean;
  underlineLinks?: boolean;
  disableAnimated?: boolean;
  theme?: string;
  diagramStyle?: DiagramStyle;
  uiState?: Record<string, unknown>;
};

function assertPlainUiState(value: Record<string, unknown>) {
  const encoded = JSON.stringify(value);
  if (!encoded || encoded.length > 20_000) throw new Error("Interface state is too large.");
}

export async function updatePreferences(userId: string, patch: PreferencesPatch): Promise<UserPreferencesRecord> {
  if (patch.theme !== undefined && patch.theme !== "dark") throw new Error("Only the dark theme is available.");
  if (patch.firstDayOfWeek !== undefined && patch.firstDayOfWeek !== 0 && patch.firstDayOfWeek !== 1 && patch.firstDayOfWeek !== 6) {
    throw new Error("First day of the week must be Sunday, Monday, or Saturday.");
  }
  const existing = await ensureRow(userId);
  const current = toPreferences(existing);
  const rawUi = asUiState(existing.uiState);
  const uiState = patch.uiState ? mergeUiState(rawUi, asUiState(patch.uiState)) : rawUi;
  if (patch.uiState) assertPlainUiState(uiState);
  const [row] = await getDb()
    .update(userPreferences)
    .set({
      displayNameMode: patch.displayNameMode ?? current.displayNameMode,
      firstDayOfWeek: patch.firstDayOfWeek ?? current.firstDayOfWeek,
      defaultHomeView: patch.defaultHomeView ?? current.defaultHomeView,
      convertEmoticons: patch.convertEmoticons ?? current.convertEmoticons,
      commentSendKey: patch.commentSendKey ?? current.commentSendKey,
      fontSize: patch.fontSize ?? current.fontSize,
      pointerCursors: patch.pointerCursors ?? current.pointerCursors,
      underlineLinks: patch.underlineLinks ?? current.underlineLinks,
      disableAnimated: patch.disableAnimated ?? current.disableAnimated,
      theme: "dark",
      diagramStyle: patch.diagramStyle ?? current.diagramStyle,
      uiState,
      updatedAt: new Date(),
    })
    .where(eq(userPreferences.userId, userId))
    .returning();
  if (!row) throw new Error("Could not save preferences.");
  const record = toPreferences(row);
  await invalidatePreferences(userId);
  return record;
}

function toPref(row: typeof notificationPreferences.$inferSelect): NotificationPrefRecord {
  return {
    eventType: oneOf(NOTIFICATION_EVENTS, row.eventType, "mention"),
    inApp: row.inApp,
    email: row.email,
    slack: row.slack,
  };
}

export async function getNotificationPrefs(userId: string): Promise<NotificationPrefRecord[]> {
  await getDb()
    .insert(notificationPreferences)
    .values(NOTIFICATION_EVENTS.map((eventType) => ({ userId, eventType })))
    .onConflictDoNothing();
  const rows = await getDb().select().from(notificationPreferences).where(eq(notificationPreferences.userId, userId));
  const byEvent = new Map(rows.map((row) => [row.eventType, toPref(row)]));
  return NOTIFICATION_EVENTS.map((eventType) => byEvent.get(eventType) ?? { eventType, inApp: true, email: false, slack: false });
}

export async function setNotificationPref(
  userId: string,
  eventType: NotificationEvent,
  patch: { inApp?: boolean; email?: boolean; slack?: boolean },
): Promise<NotificationPrefRecord> {
  if (!NOTIFICATION_EVENTS.includes(eventType)) throw new Error("Unknown notification event.");
  const current = (await getNotificationPrefs(userId)).find((item) => item.eventType === eventType);
  const next = {
    inApp: patch.inApp ?? current?.inApp ?? true,
    email: patch.email ?? current?.email ?? false,
    slack: patch.slack ?? current?.slack ?? false,
  };
  const [row] = await getDb()
    .insert(notificationPreferences)
    .values({ userId, eventType, ...next })
    .onConflictDoUpdate({
      target: [notificationPreferences.userId, notificationPreferences.eventType],
      set: next,
    })
    .returning();
  if (!row) throw new Error("Could not save the notification preference.");
  return toPref(row);
}

function clock(value: string | null): string | null {
  if (!value) return null;
  const match = value.trim().match(/^(\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (!match) throw new Error("Use a time like 22:00.");
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  const seconds = Number(match[3] ?? "0");
  if (hours > 23 || minutes > 59 || seconds > 59) throw new Error("Use a time like 22:00.");
  return `${match[1]}:${match[2]}:${match[3] ?? "00"}`;
}

function toSettings(row: typeof userNotificationSettings.$inferSelect): NotificationSettingsRecord {
  return {
    userId: row.userId,
    quietHoursEnabled: row.quietHoursEnabled,
    quietStart: row.quietStart,
    quietEnd: row.quietEnd,
    quietTz: row.quietTz,
    digest: oneOf(DIGEST_FREQUENCIES, row.digest, "off"),
    digestHour: row.digestHour >= 0 && row.digestHour <= 23 ? row.digestHour : 9,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function getNotificationSettings(userId: string): Promise<NotificationSettingsRecord> {
  await getDb().insert(userNotificationSettings).values({ userId }).onConflictDoNothing();
  const rows = await getDb().select().from(userNotificationSettings).where(eq(userNotificationSettings.userId, userId)).limit(1);
  const row = rows[0];
  if (!row) throw new Error("Could not load notification settings.");
  return toSettings(row);
}

export type NotificationSettingsPatch = {
  quietHoursEnabled?: boolean;
  quietStart?: string | null;
  quietEnd?: string | null;
  quietTz?: string | null;
  digest?: DigestFrequency;
  digestHour?: number;
};

export async function slackWebhookConfigured(userId: string): Promise<boolean> {
  await getDb().insert(userNotificationSettings).values({ userId }).onConflictDoNothing();
  const [row] = await getDb().select({ slackWebhookEnc: userNotificationSettings.slackWebhookEnc }).from(userNotificationSettings).where(eq(userNotificationSettings.userId, userId)).limit(1);
  return Boolean(row?.slackWebhookEnc);
}

export async function setSlackWebhookEnc(userId: string, slackWebhookEnc: string | null): Promise<void> {
  await getDb().insert(userNotificationSettings).values({ userId }).onConflictDoNothing();
  await getDb().update(userNotificationSettings).set({ slackWebhookEnc, updatedAt: new Date() }).where(eq(userNotificationSettings.userId, userId));
}

export async function updateNotificationSettings(userId: string, patch: NotificationSettingsPatch): Promise<NotificationSettingsRecord> {
  if (patch.digestHour !== undefined && (!Number.isInteger(patch.digestHour) || patch.digestHour < 0 || patch.digestHour > 23)) {
    throw new Error("Digest hour must be between 0 and 23.");
  }
  const current = await getNotificationSettings(userId);
  const quietTz = patch.quietTz === undefined ? current.quietTz : patch.quietTz ? assertTimeZone(patch.quietTz) : null;
  const [row] = await getDb()
    .update(userNotificationSettings)
    .set({
      quietHoursEnabled: patch.quietHoursEnabled ?? current.quietHoursEnabled,
      quietStart: patch.quietStart === undefined ? current.quietStart : clock(patch.quietStart),
      quietEnd: patch.quietEnd === undefined ? current.quietEnd : clock(patch.quietEnd),
      quietTz,
      digest: patch.digest ?? current.digest,
      digestHour: patch.digestHour ?? current.digestHour,
      updatedAt: new Date(),
    })
    .where(eq(userNotificationSettings.userId, userId))
    .returning();
  if (!row) throw new Error("Could not save notification settings.");
  return toSettings(row);
}

export async function getProfile(userId: string): Promise<ProfileRecord> {
  const user = await findUserById(userId);
  if (!user || user.status === "removed") throw new Error("Profile not found.");
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    avatarUrl: user.avatarUrl,
    timezone: user.timezone,
    role: user.role,
  };
}

export async function updateProfile(
  userId: string,
  patch: { name?: string | null; timezone?: string | null; avatarUrl?: string | null },
): Promise<ProfileRecord> {
  const current = await getProfile(userId);
  const name = patch.name === undefined ? current.name : patch.name?.trim() ? patch.name.trim().slice(0, 80) : null;
  const timezone = patch.timezone === undefined ? current.timezone : patch.timezone ? assertTimeZone(patch.timezone) : null;
  const avatarUrl = patch.avatarUrl === undefined ? current.avatarUrl : patch.avatarUrl;
  const [row] = await getDb()
    .update(users)
    .set({ name, timezone, avatarUrl, updatedAt: new Date() })
    .where(eq(users.id, userId))
    .returning();
  if (!row) throw new Error("Could not save the profile.");
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    avatarUrl: row.avatarUrl,
    timezone: row.timezone,
    role: row.role,
  };
}

export async function invalidateEmojiCache(): Promise<void> {
  try {
    const redis = await getRedis();
    await redis.del(customEmojisKey());
    const pubsub = await getPubSub();
    await pubsub.publish(customEmojisKey(), "invalidate");
  } catch {
    // Cache is optional.
  }
}

export { PREFERENCE_DEFAULTS };