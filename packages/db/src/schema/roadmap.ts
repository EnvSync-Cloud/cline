import { boolean, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { users } from "./auth.js";

export type RoadmapLayout = "timeline" | "columns" | "list";

export const publicRoadmaps = pgTable("public_roadmaps", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  title: text("title").notNull(),
  summary: text("summary").notNull().default(""),
  published: boolean("published").notNull().default(false),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
});

export const roadmapViews = pgTable("roadmap_views", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  layout: text("layout").$type<RoadmapLayout>().notNull().default("columns"),
  teamId: uuid("team_id"),
  projectId: uuid("project_id"),
  initiativeId: uuid("initiative_id"),
  labelId: uuid("label_id"),
  published: boolean("published").notNull().default(false),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
});
