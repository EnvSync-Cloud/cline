import type { IntegrationProvider, IntegrationScope, ProjectWebhookEvent } from "@cline/config";
import { boolean, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { users } from "./auth.js";
import { projects } from "./workspace.js";

export const integrationConnections = pgTable("integration_connections", {
  id: uuid("id").primaryKey().defaultRandom(),
  provider: text("provider").$type<IntegrationProvider>().notNull(),
  scope: text("scope").$type<IntegrationScope>().notNull().default("workspace"),
  userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
  externalAccountId: text("external_account_id"),
  externalLogin: text("external_login"),
  accessEnc: text("access_enc"),
  refreshEnc: text("refresh_enc"),
  meta: jsonb("meta").$type<Record<string, unknown>>().notNull().default({}),
  status: text("status").notNull().default("connected"),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
});

export const projectWebhooks = pgTable("project_webhooks", {
  id: uuid("id").primaryKey().defaultRandom(),
  projectId: uuid("project_id").references(() => projects.id, { onDelete: "cascade" }),
  kind: text("kind").notNull().default("discord"),
  urlEnc: text("url_enc").notNull(),
  events: text("events").array().$type<ProjectWebhookEvent[]>().notNull().default(["project.status_changed", "project.update_created"]),
  enabled: boolean("enabled").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
});
