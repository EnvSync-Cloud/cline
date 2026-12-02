import { bigint, date, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { users } from "./auth.js";

/** user_id NULL is the workspace total. Uniqueness is two partial indexes in migration 0017. */
export const usageDaily = pgTable("usage_daily", {
  id: uuid("id").primaryKey().defaultRandom(),
  day: date("day").notNull(),
  userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
  metric: text("metric").notNull(),
  value: bigint("value", { mode: "number" }).notNull().default(0),
});

export const usageLimits = pgTable("usage_limits", {
  metric: text("metric").primaryKey(),
  softLimit: bigint("soft_limit", { mode: "number" }),
  hardLimit: bigint("hard_limit", { mode: "number" }),
});
