import { jsonb, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { users } from "./auth.js";

export const importJobs = pgTable("import_jobs", {
  id: uuid("id").primaryKey().defaultRandom(),
  source: text("source").notNull(),
  status: text("status").notNull().default("pending"),
  mode: text("mode").notNull(),
  options: jsonb("options").$type<Record<string, unknown>>().notNull().default({}),
  stats: jsonb("stats").$type<Record<string, unknown>>().notNull().default({}),
  error: text("error"),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  startedAt: timestamp("started_at", { withTimezone: true, mode: "date" }),
  finishedAt: timestamp("finished_at", { withTimezone: true, mode: "date" }),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
});

export const importIdMap = pgTable(
  "import_id_map",
  {
    source: text("source").notNull(),
    sourceType: text("source_type").notNull(),
    sourceId: text("source_id").notNull(),
    clineTable: text("cline_table").notNull(),
    clineId: uuid("cline_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.source, table.sourceType, table.sourceId] }),
  }),
);
