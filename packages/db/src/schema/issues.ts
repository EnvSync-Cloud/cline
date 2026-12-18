import type { LabelScope } from "@cline/config/constants";
import { boolean, type AnyPgColumn, date, integer, numeric, pgTable, primaryKey, serial, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { users } from "./auth.js";
import { cycles } from "./cycles.js";
import { docs } from "./docs.js";
import { workflowStateEnum } from "./enums.js";
import { boards, projects, teams } from "./workspace.js";

export const labels = pgTable("labels", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  color: text("color").notNull().default("#5e6ad2"),
  description: text("description").notNull().default(""),
  parentId: uuid("parent_id").references((): AnyPgColumn => labels.id, { onDelete: "set null" }),
  scope: text("scope").$type<LabelScope>().notNull().default("issue"),
  teamId: uuid("team_id").references(() => teams.id, { onDelete: "set null" }),
  archivedAt: timestamp("archived_at", { withTimezone: true, mode: "date" }),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
});

export const issues = pgTable("issues", {
  id: uuid("id").primaryKey().defaultRandom(),
  number: serial("number").notNull().unique(),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  commentText: text("comment_text").notNull().default(""),
  descriptionDocId: uuid("description_doc_id").references(() => docs.id, { onDelete: "set null" }),
  state: workflowStateEnum("state").notNull().default("Backlog"),
  priority: text("priority").notNull().default("none"),
  rank: text("rank").notNull(),
  cycleId: uuid("cycle_id").references(() => cycles.id, { onDelete: "set null" }),
  assigneeId: uuid("assignee_id").references(() => users.id, { onDelete: "set null" }),
  points: integer("points"),
  source: text("source"),
  externalKey: text("external_key").unique(),
  boardId: uuid("board_id").references(() => boards.id, { onDelete: "set null" }),
  teamId: uuid("team_id").references(() => teams.id, { onDelete: "set null" }),
  projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
  teamNumber: integer("team_number"),
  parentId: uuid("parent_id").references((): AnyPgColumn => issues.id, { onDelete: "set null" }),
  dueDate: date("due_date"),
  estimate: numeric("estimate", { precision: 10, scale: 2 }),
  completedAt: timestamp("completed_at", { withTimezone: true, mode: "date" }),
  canceledAt: timestamp("canceled_at", { withTimezone: true, mode: "date" }),
  trashedAt: timestamp("trashed_at", { withTimezone: true, mode: "date" }),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  workflowStateId: uuid("workflow_state_id"),
  releaseDate: date("release_date"),
  releaseId: uuid("release_id"),
  publicOnRoadmap: boolean("public_on_roadmap").notNull().default(false),
  publicSummary: text("public_summary").notNull().default(""),
  roadmapQuarter: text("roadmap_quarter").notNull().default(""),
  roadmapBucket: text("roadmap_bucket").notNull().default(""),
  roadmapColumn: text("roadmap_column").notNull().default(""),
  delegateAppId: uuid("delegate_app_id"),
  delegatedBy: uuid("delegated_by").references(() => users.id, { onDelete: "set null" }),
  delegatedAt: timestamp("delegated_at", { withTimezone: true, mode: "date" }),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
});

export const issueLabels = pgTable(
  "issue_labels",
  {
    issueId: uuid("issue_id").notNull().references(() => issues.id, { onDelete: "cascade" }),
    labelId: uuid("label_id").notNull().references(() => labels.id, { onDelete: "cascade" }),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.issueId, table.labelId] }),
  }),
);

export const issueComments = pgTable("issue_comments", {
  id: uuid("id").primaryKey().defaultRandom(),
  issueId: uuid("issue_id").notNull().references(() => issues.id, { onDelete: "cascade" }),
  authorId: uuid("author_id").references(() => users.id, { onDelete: "set null" }),
  authorAppId: uuid("author_app_id"),
  kind: text("kind").notNull().default("comment"),
  body: text("body").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
});
