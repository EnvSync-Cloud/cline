import type { ViewLayout, ViewScope } from "@cline/config/constants";
import type { ViewFilter } from "@cline/helpers";
import { boolean, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { users } from "./auth.js";
import { workflowStateEnum } from "./enums.js";
import { projects } from "./projects.js";

export const issueViews = pgTable("issue_views", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  boardId: uuid("board_id"),
  teamId: uuid("team_id"),
  projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
  assigneeId: uuid("assignee_id").references(() => users.id, { onDelete: "set null" }),
  state: workflowStateEnum("state"),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  scope: text("scope").$type<ViewScope>().notNull().default("personal"),
  ownerId: uuid("owner_id").references(() => users.id, { onDelete: "set null" }),
  filters: jsonb("filters").$type<ViewFilter>().notNull().default({ all: [] }),
  layout: text("layout").$type<ViewLayout>().notNull().default("list"),
  groupBy: text("group_by"),
  sort: jsonb("sort").$type<Record<string, unknown>>().notNull().default({}),
  display: jsonb("display").$type<Record<string, unknown>>().notNull().default({}),
  shared: boolean("shared").notNull().default(false),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
});
