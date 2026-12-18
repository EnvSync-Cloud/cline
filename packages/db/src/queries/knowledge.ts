import { and, asc, desc, eq, inArray, isNull, lte } from "drizzle-orm";
import { getDb } from "../client.js";
import { initiatives } from "../schema/initiatives.js";
import { issues } from "../schema/issues.js";
import { indexRuns, knowledgeChunks, knowledgeConfig, knowledgeDirty } from "../schema/knowledge.js";
import { projects } from "../schema/projects.js";
import { releases } from "../schema/releases.js";
import { docs } from "../schema/docs.js";

export const KNOWLEDGE_SOURCE_TYPES = ["doc", "issue", "release", "project", "initiative"] as const;
export type KnowledgeSourceType = (typeof KNOWLEDGE_SOURCE_TYPES)[number];

export type KnowledgeDocument = {
  sourceType: KnowledgeSourceType;
  sourceId: string;
  title: string;
  body: string;
  comments: string;
  visibility: "internal" | "public";
  restricted: boolean;
  publicOnRoadmap: boolean;
  trashed: boolean;
  released: boolean;
  teamId: string | null;
  projectId: string | null;
  updatedAt: string;
  deleted: boolean;
};

export type KnowledgeDirtyRow = {
  sourceType: KnowledgeSourceType;
  sourceId: string;
  reason: "upsert" | "delete";
  createdAt: string;
};

export type KnowledgeConfigRecord = {
  host: string;
  keyEnc: string | null;
  model: string;
  embeddingUserId: string | null;
  includeComments: boolean;
  includeRestricted: boolean;
  dimensions: number | null;
};

export type IndexRunRecord = {
  id: string;
  mode: string;
  model: string;
  status: string;
  chunks: number;
  deleted: number;
  sources: number;
  includeComments: boolean;
  includeRestricted: boolean;
  dimensions: number | null;
  error: string | null;
  startedAt: string;
  finishedAt: string | null;
};

export type KnowledgeChunkRow = {
  vectorId: string;
  namespace: string;
  contentHash: string;
  model: string;
};

function stamp(value: Date | null | undefined): string {
  return value ? value.toISOString() : new Date(0).toISOString();
}

function tombstone(sourceType: KnowledgeSourceType, sourceId: string): KnowledgeDocument {
  return {
    sourceType,
    sourceId,
    title: "",
    body: "",
    comments: "",
    visibility: "internal",
    restricted: false,
    publicOnRoadmap: false,
    trashed: false,
    released: false,
    teamId: null,
    projectId: null,
    updatedAt: new Date(0).toISOString(),
    deleted: true,
  };
}

function isSourceType(value: string): value is KnowledgeSourceType {
  return (KNOWLEDGE_SOURCE_TYPES as readonly string[]).includes(value);
}

async function configRow() {
  const [row] = await getDb().select().from(knowledgeConfig).where(eq(knowledgeConfig.id, 1)).limit(1);
  return row ?? null;
}

export async function getKnowledgeConfig(): Promise<KnowledgeConfigRecord> {
  const row = await configRow();
  return {
    host: row?.pineconeHost ?? "",
    keyEnc: row?.pineconeKeyEnc ?? null,
    model: row?.embeddingModel ?? "",
    embeddingUserId: row?.embeddingUserId ?? null,
    includeComments: row?.includeComments ?? false,
    includeRestricted: row?.includeRestricted ?? false,
    dimensions: row?.dimensions ?? null,
  };
}

export async function saveKnowledgeConfig(input: {
  host: string;
  keyEnc?: string | null;
  model: string;
  embeddingUserId: string | null;
  includeComments: boolean;
  includeRestricted: boolean;
}): Promise<void> {
  const db = getDb();
  const existing = await configRow();
  const pineconeKeyEnc = input.keyEnc === undefined ? (existing?.pineconeKeyEnc ?? null) : input.keyEnc;
  const values = {
    pineconeHost: input.host,
    pineconeKeyEnc,
    embeddingModel: input.model,
    embeddingUserId: input.embeddingUserId,
    includeComments: input.includeComments,
    includeRestricted: input.includeRestricted,
    updatedAt: new Date(),
  };
  if (!existing) {
    await db.insert(knowledgeConfig).values({ id: 1, ...values });
    return;
  }
  await db.update(knowledgeConfig).set(values).where(eq(knowledgeConfig.id, 1));
}

export async function setKnowledgeDimensions(dimensions: number): Promise<void> {
  await getDb().update(knowledgeConfig).set({ dimensions, updatedAt: new Date() }).where(eq(knowledgeConfig.id, 1));
}

function toRun(row: typeof indexRuns.$inferSelect): IndexRunRecord {
  return {
    id: row.id,
    mode: row.mode,
    model: row.model,
    status: row.status,
    chunks: row.chunkCount,
    deleted: row.deletedCount,
    sources: row.sourceCount,
    includeComments: row.includeComments,
    includeRestricted: row.includeRestricted,
    dimensions: row.dimensions,
    error: row.error,
    startedAt: stamp(row.startedAt),
    finishedAt: row.finishedAt ? row.finishedAt.toISOString() : null,
  };
}

export async function latestIndexRun(): Promise<IndexRunRecord | null> {
  const [row] = await getDb().select().from(indexRuns).orderBy(desc(indexRuns.startedAt)).limit(1);
  return row ? toRun(row) : null;
}

export async function latestSuccessfulIndexRun(): Promise<IndexRunRecord | null> {
  const [row] = await getDb().select().from(indexRuns).where(eq(indexRuns.status, "ok")).orderBy(desc(indexRuns.startedAt)).limit(1);
  return row ? toRun(row) : null;
}

export async function startIndexRun(input: { mode: string; model: string; includeComments: boolean; includeRestricted: boolean }): Promise<string> {
  const [row] = await getDb()
    .insert(indexRuns)
    .values({
      mode: input.mode,
      model: input.model,
      status: "running",
      includeComments: input.includeComments,
      includeRestricted: input.includeRestricted,
    })
    .returning({ id: indexRuns.id });
  if (!row) throw new Error("Could not record the index run.");
  return row.id;
}

export async function finishIndexRun(id: string, patch: { status: "ok" | "error"; chunks: number; deleted: number; sources: number; dimensions: number | null; error: string | null }): Promise<void> {
  await getDb()
    .update(indexRuns)
    .set({
      status: patch.status,
      chunkCount: patch.chunks,
      deletedCount: patch.deleted,
      sourceCount: patch.sources,
      dimensions: patch.dimensions,
      error: patch.error,
      finishedAt: new Date(),
    })
    .where(eq(indexRuns.id, id));
}

export async function liveIssueIds(ids: string[]): Promise<string[]> {
  if (ids.length === 0) return [];
  const rows = await getDb().select({ id: issues.id }).from(issues).where(and(inArray(issues.id, ids), isNull(issues.trashedAt)));
  return rows.map((row) => row.id);
}

export async function listKnowledgeDirty(limit = 40): Promise<KnowledgeDirtyRow[]> {
  const rows = await getDb().select().from(knowledgeDirty).orderBy(asc(knowledgeDirty.createdAt)).limit(limit);
  return rows.flatMap((row) => {
    if (!isSourceType(row.sourceType)) return [];
    return [{ sourceType: row.sourceType, sourceId: row.sourceId, reason: row.reason === "delete" ? "delete" : "upsert", createdAt: stamp(row.createdAt) }];
  });
}

export async function clearKnowledgeDirty(rows: { sourceType: string; sourceId: string; createdAt: string }[]): Promise<void> {
  const db = getDb();
  for (const row of rows) {
    await db.delete(knowledgeDirty).where(and(eq(knowledgeDirty.sourceType, row.sourceType), eq(knowledgeDirty.sourceId, row.sourceId), lte(knowledgeDirty.createdAt, new Date(row.createdAt))));
  }
}

export async function listKnowledgeChunks(sourceType: string, sourceId: string): Promise<KnowledgeChunkRow[]> {
  const rows = await getDb()
    .select({ vectorId: knowledgeChunks.vectorId, namespace: knowledgeChunks.namespace, contentHash: knowledgeChunks.contentHash, model: knowledgeChunks.model })
    .from(knowledgeChunks)
    .where(and(eq(knowledgeChunks.sourceType, sourceType), eq(knowledgeChunks.sourceId, sourceId)));
  return rows;
}

export async function replaceKnowledgeChunks(sourceType: string, sourceId: string, rows: { vectorId: string; namespace: string; contentHash: string; model: string }[]): Promise<void> {
  const db = getDb();
  await db.delete(knowledgeChunks).where(and(eq(knowledgeChunks.sourceType, sourceType), eq(knowledgeChunks.sourceId, sourceId)));
  if (rows.length === 0) return;
  await db.insert(knowledgeChunks).values(rows.map((row) => ({ ...row, sourceType, sourceId })));
}

export async function listKnowledgeChunkSources(): Promise<{ sourceType: KnowledgeSourceType; sourceId: string }[]> {
  const rows = await getDb().selectDistinct({ sourceType: knowledgeChunks.sourceType, sourceId: knowledgeChunks.sourceId }).from(knowledgeChunks);
  return rows.flatMap((row) => (isSourceType(row.sourceType) ? [{ sourceType: row.sourceType, sourceId: row.sourceId }] : []));
}

async function docDocuments(ids?: string[]): Promise<KnowledgeDocument[]> {
  if (ids && ids.length === 0) return [];
  const rows = await getDb()
    .select({
      id: docs.id,
      title: docs.title,
      plainText: docs.plainText,
      visibility: docs.visibility,
      restricted: docs.restricted,
      teamId: docs.teamId,
      projectId: docs.projectId,
      updatedAt: docs.updatedAt,
      kind: docs.kind,
    })
    .from(docs)
    .where(ids ? and(eq(docs.kind, "page"), inArray(docs.id, ids)) : eq(docs.kind, "page"));
  return rows.map((row) => ({
    sourceType: "doc" as const,
    sourceId: row.id,
    title: row.title,
    body: row.plainText,
    comments: "",
    visibility: row.visibility === "public" ? "public" : "internal",
    restricted: row.restricted,
    publicOnRoadmap: false,
    trashed: false,
    released: false,
    teamId: row.teamId,
    projectId: row.projectId,
    updatedAt: stamp(row.updatedAt),
    deleted: false,
  }));
}

async function issueDocuments(ids?: string[]): Promise<KnowledgeDocument[]> {
  if (ids && ids.length === 0) return [];
  const columns = {
    id: issues.id,
    title: issues.title,
    description: issues.description,
    commentText: issues.commentText,
    teamId: issues.teamId,
    projectId: issues.projectId,
    trashedAt: issues.trashedAt,
    publicOnRoadmap: issues.publicOnRoadmap,
    updatedAt: issues.updatedAt,
  };
  const rows = ids
    ? await getDb().select(columns).from(issues).where(inArray(issues.id, ids))
    : await getDb().select(columns).from(issues);
  return rows.map((row) => ({
    sourceType: "issue" as const,
    sourceId: row.id,
    title: row.title,
    body: row.description,
    comments: row.commentText,
    visibility: "internal",
    restricted: false,
    publicOnRoadmap: row.publicOnRoadmap,
    trashed: Boolean(row.trashedAt),
    released: false,
    teamId: row.teamId,
    projectId: row.projectId,
    updatedAt: stamp(row.updatedAt),
    deleted: false,
  }));
}

async function releaseDocuments(ids?: string[]): Promise<KnowledgeDocument[]> {
  if (ids && ids.length === 0) return [];
  const columns = { id: releases.id, name: releases.name, version: releases.version, notesMd: releases.notesMd, status: releases.status, createdAt: releases.createdAt };
  const rows = ids ? await getDb().select(columns).from(releases).where(inArray(releases.id, ids)) : await getDb().select(columns).from(releases);
  return rows.map((row) => ({
    sourceType: "release" as const,
    sourceId: row.id,
    title: row.version ? `${row.name} ${row.version}` : row.name,
    body: row.notesMd,
    comments: "",
    visibility: "internal",
    restricted: false,
    publicOnRoadmap: false,
    trashed: false,
    released: row.status === "released" || row.status === "archived",
    teamId: null,
    projectId: null,
    updatedAt: stamp(row.createdAt),
    deleted: false,
  }));
}

async function projectDocuments(ids?: string[]): Promise<KnowledgeDocument[]> {
  if (ids && ids.length === 0) return [];
  const columns = { id: projects.id, name: projects.name, summary: projects.summary, publicOnRoadmap: projects.publicOnRoadmap, teamId: projects.teamId, updatedAt: projects.updatedAt };
  const rows = ids ? await getDb().select(columns).from(projects).where(inArray(projects.id, ids)) : await getDb().select(columns).from(projects);
  return rows.map((row) => ({
    sourceType: "project" as const,
    sourceId: row.id,
    title: row.name,
    body: row.summary,
    comments: "",
    visibility: "internal",
    restricted: false,
    publicOnRoadmap: row.publicOnRoadmap,
    trashed: false,
    released: false,
    teamId: row.teamId,
    projectId: row.id,
    updatedAt: stamp(row.updatedAt),
    deleted: false,
  }));
}

async function initiativeDocuments(ids?: string[]): Promise<KnowledgeDocument[]> {
  if (ids && ids.length === 0) return [];
  const columns = { id: initiatives.id, name: initiatives.name, description: initiatives.description, publicOnRoadmap: initiatives.publicOnRoadmap, updatedAt: initiatives.updatedAt };
  const rows = ids ? await getDb().select(columns).from(initiatives).where(inArray(initiatives.id, ids)) : await getDb().select(columns).from(initiatives);
  return rows.map((row) => ({
    sourceType: "initiative" as const,
    sourceId: row.id,
    title: row.name,
    body: row.description,
    comments: "",
    visibility: "internal",
    restricted: false,
    publicOnRoadmap: row.publicOnRoadmap,
    trashed: false,
    released: false,
    teamId: null,
    projectId: null,
    updatedAt: stamp(row.updatedAt),
    deleted: false,
  }));
}

const LOADERS = {
  doc: docDocuments,
  issue: issueDocuments,
  release: releaseDocuments,
  project: projectDocuments,
  initiative: initiativeDocuments,
} as const;

export async function loadKnowledgeCorpus(): Promise<KnowledgeDocument[]> {
  const groups = await Promise.all(KNOWLEDGE_SOURCE_TYPES.map((type) => LOADERS[type]()));
  return groups.flat();
}

export async function loadDirtyKnowledgeDocuments(rows: KnowledgeDirtyRow[]): Promise<{ documents: KnowledgeDocument[]; claimed: KnowledgeDirtyRow[] }> {
  const claimed = rows.filter((row) => isSourceType(row.sourceType));
  const documents: KnowledgeDocument[] = [];
  for (const type of KNOWLEDGE_SOURCE_TYPES) {
    const group = claimed.filter((row) => row.sourceType === type);
    const upserts = group.filter((row) => row.reason === "upsert");
    const loaded = await LOADERS[type](upserts.map((row) => row.sourceId));
    const found = new Set(loaded.map((doc) => doc.sourceId));
    for (const row of group) {
      if (row.reason === "delete" || !found.has(row.sourceId)) documents.push(tombstone(type, row.sourceId));
    }
    documents.push(...loaded);
  }
  return { documents, claimed };
}
