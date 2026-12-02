"use server";

import type { WorkflowState } from "@cline/config";
import {
  createBoard,
  createCycle,
  createIssue,
  createLabel,
  createProject,
  createView,
  getBoardData,
  getIssueById,
  moveIssue,
  publishBoardSnapshot,
  searchWorkspace,
  setIssueLabels,
  updateIssue,
  type BoardIssue,
} from "@cline/db";
import { revalidatePath } from "next/cache";
import { actorId, audit } from "../action-context";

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

export async function publishBoardAction() {
  const userId = await actorId();
  const slug = await publishBoardSnapshot(userId);
  await audit("board.published", "board", slug);
  return slug;
}
