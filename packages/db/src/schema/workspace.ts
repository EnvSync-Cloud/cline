import type { TeamInherit, TeamMemberRole } from "@cline/config";
import { DEFAULT_TEAM_INHERIT } from "@cline/config";
import type { EstimateScale } from "@cline/config/constants";
import { type AnyPgColumn, date, integer, jsonb, pgTable, primaryKey, smallint, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { users } from "./auth.js";
import { teamVisibilityEnum, workflowStateEnum } from "./enums.js";

export const teams = pgTable("teams", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  key: text("key").notNull().unique(),
  color: text("color").notNull().default("#5e6ad2"),
  description: text("description").notNull().default(""),
  icon: text("icon"),
  visibility: teamVisibilityEnum("visibility").notNull().default("public"),
  parentTeamId: uuid("parent_team_id").references((): AnyPgColumn => teams.id, { onDelete: "set null" }),
  depth: smallint("depth").notNull().default(1),
  inherit: jsonb("inherit").$type<TeamInherit>().notNull().default(DEFAULT_TEAM_INHERIT),
  estimateScale: text("estimate_scale").$type<EstimateScale>().notNull().default("points"),
  issueSeq: integer("issue_seq").notNull().default(0),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  archivedAt: timestamp("archived_at", { withTimezone: true, mode: "date" }),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
});

export const teamMembers = pgTable(
  "team_members",
  {
    teamId: uuid("team_id").notNull().references(() => teams.id, { onDelete: "cascade" }),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    role: text("role").$type<TeamMemberRole>().notNull().default("member"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.teamId, table.userId] }),
  }),
);

export const boards = pgTable("boards", {
  id: uuid("id").primaryKey().defaultRandom(),
  teamId: uuid("team_id").references(() => teams.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  rank: text("rank").notNull().default("a0"),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
});

export const projects = pgTable("projects", {
  id: uuid("id").primaryKey().defaultRandom(),
  teamId: uuid("team_id").references(() => teams.id, { onDelete: "set null" }),
  name: text("name").notNull(),
  summary: text("summary").notNull().default(""),
  status: text("status").notNull().default("planned"),
  health: text("health").notNull().default("none"),
  priority: text("priority").notNull().default("none"),
  leadId: uuid("lead_id").references(() => users.id, { onDelete: "set null" }),
  targetDate: date("target_date"),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
});

export const issueViews = pgTable("issue_views", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  boardId: uuid("board_id").references(() => boards.id, { onDelete: "cascade" }),
  teamId: uuid("team_id").references(() => teams.id, { onDelete: "cascade" }),
  projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
  assigneeId: uuid("assignee_id").references(() => users.id, { onDelete: "set null" }),
  state: workflowStateEnum("state"),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
});
