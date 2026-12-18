import { boolean, integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { users } from "./auth.js";

export const knowledgeConfig = pgTable("knowledge_config", {
  id: integer("id").primaryKey().default(1),
  pineconeKeyEnc: text("pinecone_key_enc"),
  pineconeHost: text("pinecone_host").notNull().default(""),
  embeddingModel: text("embedding_model").notNull().default(""),
  embeddingUserId: uuid("embedding_user_id").references(() => users.id, { onDelete: "set null" }),
  includeComments: boolean("include_comments").notNull().default(false),
  includeRestricted: boolean("include_restricted").notNull().default(false),
  dimensions: integer("dimensions"),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
});

export const knowledgeDirty = pgTable("knowledge_dirty", {
  sourceType: text("source_type").notNull(),
  sourceId: uuid("source_id").notNull(),
  reason: text("reason").notNull().default("upsert"),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
});

export const indexRuns = pgTable("index_runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  mode: text("mode").notNull(),
  model: text("model").notNull().default(""),
  status: text("status").notNull(),
  chunkCount: integer("chunk_count").notNull().default(0),
  deletedCount: integer("deleted_count").notNull().default(0),
  sourceCount: integer("source_count").notNull().default(0),
  includeComments: boolean("include_comments").notNull().default(false),
  includeRestricted: boolean("include_restricted").notNull().default(false),
  dimensions: integer("dimensions"),
  error: text("error"),
  startedAt: timestamp("started_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true, mode: "date" }),
});

export const knowledgeChunks = pgTable("knowledge_chunks", {
  vectorId: text("vector_id").primaryKey(),
  sourceType: text("source_type").notNull(),
  sourceId: uuid("source_id").notNull(),
  namespace: text("namespace").notNull(),
  contentHash: text("content_hash").notNull(),
  model: text("model").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
});
