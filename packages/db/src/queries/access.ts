import type { RbacRole } from "@cline/config";
import { and, eq, isNull } from "drizzle-orm";
import { getDb } from "../client.js";
import { docPermissions, docs, folders, users } from "../schema/index.js";
import { normalizeDocProperties, type DocRecord, type FolderRecord, type PermissionRecord } from "../view.js";

function toDoc(row: typeof docs.$inferSelect): DocRecord {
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

function toFolder(row: typeof folders.$inferSelect): FolderRecord {
  return {
    id: row.id,
    parentId: row.parentId,
    name: row.name,
    icon: row.icon,
    rank: row.rank,
    visibility: row.visibility,
    restricted: row.restricted,
    updatedAt: row.updatedAt.toISOString(),
  };
}

type Grant = { docId: string | null; folderId: string | null; role: RbacRole };

function roleFromMemory(docId: string, isAdmin: boolean, docById: Map<string, DocRecord>, folderById: Map<string, FolderRecord>, grants: Grant[]): RbacRole | null {
  if (isAdmin) return "owner";
  const doc = docById.get(docId);
  if (!doc || doc.kind !== "page" && doc.kind !== "issue_description") return null;
  let current: DocRecord | undefined = doc;
  const seen = new Set<string>();
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    const grant = grants.find((item) => item.docId === current?.id);
    if (grant) return grant.role;
    if (current.restricted) return null;
    current = current.parentId ? docById.get(current.parentId) : undefined;
    if (!current) break;
  }
  const start = docById.get(docId);
  let folderId = start?.folderId ?? null;
  const seenFolders = new Set<string>();
  while (folderId && !seenFolders.has(folderId)) {
    seenFolders.add(folderId);
    const grant = grants.find((item) => item.folderId === folderId);
    if (grant) return grant.role;
    const folder = folderById.get(folderId);
    if (!folder) break;
    if (folder.restricted) return null;
    folderId = folder.parentId;
  }
  return "editor";
}

export async function effectiveDocRole(docId: string, userId: string): Promise<RbacRole | null> {
  const db = getDb();
  const [user] = await db.select({ role: users.role }).from(users).where(eq(users.id, userId)).limit(1);
  if (!user) return null;
  if (user.role === "admin") return "owner";
  const allDocs = await db.select().from(docs);
  const allFolders = await db.select().from(folders);
  const permissionRows = await db.select().from(docPermissions).where(eq(docPermissions.userId, userId));
  const docById = new Map(allDocs.map((row) => [row.id, toDoc(row)]));
  const folderById = new Map(allFolders.map((row) => [row.id, toFolder(row)]));
  return roleFromMemory(
    docId,
    false,
    docById,
    folderById,
    permissionRows.map((row) => ({ docId: row.docId, folderId: row.folderId, role: row.role })),
  );
}

export async function listVisibleTree(userId: string) {
  const db = getDb();
  const [user] = await db.select({ role: users.role }).from(users).where(eq(users.id, userId)).limit(1);
  const isAdmin = user?.role === "admin";
  const pageRows = await db.select().from(docs).where(eq(docs.kind, "page"));
  const folderRows = await db.select().from(folders);
  const permissionRows = await db.select().from(docPermissions).where(eq(docPermissions.userId, userId));
  const docById = new Map(pageRows.map((row) => [row.id, toDoc(row)]));
  const folderById = new Map(folderRows.map((row) => [row.id, toFolder(row)]));
  const grants = permissionRows.map((row) => ({ docId: row.docId, folderId: row.folderId, role: row.role }));
  const visibleDocs = pageRows
    .map((row) => toDoc(row))
    .filter((doc) => roleFromMemory(doc.id, Boolean(isAdmin), docById, folderById, grants));
  const visibleDocFolderIds = new Set(visibleDocs.map((doc) => doc.folderId).filter((id): id is string => Boolean(id)));
  const visibleFolders = folderRows.map((row) => toFolder(row)).filter((folder) => {
    if (isAdmin) return true;
    if (visibleDocFolderIds.has(folder.id)) return true;
    const grant = grants.find((item) => item.folderId === folder.id);
    if (grant) return true;
    return !folder.restricted;
  });
  return {
    docs: visibleDocs.sort((a, b) => (a.rank < b.rank ? -1 : a.rank > b.rank ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
    folders: visibleFolders.sort((a, b) => (a.rank < b.rank ? -1 : a.rank > b.rank ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
  };
}

export async function listDocPermissions(docId: string): Promise<PermissionRecord[]> {
  const rows = await getDb().select().from(docPermissions).where(eq(docPermissions.docId, docId));
  return rows.map((row) => ({ id: row.id, folderId: row.folderId, docId: row.docId, userId: row.userId, role: row.role }));
}

export async function listFolderPermissions(folderId: string): Promise<PermissionRecord[]> {
  const rows = await getDb().select().from(docPermissions).where(eq(docPermissions.folderId, folderId));
  return rows.map((row) => ({ id: row.id, folderId: row.folderId, docId: row.docId, userId: row.userId, role: row.role }));
}

export async function setDocPermission(docId: string, userId: string, role: RbacRole | null) {
  const db = getDb();
  if (!role) {
    await db.delete(docPermissions).where(and(eq(docPermissions.docId, docId), eq(docPermissions.userId, userId)));
    return;
  }
  const existing = await db.select().from(docPermissions).where(and(eq(docPermissions.docId, docId), eq(docPermissions.userId, userId))).limit(1);
  if (existing[0]) {
    await db.update(docPermissions).set({ role }).where(eq(docPermissions.id, existing[0].id));
    return;
  }
  await db.insert(docPermissions).values({ docId, userId, role });
}

export async function setFolderPermission(folderId: string, userId: string, role: RbacRole | null) {
  const db = getDb();
  if (!role) {
    await db.delete(docPermissions).where(and(eq(docPermissions.folderId, folderId), eq(docPermissions.userId, userId)));
    return;
  }
  const existing = await db.select().from(docPermissions).where(and(eq(docPermissions.folderId, folderId), eq(docPermissions.userId, userId))).limit(1);
  if (existing[0]) {
    await db.update(docPermissions).set({ role }).where(eq(docPermissions.id, existing[0].id));
    return;
  }
  await db.insert(docPermissions).values({ folderId, userId, role });
}

export async function setDocRestricted(docId: string, restricted: boolean) {
  await getDb().update(docs).set({ restricted, updatedAt: new Date() }).where(eq(docs.id, docId));
}

export async function setFolderRestricted(folderId: string, restricted: boolean) {
  await getDb().update(folders).set({ restricted, updatedAt: new Date() }).where(eq(folders.id, folderId));
}

export async function setFolderIcon(folderId: string, icon: string | null) {
  await getDb().update(folders).set({ icon, updatedAt: new Date() }).where(eq(folders.id, folderId));
}

export async function createFolder(input: { name: string; parentId?: string | null; createdBy?: string | null }) {
  const db = getDb();
  const siblings = await db
    .select({ rank: folders.rank })
    .from(folders)
    .where(input.parentId ? eq(folders.parentId, input.parentId) : isNull(folders.parentId))
    .orderBy(folders.rank);
  const { generateKeyBetween } = await import("@cline/helpers");
  const rank = generateKeyBetween(siblings.at(-1)?.rank ?? null, null);
  const [folder] = await db
    .insert(folders)
    .values({ name: input.name, parentId: input.parentId ?? null, rank, createdBy: input.createdBy ?? null })
    .returning();
  if (!folder) throw new Error("Failed to create the folder");
  return toFolder(folder);
}

async function assertNoDocCycle(docId: string, parentId: string | null) {
  let cursor = parentId;
  const seen = new Set<string>();
  while (cursor) {
    if (cursor === docId || seen.has(cursor)) throw new Error("A page cannot be moved under itself");
    seen.add(cursor);
    const [parent] = await getDb().select({ parentId: docs.parentId }).from(docs).where(eq(docs.id, cursor)).limit(1);
    cursor = parent?.parentId ?? null;
  }
}

async function cascadeDocFolder(rootId: string, folderId: string | null) {
  const db = getDb();
  const rows = await db.select({ id: docs.id, parentId: docs.parentId }).from(docs);
  const children = new Map<string, string[]>();
  for (const row of rows) {
    if (!row.parentId) continue;
    const list = children.get(row.parentId) ?? [];
    list.push(row.id);
    children.set(row.parentId, list);
  }
  const pending = [...(children.get(rootId) ?? [])];
  const seen = new Set<string>();
  while (pending.length > 0) {
    const id = pending.pop();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    await db.update(docs).set({ folderId, updatedAt: new Date() }).where(eq(docs.id, id));
    pending.push(...(children.get(id) ?? []));
  }
}

export async function moveDoc(input: { id: string; folderId: string | null; parentId: string | null; rank: string }) {
  const db = getDb();
  const [current] = await db.select({ id: docs.id, folderId: docs.folderId }).from(docs).where(eq(docs.id, input.id)).limit(1);
  if (!current) throw new Error("Document not found");
  if (!input.rank) throw new Error("A rank is required");
  await assertNoDocCycle(input.id, input.parentId);
  await db
    .update(docs)
    .set({ folderId: input.folderId, parentId: input.parentId, rank: input.rank, updatedAt: new Date() })
    .where(eq(docs.id, input.id));
  if ((current.folderId ?? null) !== (input.folderId ?? null)) await cascadeDocFolder(input.id, input.folderId);
  const { publishWorkspace } = await import("../hooks.js");
  void publishWorkspace({ type: "doc.moved", id: input.id });
}

async function assertNoFolderCycle(folderId: string, parentId: string | null) {
  let cursor = parentId;
  const seen = new Set<string>();
  while (cursor) {
    if (cursor === folderId || seen.has(cursor)) throw new Error("A folder cannot be moved under itself");
    seen.add(cursor);
    const [parent] = await getDb().select({ parentId: folders.parentId }).from(folders).where(eq(folders.id, cursor)).limit(1);
    cursor = parent?.parentId ?? null;
  }
}

/** Persist sibling order. Does not bump `updated_at`, so "recently updated" stays about edits. */
export async function reorderDocRanks(updates: { id: string; rank: string }[]): Promise<void> {
  if (updates.length === 0) return;
  const db = getDb();
  await db.transaction(async (tx) => {
    for (const update of updates) {
      if (!update.rank) throw new Error("A rank is required");
      await tx.update(docs).set({ rank: update.rank }).where(eq(docs.id, update.id));
    }
  });
  const { publishWorkspace } = await import("../hooks.js");
  void publishWorkspace({ type: "doc.moved", id: updates[0]?.id ?? "" });
}

export async function reorderFolderRanks(updates: { id: string; rank: string }[]): Promise<void> {
  if (updates.length === 0) return;
  const db = getDb();
  await db.transaction(async (tx) => {
    for (const update of updates) {
      if (!update.rank) throw new Error("A rank is required");
      await tx.update(folders).set({ rank: update.rank }).where(eq(folders.id, update.id));
    }
  });
  const { publishWorkspace } = await import("../hooks.js");
  void publishWorkspace({ type: "doc.moved", id: updates[0]?.id ?? "" });
}

export async function moveFolder(input: { id: string; parentId: string | null; rank: string }) {
  if (!input.rank) throw new Error("A rank is required");
  await assertNoFolderCycle(input.id, input.parentId);
  await getDb().update(folders).set({ parentId: input.parentId, rank: input.rank, updatedAt: new Date() }).where(eq(folders.id, input.id));
  const { publishWorkspace } = await import("../hooks.js");
  void publishWorkspace({ type: "doc.moved", id: input.id });
}

export async function renameFolder(id: string, name: string) {
  const trimmed = name.trim();
  if (!trimmed) throw new Error("Folder name is required");
  await getDb().update(folders).set({ name: trimmed, updatedAt: new Date() }).where(eq(folders.id, id));
}
