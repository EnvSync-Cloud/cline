import type { ConnectorScope, McpAuthType, McpTransport } from "@cline/config";
import { sql } from "drizzle-orm";
import { boolean, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { users } from "./auth.js";

export type CachedMcpTool = {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
};

export const mcpConnectors = pgTable("mcp_connectors", {
  id: uuid("id").primaryKey().defaultRandom(),
  scope: text("scope").$type<ConnectorScope>().notNull(),
  ownerId: uuid("owner_id").references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  slug: text("slug").notNull(),
  url: text("url").notNull(),
  transport: text("transport").$type<McpTransport>().notNull().default("streamable_http"),
  authType: text("auth_type").$type<McpAuthType>().notNull().default("none"),
  secretEnc: text("secret_enc"),
  headersEnc: text("headers_enc"),
  enabled: boolean("enabled").notNull().default(true),
  status: text("status").notNull().default("unknown"),
  lastError: text("last_error"),
  toolsCache: jsonb("tools_cache").$type<CachedMcpTool[]>().notNull().default([]),
  toolsCheckedAt: timestamp("tools_checked_at", { withTimezone: true, mode: "date" }),
  allowedRoles: text("allowed_roles").array().notNull().default(sql`'{admin,member}'::text[]`),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
});
