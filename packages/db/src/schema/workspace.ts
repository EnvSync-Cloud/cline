import type { TeamInherit, TeamMemberRole } from "@cline/config";
import { DEFAULT_TEAM_INHERIT } from "@cline/config";
import type { EstimateScale } from "@cline/config/constants";
import { type AnyPgColumn, integer, jsonb, pgTable, primaryKey, smallint, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { users } from "./auth.js";
import { teamVisibilityEnum } from "./enums.js";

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
  workflowId: uuid("workflow_id"),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
});

export { projects } from "./projects.js";
export { issueViews } from "./views.js";
