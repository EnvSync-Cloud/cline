"use server";

import type { WorkflowState } from "@cline/config";
import {
  createCycle,
  createIssue,
  createLabel,
  createPage,
  getBoardData,
  moveIssue,
  setIssueLabels,
  updateDoc,
  updateIssue,
  type BoardIssue,
  type DocRecord,
} from "@cline/db";
import { revalidatePath } from "next/cache";
import { getSession } from "./auth";

async function actorId(): Promise<string> {
  const session = await getSession();
  if (!session) throw new Error("You need a session before changing the workspace.");
  return session.user.id;
}

export async function loadBoard() {
  return getBoardData();
}

export async function createIssueAction(input: { title?: string; state?: WorkflowState }): Promise<BoardIssue> {
  const createdBy = await actorId();
  const issue = await createIssue({
    title: input.title?.trim() || "Untitled",
    state: input.state,
    createdBy,
  });
  revalidatePath("/");
  return issue;
}

export async function moveIssueAction(input: { id: string; state: WorkflowState; beforeId: string | null; afterId: string | null }) {
  await actorId();
  const issue = await moveIssue(input);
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
}) {
  await actorId();
  const issue = await updateIssue(input);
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

export async function createDocAction(title: string): Promise<DocRecord> {
  const createdBy = await actorId();
  const doc = await createPage({ title: title.trim() || "Untitled", createdBy });
  revalidatePath("/docs");
  return doc;
}

export async function updateDocTitleAction(id: string, title: string) {
  const updatedBy = await actorId();
  const doc = await updateDoc({ id, title, updatedBy });
  revalidatePath("/docs");
  revalidatePath(`/docs/${id}`);
  return doc;
}
