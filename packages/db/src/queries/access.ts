import type { RbacRole } from "@cline/config";
import { and, eq, isNull } from "drizzle-orm";
import { getDb } from "../client.js";
import { docPermissions, docs, folders, users } from "../schema/index.js";
import type { DocRecord, FolderRecord, PermissionRecord } from "../view.js";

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
  };
}

type Grant = { docId: string | null; folderId: string | null; role: RbacRole };

function roleFromMemory(docId: string, userId: string, isAdmin: boolean, docById: Map<string, DocRecord>, folderById: Map<string, FolderRecord>, grants: Grant[]): RbacRole | null {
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
    userId,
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
    .filter((doc) => roleFromMemory(doc.id, userId, Boolean(isAdmin), docById, folderById, grants));
  const visibleDocFolderIds = new Set(visibleDocs.map((doc) => doc.folderId).filter((id): id is string => Boolean(id)));
  const visibleFolders = folderRows.map((row) => toFolder(row)).filter((folder) => {
    if (isAdmin) return true;
    if (visibleDocFolderIds.has(folder.id)) return true;
    const grant = grants.find((item) => item.folderId === folder.id);
    if (grant) return true;
    return !folder.restricted;
  });
  return {
    docs: visibleDocs.sort((a, b) => (a.rank < b.rank ? -1 : 1)),
    folders: visibleFolders.sort((a, b) => (a.rank < b.rank ? -1 : 1)),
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

export async function reorderDoc(id: string, beforeId: string | null, afterId: string | null) {
  const db = getDb();
  const { generateKeyBetween } = await import("@cline/helpers");
  const before = beforeId ? await db.select({ rank: docs.rank }).from(docs).where(eq(docs.id, beforeId)).limit(1) : [];
  const after = afterId ? await db.select({ rank: docs.rank }).from(docs).where(eq(docs.id, afterId)).limit(1) : [];
  const rank = generateKeyBetween(before[0]?.rank ?? null, after[0]?.rank ?? null);
  await db.update(docs).set({ rank, updatedAt: new Date() }).where(eq(docs.id, id));
}

export async function reorderFolder(id: string, beforeId: string | null, afterId: string | null) {
  const db = getDb();
  const { generateKeyBetween } = await import("@cline/helpers");
  const before = beforeId ? await db.select({ rank: folders.rank }).from(folders).where(eq(folders.id, beforeId)).limit(1) : [];
  const after = afterId ? await db.select({ rank: folders.rank }).from(folders).where(eq(folders.id, afterId)).limit(1) : [];
  const rank = generateKeyBetween(before[0]?.rank ?? null, after[0]?.rank ?? null);
  await db.update(folders).set({ rank, updatedAt: new Date() }).where(eq(folders.id, id));
}
