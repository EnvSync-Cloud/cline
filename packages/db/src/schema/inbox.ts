import type { DeliveryStatus, InboxNotificationType, InboxSource, NotificationChannel } from "@cline/config";
import { boolean, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { users } from "./auth.js";
import { issues } from "./issues.js";
import { projects } from "./workspace.js";

export const notifications = pgTable("notifications", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  type: text("type").$type<InboxNotificationType>().notNull(),
  issueId: uuid("issue_id").references(() => issues.id, { onDelete: "cascade" }),
  projectId: uuid("project_id").references(() => projects.id, { onDelete: "cascade" }),
  actorId: uuid("actor_id").references(() => users.id, { onDelete: "set null" }),
  eventId: text("event_id"),
  payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
  isPriority: boolean("is_priority").notNull().default(false),
  readAt: timestamp("read_at", { withTimezone: true, mode: "date" }),
  doneAt: timestamp("done_at", { withTimezone: true, mode: "date" }),
  snoozedUntil: timestamp("snoozed_until", { withTimezone: true, mode: "date" }),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
});

export const inboxEvents = pgTable("inbox_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  source: text("source").$type<InboxSource>().notNull(),
  eventType: text("event_type").notNull().default(""),
  deliveryId: text("delivery_id"),
  repoId: uuid("repo_id"),
  payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
  issueId: uuid("issue_id").references(() => issues.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
});

export const notificationDeliveries = pgTable("notification_deliveries", {
  id: uuid("id").primaryKey().defaultRandom(),
  notificationId: uuid("notification_id").references(() => notifications.id, { onDelete: "cascade" }),
  channel: text("channel").$type<NotificationChannel | "discord" | "airtable">().notNull(),
  status: text("status").$type<DeliveryStatus>().notNull().default("pending"),
  error: text("error"),
  attemptedAt: timestamp("attempted_at", { withTimezone: true, mode: "date" }),
});
