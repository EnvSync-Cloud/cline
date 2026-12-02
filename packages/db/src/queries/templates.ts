import type { WorkflowState } from "@cline/config/constants";
import { WORKFLOW_STATES } from "@cline/config/constants";
import { applyIssueTemplate, replaceDocumentPlainText, type IssueTemplateDefaults } from "@cline/helpers";
import { and, asc, eq, isNull, or, type SQL } from "drizzle-orm";
import { getDb } from "../client.js";
import { docTemplates, issueTemplates, teams, users } from "../schema/index.js";
import type { BoardIssue, DocRecord } from "../view.js";
import { createPage, getDocById, loadYjsSnapshot, saveYjsSnapshot, updateDoc } from "./docs.js";
import { createIssue } from "./issues.js";

export type IssueTemplateRecord = {
  id: string;
  name: string;
  description: string;
  teamId: string | null;
  teamKey: string | null;
  titleTemplate: string;
  bodyMd: string;
  labelIds: string[];
  defaults: IssueTemplateDefaults;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type DocTemplateRecord = {
  id: string;
  name: string;
  description: string;
  icon: string | null;
  teamId: string | null;
  plainText: string;
  hasSnapshot: boolean;
  createdAt: string;
  updatedAt: string;
};

function issueTemplateOf(row: typeof issueTemplates.$inferSelect, teamKey: string | null): IssueTemplateRecord {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    teamId: row.teamId,
    teamKey,
    titleTemplate: row.titleTemplate,
    bodyMd: row.bodyMd,
    labelIds: row.labelIds ?? [],
    defaults: row.defaults ?? {},
    archivedAt: row.archivedAt ? row.archivedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listIssueTemplates(filter: { teamId?: string | null; includeArchived?: boolean } = {}): Promise<IssueTemplateRecord[]> {
  const conditions: SQL[] = [];
  if (!filter.includeArchived) conditions.push(isNull(issueTemplates.archivedAt));
  if (filter.teamId) {
    const scoped = or(isNull(issueTemplates.teamId), eq(issueTemplates.teamId, filter.teamId));
    if (scoped) conditions.push(scoped);
  }
  const rows = await getDb()
    .select({ template: issueTemplates, teamKey: teams.key })
    .from(issueTemplates)
    .leftJoin(teams, eq(issueTemplates.teamId, teams.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(asc(issueTemplates.name));
  return rows.map((row) => issueTemplateOf(row.template, row.teamKey));
}

export async function getIssueTemplate(id: string): Promise<IssueTemplateRecord | null> {
  const [row] = await getDb()
    .select({ template: issueTemplates, teamKey: teams.key })
    .from(issueTemplates)
    .leftJoin(teams, eq(issueTemplates.teamId, teams.id))
    .where(eq(issueTemplates.id, id))
    .limit(1);
  return row ? issueTemplateOf(row.template, row.teamKey) : null;
}

export async function saveIssueTemplate(input: {
  id?: string;
  name: string;
  description?: string;
  teamId?: string | null;
  titleTemplate?: string;
  bodyMd?: string;
  labelIds?: string[];
  defaults?: IssueTemplateDefaults;
  createdBy?: string | null;
  archived?: boolean;
}): Promise<IssueTemplateRecord> {
  const name = input.name.trim();
  if (!name) throw new Error("A template needs a name.");
  const db = getDb();
  const values: {
    name: string;
    description: string;
    teamId: string | null;
    titleTemplate: string;
    bodyMd: string;
    labelIds: string[];
    defaults: IssueTemplateDefaults;
    updatedAt: Date;
    archivedAt?: Date | null;
  } = {
    name,
    description: input.description?.trim() ?? "",
    teamId: input.teamId ?? null,
    titleTemplate: input.titleTemplate ?? "",
    bodyMd: input.bodyMd ?? "",
    labelIds: input.labelIds ?? [],
    defaults: input.defaults ?? {},
    updatedAt: new Date(),
  };
  if (input.archived !== undefined) values.archivedAt = input.archived ? new Date() : null;
  if (input.id) {
    const [row] = await db.update(issueTemplates).set(values).where(eq(issueTemplates.id, input.id)).returning({ id: issueTemplates.id });
    if (!row) throw new Error("Template not found.");
    const loaded = await getIssueTemplate(row.id);
    if (!loaded) throw new Error("Template not found.");
    return loaded;
  }
  const [row] = await db.insert(issueTemplates).values({ ...values, createdBy: input.createdBy ?? null }).returning({ id: issueTemplates.id });
  if (!row) throw new Error("Failed to create the template");
  const loaded = await getIssueTemplate(row.id);
  if (!loaded) throw new Error("Failed to create the template");
  return loaded;
}

export async function createIssueFromTemplate(input: {
  templateId: string;
  actorId?: string | null;
  actorName?: string | null;
  title?: string;
  teamId?: string | null;
  boardId?: string | null;
  projectId?: string | null;
  state?: WorkflowState;
}): Promise<BoardIssue> {
  const template = await getIssueTemplate(input.templateId);
  if (!template || template.archivedAt) throw new Error("Template not found.");
  const applied = applyIssueTemplate(template, { userName: input.actorName || "Someone" });
  const state = input.state ?? (WORKFLOW_STATES.includes(applied.defaults.state as WorkflowState) ? (applied.defaults.state as WorkflowState) : undefined);
  return createIssue({
    title: input.title?.trim() || applied.title,
    description: applied.description,
    state,
    priority: applied.defaults.priority,
    estimate: applied.defaults.estimate ?? null,
    assigneeId: applied.defaults.assigneeId ?? null,
    projectId: input.projectId ?? applied.defaults.projectId ?? null,
    dueDate: applied.dueDate,
    labelIds: template.labelIds,
    teamId: input.teamId ?? template.teamId,
    boardId: input.boardId,
    createdBy: input.actorId ?? null,
    actorId: input.actorId ?? null,
  });
}

export async function listDocTemplates(teamId?: string | null): Promise<DocTemplateRecord[]> {
  const rows = await getDb()
    .select({ template: docTemplates, creator: users.name })
    .from(docTemplates)
    .leftJoin(users, eq(docTemplates.createdBy, users.id))
    .where(teamId ? or(isNull(docTemplates.teamId), eq(docTemplates.teamId, teamId)) : undefined)
    .orderBy(asc(docTemplates.name));
  return rows.map((row) => ({
    id: row.template.id,
    name: row.template.name,
    description: row.template.description,
    icon: row.template.icon,
    teamId: row.template.teamId,
    plainText: row.template.plainText,
    hasSnapshot: Boolean(row.template.yjsState && row.template.yjsState.length > 0),
    createdAt: row.template.createdAt.toISOString(),
    updatedAt: row.template.updatedAt.toISOString(),
  }));
}

export async function saveDocTemplate(input: {
  id?: string;
  name: string;
  description?: string;
  icon?: string | null;
  teamId?: string | null;
  plainText?: string;
  yjsState?: Uint8Array | null;
  createdBy?: string | null;
}): Promise<DocTemplateRecord> {
  const name = input.name.trim();
  if (!name) throw new Error("A template needs a name.");
  const db = getDb();
  let id = input.id ?? "";
  if (input.id) {
    const patch: Partial<typeof docTemplates.$inferInsert> = {
      name,
      updatedAt: new Date(),
    };
    if (input.description !== undefined) patch.description = input.description.trim();
    if (input.icon !== undefined) patch.icon = input.icon;
    if (input.teamId !== undefined) patch.teamId = input.teamId;
    if (input.plainText !== undefined) patch.plainText = input.plainText;
    if (input.yjsState !== undefined) patch.yjsState = input.yjsState ? Buffer.from(input.yjsState) : null;
    const [row] = await db.update(docTemplates).set(patch).where(eq(docTemplates.id, input.id)).returning({ id: docTemplates.id });
    if (!row) throw new Error("Template not found.");
    id = row.id;
  } else {
    const plainText = input.plainText ?? "";
    const state = input.yjsState ? Buffer.from(input.yjsState) : plainText ? Buffer.from(replaceDocumentPlainText(null, plainText)) : null;
    const [row] = await db
      .insert(docTemplates)
      .values({
        name,
        description: input.description?.trim() ?? "",
        icon: input.icon ?? null,
        teamId: input.teamId ?? null,
        plainText,
        yjsState: state,
        createdBy: input.createdBy ?? null,
      })
      .returning({ id: docTemplates.id });
    if (!row) throw new Error("Failed to save the template");
    id = row.id;
  }
  const list = await listDocTemplates();
  const saved = list.find((item) => item.id === id);
  if (!saved) throw new Error("Failed to save the template");
  return saved;
}

export async function archiveIssueTemplate(id: string, archived = true): Promise<void> {
  const [row] = await getDb()
    .update(issueTemplates)
    .set({ archivedAt: archived ? new Date() : null, updatedAt: new Date() })
    .where(eq(issueTemplates.id, id))
    .returning({ id: issueTemplates.id });
  if (!row) throw new Error("Template not found.");
}

export async function saveDocAsTemplate(input: { docId: string; name: string; description?: string; teamId?: string | null; createdBy?: string | null }): Promise<DocTemplateRecord> {
  const doc = await getDocById(input.docId);
  if (!doc) throw new Error("Document not found.");
  const snapshot = await loadYjsSnapshot(input.docId);
  return saveDocTemplate({
    name: input.name,
    description: input.description,
    icon: doc.icon,
    teamId: input.teamId ?? doc.teamId,
    plainText: doc.plainText,
    yjsState: snapshot,
    createdBy: input.createdBy,
  });
}

export async function createDocFromTemplate(input: {
  templateId: string;
  title?: string;
  createdBy?: string | null;
  teamId?: string | null;
  projectId?: string | null;
  folderId?: string | null;
}): Promise<DocRecord> {
  const [template] = await getDb().select().from(docTemplates).where(eq(docTemplates.id, input.templateId)).limit(1);
  if (!template) throw new Error("Template not found.");
  const doc = await createPage({
    title: input.title?.trim() || template.name,
    createdBy: input.createdBy ?? null,
    folderId: input.folderId ?? null,
    teamId: input.teamId ?? template.teamId,
    projectId: input.projectId ?? null,
    icon: template.icon,
  });
  if (template.yjsState && template.yjsState.length > 0) {
    await saveYjsSnapshot(doc.id, new Uint8Array(template.yjsState), template.plainText);
  } else if (template.plainText) {
    await updateDoc({ id: doc.id, plainText: template.plainText, updatedBy: input.createdBy ?? null });
  }
  const loaded = await getDocById(doc.id);
  if (!loaded) throw new Error("Failed to create the document");
  return loaded;
}
