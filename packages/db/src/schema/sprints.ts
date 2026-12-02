import type { SprintStatus } from "@cline/config/constants";
import { pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { users } from "./auth.js";

export const sprints = pgTable("sprints", {
  id: uuid("id").primaryKey().defaultRandom(),
  teamId: uuid("team_id"),
  boardId: uuid("board_id"),
  name: text("name").notNull(),
  goal: text("goal").notNull().default(""),
  startsAt: timestamp("starts_at", { withTimezone: true, mode: "date" }),
  endsAt: timestamp("ends_at", { withTimezone: true, mode: "date" }),
  status: text("status").$type<SprintStatus>().notNull().default("planned"),
  completedAt: timestamp("completed_at", { withTimezone: true, mode: "date" }),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
});
