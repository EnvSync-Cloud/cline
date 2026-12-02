import type { WorkflowCategory, WorkflowScope } from "@cline/config/constants";
import { boolean, integer, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";

export const workflows = pgTable("workflows", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  scope: text("scope").$type<WorkflowScope>().notNull().default("workspace"),
  teamId: uuid("team_id"),
  isDefault: boolean("is_default").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
});

export const workflowStates = pgTable("workflow_states", {
  id: uuid("id").primaryKey().defaultRandom(),
  workflowId: uuid("workflow_id").notNull().references(() => workflows.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  category: text("category").$type<WorkflowCategory>().notNull(),
  color: text("color").notNull().default("#5e6ad2"),
  position: integer("position").notNull().default(0),
  isInitial: boolean("is_initial").notNull().default(false),
  isRelease: boolean("is_release").notNull().default(false),
});

export const workflowTransitions = pgTable(
  "workflow_transitions",
  {
    workflowId: uuid("workflow_id").notNull().references(() => workflows.id, { onDelete: "cascade" }),
    fromStateId: uuid("from_state_id").notNull().references(() => workflowStates.id, { onDelete: "cascade" }),
    toStateId: uuid("to_state_id").notNull().references(() => workflowStates.id, { onDelete: "cascade" }),
    name: text("name").notNull().default(""),
    requiresReleaseDate: boolean("requires_release_date").notNull().default(false),
  },
  (table) => ({ pk: primaryKey({ columns: [table.workflowId, table.fromStateId, table.toStateId] }) }),
);
