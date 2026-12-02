"use server";

import type { WorkflowState } from "@cline/config";
import {
  addIssueResource,
  createBoard,
  createCycle,
  createIssue,
  createLabel,
  createProject,
  createView,
  deleteIssueTimeEntry,
  getBoardData,
  getIssueById,
  getIssueByKey,
  getIssueDetail,
  listIssueFeed,
  logIssueTime,
  moveIssue,
  publishBoardSnapshot,
  removeIssueResource,
  searchIssueOptions,
  searchWorkspace,
  setIssueLabels,
  setIssueParent,
  setIssueProjects,
  setIssueTrashed,
  startIssueTimer,
  stopIssueTimer,
  updateIssue,
  type BoardIssue,
} from "@cline/db";
import { revalidatePath } from "next/cache";
import { captureServerEvent } from "../analytics/server";
import { actor, actorId, audit } from "../action-context";

export async function loadBoard() {
  return getBoardData();
}

export async function getIssueAction(idOrKey: string) {
  await actorId();
  return (await getIssueByKey(idOrKey)) ?? (await getIssueById(idOrKey));
}

export async function loadIssueDetailAction(keyOrId: string) {
  await actorId();
  return getIssueDetail(keyOrId);
}

export async function loadIssueFeedAction(issueId: string) {
  await actorId();
  return listIssueFeed(issueId);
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
  parentId?: string | null;
  description?: string;
  priority?: string | null;
  estimate?: number | null;
  assigneeId?: string | null;
  dueDate?: string | null;
  labelIds?: string[];
  workflowStateId?: string | null;
}): Promise<BoardIssue> {
  const createdBy = await actorId();
  const issue = await createIssue({
    title: input.title?.trim() || "Untitled",
    state: input.state,
    createdBy,
    actorId: createdBy,
    boardId: input.boardId,
    teamId: input.teamId,
    projectId: input.projectId,
    parentId: input.parentId,
    description: input.description,
    priority: input.priority,
    estimate: input.estimate,
    assigneeId: input.assigneeId,
    dueDate: input.dueDate,
    labelIds: input.labelIds,
    workflowStateId: input.workflowStateId,
  });
  await audit("issue.created", "issue", issue.id, { state: issue.state, number: issue.number });
  captureServerEvent(createdBy, "issue_created", { issueId: issue.id, state: issue.state });
  revalidatePath("/");
  return issue;
}

export async function moveIssueAction(input: { id: string; state?: WorkflowState; toStateId?: string | null; releaseDate?: string | null; beforeId: string | null; afterId: string | null }) {
  const userId = await actorId();
  const issue = await moveIssue({ ...input, actorId: userId });
  await audit("issue.state_changed", "issue", input.id, { state: input.state, toStateId: input.toStateId });
  captureServerEvent(userId, "issue_moved", { issueId: input.id, state: input.state ?? null, toStateId: input.toStateId ?? null });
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
  estimate?: number | null;
  priority?: string | null;
  description?: string;
  boardId?: string | null;
  teamId?: string | null;
  projectId?: string | null;
  dueDate?: string | null;
  parentId?: string | null;
}) {
  const userId = await actorId();
  const issue = await updateIssue({ ...input, actorId: userId });
  await audit("issue.updated", "issue", input.id, { fields: Object.keys(input).filter((key) => key !== "id") });
  captureServerEvent(userId, "issue_updated", { issueId: input.id });
  if (input.state) captureServerEvent(userId, "issue_moved", { issueId: input.id, state: input.state, toStateId: null });
  revalidatePath("/");
  revalidatePath("/issues", "layout");
  return issue;
}

export async function setIssueLabelsAction(issueId: string, labelIds: string[]) {
  const userId = await actorId();
  const issue = await setIssueLabels(issueId, labelIds, userId);
  await audit("issue.updated", "issue", issueId, { fields: ["labels"] });
  revalidatePath("/");
  revalidatePath("/issues", "layout");
  return issue;
}

export async function createCycleAction(name: string) {
  const userId = await actorId();
  const cycle = await createCycle({ name });
  captureServerEvent(userId, "cycle_created", { cycleId: cycle.id, name: cycle.name, teamId: cycle.teamId });
  revalidatePath("/");
  return cycle;
}

export async function createLabelAction(name: string) {
  await actorId();
  const label = await createLabel({ name });
  await audit("label.created", "label", label.id, { name: label.name });
  revalidatePath("/");
  return label;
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
  teamIds?: string[];
  leadId?: string | null;
  status?: string;
  statusId?: string | null;
  priority?: string;
  targetDate?: string | null;
  startDate?: string | null;
  templateId?: string | null;
}) {
  const userId = await actorId();
  const project = await createProject(input);
  await audit("project.created", "project", project.id, { name: project.name, actorId: userId });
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

export async function publishBoardAction() {
  const userId = await actorId();
  const slug = await publishBoardSnapshot(userId);
  await audit("board.published", "board", slug);
  return slug;
}

function refreshIssue() {
  revalidatePath("/");
  revalidatePath("/issues", "layout");
}

export async function setIssueProjectsAction(issueId: string, links: { projectId: string; milestoneId?: string | null; isPrimary?: boolean }[]) {
  const userId = await actorId();
  const issue = await setIssueProjects(issueId, links, userId);
  await audit("issue.projects_set", "issue", issueId, { count: links.length });
  refreshIssue();
  return issue;
}

export async function setIssueParentAction(issueId: string, parentId: string | null) {
  const userId = await actorId();
  const issue = await setIssueParent(issueId, parentId, userId);
  await audit("issue.parent_set", "issue", issueId, { parentId });
  refreshIssue();
  return issue;
}

export async function trashIssueAction(issueId: string) {
  await actorId();
  const issue = await setIssueTrashed(issueId, true);
  await audit("issue.trashed", "issue", issueId);
  refreshIssue();
  return issue;
}

export async function restoreIssueAction(issueId: string) {
  await actorId();
  const issue = await setIssueTrashed(issueId, false);
  await audit("issue.restored", "issue", issueId);
  refreshIssue();
  return issue;
}

export async function searchIssueOptionsAction(query: string, excludeId?: string) {
  await actorId();
  return searchIssueOptions(query, excludeId);
}

export async function addIssueResourceAction(input: { issueId: string; kind: "link" | "attachment" | "pr" | "branch"; title?: string; url?: string | null }) {
  const userId = await actorId();
  const resource = await addIssueResource({ ...input, actorId: userId });
  await audit("issue.resource_added", "issue", input.issueId, { kind: input.kind, resourceId: resource.id });
  refreshIssue();
  return resource;
}

export async function removeIssueResourceAction(issueId: string, resourceId: string) {
  const userId = await actorId();
  await removeIssueResource(resourceId, userId);
  await audit("issue.resource_removed", "issue", issueId, { resourceId });
  refreshIssue();
}

export async function logIssueTimeAction(input: { issueId: string; durationSeconds: number; loggedOn?: string | null; note?: string }) {
  const userId = await actorId();
  const entry = await logIssueTime({ ...input, userId });
  await audit("issue.time_logged", "issue", input.issueId, { entryId: entry.id, durationSeconds: input.durationSeconds });
  refreshIssue();
  return entry;
}

export async function startIssueTimerAction(issueId: string) {
  const userId = await actorId();
  const entry = await startIssueTimer(issueId, userId);
  await audit("issue.timer_started", "issue", issueId, { entryId: entry.id });
  refreshIssue();
  return entry;
}

export async function stopIssueTimerAction(issueId: string) {
  const userId = await actorId();
  const entry = await stopIssueTimer(userId, issueId);
  await audit("issue.timer_stopped", "issue", issueId, { entryId: entry?.id ?? null });
  refreshIssue();
  return entry;
}

export async function deleteIssueTimeAction(issueId: string, entryId: string) {
  const user = await actor();
  await deleteIssueTimeEntry(entryId, { id: user.id, role: user.role });
  await audit("issue.time_deleted", "issue", issueId, { entryId });
  refreshIssue();
}
