import { docTextKey, getPubSub, getRedis } from "@cline/cache";
import { generateKeyBetween, replaceDocumentPlainText } from "@cline/helpers";
import { and, asc, desc, eq, isNull } from "drizzle-orm";
import { getDb, getDbUnpooled } from "../client.js";
import { docYjsSnapshots, docs } from "../schema/index.js";
import type { DocListItem, DocRecord } from "../view.js";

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

export async function createPage(input: { title: string; createdBy?: string | null; folderId?: string | null; parentId?: string | null }): Promise<DocRecord> {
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
      createdBy: input.createdBy ?? null,
      updatedBy: input.createdBy ?? null,
    })
    .returning();
  if (!row) throw new Error("Failed to create the document");
  return toRecord(row);
}

export async function updateDoc(input: { id: string; title?: string; plainText?: string; icon?: string | null; updatedBy?: string | null }): Promise<DocRecord | null> {
  const db = getDb();
  const existing = await getDocById(input.id);
  if (!existing) return null;
  await db.transaction(async (tx) => {
    const patch: Partial<typeof docs.$inferInsert> = { updatedAt: new Date(), updatedBy: input.updatedBy ?? null };
    if (input.title !== undefined) patch.title = input.title;
    if (input.icon !== undefined) patch.icon = input.icon;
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
  if (input.plainText !== undefined) await rememberDocText(input.id, input.plainText);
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
