import type { DeployLanguage, DeployTrigger } from "@cline/config/constants";
import { boolean, integer, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { users } from "./auth.js";

export const deployScripts = pgTable("deploy_scripts", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  language: text("language").$type<DeployLanguage>().notNull(),
  source: text("source").notNull(),
  timeoutMs: integer("timeout_ms").notNull().default(15000),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
});

export const deployBindings = pgTable("deploy_bindings", {
  id: uuid("id").primaryKey().defaultRandom(),
  scriptId: uuid("script_id").notNull().references(() => deployScripts.id, { onDelete: "cascade" }),
  trigger: text("trigger").$type<DeployTrigger>().notNull(),
  workflowStateId: uuid("workflow_state_id"),
  teamId: uuid("team_id"),
  enabled: boolean("enabled").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
});

export const deployRuns = pgTable("deploy_runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  scriptId: uuid("script_id").references(() => deployScripts.id, { onDelete: "set null" }),
  bindingId: uuid("binding_id").references(() => deployBindings.id, { onDelete: "set null" }),
  trigger: text("trigger").notNull(),
  status: text("status").notNull(),
  payload: jsonb("payload").notNull().default({}),
  stdout: text("stdout").notNull().default(""),
  stderr: text("stderr").notNull().default(""),
  exitCode: integer("exit_code"),
  actorId: uuid("actor_id").references(() => users.id, { onDelete: "set null" }),
  issueId: uuid("issue_id"),
  sprintId: uuid("sprint_id"),
  startedAt: timestamp("started_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true, mode: "date" }),
});
