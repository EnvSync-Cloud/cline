import type { OAuthScope } from "@cline/config";
import { sql } from "drizzle-orm";
import { boolean, check, integer, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { users } from "./auth.js";
import { mcpConnectors } from "./connectors.js";
import { mediaObjects } from "./media.js";

export const oauthApps = pgTable(
  "oauth_apps",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    logoMediaId: uuid("logo_media_id").references(() => mediaObjects.id, { onDelete: "set null" }),
    developer: text("developer").notNull().default(""),
    developerUrl: text("developer_url").notNull().default(""),
    clientId: text("client_id").notNull().unique(),
    clientSecretHash: text("client_secret_hash"),
    tokenEndpointAuthMethod: text("token_endpoint_auth_method").notNull().default("client_secret_post"),
    redirectUris: text("redirect_uris").array().notNull().default(sql`'{}'::text[]`),
    scopes: text("scopes").array().$type<OAuthScope[]>().notNull().default(sql`'{}'::text[]`),
    webhookUrl: text("webhook_url"),
    webhookSecretEnc: text("webhook_secret_enc"),
    isAgent: boolean("is_agent").notNull().default(false),
    agentMcpConnectorId: uuid("agent_mcp_connector_id").references(() => mcpConnectors.id, { onDelete: "set null" }),
    enabled: boolean("enabled").notNull().default(true),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (table) => ({
    authMethodSecret: check(
      "oauth_apps_auth_method_secret_check",
      sql`(${table.tokenEndpointAuthMethod} in ('none', 'client_secret_post', 'client_secret_basic'))
        and ((${table.tokenEndpointAuthMethod} = 'none' and ${table.clientSecretHash} is null)
          or (${table.tokenEndpointAuthMethod} <> 'none' and ${table.clientSecretHash} is not null))`,
    ),
  }),
);

export const oauthAuthorizations = pgTable("oauth_authorizations", {
  id: uuid("id").primaryKey().defaultRandom(),
  appId: uuid("app_id").notNull().references(() => oauthApps.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  scopes: text("scopes").array().notNull().default(sql`'{}'::text[]`),
  actor: text("actor").$type<"user" | "app">().notNull().default("user"),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  revokedAt: timestamp("revoked_at", { withTimezone: true, mode: "date" }),
});

export const oauthCodes = pgTable("oauth_codes", {
  id: uuid("id").primaryKey().defaultRandom(),
  codeHash: text("code_hash").notNull().unique(),
  appId: uuid("app_id").notNull().references(() => oauthApps.id, { onDelete: "cascade" }),
  authorizationId: uuid("authorization_id").notNull().references(() => oauthAuthorizations.id, { onDelete: "cascade" }),
  redirectUri: text("redirect_uri").notNull(),
  scopes: text("scopes").array().notNull().default(sql`'{}'::text[]`),
  codeChallenge: text("code_challenge").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true, mode: "date" }).notNull(),
  consumedAt: timestamp("consumed_at", { withTimezone: true, mode: "date" }),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
});

export const oauthTokens = pgTable("oauth_tokens", {
  id: uuid("id").primaryKey().defaultRandom(),
  authorizationId: uuid("authorization_id").notNull().references(() => oauthAuthorizations.id, { onDelete: "cascade" }),
  accessHash: text("access_hash").notNull().unique(),
  refreshHash: text("refresh_hash").notNull().unique(),
  previousRefreshHash: text("previous_refresh_hash"),
  scopes: text("scopes").array().notNull().default(sql`'{}'::text[]`),
  expiresAt: timestamp("expires_at", { withTimezone: true, mode: "date" }).notNull(),
  refreshExpiresAt: timestamp("refresh_expires_at", { withTimezone: true, mode: "date" }).notNull(),
  revokedAt: timestamp("revoked_at", { withTimezone: true, mode: "date" }),
  lastUsedAt: timestamp("last_used_at", { withTimezone: true, mode: "date" }),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
});

export const webhookDeliveries = pgTable("webhook_deliveries", {
  id: uuid("id").primaryKey().defaultRandom(),
  appId: uuid("app_id").notNull().references(() => oauthApps.id, { onDelete: "cascade" }),
  event: text("event").notNull(),
  payload: jsonb("payload").notNull(),
  status: text("status").$type<"pending" | "delivered" | "failed">().notNull().default("pending"),
  attempts: integer("attempts").notNull().default(0),
  responseCode: integer("response_code"),
  lastError: text("last_error"),
  nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true, mode: "date" }),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
});