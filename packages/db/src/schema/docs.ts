import { sql } from "drizzle-orm";
import { boolean, check, customType, index, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { users } from "./auth.js";
import { docKindEnum, publishTargetEnum, rbacRoleEnum, visibilityEnum } from "./enums.js";
import { projects, teams } from "./workspace.js";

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

export const folders = pgTable("folders", {
  id: uuid("id").primaryKey().defaultRandom(),
  parentId: uuid("parent_id"),
  name: text("name").notNull(),
  icon: text("icon"),
  rank: text("rank").notNull(),
  visibility: visibilityEnum("visibility").notNull().default("internal"),
  restricted: boolean("restricted").notNull().default(false),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
});

export const docs = pgTable("docs", {
  id: uuid("id").primaryKey().defaultRandom(),
  kind: docKindEnum("kind").notNull().default("page"),
  folderId: uuid("folder_id").references(() => folders.id, { onDelete: "set null" }),
  parentId: uuid("parent_id"),
  title: text("title").notNull().default("Untitled"),
  icon: text("icon"),
  rank: text("rank").notNull().default("a0"),
  visibility: visibilityEnum("visibility").notNull().default("internal"),
  restricted: boolean("restricted").notNull().default(false),
  plainText: text("plain_text").notNull().default(""),
  teamId: uuid("team_id").references(() => teams.id, { onDelete: "set null" }),
  projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
  ownerId: uuid("owner_id").references(() => users.id, { onDelete: "set null" }),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  updatedBy: uuid("updated_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
});

export const docPermissions = pgTable(
  "doc_permissions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    folderId: uuid("folder_id").references(() => folders.id, { onDelete: "cascade" }),
    docId: uuid("doc_id").references(() => docs.id, { onDelete: "cascade" }),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    role: rbacRoleEnum("role").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (table) => ({
    oneTarget: check(
      "doc_permissions_one_target",
      sql`((${table.folderId} is not null)::int + (${table.docId} is not null)::int) = 1`,
    ),
    folderUser: uniqueIndex("doc_permissions_folder_user").on(table.folderId, table.userId).where(sql`${table.folderId} is not null`),
    docUser: uniqueIndex("doc_permissions_doc_user").on(table.docId, table.userId).where(sql`${table.docId} is not null`),
  }),
);

export const docYjsSnapshots = pgTable("doc_yjs_snapshots", {
  docId: uuid("doc_id").primaryKey().references(() => docs.id, { onDelete: "cascade" }),
  state: bytea("state").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
});

export const docComments = pgTable(
  "doc_comments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    docId: uuid("doc_id").notNull().references(() => docs.id, { onDelete: "cascade" }),
    blockId: text("block_id").notNull(),
    authorId: uuid("author_id").references(() => users.id, { onDelete: "set null" }),
    body: text("body").notNull(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true, mode: "date" }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (table) => ({
    docBlock: index("doc_comments_doc_block_idx").on(table.docId, table.blockId),
  }),
);

export const publicSnapshots = pgTable("public_snapshots", {
  id: uuid("id").primaryKey().defaultRandom(),
  targetType: publishTargetEnum("target_type").notNull(),
  docId: uuid("doc_id").references(() => docs.id, { onDelete: "cascade" }),
  slug: text("slug").notNull().unique(),
  title: text("title").notNull(),
  html: text("html").notNull(),
  mdx: text("mdx").notNull(),
  publishedAt: timestamp("published_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  publishedBy: uuid("published_by").references(() => users.id, { onDelete: "set null" }),
});
