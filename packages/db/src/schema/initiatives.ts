import type { HealthValue, InitiativeStatus } from "@cline/config/constants";
import { boolean, date, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { users } from "./auth.js";
import { projects } from "./projects.js";

export const initiatives = pgTable("initiatives", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  status: text("status").$type<InitiativeStatus>().notNull().default("proposed"),
  health: text("health").$type<HealthValue>().notNull().default("none"),
  ownerId: uuid("owner_id").references(() => users.id, { onDelete: "set null" }),
  targetDate: date("target_date"),
  icon: text("icon"),
  color: text("color").notNull().default("#5e6ad2"),
  publicOnRoadmap: boolean("public_on_roadmap").notNull().default(false),
  publicSummary: text("public_summary").notNull().default(""),
  roadmapQuarter: text("roadmap_quarter").notNull().default(""),
  roadmapBucket: text("roadmap_bucket").notNull().default(""),
  roadmapColumn: text("roadmap_column").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
});

export const initiativeProjects = pgTable(
  "initiative_projects",
  {
    initiativeId: uuid("initiative_id").notNull().references(() => initiatives.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  },
  (table) => ({ pk: primaryKey({ columns: [table.initiativeId, table.projectId] }) }),
);

export const initiativeLinks = pgTable(
  "initiative_links",
  {
    parentId: uuid("parent_id").notNull().references(() => initiatives.id, { onDelete: "cascade" }),
    childId: uuid("child_id").notNull().references(() => initiatives.id, { onDelete: "cascade" }),
  },
  (table) => ({ pk: primaryKey({ columns: [table.parentId, table.childId] }) }),
);

export const initiativeUpdates = pgTable("initiative_updates", {
  id: uuid("id").primaryKey().defaultRandom(),
  initiativeId: uuid("initiative_id").notNull().references(() => initiatives.id, { onDelete: "cascade" }),
  authorId: uuid("author_id").references(() => users.id, { onDelete: "set null" }),
  health: text("health").$type<HealthValue>().notNull().default("none"),
  bodyMd: text("body_md").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
});
