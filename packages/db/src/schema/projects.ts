import type { HealthValue, ProjectPriority, ProjectStatusCategory, ProjectTemplateDefaults } from "@cline/config/constants";
import { boolean, date, integer, jsonb, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { users } from "./auth.js";

export const projectStatuses = pgTable("project_statuses", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  category: text("category").$type<ProjectStatusCategory>().notNull(),
  color: text("color").notNull().default("#5e6ad2"),
  position: integer("position").notNull().default(0),
});

export const projects = pgTable("projects", {
  id: uuid("id").primaryKey().defaultRandom(),
  teamId: uuid("team_id"),
  name: text("name").notNull(),
  summary: text("summary").notNull().default(""),
  status: text("status").notNull().default("planned"),
  health: text("health").$type<HealthValue>().notNull().default("none"),
  priority: text("priority").$type<ProjectPriority>().notNull().default("none"),
  leadId: uuid("lead_id").references(() => users.id, { onDelete: "set null" }),
  targetDate: date("target_date"),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  icon: text("icon"),
  color: text("color").notNull().default("#5e6ad2"),
  startDate: date("start_date"),
  descriptionDocId: uuid("description_doc_id"),
  statusId: uuid("status_id").references(() => projectStatuses.id, { onDelete: "set null" }),
  completedAt: timestamp("completed_at", { withTimezone: true, mode: "date" }),
  canceledAt: timestamp("canceled_at", { withTimezone: true, mode: "date" }),
  workflowId: uuid("workflow_id"),
  publicOnRoadmap: boolean("public_on_roadmap").notNull().default(false),
  publicSummary: text("public_summary").notNull().default(""),
  roadmapQuarter: text("roadmap_quarter").notNull().default(""),
  roadmapBucket: text("roadmap_bucket").notNull().default(""),
  roadmapColumn: text("roadmap_column").notNull().default(""),
});

export const projectTeams = pgTable(
  "project_teams",
  {
    projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
    teamId: uuid("team_id").notNull(),
  },
  (table) => ({ pk: primaryKey({ columns: [table.projectId, table.teamId] }) }),
);

export const projectMilestones = pgTable("project_milestones", {
  id: uuid("id").primaryKey().defaultRandom(),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  targetDate: date("target_date"),
  position: integer("position").notNull().default(0),
  completedAt: timestamp("completed_at", { withTimezone: true, mode: "date" }),
});

export const projectUpdates = pgTable("project_updates", {
  id: uuid("id").primaryKey().defaultRandom(),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  authorId: uuid("author_id").references(() => users.id, { onDelete: "set null" }),
  health: text("health").$type<HealthValue>().notNull().default("none"),
  bodyMd: text("body_md").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
});

export const projectLabelLinks = pgTable(
  "project_label_links",
  {
    projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
    labelId: uuid("label_id").notNull(),
  },
  (table) => ({ pk: primaryKey({ columns: [table.projectId, table.labelId] }) }),
);

export const projectTemplates = pgTable("project_templates", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  defaults: jsonb("defaults").$type<ProjectTemplateDefaults>().notNull().default({}),
  bodyMd: text("body_md").notNull().default(""),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
});

export const projectDailyStats = pgTable(
  "project_daily_stats",
  {
    projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
    day: date("day").notNull(),
    scopeCount: integer("scope_count").notNull().default(0),
    startedCount: integer("started_count").notNull().default(0),
    completedCount: integer("completed_count").notNull().default(0),
  },
  (table) => ({ pk: primaryKey({ columns: [table.projectId, table.day] }) }),
);
