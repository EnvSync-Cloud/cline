import { docTextKey, getPubSub, getRedis } from "@cline/cache";
import { publishWorkspace } from "../hooks.js";
import { generateKeyBetween, replaceDocumentPlainText } from "@cline/helpers";
import { and, asc, desc, eq, isNull, or } from "drizzle-orm";
import { getDb, getDbUnpooled } from "../client.js";
import { docYjsSnapshots, docs, folders, projects, users } from "../schema/index.js";
import { normalizeDocProperties, type DocListItem, type DocProperties, type DocRecord } from "../view.js";
import { refreshPublishedDoc } from "./publish.js";
import { syncDocIssueLinks } from "./doc-links.js";
import { noteUsageSoon } from "./usage.js";

async function rememberDocText(docId: string, plainText: string) {
  try {
    const cache = await getRedis();
    await cache.set(docTextKey(docId), plainText, 60 * 60);
    const pubsub = await getPubSub();
    await pubsub.publish("cache:invalidate", docTextKey(docId));
  } catch {
    // Redis is a cache. Postgres remains the source of truth.
  }
}

function toRecord(row: typeof docs.$inferSelect): DocRecord {
  return {
    id: row.id,
    title: row.title,
    updatedAt: row.updatedAt.toISOString(),
    visibility: row.visibility,
    kind: row.kind,
    folderId: row.folderId,
    parentId: row.parentId,
    rank: row.rank,
    restricted: row.restricted,
    plainText: row.plainText,
    icon: row.icon,
    teamId: row.teamId,
    projectId: row.projectId,
    ownerId: row.ownerId,
    properties: normalizeDocProperties(row.properties),
  };
}

export async function listPages(): Promise<DocListItem[]> {
  const db = getDb();
  const rows = await db.select().from(docs).where(eq(docs.kind, "page")).orderBy(desc(docs.updatedAt));
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    updatedAt: row.updatedAt.toISOString(),
    visibility: row.visibility,
  }));
}

export async function getDocById(id: string): Promise<DocRecord | null> {
  const db = getDb();
  const rows = await db.select().from(docs).where(eq(docs.id, id)).limit(1);
  return rows[0] ? toRecord(rows[0]) : null;
}

export async function createPage(input: {
  title: string;
  createdBy?: string | null;
  folderId?: string | null;
  parentId?: string | null;
  teamId?: string | null;
  projectId?: string | null;
  ownerId?: string | null;
  icon?: string | null;
}): Promise<DocRecord> {
  const db = getDb();
  const siblings = await db
    .select({ rank: docs.rank })
    .from(docs)
    .where(
      and(
        eq(docs.kind, "page"),
        input.folderId ? eq(docs.folderId, input.folderId) : isNull(docs.folderId),
        input.parentId ? eq(docs.parentId, input.parentId) : isNull(docs.parentId),
      ),
    )
    .orderBy(desc(docs.rank))
    .limit(1);
  const rank = generateKeyBetween(siblings[0]?.rank ?? null, null);
  const [row] = await db
    .insert(docs)
    .values({
      kind: "page",
      title: input.title,
      rank,
      folderId: input.folderId ?? null,
      parentId: input.parentId ?? null,
      teamId: input.teamId ?? null,
      projectId: input.projectId ?? null,
      ownerId: input.ownerId ?? input.createdBy ?? null,
      icon: input.icon ?? null,
      createdBy: input.createdBy ?? null,
      updatedBy: input.createdBy ?? null,
    })
    .returning();
  if (!row) throw new Error("Failed to create the document");
  noteUsageSoon("documents_created", input.createdBy ?? null);
  return toRecord(row);
}

export async function updateDocProperties(id: string, patch: Partial<DocProperties>, updatedBy?: string | null): Promise<DocRecord | null> {
  const existing = await getDocById(id);
  if (!existing || existing.kind !== "page") return null;
  const next = normalizeDocProperties({ ...existing.properties, ...patch, attendeeIds: patch.attendeeIds ?? existing.properties.attendeeIds });
  const [row] = await getDb()
    .update(docs)
    .set({ properties: next, updatedAt: new Date(), updatedBy: updatedBy ?? null })
    .where(eq(docs.id, id))
    .returning();
  return row ? toRecord(row) : null;
}

export async function deletePage(id: string): Promise<{ id: string; title: string } | null> {
  const existing = await getDocById(id);
  if (!existing) return null;
  if (existing.kind !== "page") throw new Error("Only a standalone document can be deleted.");
  const db = getDb();
  const children = await db.select({ id: docs.id }).from(docs).where(eq(docs.parentId, id)).limit(1);
  if (children.length > 0) throw new Error("Move or delete child documents first.");
  await db.delete(docs).where(eq(docs.id, id));
  void publishWorkspace({ type: "doc.deleted", id });
  return { id: existing.id, title: existing.title };
}

export async function updateDoc(input: { id: string; title?: string; plainText?: string; icon?: string | null; teamId?: string | null; projectId?: string | null; folderId?: string | null; rank?: string; updatedBy?: string | null }): Promise<DocRecord | null> {
  const db = getDb();
  const existing = await getDocById(input.id);
  if (!existing) return null;
  await db.transaction(async (tx) => {
    const patch: Partial<typeof docs.$inferInsert> = { updatedAt: new Date(), updatedBy: input.updatedBy ?? null };
    if (input.title !== undefined) patch.title = input.title;
    if (input.icon !== undefined) patch.icon = input.icon;
    if (input.teamId !== undefined) patch.teamId = input.teamId;
    if (input.projectId !== undefined) patch.projectId = input.projectId;
    if (input.folderId !== undefined) patch.folderId = input.folderId;
    if (input.rank !== undefined) patch.rank = input.rank;
    if (input.plainText !== undefined) {
      patch.plainText = input.plainText;
      const snap = await tx.select().from(docYjsSnapshots).where(eq(docYjsSnapshots.docId, input.id)).limit(1);
      const state = replaceDocumentPlainText(snap[0]?.state ?? null, input.plainText);
      await tx
        .insert(docYjsSnapshots)
        .values({ docId: input.id, state: Buffer.from(state), updatedAt: new Date() })
        .onConflictDoUpdate({
          target: docYjsSnapshots.docId,
          set: { state: Buffer.from(state), updatedAt: new Date() },
        });
    }
    await tx.update(docs).set(patch).where(eq(docs.id, input.id));
  });
  if (input.plainText !== undefined) {
    await rememberDocText(input.id, input.plainText);
    noteUsageSoon("doc_edits", input.updatedBy ?? null);
    await linkIssueKeys(input.id, input.plainText);
  }
  const moved = input.folderId !== undefined || input.rank !== undefined;
  void publishWorkspace({ type: moved ? "doc.moved" : "doc.updated", id: input.id });
  return getDocById(input.id);
}

export async function saveYjsSnapshot(docId: string, state: Uint8Array, plainText: string): Promise<void> {
  const db = getDbUnpooled();
  const buffer = Buffer.from(state);
  await db.transaction(async (tx) => {
    await tx
      .insert(docYjsSnapshots)
      .values({ docId, state: buffer, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: docYjsSnapshots.docId,
        set: { state: buffer, updatedAt: new Date() },
      });
    await tx.update(docs).set({ plainText, updatedAt: new Date() }).where(eq(docs.id, docId));
  });
  await rememberDocText(docId, plainText);
  noteUsageSoon("doc_edits", null);
  await linkIssueKeys(docId, plainText);
}

async function linkIssueKeys(docId: string, plainText: string) {
  try {
    const added = await syncDocIssueLinks(docId, plainText);
    if (added > 0) await refreshPublishedDoc(docId);
  } catch (error) {
    console.error("doc issue link sync failed", error);
  }
}

export async function loadYjsSnapshot(docId: string): Promise<Uint8Array | null> {
  const db = getDbUnpooled();
  const rows = await db.select({ state: docYjsSnapshots.state }).from(docYjsSnapshots).where(eq(docYjsSnapshots.docId, docId)).limit(1);
  const state = rows[0]?.state;
  if (!state) return null;
  return new Uint8Array(state);
}

export async function listDocsForMcp() {
  const db = getDb();
  return db
    .select({
      id: docs.id,
      title: docs.title,
      kind: docs.kind,
      plainText: docs.plainText,
      updatedAt: docs.updatedAt,
    })
    .from(docs)
    .orderBy(asc(docs.title));
}

export type ScopedDoc = {
  id: string;
  title: string;
  icon: string | null;
  teamId: string | null;
  projectId: string | null;
  projectName: string | null;
  folderId: string | null;
  folderName: string | null;
  ownerId: string | null;
  ownerName: string | null;
  ownerEmail: string | null;
  createdAt: string;
  updatedAt: string;
};

export async function listDocsByScope(filter: { teamId?: string | null; projectId?: string | null } = {}): Promise<ScopedDoc[]> {
  const conditions = [eq(docs.kind, "page")];
  if (filter.projectId) conditions.push(eq(docs.projectId, filter.projectId));
  else if (filter.teamId) conditions.push(or(eq(docs.teamId, filter.teamId), eq(projects.teamId, filter.teamId))!);
  const rows = await getDb()
    .select({
      id: docs.id,
      title: docs.title,
      icon: docs.icon,
      teamId: docs.teamId,
      projectId: docs.projectId,
      projectName: projects.name,
      folderId: docs.folderId,
      folderName: folders.name,
      ownerId: docs.ownerId,
      ownerName: users.name,
      ownerEmail: users.email,
      createdAt: docs.createdAt,
      updatedAt: docs.updatedAt,
    })
    .from(docs)
    .leftJoin(projects, eq(docs.projectId, projects.id))
    .leftJoin(folders, eq(docs.folderId, folders.id))
    .leftJoin(users, eq(docs.ownerId, users.id))
    .where(and(...conditions))
    .orderBy(asc(docs.title));
  return rows.map((row) => ({
    ...row,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }));
}
