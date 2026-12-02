import { bigint, boolean, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { users } from "./auth.js";

export const exportJobs = pgTable("export_jobs", {
  id: uuid("id").primaryKey().defaultRandom(),
  requestedBy: uuid("requested_by").references(() => users.id, { onDelete: "set null" }),
  status: text("status").notNull().default("pending"),
  objectKey: text("object_key"),
  sizeBytes: bigint("size_bytes", { mode: "number" }),
  tables: jsonb("tables").$type<Record<string, number>>().notNull().default({}),
  includeSecrets: boolean("include_secrets").notNull().default(false),
  payload: text("payload"),
  storage: text("storage").notNull().default("database"),
  startedAt: timestamp("started_at", { withTimezone: true, mode: "date" }),
  finishedAt: timestamp("finished_at", { withTimezone: true, mode: "date" }),
  error: text("error"),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
});
