"use server";

import type { RbacRole } from "@cline/config";
import {
  createDocComment,
  createFolder,
  addDocLink,
  createPage,
  deletePage,
  deleteFolder,
  effectiveDocRole,
  listFolderPermissions,
  moveDoc,
  moveFolder,
  reorderDocRanks,
  reorderFolderRanks,
  publishDocSnapshot,
  refreshPublishedDoc,
  renameFolder,
  resolveDocComment,
  setDocPermission,
  setDocRestricted,
  setFolderIcon,
  setFolderPermission,
  setFolderRestricted,
  getDocById,
  dismissRelation,
  getIssueByKey,
  removeDocLink,
  unpublishDoc,
  saveYjsSnapshot,
  updateDoc,
  updateDocProperties,
  type DocLinkTarget,
  type DocProperties,
  type DocRecord,
} from "@cline/db";
import { extractPlainText } from "@cline/helpers";
import { revalidatePath } from "next/cache";
import { captureServerEvent } from "../analytics/server";
import { getSession } from "../auth";
import { actor, actorId, audit } from "../action-context";

async function requireDocRole(docId: string, minimum: RbacRole) {
  const userId = await actorId();
  const role = await effectiveDocRole(docId, userId);
  const rank: Record<RbacRole, number> = { viewer: 1, commenter: 2, editor: 3, owner: 4 };
  if (!role || rank[role] < rank[minimum]) throw new Error("You do not have access to this document");
  return { userId, role };
}

export async function deleteDocAction(id: string) {
  const user = await actor();
  const role = await effectiveDocRole(id, user.id);
  if (user.role !== "admin" && role !== "owner") throw new Error("Only the owner can delete this document.");
  const existing = await getDocById(id);
  const removed = await deletePage(id);
  if (!removed) throw new Error("Document not found.");
  await audit("doc.deleted", "doc", id, { title: removed.title });
  revalidatePath("/docs");
  return { id: removed.id, title: removed.title, folderId: existing?.folderId ?? null };
}

export async function updateDocPropertiesAction(id: string, patch: Partial<DocProperties>) {
  const { userId } = await requireDocRole(id, "editor");
  const doc = await updateDocProperties(id, patch, userId);
  if (!doc) throw new Error("Document not found.");
  await audit("doc.properties", "doc", id, {});
  revalidatePath(`/docs/${id}`);
  return doc.properties;
}

export async function addDocLinkAction(docId: string, targetType: DocLinkTarget, targetId: string) {
  await requireDocRole(docId, "editor");
  let id = targetId.trim();
  if (targetType === "issue" && !/^[0-9a-f-]{36}$/i.test(id)) {
    const issue = await getIssueByKey(id);
    if (!issue) throw new Error("No issue matches that key.");
    id = issue.id;
  }
  const link = await addDocLink(docId, targetType, id);
  if (!link) throw new Error("Could not save that relation.");
  await refreshPublishedDoc(docId);
  await audit("doc.linked", "doc", docId, { targetType, targetId: id });
  revalidatePath(`/docs/${docId}`);
  return link;
}

export async function removeDocLinkAction(docId: string, linkId: string) {
  await requireDocRole(docId, "editor");
  await removeDocLink(docId, linkId);
  await refreshPublishedDoc(docId);
  await audit("doc.unlinked", "doc", docId, { linkId });
  revalidatePath(`/docs/${docId}`);
}

export async function dismissRelationAction(docId: string, targetType: DocLinkTarget, targetId: string) {
  await requireDocRole(docId, "editor");
  if (!/^[0-9a-f-]{36}$/i.test(targetId)) throw new Error("Unknown related item.");
  await dismissRelation("doc", docId, targetType, targetId);
  revalidatePath(`/docs/${docId}`);
}

export async function createMeetingNoteAction(): Promise<DocRecord> {
  const user = await actor();
  const doc = await createPage({ title: "Meeting note", createdBy: user.id, ownerId: user.id });
  const today = new Date().toISOString().slice(0, 10);
  await updateDocProperties(doc.id, { date: today, status: "draft", attendeeIds: [user.id], context: "" }, user.id);
  await audit("doc.created", "doc", doc.id, { title: doc.title, meeting: true });
  revalidatePath("/docs");
  return doc;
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

export async function deleteFolderAction(id: string, force = false) {
  await actorId();
  const removed = await deleteFolder(id, { force });
  if (!removed) throw new Error("Folder not found.");
  await audit("folder.deleted", "folder", removed.id, { name: removed.name, force });
  revalidatePath("/docs");
  return removed;
}

export async function reorderDocsAction(id: string, updates: { id: string; rank: string }[]) {
  if (updates.length === 0) return;
  await requireDocRole(id, "editor");
  await reorderDocRanks(updates);
  revalidatePath("/docs");
}

export async function reorderFoldersAction(updates: { id: string; rank: string }[]) {
  if (updates.length === 0) return;
  await actorId();
  await reorderFolderRanks(updates);
  revalidatePath("/docs");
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

