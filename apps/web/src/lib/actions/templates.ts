"use server";

import {
  archiveIssueTemplate,
  createDocFromTemplate,
  createIssueFromTemplate,
  listDocTemplates,
  listIssueTemplates,
  saveDocAsTemplate,
  saveDocTemplate,
  saveIssueTemplate,
} from "@cline/db";
import type { WorkflowState } from "@cline/config";
import { revalidatePath } from "next/cache";
import { captureServerEvent } from "../analytics/server";
import { actor, actorId, audit } from "../action-context";

function refresh() {
  revalidatePath("/");
  revalidatePath("/docs");
  revalidatePath("/issues", "layout");
  revalidatePath("/settings/issues/templates");
  revalidatePath("/settings/features/documents");
}

export async function listIssueTemplatesAction(teamId?: string | null) {
  await actorId();
  return listIssueTemplates({ teamId });
}

export async function saveIssueTemplateAction(input: {
  id?: string;
  name: string;
  description?: string;
  teamId?: string | null;
  titleTemplate?: string;
  bodyMd?: string;
  labelIds?: string[];
  defaults?: { state?: string | null; priority?: string | null; estimate?: number | null; assigneeId?: string | null; projectId?: string | null; dueOffsetDays?: number | null };
}) {
  const user = await actor();
  const saved = await saveIssueTemplate({ ...input, createdBy: user.id });
  await audit(input.id ? "issue_template.updated" : "issue_template.created", "issue_template", saved.id, { name: saved.name });
  refresh();
  return saved;
}

export async function archiveIssueTemplateAction(id: string, archived = true) {
  await actorId();
  await archiveIssueTemplate(id, archived);
  await audit("issue_template.archived", "issue_template", id, { archived });
  refresh();
}

export async function createIssueFromTemplateAction(input: {
  templateId: string;
  title?: string;
  teamId?: string | null;
  boardId?: string | null;
  projectId?: string | null;
  state?: WorkflowState;
}) {
  const user = await actor();
  const issue = await createIssueFromTemplate({ ...input, actorId: user.id, actorName: user.name || user.email });
  await audit("issue.created", "issue", issue.id, { templateId: input.templateId, number: issue.number });
  captureServerEvent(user.id, "issue_created", { issueId: issue.id, state: issue.state, templateId: input.templateId });
  refresh();
  return issue;
}

export async function listDocTemplatesAction(teamId?: string | null) {
  await actorId();
  return listDocTemplates(teamId);
}

export async function saveDocTemplateAction(input: { id?: string; name: string; description?: string; icon?: string | null; teamId?: string | null; plainText?: string }) {
  const user = await actor();
  const saved = await saveDocTemplate({ ...input, createdBy: user.id });
  await audit(input.id ? "doc_template.updated" : "doc_template.created", "doc_template", saved.id, { name: saved.name });
  refresh();
  return saved;
}

export async function saveDocAsTemplateAction(input: { docId: string; name: string; description?: string; teamId?: string | null }) {
  const user = await actor();
  const saved = await saveDocAsTemplate({ ...input, createdBy: user.id });
  await audit("doc_template.created", "doc_template", saved.id, { docId: input.docId, name: saved.name });
  refresh();
  return saved;
}

export async function createDocFromTemplateAction(input: { templateId: string; title?: string; teamId?: string | null; projectId?: string | null; folderId?: string | null }) {
  const user = await actor();
  const doc = await createDocFromTemplate({ ...input, createdBy: user.id });
  await audit("doc.created_from_template", "doc", doc.id, { templateId: input.templateId });
  refresh();
  return doc;
}
