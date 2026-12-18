import { HEALTH_VALUES, INITIATIVE_STATUSES, MAX_INITIATIVE_DEPTH, type HealthValue, type InitiativeStatus } from "@cline/config/constants";
import { assertInitiativeLink, descendantIds } from "@cline/helpers";
import { asc, eq, inArray, sql } from "drizzle-orm";
import { asRows, getDb } from "../client.js";
import { users } from "../schema/auth.js";
import { initiativeLinks, initiativeProjects, initiativeUpdates, initiatives } from "../schema/initiatives.js";
import { projects } from "../schema/projects.js";

export type InitiativeRecord = {
  id: string;
  name: string;
  description: string;
  status: InitiativeStatus;
  health: HealthValue;
  ownerId: string | null;
  ownerName: string | null;
  targetDate: string | null;
  icon: string | null;
  color: string;
  publicOnRoadmap: boolean;
  projectIds: string[];
  parentIds: string[];
  childIds: string[];
  issueCount: number;
  doneCount: number;
  percentComplete: number;
  lastUpdate: string | null;
  lastUpdateAt: string | null;
};

export type InitiativeUpdateRecord = {
  id: string;
  initiativeId: string;
  authorId: string | null;
  authorName: string | null;
  health: string;
  bodyMd: string;
  createdAt: string;
};

async function edges() {
  return getDb().select().from(initiativeLinks);
}

export async function listInitiatives(): Promise<InitiativeRecord[]> {
  const db = getDb();
  const rows = await db
    .select({
      id: initiatives.id,
      name: initiatives.name,
      description: initiatives.description,
      status: initiatives.status,
      health: initiatives.health,
      ownerId: initiatives.ownerId,
      ownerName: users.name,
      ownerEmail: users.email,
      targetDate: initiatives.targetDate,
      icon: initiatives.icon,
      color: initiatives.color,
      publicOnRoadmap: initiatives.publicOnRoadmap,
    })
    .from(initiatives)
    .leftJoin(users, eq(initiatives.ownerId, users.id))
    .orderBy(asc(initiatives.name));
  const links = await db.select().from(initiativeLinks);
  const projectLinks = await db.select().from(initiativeProjects);
  const progress = await rollupProgress(links.map((link) => ({ parentId: link.parentId, childId: link.childId })), projectLinks);
  const updateRows = asRows<{ initiative_id: string; body_md: string; created_at: Date | string }>(
    await db.execute(sql`
      select distinct on (initiative_id) initiative_id, body_md, created_at
      from initiative_updates
      order by initiative_id, created_at desc
    `),
  );
  const latest = new Map(updateRows.map((row) => [row.initiative_id, row]));
  return rows.map((row) => {
    const tally = progress.get(row.id) ?? { total: 0, done: 0 };
    return {
      id: row.id,
      name: row.name,
      description: row.description,
      status: row.status,
      health: row.health,
      ownerId: row.ownerId,
      ownerName: row.ownerName || row.ownerEmail,
      targetDate: row.targetDate,
      icon: row.icon,
      color: row.color,
      publicOnRoadmap: row.publicOnRoadmap,
      projectIds: projectLinks.filter((link) => link.initiativeId === row.id).map((link) => link.projectId),
      parentIds: links.filter((link) => link.childId === row.id).map((link) => link.parentId),
      childIds: links.filter((link) => link.parentId === row.id).map((link) => link.childId),
      issueCount: tally.total,
      doneCount: tally.done,
      percentComplete: tally.total === 0 ? 0 : Math.round((tally.done / tally.total) * 100),
      lastUpdate: latest.get(row.id)?.body_md?.trim() || null,
      lastUpdateAt: latest.get(row.id)?.created_at ? new Date(latest.get(row.id)!.created_at).toISOString() : null,
    };
  });
}

async function rollupProgress(links: { parentId: string; childId: string }[], projectLinks: { initiativeId: string; projectId: string }[]) {
  const map = new Map<string, { total: number; done: number }>();
  if (projectLinks.length === 0) return map;
  const projectIds = [...new Set(projectLinks.map((link) => link.projectId))];
  const idList = sql.join(projectIds.map((id) => sql`${id}`), sql`, `);
  const counts = await getDb().execute<{ project_id: string; total: number; done: number }>(sql`
    SELECT project_id, count(DISTINCT issue_id)::int AS total,
      count(DISTINCT issue_id) FILTER (WHERE state = 'Done')::int AS done
    FROM (
      SELECT project_id, id AS issue_id, state FROM issues WHERE trashed_at IS NULL AND project_id IN (${idList})
      UNION
      SELECT ip.project_id, i.id, i.state FROM issue_projects ip JOIN issues i ON i.id = ip.issue_id
      WHERE i.trashed_at IS NULL AND ip.project_id IN (${idList})
    ) linked
    GROUP BY project_id
  `);
  const byProject = new Map(asRows<{ project_id: string; total: number; done: number }>(counts).map((row) => [row.project_id, { total: Number(row.total), done: Number(row.done) }]));
  const initiativeIds = new Set<string>([
    ...projectLinks.map((link) => link.initiativeId),
    ...links.flatMap((link) => [link.parentId, link.childId]),
  ]);
  for (const id of initiativeIds) {
    const tree = descendantIds(links, id);
    const projectsInTree = new Set(projectLinks.filter((link) => tree.includes(link.initiativeId)).map((link) => link.projectId));
    let total = 0;
    let done = 0;
    for (const projectId of projectsInTree) {
      const tally = byProject.get(projectId);
      total += tally?.total ?? 0;
      done += tally?.done ?? 0;
    }
    map.set(id, { total, done });
  }
  return map;
}

export async function getInitiative(id: string): Promise<InitiativeRecord | null> {
  return (await listInitiatives()).find((row) => row.id === id) ?? null;
}

export async function createInitiative(input: {
  name: string;
  description?: string;
  status?: InitiativeStatus;
  health?: HealthValue;
  ownerId?: string | null;
  targetDate?: string | null;
  icon?: string | null;
  color?: string | null;
  projectIds?: string[];
}): Promise<InitiativeRecord> {
  const name = input.name.trim();
  if (!name) throw new Error("An initiative needs a name.");
  const status = input.status && INITIATIVE_STATUSES.includes(input.status) ? input.status : "proposed";
  const health = input.health && HEALTH_VALUES.includes(input.health) ? input.health : "none";
  const [row] = await getDb()
    .insert(initiatives)
    .values({
      name,
      description: input.description?.trim() ?? "",
      status,
      health,
      ownerId: input.ownerId ?? null,
      targetDate: input.targetDate ?? null,
      icon: input.icon ?? null,
      color: input.color || "#5e6ad2",
    })
    .returning();
  if (!row) throw new Error("Failed to create the initiative");
  if (input.projectIds && input.projectIds.length > 0) await setInitiativeProjects(row.id, input.projectIds);
  const loaded = await getInitiative(row.id);
  if (!loaded) throw new Error("Failed to load the initiative");
  return loaded;
}

export async function updateInitiative(input: {
  id: string;
  name?: string;
  description?: string;
  status?: InitiativeStatus;
  health?: HealthValue;
  ownerId?: string | null;
  targetDate?: string | null;
  icon?: string | null;
  color?: string | null;
  publicOnRoadmap?: boolean;
}): Promise<InitiativeRecord | null> {
  const patch: Partial<typeof initiatives.$inferInsert> = { updatedAt: new Date() };
  if (input.name !== undefined) patch.name = input.name.trim();
  if (input.description !== undefined) patch.description = input.description;
  if (input.status !== undefined) {
    if (!INITIATIVE_STATUSES.includes(input.status)) throw new Error("Unknown initiative status.");
    patch.status = input.status;
  }
  if (input.health !== undefined) {
    if (!HEALTH_VALUES.includes(input.health)) throw new Error("Unknown health.");
    patch.health = input.health;
  }
  if (input.ownerId !== undefined) patch.ownerId = input.ownerId;
  if (input.targetDate !== undefined) patch.targetDate = input.targetDate;
  if (input.icon !== undefined) patch.icon = input.icon;
  if (input.color !== undefined) patch.color = input.color || "#5e6ad2";
  if (input.publicOnRoadmap !== undefined) patch.publicOnRoadmap = input.publicOnRoadmap;
  await getDb().update(initiatives).set(patch).where(eq(initiatives.id, input.id));
  return getInitiative(input.id);
}

export async function setInitiativeProjects(initiativeId: string, projectIds: string[]): Promise<void> {
  const unique = [...new Set(projectIds)];
  const db = getDb();
  if (unique.length > 0) {
    const found = await db.select({ id: projects.id }).from(projects).where(inArray(projects.id, unique));
    if (found.length !== unique.length) throw new Error("Project not found.");
  }
  await db.delete(initiativeProjects).where(eq(initiativeProjects.initiativeId, initiativeId));
  if (unique.length > 0) await db.insert(initiativeProjects).values(unique.map((projectId) => ({ initiativeId, projectId })));
}

export async function linkSubInitiative(parentId: string, childId: string): Promise<void> {
  const current = await edges();
  assertInitiativeLink(current.map((edge) => ({ parentId: edge.parentId, childId: edge.childId })), parentId, childId, MAX_INITIATIVE_DEPTH);
  if (current.some((edge) => edge.parentId === parentId && edge.childId === childId)) return;
  const [parent] = await getDb().select({ id: initiatives.id }).from(initiatives).where(eq(initiatives.id, parentId)).limit(1);
  const [child] = await getDb().select({ id: initiatives.id }).from(initiatives).where(eq(initiatives.id, childId)).limit(1);
  if (!parent || !child) throw new Error("Initiative not found.");
  await getDb().insert(initiativeLinks).values({ parentId, childId });
}

export async function unlinkSubInitiative(parentId: string, childId: string): Promise<void> {
  await getDb().delete(initiativeLinks).where(andParent(parentId, childId));
}

function andParent(parentId: string, childId: string) {
  return sql`${initiativeLinks.parentId} = ${parentId} AND ${initiativeLinks.childId} = ${childId}`;
}

export async function listInitiativeUpdates(initiativeId: string): Promise<InitiativeUpdateRecord[]> {
  const rows = await getDb()
    .select({
      id: initiativeUpdates.id,
      initiativeId: initiativeUpdates.initiativeId,
      authorId: initiativeUpdates.authorId,
      authorName: users.name,
      authorEmail: users.email,
      health: initiativeUpdates.health,
      bodyMd: initiativeUpdates.bodyMd,
      createdAt: initiativeUpdates.createdAt,
    })
    .from(initiativeUpdates)
    .leftJoin(users, eq(initiativeUpdates.authorId, users.id))
    .where(eq(initiativeUpdates.initiativeId, initiativeId))
    .orderBy(sql`${initiativeUpdates.createdAt} desc`);
  return rows.map((row) => ({
    id: row.id,
    initiativeId: row.initiativeId,
    authorId: row.authorId,
    authorName: row.authorName || row.authorEmail,
    health: row.health,
    bodyMd: row.bodyMd,
    createdAt: row.createdAt.toISOString(),
  }));
}

export async function createInitiativeUpdate(input: { initiativeId: string; authorId?: string | null; health: HealthValue; bodyMd: string }): Promise<void> {
  if (!HEALTH_VALUES.includes(input.health)) throw new Error("Unknown health.");
  await getDb().insert(initiativeUpdates).values({ initiativeId: input.initiativeId, authorId: input.authorId ?? null, health: input.health, bodyMd: input.bodyMd.trim() });
  await getDb().update(initiatives).set({ health: input.health, updatedAt: new Date() }).where(eq(initiatives.id, input.initiativeId));
}
