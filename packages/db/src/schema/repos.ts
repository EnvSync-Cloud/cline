import type { ExternalLinkKind, ExternalLinkState, SyncDirection } from "@cline/config";
import { boolean, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { integrationConnections } from "./integrations.js";
import { issues } from "./issues.js";
import { boards, projects, teams } from "./workspace.js";

export const repos = pgTable("repos", {
  id: uuid("id").primaryKey().defaultRandom(),
  provider: text("provider").notNull().default("github"),
  fullName: text("full_name").notNull().unique(),
  defaultBranch: text("default_branch").notNull().default("main"),
  connectionId: uuid("connection_id").references(() => integrationConnections.id, { onDelete: "set null" }),
  teamId: uuid("team_id").references(() => teams.id, { onDelete: "set null" }),
  boardId: uuid("board_id").references(() => boards.id, { onDelete: "set null" }),
  projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
  syncEnabled: boolean("sync_enabled").notNull().default(false),
  syncDirection: text("sync_direction").$type<SyncDirection>().notNull().default("inbound"),
  webhookSecretEnc: text("webhook_secret_enc"),
  lastSyncedAt: timestamp("last_synced_at", { withTimezone: true, mode: "date" }),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
});

export const externalLinks = pgTable("external_links", {
  id: uuid("id").primaryKey().defaultRandom(),
  issueId: uuid("issue_id").notNull().references(() => issues.id, { onDelete: "cascade" }),
  repoId: uuid("repo_id").notNull().references(() => repos.id, { onDelete: "cascade" }),
  kind: text("kind").$type<ExternalLinkKind>().notNull(),
  externalId: text("external_id").notNull(),
  url: text("url"),
  title: text("title").notNull().default(""),
  state: text("state").$type<ExternalLinkState>().notNull().default("open"),
  authorLogin: text("author_login"),
  reviewerLogins: text("reviewer_logins").array().notNull().default([]),
  lastSyncedAt: timestamp("last_synced_at", { withTimezone: true, mode: "date" }),
  commentId: text("comment_id"),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
});
