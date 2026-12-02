import type {
  CommentSendKey,
  DiagramStyle,
  DigestFrequency,
  DisplayNameMode,
  FontSize,
  HomeView,
  NotificationEvent,
} from "@cline/config";
import { boolean, jsonb, pgTable, primaryKey, smallint, text, time, timestamp, uuid } from "drizzle-orm/pg-core";
import { users } from "./auth.js";
import { mediaObjects } from "./media.js";

export const userPreferences = pgTable("user_preferences", {
  userId: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  displayNameMode: text("display_name_mode").$type<DisplayNameMode>().notNull().default("full"),
  firstDayOfWeek: smallint("first_day_of_week").notNull().default(1),
  defaultHomeView: text("default_home_view").$type<HomeView>().notNull().default("my_issues"),
  convertEmoticons: boolean("convert_emoticons").notNull().default(true),
  commentSendKey: text("comment_send_key").$type<CommentSendKey>().notNull().default("cmd_enter"),
  fontSize: text("font_size").$type<FontSize>().notNull().default("default"),
  pointerCursors: boolean("pointer_cursors").notNull().default(false),
  underlineLinks: boolean("underline_links").notNull().default(false),
  disableAnimated: boolean("disable_animated").notNull().default(false),
  theme: text("theme").notNull().default("dark"),
  diagramStyle: text("diagram_style").$type<DiagramStyle>().notNull().default("mermaid"),
  uiState: jsonb("ui_state").$type<Record<string, unknown>>().notNull().default({}),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
});

export const notificationPreferences = pgTable(
  "notification_preferences",
  {
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    eventType: text("event_type").$type<NotificationEvent>().notNull(),
    inApp: boolean("in_app").notNull().default(true),
    email: boolean("email").notNull().default(false),
    slack: boolean("slack").notNull().default(false),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.userId, table.eventType] }),
  }),
);

export const userNotificationSettings = pgTable("user_notification_settings", {
  userId: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  quietHoursEnabled: boolean("quiet_hours_enabled").notNull().default(false),
  quietStart: time("quiet_start"),
  quietEnd: time("quiet_end"),
  quietTz: text("quiet_tz"),
  digest: text("digest").$type<DigestFrequency>().notNull().default("off"),
  digestHour: smallint("digest_hour").notNull().default(9),
  slackWebhookEnc: text("slack_webhook_enc"),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
});

export const customEmojis = pgTable("custom_emojis", {
  id: uuid("id").primaryKey().defaultRandom(),
  shortcode: text("shortcode").notNull().unique(),
  mediaId: uuid("media_id").notNull().references(() => mediaObjects.id, { onDelete: "cascade" }),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
});