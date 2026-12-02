import type { ReleaseStatus } from "@cline/config/constants";
import { date, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { users } from "./auth.js";
import { repos } from "./repos.js";

export const releases = pgTable("releases", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  version: text("version").notNull().default(""),
  tagName: text("tag_name").notNull().default(""),
  repoId: uuid("repo_id").references(() => repos.id, { onDelete: "set null" }),
  tagPushedAt: timestamp("tag_pushed_at", { withTimezone: true, mode: "date" }),
  targetSha: text("target_sha"),
  releaseDate: date("release_date"),
  status: text("status").$type<ReleaseStatus>().notNull().default("unreleased"),
  notesMd: text("notes_md").notNull().default(""),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
});

export const releaseIssues = pgTable(
  "release_issues",
  {
    releaseId: uuid("release_id").notNull().references(() => releases.id, { onDelete: "cascade" }),
    issueId: uuid("issue_id").notNull(),
  },
  (table) => ({ pk: primaryKey({ columns: [table.releaseId, table.issueId] }) }),
);
