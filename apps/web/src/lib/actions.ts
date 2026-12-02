"use server";

import type { WorkflowState } from "@cline/config";
import type { RbacRole } from "@cline/config";
import {
  createBoard,
  createCycle,
  createDocComment,
  createFolder,
  createIssue,
  createLabel,
  createPage,
  createProject,
  createTeam,
  createView,
  effectiveDocRole,
  getBoardData,
  getIssueById,
  listFolderPermissions,
  moveDoc,
  moveFolder,
  moveIssue,
  publishBoardSnapshot,
  publishDocSnapshot,
  renameFolder,
  reorderDoc,
  reorderFolder,
  resolveDocComment,
  setDocPermission,
  setDocRestricted,
  setFolderIcon,
  setFolderPermission,
  setFolderRestricted,
  searchWorkspace,
  setIssueLabels,
  unpublishDoc,
  updateDoc,
  updateIssue,
  type BoardIssue,
  type DocRecord,
} from "@cline/db";
import { recordAudit } from "@cline/integrations";
import { revalidatePath } from "next/cache";
import { getSession } from "./auth";

async function actorId(): Promise<string> {
  const session = await getSession();
  if (!session) throw new Error("You need a session before changing the workspace.");
  return session.user.id;
}

async function audit(action: string, entityType: string, entityId: string | null, metadata?: Record<string, unknown>) {
  try {
    await recordAudit({ actorId: await actorId(), action, entityType, entityId, metadata });
  } catch (error) {
    console.error("[audit]", error instanceof Error ? error.message : error);
  }
}

export async function loadBoard() {
  return getBoardData();
}

export async function getIssueAction(id: string) {
  await actorId();
  return getIssueById(id);
}

export async function searchWorkspaceAction(query: string) {
  const userId = await actorId();
  return searchWorkspace(query, userId);
}

export async function createIssueAction(input: {
  title?: string;
  state?: WorkflowState;
  boardId?: string | null;
  teamId?: string | null;
  projectId?: string | null;
}): Promise<BoardIssue> {
  const createdBy = await actorId();
  const issue = await createIssue({
    title: input.title?.trim() || "Untitled",
    state: input.state,
    createdBy,
    boardId: input.boardId,
    teamId: input.teamId,
    projectId: input.projectId,
  });
  await audit("issue.created", "issue", issue.id, { state: issue.state, number: issue.number });
  revalidatePath("/");
  return issue;
}

export async function moveIssueAction(input: { id: string; state: WorkflowState; beforeId: string | null; afterId: string | null }) {
  await actorId();
  const issue = await moveIssue(input);
  await audit("issue.state_changed", "issue", input.id, { state: input.state });
  revalidatePath("/");
  return issue;
}

export async function updateIssueAction(input: {
  id: string;
  title?: string;
  state?: WorkflowState;
  cycleId?: string | null;
  assigneeId?: string | null;
  points?: number | null;
  priority?: string | null;
  description?: string;
  boardId?: string | null;
  teamId?: string | null;
  projectId?: string | null;
}) {
  await actorId();
  const issue = await updateIssue(input);
  await audit("issue.updated", "issue", input.id, { fields: Object.keys(input).filter((key) => key !== "id") });
  revalidatePath("/");
  return issue;
}

export async function setIssueLabelsAction(issueId: string, labelIds: string[]) {
  await actorId();
  const issue = await setIssueLabels(issueId, labelIds);
  revalidatePath("/");
  return issue;
}

export async function createCycleAction(name: string) {
  await actorId();
  const cycle = await createCycle({ name });
  revalidatePath("/");
  return cycle;
}

export async function createLabelAction(name: string) {
  await actorId();
  const label = await createLabel({ name });
  revalidatePath("/");
  return label;
}

export async function createTeamAction(input: { name: string; key: string }) {
  await actorId();
  const team = await createTeam(input);
  revalidatePath("/");
  return team;
}

export async function createBoardAction(input: { name: string; teamId?: string | null }) {
  await actorId();
  const board = await createBoard(input);
  revalidatePath("/");
  return board;
}

export async function createProjectAction(input: {
  name: string;
  summary?: string;
  teamId?: string | null;
  leadId?: string | null;
  status?: string;
  priority?: string;
  targetDate?: string | null;
}) {
  await actorId();
  const project = await createProject(input);
  revalidatePath("/projects");
  revalidatePath("/");
  return project;
}

export async function createViewAction(input: {
  name: string;
  boardId?: string | null;
  teamId?: string | null;
  projectId?: string | null;
  assigneeId?: string | null;
  state?: WorkflowState | null;
}) {
  const createdBy = await actorId();
  const view = await createView({ ...input, createdBy });
  revalidatePath("/");
  revalidatePath("/views");
  return view;
}

async function requireDocRole(docId: string, minimum: RbacRole) {
  const userId = await actorId();
  const role = await effectiveDocRole(docId, userId);
  const rank: Record<RbacRole, number> = { viewer: 1, commenter: 2, editor: 3, owner: 4 };
  if (!role || rank[role] < rank[minimum]) throw new Error("You do not have access to this document");
  return { userId, role };
}

export async function createDocAction(title: string, folderId?: string | null, parentId?: string | null): Promise<DocRecord> {
  const createdBy = await actorId();
  const doc = await createPage({ title: title.trim() || "Untitled", createdBy, folderId: folderId ?? null, parentId: parentId ?? null });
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

export async function reorderDocAction(id: string, beforeId: string | null, afterId: string | null) {
  await requireDocRole(id, "editor");
  await reorderDoc(id, beforeId, afterId);
  revalidatePath("/docs");
}

export async function reorderFolderAction(id: string, beforeId: string | null, afterId: string | null) {
  await actorId();
  await reorderFolder(id, beforeId, afterId);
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

export async function publishBoardAction() {
  const userId = await actorId();
  const slug = await publishBoardSnapshot(userId);
  await audit("board.published", "board", slug);
  return slug;
}

export async function updateDocTitleAction(id: string, title: string) {
  const { userId } = await requireDocRole(id, "editor");
  const doc = await updateDoc({ id, title, updatedBy: userId });
  revalidatePath("/docs");
  revalidatePath(`/docs/${id}`);
  return doc;
}

export async function updateDocIconAction(id: string, icon: string | null) {
  const { userId } = await requireDocRole(id, "editor");
  const doc = await updateDoc({ id, icon, updatedBy: userId });
  revalidatePath("/docs");
  revalidatePath(`/docs/${id}`);
  return doc;
}

export async function updateFolderIconAction(id: string, icon: string | null) {
  await actorId();
  await setFolderIcon(id, icon);
  revalidatePath("/docs");
}
