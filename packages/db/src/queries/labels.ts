import type { LabelScope } from "@cline/config/constants";
import { LABEL_SCOPES } from "@cline/config/constants";
import { and, asc, eq, ilike, inArray, isNull, ne, sql } from "drizzle-orm";
import { getDb } from "../client.js";
import { issueLabels, labels } from "../schema/index.js";
import type { BoardLabel } from "../view.js";

const COLORS = ["#5e6ad2", "#4cb782", "#f2c94c", "#eb5757", "#56b6c2", "#c678dd"];

export type LabelRecord = BoardLabel & {
  description: string;
  parentId: string | null;
  scope: LabelScope;
  teamId: string | null;
  archivedAt: string | null;
  usageCount: number;
};

function isUnique(error: unknown): boolean {
  const code = (error as { code?: string; cause?: { code?: string } })?.code ?? (error as { cause?: { code?: string } })?.cause?.code;
  return code === "23505";
}

function toLabel(row: typeof labels.$inferSelect, usageCount = 0): LabelRecord {
  return {
    id: row.id,
    name: row.name,
    color: row.color,
    description: row.description,
    parentId: row.parentId,
    scope: row.scope,
    teamId: row.teamId,
    archivedAt: row.archivedAt ? row.archivedAt.toISOString() : null,
    usageCount,
  };
}

async function usageMap(ids: string[]): Promise<Map<string, number>> {
  if (ids.length === 0) return new Map();
  const rows = await getDb()
    .select({ labelId: issueLabels.labelId, total: sql<number>`count(*)` })
    .from(issueLabels)
    .where(inArray(issueLabels.labelId, ids))
    .groupBy(issueLabels.labelId);
  return new Map(rows.map((row) => [row.labelId, Number(row.total)]));
}

export async function listLabels(filter: { scope?: LabelScope; teamId?: string | null; includeArchived?: boolean; query?: string } = {}): Promise<LabelRecord[]> {
  const scope = filter.scope ?? "issue";
  const conditions = [eq(labels.scope, scope)];
  if (!filter.includeArchived) conditions.push(isNull(labels.archivedAt));
  if (filter.teamId) conditions.push(sql`(${labels.teamId} is null or ${labels.teamId} = ${filter.teamId})`);
  else if (filter.teamId === null) conditions.push(isNull(labels.teamId));
  if (filter.query?.trim()) conditions.push(ilike(labels.name, `%${filter.query.trim()}%`));
  const rows = await getDb()
    .select()
    .from(labels)
    .where(and(...conditions))
    .orderBy(asc(labels.name));
  const usage = await usageMap(rows.map((row) => row.id));
  return rows.map((row) => toLabel(row, usage.get(row.id) ?? 0));
}

export async function createLabel(input: { name: string; color?: string; description?: string; parentId?: string | null; scope?: LabelScope; teamId?: string | null }): Promise<LabelRecord> {
  const name = input.name.trim();
  if (!name) throw new Error("A label needs a name.");
  const scope = input.scope ?? "issue";
  if (!LABEL_SCOPES.includes(scope)) throw new Error("Unknown label scope.");
  const db = getDb();
  const count = await db.select({ id: labels.id }).from(labels);
  try {
    const [row] = await db
      .insert(labels)
      .values({
        name,
        color: input.color || COLORS[count.length % COLORS.length] || "#5e6ad2",
        description: input.description?.trim() ?? "",
        parentId: input.parentId ?? null,
        scope,
        teamId: input.teamId ?? null,
      })
      .returning();
    if (!row) throw new Error("Failed to create the label");
    return toLabel(row, 0);
  } catch (error) {
    if (isUnique(error)) throw new Error("A label with that name already exists in this scope.");
    throw error;
  }
}

export async function ensureLabel(name: string, color = "#eb5757"): Promise<BoardLabel> {
  const db = getDb();
  const existing = await db.select().from(labels).where(and(eq(labels.scope, "issue"), ilike(labels.name, name))).limit(1);
  if (existing[0]) return { id: existing[0].id, name: existing[0].name, color: existing[0].color };
  const created = await createLabel({ name, color, scope: "issue" });
  return { id: created.id, name: created.name, color: created.color };
}

export async function updateLabel(input: {
  id: string;
  name?: string;
  color?: string;
  description?: string;
  parentId?: string | null;
  teamId?: string | null;
  archived?: boolean;
}): Promise<LabelRecord> {
  const db = getDb();
  const [current] = await db.select().from(labels).where(eq(labels.id, input.id)).limit(1);
  if (!current) throw new Error("Label not found.");
  if (input.parentId && input.parentId === input.id) throw new Error("A label cannot be its own group.");
  const patch: Partial<typeof labels.$inferInsert> = {};
  if (input.name !== undefined) {
    const name = input.name.trim();
    if (!name) throw new Error("A label needs a name.");
    patch.name = name;
  }
  if (input.color !== undefined) patch.color = input.color;
  if (input.description !== undefined) patch.description = input.description.trim();
  if (input.parentId !== undefined) patch.parentId = input.parentId;
  if (input.teamId !== undefined) patch.teamId = input.teamId;
  if (input.archived === true) patch.archivedAt = new Date();
  if (input.archived === false) patch.archivedAt = null;
  try {
    const [row] = await db.update(labels).set(patch).where(eq(labels.id, input.id)).returning();
    if (!row) throw new Error("Label not found.");
    const usage = await usageMap([row.id]);
    return toLabel(row, usage.get(row.id) ?? 0);
  } catch (error) {
    if (isUnique(error)) throw new Error("A label with that name already exists in this scope.");
    throw error;
  }
}

export async function archiveLabel(id: string, archived = true): Promise<LabelRecord> {
  return updateLabel({ id, archived });
}

export async function deleteLabel(id: string): Promise<void> {
  const rows = await getDb().delete(labels).where(eq(labels.id, id)).returning({ id: labels.id });
  if (rows.length === 0) throw new Error("Label not found.");
}

export async function mergeLabels(sourceId: string, targetId: string): Promise<LabelRecord> {
  if (sourceId === targetId) throw new Error("Choose a different label to merge into.");
  const db = getDb();
  const [source] = await db.select().from(labels).where(eq(labels.id, sourceId)).limit(1);
  const [target] = await db.select().from(labels).where(eq(labels.id, targetId)).limit(1);
  if (!source || !target) throw new Error("Label not found.");
  if (source.scope !== target.scope) throw new Error("Labels can only be merged inside the same scope.");
  await db.transaction(async (tx) => {
    const links = await tx.select().from(issueLabels).where(eq(issueLabels.labelId, sourceId));
    for (const link of links) {
      await tx.insert(issueLabels).values({ issueId: link.issueId, labelId: targetId }).onConflictDoNothing();
    }
    await tx.delete(issueLabels).where(eq(issueLabels.labelId, sourceId));
    await tx.update(labels).set({ parentId: targetId }).where(and(eq(labels.parentId, sourceId), ne(labels.id, targetId)));
    if (target.parentId === sourceId) await tx.update(labels).set({ parentId: source.parentId }).where(eq(labels.id, targetId));
    await tx.execute(sql`
      update issue_templates
      set label_ids = (
        select coalesce(array_agg(distinct item), '{}')
        from unnest(array_replace(label_ids, ${sourceId}::uuid, ${targetId}::uuid)) as item
      )
      where ${sourceId}::uuid = any(label_ids)
    `);
    await tx.update(labels).set({ archivedAt: new Date() }).where(eq(labels.id, sourceId));
  });
  return updateLabel({ id: targetId });
}
