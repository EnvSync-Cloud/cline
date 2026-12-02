import { customType, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { users } from "./auth.js";
import { teams } from "./workspace.js";

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() {
    return "bytea";
  },
  toDriver(value) {
    return value;
  },
  fromDriver(value) {
    return Buffer.isBuffer(value) ? value : Buffer.from(value);
  },
});

export type IssueTemplateDefaults = {
  state?: string | null;
  priority?: string | null;
  estimate?: number | null;
  assigneeId?: string | null;
  projectId?: string | null;
  dueOffsetDays?: number | null;
};

export const issueTemplates = pgTable("issue_templates", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  teamId: uuid("team_id").references(() => teams.id, { onDelete: "set null" }),
  titleTemplate: text("title_template").notNull().default(""),
  bodyMd: text("body_md").notNull().default(""),
  labelIds: uuid("label_ids").array().notNull().default([]),
  defaults: jsonb("defaults").$type<IssueTemplateDefaults>().notNull().default({}),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  archivedAt: timestamp("archived_at", { withTimezone: true, mode: "date" }),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
});

export const docTemplates = pgTable("doc_templates", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  icon: text("icon"),
  teamId: uuid("team_id").references(() => teams.id, { onDelete: "set null" }),
  yjsState: bytea("yjs_state"),
  plainText: text("plain_text").notNull().default(""),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
});
