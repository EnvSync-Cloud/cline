"use server";

import { archiveLabel, createLabel, deleteLabel, listLabels, mergeLabels, updateLabel, type LabelRecord } from "@cline/db";
import { revalidatePath } from "next/cache";
import { actorId, audit } from "../action-context";

function refresh() {
  revalidatePath("/");
  revalidatePath("/settings/issues/labels");
  revalidatePath("/settings/projects/labels");
  revalidatePath("/issues", "layout");
}

export async function listLabelsAction(includeArchived = true): Promise<LabelRecord[]> {
  await actorId();
  return listLabels({ scope: "issue", includeArchived });
}

export async function createLabelRecordAction(input: { name: string; color?: string; description?: string; parentId?: string | null; scope?: "issue" | "project" }) {
  await actorId();
  const label = await createLabel({ ...input, scope: input.scope ?? "issue" });
  await audit("label.created", "label", label.id, { name: label.name });
  refresh();
  return label;
}

export async function updateLabelAction(input: { id: string; name?: string; color?: string; description?: string; parentId?: string | null }) {
  await actorId();
  const label = await updateLabel(input);
  await audit("label.updated", "label", label.id, { fields: Object.keys(input).filter((key) => key !== "id") });
  refresh();
  return label;
}

export async function archiveLabelAction(id: string, archived = true) {
  await actorId();
  const label = await archiveLabel(id, archived);
  await audit(archived ? "label.archived" : "label.updated", "label", id, { archived });
  refresh();
  return label;
}

export async function mergeLabelsAction(sourceId: string, targetId: string) {
  await actorId();
  const label = await mergeLabels(sourceId, targetId);
  await audit("label.merged", "label", targetId, { sourceId });
  refresh();
  return label;
}

export async function deleteLabelAction(id: string) {
  await actorId();
  await deleteLabel(id);
  await audit("label.deleted", "label", id);
  refresh();
}
