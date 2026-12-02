import type { AnnouncementScope } from "@cline/config";
import { boolean, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { users } from "./auth.js";
import { projects, teams } from "./workspace.js";

export const announcements = pgTable("announcements", {
  id: uuid("id").primaryKey().defaultRandom(),
  scope: text("scope").$type<AnnouncementScope>().notNull(),
  teamId: uuid("team_id").references(() => teams.id, { onDelete: "cascade" }),
  projectId: uuid("project_id").references(() => projects.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  bodyMd: text("body_md").notNull().default(""),
  authorId: uuid("author_id").references(() => users.id, { onDelete: "set null" }),
  pinned: boolean("pinned").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
});

export const announcementReads = pgTable(
  "announcement_reads",
  {
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    announcementId: uuid("announcement_id").notNull().references(() => announcements.id, { onDelete: "cascade" }),
    readAt: timestamp("read_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (table) => ({ pk: primaryKey({ columns: [table.userId, table.announcementId] }) }),
);
