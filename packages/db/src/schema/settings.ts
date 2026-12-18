import type { DomainPolicy } from "@cline/config";
import { boolean, integer, jsonb, pgTable, smallint, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { users } from "./auth.js";
import { mediaObjects } from "./media.js";

/** Singleton workspace row. `id` is always 1. */
export const workspaceSettings = pgTable("workspace_settings", {
  id: smallint("id").primaryKey().default(1),
  name: text("name").notNull().default("Cline"),
  logoMediaId: uuid("logo_media_id").references(() => mediaObjects.id, { onDelete: "set null" }),
  logoKey: text("logo_key"),
  timezone: text("timezone").notNull().default("UTC"),
  fiscalYearStartMonth: smallint("fiscal_year_start_month").notNull().default(1),
  allowedEmailDomains: text("allowed_email_domains").array().notNull().default([]),
  domainPolicy: text("domain_policy").$type<DomainPolicy>().notNull().default("restrict_invites"),
  approvedEvents: text("approved_events").array().notNull().default([]),
  announcementChannelEnabled: boolean("announcement_channel_enabled").notNull().default(true),
  branchAutoLink: boolean("branch_auto_link").notNull().default(true),
  repoSyncEnabled: boolean("repo_sync_enabled").notNull().default(true),
  initiativeDefaults: jsonb("initiative_defaults").$type<{ status: string; health: string }>().notNull().default({ status: "proposed", health: "none" }),
  releaseDefaults: jsonb("release_defaults").$type<{ status: string }>().notNull().default({ status: "unreleased" }),
  sessionTtlSeconds: integer("session_ttl_seconds"),
  allowMemberApiKeys: boolean("allow_member_api_keys").notNull().default(true),
  githubAskEnabled: boolean("github_ask_enabled").notNull().default(false),
  githubAskUserId: uuid("github_ask_user_id").references(() => users.id, { onDelete: "set null" }),
  otelBaseUrl: text("otel_base_url"),
  otelAuthEnc: text("otel_auth_enc"),
  updatedBy: uuid("updated_by").references(() => users.id, { onDelete: "set null" }),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
});
