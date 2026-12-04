"use server";

import type { RbacRole } from "@cline/config";
import {
  createDocComment,
  createFolder,
  createPage,
  effectiveDocRole,
  listFolderPermissions,
  moveDoc,
  moveFolder,
  publishDocSnapshot,
  renameFolder,
  resolveDocComment,
  setDocPermission,
  setDocRestricted,
  setFolderIcon,
  setFolderPermission,
  setFolderRestricted,
  unpublishDoc,
  saveYjsSnapshot,
  updateDoc,
  type DocRecord,
} from "@cline/db";
import { extractPlainText } from "@cline/helpers";
import { revalidatePath } from "next/cache";
import { captureServerEvent } from "../analytics/server";
import { getSession } from "../auth";
import { actorId, audit } from "../action-context";

async function requireDocRole(docId: string, minimum: RbacRole) {
  const userId = await actorId();
  const role = await effectiveDocRole(docId, userId);
  const rank: Record<RbacRole, number> = { viewer: 1, commenter: 2, editor: 3, owner: 4 };
  if (!role || rank[role] < rank[minimum]) throw new Error("You do not have access to this document");
  return { userId, role };
}

export async function createDocAction(
  title: string,
  folderId?: string | null,
  parentId?: string | null,
  scope?: { teamId?: string | null; projectId?: string | null; icon?: string | null },
): Promise<DocRecord> {
  const createdBy = await actorId();
  const doc = await createPage({
    title: title.trim() || "Untitled",
    createdBy,
    folderId: folderId ?? null,
    parentId: parentId ?? null,
    teamId: scope?.teamId ?? null,
    projectId: scope?.projectId ?? null,
    icon: scope?.icon ?? null,
  });
  await audit("doc.created", "doc", doc.id, { title: doc.title });
  revalidatePath("/docs");
  return doc;
}

export async function createFolderAction(name: string, parentId?: string | null) {
  const createdBy = await actorId();
  const folder = await createFolder({ name: name.trim() || "Untitled", parentId: parentId ?? null, createdBy });
  await audit("folder.created", "folder", folder.id, { name: folder.name });
  revalidatePath("/docs");
  return folder;
}

export async function saveDocSnapshotAction(docId: string, stateBase64: string) {
  await requireDocRole(docId, "editor");
  const bytes = Buffer.from(stateBase64, "base64");
  if (bytes.byteLength === 0 || bytes.byteLength > 8_000_000) throw new Error("Snapshot is empty or too large");
  const state = new Uint8Array(bytes);
  await saveYjsSnapshot(docId, state, extractPlainText(state));
}

export async function moveDocAction(input: { id: string; folderId: string | null; parentId: string | null; rank: string }) {
  await requireDocRole(input.id, "editor");
  await moveDoc(input);
  revalidatePath("/docs");
}

export async function moveFolderAction(input: { id: string; parentId: string | null; rank: string }) {
  await actorId();
  await moveFolder(input);
  revalidatePath("/docs");
}

export async function renameFolderAction(id: string, name: string) {
  await actorId();
  await renameFolder(id, name);
  revalidatePath("/docs");
}

export async function setDocPermissionAction(docId: string, userId: string, role: RbacRole | null) {
  await requireDocRole(docId, "owner");
  await setDocPermission(docId, userId, role);
  await audit("permission.changed", "doc", docId, { userId, role });
  revalidatePath(`/docs/${docId}`);
}

async function requireFolderOwner(folderId: string) {
  const session = await getSession();
  if (!session) throw new Error("You need a session before changing the workspace.");
  if (session.user.role === "admin") return session.user.id;
  const permissions = await listFolderPermissions(folderId);
  if (!permissions.some((permission) => permission.userId === session.user.id && permission.role === "owner")) {
    throw new Error("Only a folder owner can change access");
  }
  return session.user.id;
}

export async function setFolderPermissionAction(folderId: string, userId: string, role: RbacRole | null) {
  await requireFolderOwner(folderId);
  await setFolderPermission(folderId, userId, role);
  await audit("permission.changed", "folder", folderId, { userId, role });
  revalidatePath("/docs");
}

export async function setDocRestrictedAction(docId: string, restricted: boolean) {
  await requireDocRole(docId, "owner");
  await setDocRestricted(docId, restricted);
  await audit("permission.changed", "doc", docId, { restricted });
  revalidatePath(`/docs/${docId}`);
}

export async function setFolderRestrictedAction(folderId: string, restricted: boolean) {
  await requireFolderOwner(folderId);
  await setFolderRestricted(folderId, restricted);
  revalidatePath("/docs");
}

export async function createCommentAction(docId: string, blockId: string, body: string, excerpt?: string) {
  const { userId } = await requireDocRole(docId, "commenter");
  const id = await createDocComment({ docId, blockId, body: body.trim(), authorId: userId, excerpt });
  await audit("comment.created", "doc", docId, { commentId: id, blockId });
  revalidatePath(`/docs/${docId}`);
}

export async function resolveCommentAction(docId: string, commentId: string, resolved: boolean) {
  await requireDocRole(docId, "commenter");
  await resolveDocComment(commentId, resolved);
  revalidatePath(`/docs/${docId}`);
}

export async function publishDocAction(docId: string) {
  const { userId } = await requireDocRole(docId, "editor");
  const slug = await publishDocSnapshot(docId, userId);
  await audit("doc.published", "doc", docId, { slug });
  revalidatePath(`/docs/${docId}`);
  return slug;
}

export async function unpublishDocAction(docId: string) {
  await requireDocRole(docId, "editor");
  await unpublishDoc(docId);
  await audit("doc.unpublished", "doc", docId);
  revalidatePath(`/docs/${docId}`);
}

export async function updateDocTitleAction(id: string, title: string) {
  const { userId } = await requireDocRole(id, "editor");
  const doc = await updateDoc({ id, title, updatedBy: userId });
  captureServerEvent(userId, "doc_edited", { docId: id, field: "title" });
  revalidatePath("/docs");
  revalidatePath(`/docs/${id}`);
  return doc;
}

export async function updateDocIconAction(id: string, icon: string | null) {
  const { userId } = await requireDocRole(id, "editor");
  const doc = await updateDoc({ id, icon, updatedBy: userId });
  captureServerEvent(userId, "doc_edited", { docId: id, field: "icon" });
  revalidatePath("/docs");
  revalidatePath(`/docs/${id}`);
  return doc;
}

export async function updateFolderIconAction(id: string, icon: string | null) {
  await actorId();
  await setFolderIcon(id, icon);
  revalidatePath("/docs");
}

export async function updateDocScopeAction(id: string, teamId: string | null) {
  const { userId } = await requireDocRole(id, "editor");
  const doc = await updateDoc({ id, teamId, projectId: null, updatedBy: userId });
  captureServerEvent(userId, "doc_edited", { docId: id, field: "scope" });
  revalidatePath("/docs");
  revalidatePath(`/docs/${id}`);
  return doc;
}

