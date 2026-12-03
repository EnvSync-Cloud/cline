import { HEALTH_VALUES, PROJECT_CATEGORY_TO_STATUS, PROJECT_PRIORITIES, PROJECT_STATUS_CATEGORIES, type HealthValue, type ProjectStatusCategory, type ProjectTemplateDefaults } from "@cline/config/constants";
import { fillDailySeries } from "@cline/helpers";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { asRows, getDb } from "../client.js";
import { emitProjectEvent } from "../hooks.js";
import { users } from "../schema/auth.js";
import { labels } from "../schema/issues.js";
import { projectDailyStats, projectLabelLinks, projectMilestones, projectStatuses, projectTeams, projectTemplates, projectUpdates, projects } from "../schema/projects.js";
import { teams } from "../schema/workspace.js";
import type { ProjectItem } from "../view.js";
import { notifyMentions, notifyProjectAudience } from "./notifications.js";
import { noteUsageSoon } from "./usage.js";

export type ProjectMilestone = {
  id: string;
  projectId: string;
  name: string;
  description: string;
  targetDate: string | null;
  position: number;
  completedAt: string | null;
};

export type ProjectUpdateRecord = {
  id: string;
  projectId: string;
  authorId: string | null;
  authorName: string | null;
  health: string;
  bodyMd: string;
  createdAt: string;
};

export type ProjectStatusRecord = {
  id: string;
  name: string;
  category: ProjectStatusCategory;
  color: string;
  position: number;
  inUse: boolean;
};

export type ProjectTemplateRecord = {
  id: string;
  name: string;
  defaults: ProjectTemplateDefaults;
  bodyMd: string;
};

export type ProjectDetail = ProjectItem & {
  milestones: ProjectMilestone[];
  updates: ProjectUpdateRecord[];
  labelIds: string[];
  workflowId: string | null;
};

function isoDate(value: Date | string | null): string | null {
  if (!value) return null;
  return typeof value === "string" ? value : value.toISOString();
}

async function rollups(projectIds: string[]) {
  const empty = { counts: new Map<string, { total: number; done: number }>(), sparks: new Map<string, number[]>(), milestones: new Map<string, { name: string; targetDate: string | null }>() };
  if (projectIds.length === 0) return empty;
  const db = getDb();
  const idList = sql.join(projectIds.map((id) => sql`${id}`), sql`, `);
  const countRows = await db.execute<{ project_id: string; total: number; done: number }>(sql`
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
  const sparkRows = await db
    .select({ projectId: projectDailyStats.projectId, day: projectDailyStats.day, completedCount: projectDailyStats.completedCount })
    .from(projectDailyStats)
    .where(inArray(projectDailyStats.projectId, projectIds));
  const milestoneRows = await db
    .select()
    .from(projectMilestones)
    .where(inArray(projectMilestones.projectId, projectIds))
    .orderBy(asc(projectMilestones.position));
  const counts = new Map<string, { total: number; done: number }>();
  for (const row of asRows<{ project_id: string; total: number; done: number }>(countRows)) {
    counts.set(row.project_id, { total: Number(row.total), done: Number(row.done) });
  }
  const grouped = new Map<string, { day: string; value: number }[]>();
  for (const row of sparkRows) {
    const list = grouped.get(row.projectId) ?? [];
    list.push({ day: String(row.day), value: Number(row.completedCount) });
    grouped.set(row.projectId, list);
  }
  const sparks = new Map<string, number[]>();
  for (const id of projectIds) sparks.set(id, fillDailySeries(grouped.get(id) ?? [], 14));
  const milestones = new Map<string, { name: string; targetDate: string | null }>();
  for (const row of milestoneRows) {
    if (row.completedAt || milestones.has(row.projectId)) continue;
    const target = row.targetDate ? String(row.targetDate).slice(0, 10) : null;
    milestones.set(row.projectId, { name: row.name, targetDate: target });
  }
  return { counts, sparks, milestones };
}

export async function listProjects(teamId?: string | null): Promise<ProjectItem[]> {
  const db = getDb();
  const rows = await db
    .select({
      id: projects.id,
      teamId: projects.teamId,
      teamName: teams.name,
      name: projects.name,
      summary: projects.summary,
      status: projects.status,
      statusId: projects.statusId,
      statusName: projectStatuses.name,
      health: projects.health,
      priority: projects.priority,
      leadId: projects.leadId,
      leadName: users.name,
      leadEmail: users.email,
      leadAvatarUrl: users.avatarUrl,
      targetDate: projects.targetDate,
      startDate: projects.startDate,
      icon: projects.icon,
      color: projects.color,
      publicOnRoadmap: projects.publicOnRoadmap,
    })
    .from(projects)
    .leftJoin(teams, eq(projects.teamId, teams.id))
    .leftJoin(users, eq(projects.leadId, users.id))
    .leftJoin(projectStatuses, eq(projects.statusId, projectStatuses.id))
    .orderBy(asc(projects.name));
  const links = rows.length === 0 ? [] : await db.select().from(projectTeams).where(inArray(projectTeams.projectId, rows.map((row) => row.id)));
  const teamsByProject = new Map<string, string[]>();
  for (const link of links) {
    const list = teamsByProject.get(link.projectId) ?? [];
    list.push(link.teamId);
    teamsByProject.set(link.projectId, list);
  }
  const filtered = teamId ? rows.filter((row) => row.teamId === teamId || (teamsByProject.get(row.id) ?? []).includes(teamId)) : rows;
  const tally = await rollups(filtered.map((row) => row.id));
  return filtered.map((row) => {
    const count = tally.counts.get(row.id) ?? { total: 0, done: 0 };
    const teamIds = teamsByProject.get(row.id) ?? (row.teamId ? [row.teamId] : []);
    return {
      id: row.id,
      teamId: row.teamId,
      teamIds,
      teamName: row.teamName,
      name: row.name,
      summary: row.summary,
      status: row.status,
      statusId: row.statusId,
      statusName: row.statusName,
      health: row.health,
      priority: row.priority,
      leadId: row.leadId,
      leadName: row.leadName || row.leadEmail,
      leadAvatarUrl: row.leadAvatarUrl,
      targetDate: row.targetDate,
      startDate: row.startDate,
      icon: row.icon,
      color: row.color,
      issueCount: count.total,
      doneCount: count.done,
      percentComplete: count.total === 0 ? 0 : Math.round((count.done / count.total) * 100),
      activeMilestone: tally.milestones.get(row.id)?.name ?? null,
      activeMilestoneDate: tally.milestones.get(row.id)?.targetDate ?? null,
      sparkline: tally.sparks.get(row.id) ?? fillDailySeries([], 14),
      publicOnRoadmap: row.publicOnRoadmap,
    };
  });
}

async function plannedStatusId(): Promise<string | null> {
  const [row] = await getDb().select({ id: projectStatuses.id }).from(projectStatuses).where(eq(projectStatuses.category, "planned")).orderBy(asc(projectStatuses.position)).limit(1);
  return row?.id ?? null;
}

export async function createProject(input: {
  name: string;
  summary?: string;
  teamId?: string | null;
  teamIds?: string[];
  leadId?: string | null;
  status?: string;
  statusId?: string | null;
  health?: string;
  priority?: string;
  targetDate?: string | null;
  startDate?: string | null;
  icon?: string | null;
  color?: string | null;
  templateId?: string | null;
}): Promise<ProjectItem> {
  const name = input.name.trim();
  if (!name) throw new Error("A project needs a name.");
  const template = input.templateId ? await getProjectTemplate(input.templateId) : null;
  const defaults = template?.defaults ?? {};
  let statusId = input.statusId ?? defaults.statusId ?? null;
  if (!statusId && input.status && input.status in PROJECT_CATEGORY_TO_STATUS) {
    const [match] = await getDb()
      .select({ id: projectStatuses.id })
      .from(projectStatuses)
      .where(eq(projectStatuses.category, input.status as ProjectStatusCategory))
      .orderBy(asc(projectStatuses.position))
      .limit(1);
    statusId = match?.id ?? null;
  }
  if (!statusId) statusId = await plannedStatusId();
  const [status] = statusId ? await getDb().select().from(projectStatuses).where(eq(projectStatuses.id, statusId)).limit(1) : [];
  const teamIds = [...new Set([...(input.teamIds ?? []), ...(input.teamId ? [input.teamId] : []), ...(defaults.teamIds ?? [])])];
  const db = getDb();
  const [project] = await db
    .insert(projects)
    .values({
      name,
      summary: input.summary?.trim() || template?.bodyMd || "",
      teamId: teamIds[0] ?? input.teamId ?? null,
      leadId: input.leadId ?? defaults.leadId ?? null,
      status: status ? PROJECT_CATEGORY_TO_STATUS[status.category] : input.status || "planned",
      statusId: status?.id ?? null,
      health: (HEALTH_VALUES.includes((input.health || defaults.health || "none") as HealthValue) ? input.health || defaults.health || "none" : "none") as HealthValue,
      priority: (PROJECT_PRIORITIES.includes((input.priority || defaults.priority || "none") as (typeof PROJECT_PRIORITIES)[number]) ? input.priority || defaults.priority || "none" : "none") as (typeof PROJECT_PRIORITIES)[number],
      targetDate: input.targetDate || null,
      startDate: input.startDate || null,
      icon: input.icon || null,
      color: input.color || "#5e6ad2",
    })
    .returning();
  if (!project) throw new Error("Failed to create the project");
  if (teamIds.length > 0) await db.insert(projectTeams).values(teamIds.map((teamId) => ({ projectId: project.id, teamId }))).onConflictDoNothing();
  for (const [index, milestone] of (defaults.milestones ?? []).entries()) {
    if (!milestone.name?.trim()) continue;
    await db.insert(projectMilestones).values({ projectId: project.id, name: milestone.name.trim(), description: milestone.description ?? "", targetDate: milestone.targetDate ?? null, position: index });
  }
  if (defaults.labelIds && defaults.labelIds.length > 0) {
    await db.insert(projectLabelLinks).values(defaults.labelIds.map((labelId) => ({ projectId: project.id, labelId }))).onConflictDoNothing();
  }
  const [loaded] = (await listProjects()).filter((row) => row.id === project.id);
  if (!loaded) throw new Error("Failed to load the project");
  noteUsageSoon("projects_created", null);
  return loaded;
}

export async function getProject(id: string): Promise<ProjectDetail | null> {
  const [item] = (await listProjects()).filter((row) => row.id === id);
  if (!item) return null;
  const db = getDb();
  const [row] = await db.select({ workflowId: projects.workflowId }).from(projects).where(eq(projects.id, id)).limit(1);
  const milestones = await listProjectMilestones(id);
  const updates = await listProjectUpdates(id);
  const labelRows = await db.select({ labelId: projectLabelLinks.labelId }).from(projectLabelLinks).where(eq(projectLabelLinks.projectId, id));
  return { ...item, workflowId: row?.workflowId ?? null, milestones, updates, labelIds: labelRows.map((link) => link.labelId) };
}

export async function updateProject(input: {
  id: string;
  name?: string;
  summary?: string;
  leadId?: string | null;
  health?: string;
  priority?: string;
  targetDate?: string | null;
  startDate?: string | null;
  icon?: string | null;
  color?: string | null;
  teamIds?: string[];
  publicOnRoadmap?: boolean;
  workflowId?: string | null;
}): Promise<ProjectItem | null> {
  const patch: Partial<typeof projects.$inferInsert> = { updatedAt: new Date() };
  if (input.name !== undefined) patch.name = input.name.trim();
  if (input.summary !== undefined) patch.summary = input.summary;
  if (input.leadId !== undefined) patch.leadId = input.leadId;
  if (input.health !== undefined && HEALTH_VALUES.includes(input.health as HealthValue)) patch.health = input.health as HealthValue;
  if (input.priority !== undefined && PROJECT_PRIORITIES.includes(input.priority as (typeof PROJECT_PRIORITIES)[number])) patch.priority = input.priority as (typeof PROJECT_PRIORITIES)[number];
  if (input.targetDate !== undefined) patch.targetDate = input.targetDate;
  if (input.startDate !== undefined) patch.startDate = input.startDate;
  if (input.icon !== undefined) patch.icon = input.icon;
  if (input.color !== undefined) patch.color = input.color || "#5e6ad2";
  if (input.publicOnRoadmap !== undefined) patch.publicOnRoadmap = input.publicOnRoadmap;
  if (input.workflowId !== undefined) patch.workflowId = input.workflowId;
  if (input.teamIds) patch.teamId = input.teamIds[0] ?? null;
  await getDb().update(projects).set(patch).where(eq(projects.id, input.id));
  if (input.teamIds) await setProjectTeams(input.id, input.teamIds);
  const [loaded] = (await listProjects()).filter((row) => row.id === input.id);
  return loaded ?? null;
}

export async function setProjectStatus(projectId: string, statusId: string, actorId?: string | null): Promise<ProjectItem | null> {
  const db = getDb();
  const [status] = await db.select().from(projectStatuses).where(eq(projectStatuses.id, statusId)).limit(1);
  if (!status) throw new Error("Unknown project status.");
  const [before] = await db.select({ statusId: projects.statusId, name: projects.name }).from(projects).where(eq(projects.id, projectId)).limit(1);
  if (!before) return null;
  const [previous] = before.statusId ? await db.select({ name: projectStatuses.name }).from(projectStatuses).where(eq(projectStatuses.id, before.statusId)).limit(1) : [undefined];
  const now = new Date();
  await db
    .update(projects)
    .set({
      statusId,
      status: PROJECT_CATEGORY_TO_STATUS[status.category],
      completedAt: status.category === "completed" ? now : null,
      canceledAt: status.category === "canceled" ? now : null,
      updatedAt: now,
    })
    .where(eq(projects.id, projectId));
  if (before.statusId !== statusId) {
    await notifyProjectAudience({
      projectId,
      actorId,
      title: `${before.name} is now ${status.name}`,
      body: previous?.name ? `${previous.name} → ${status.name}` : status.name,
      eventId: `project-status:${projectId}:${statusId}:${now.toISOString()}`,
    }).catch(() => undefined);
    await emitProjectEvent({ projectId, type: "project.status_changed", actorId });
  }
  const [loaded] = (await listProjects()).filter((row) => row.id === projectId);
  return loaded ?? null;
}

export async function listProjectStatuses(): Promise<ProjectStatusRecord[]> {
  const db = getDb();
  const rows = await db.select().from(projectStatuses).orderBy(asc(projectStatuses.position), asc(projectStatuses.name));
  const used = await db.select({ statusId: projects.statusId }).from(projects);
  const inUse = new Set(used.map((row) => row.statusId).filter((id): id is string => Boolean(id)));
  return rows.map((row) => ({ id: row.id, name: row.name, category: row.category, color: row.color, position: row.position, inUse: inUse.has(row.id) }));
}

export async function createProjectStatus(input: { name: string; category: ProjectStatusCategory; color?: string }): Promise<ProjectStatusRecord> {
  const name = input.name.trim();
  if (!name) throw new Error("A status needs a name.");
  if (!PROJECT_STATUS_CATEGORIES.includes(input.category)) throw new Error("Unknown status category.");
  const existing = await listProjectStatuses();
  const [row] = await getDb()
    .insert(projectStatuses)
    .values({ name, category: input.category, color: input.color || "#5e6ad2", position: existing.length })
    .returning();
  if (!row) throw new Error("Failed to create the status");
  return { id: row.id, name: row.name, category: row.category, color: row.color, position: row.position, inUse: false };
}

export async function updateProjectStatus(input: { id: string; name?: string; category?: ProjectStatusCategory; color?: string; position?: number }): Promise<void> {
  const patch: Partial<typeof projectStatuses.$inferInsert> = {};
  if (input.name !== undefined) patch.name = input.name.trim();
  if (input.category !== undefined) {
    if (!PROJECT_STATUS_CATEGORIES.includes(input.category)) throw new Error("Unknown status category.");
    patch.category = input.category;
  }
  if (input.color !== undefined) patch.color = input.color;
  if (input.position !== undefined) patch.position = input.position;
  await getDb().update(projectStatuses).set(patch).where(eq(projectStatuses.id, input.id));
  if (input.category) {
    await getDb()
      .update(projects)
      .set({ status: PROJECT_CATEGORY_TO_STATUS[input.category], updatedAt: new Date() })
      .where(eq(projects.statusId, input.id));
  }
}

export async function deleteProjectStatus(id: string): Promise<void> {
  const [used] = await getDb().select({ id: projects.id }).from(projects).where(eq(projects.statusId, id)).limit(1);
  if (used) throw new Error("That status is in use.");
  await getDb().delete(projectStatuses).where(eq(projectStatuses.id, id));
}

export async function setProjectTeams(projectId: string, teamIds: string[]): Promise<void> {
  const unique = [...new Set(teamIds)];
  const db = getDb();
  await db.delete(projectTeams).where(eq(projectTeams.projectId, projectId));
  if (unique.length > 0) await db.insert(projectTeams).values(unique.map((teamId) => ({ projectId, teamId })));
  await db.update(projects).set({ teamId: unique[0] ?? null, updatedAt: new Date() }).where(eq(projects.id, projectId));
}

function toMilestone(row: typeof projectMilestones.$inferSelect): ProjectMilestone {
  return {
    id: row.id,
    projectId: row.projectId,
    name: row.name,
    description: row.description,
    targetDate: row.targetDate,
    position: row.position,
    completedAt: isoDate(row.completedAt),
  };
}

export async function listProjectMilestones(projectId: string): Promise<ProjectMilestone[]> {
  const rows = await getDb().select().from(projectMilestones).where(eq(projectMilestones.projectId, projectId)).orderBy(asc(projectMilestones.position));
  return rows.map(toMilestone);
}

export async function listMilestonesForProjects(projectIds: string[]): Promise<ProjectMilestone[]> {
  if (projectIds.length === 0) return [];
  const rows = await getDb().select().from(projectMilestones).where(inArray(projectMilestones.projectId, projectIds)).orderBy(asc(projectMilestones.position));
  return rows.map(toMilestone);
}

export async function createProjectMilestone(input: { projectId: string; name: string; description?: string; targetDate?: string | null }): Promise<ProjectMilestone> {
  const name = input.name.trim();
  if (!name) throw new Error("A milestone needs a name.");
  const existing = await listProjectMilestones(input.projectId);
  const [row] = await getDb()
    .insert(projectMilestones)
    .values({ projectId: input.projectId, name, description: input.description?.trim() ?? "", targetDate: input.targetDate ?? null, position: existing.length })
    .returning();
  if (!row) throw new Error("Failed to create the milestone");
  return toMilestone(row);
}

export async function updateProjectMilestone(input: { id: string; name?: string; description?: string; targetDate?: string | null; completed?: boolean; position?: number }): Promise<void> {
  const patch: Partial<typeof projectMilestones.$inferInsert> = {};
  if (input.name !== undefined) patch.name = input.name.trim();
  if (input.description !== undefined) patch.description = input.description;
  if (input.targetDate !== undefined) patch.targetDate = input.targetDate;
  if (input.position !== undefined) patch.position = input.position;
  if (input.completed !== undefined) patch.completedAt = input.completed ? new Date() : null;
  await getDb().update(projectMilestones).set(patch).where(eq(projectMilestones.id, input.id));
}

export async function deleteProjectMilestone(id: string): Promise<void> {
  await getDb().delete(projectMilestones).where(eq(projectMilestones.id, id));
}

export async function listProjectUpdates(projectId?: string): Promise<ProjectUpdateRecord[]> {
  const rows = await getDb()
    .select({
      id: projectUpdates.id,
      projectId: projectUpdates.projectId,
      authorId: projectUpdates.authorId,
      authorName: users.name,
      authorEmail: users.email,
      health: projectUpdates.health,
      bodyMd: projectUpdates.bodyMd,
      createdAt: projectUpdates.createdAt,
    })
    .from(projectUpdates)
    .leftJoin(users, eq(projectUpdates.authorId, users.id))
    .where(projectId ? eq(projectUpdates.projectId, projectId) : undefined)
    .orderBy(desc(projectUpdates.createdAt))
    .limit(100);
  return rows.map((row) => ({
    id: row.id,
    projectId: row.projectId,
    authorId: row.authorId,
    authorName: row.authorName || row.authorEmail,
    health: row.health,
    bodyMd: row.bodyMd,
    createdAt: row.createdAt.toISOString(),
  }));
}

export async function createProjectUpdate(input: { projectId: string; authorId?: string | null; health: string; bodyMd: string }): Promise<ProjectUpdateRecord> {
  if (!HEALTH_VALUES.includes(input.health as HealthValue)) throw new Error("Unknown health.");
  const health = input.health as HealthValue;
  const db = getDb();
  const [row] = await db.insert(projectUpdates).values({ projectId: input.projectId, authorId: input.authorId ?? null, health, bodyMd: input.bodyMd.trim() }).returning();
  if (!row) throw new Error("Failed to post the update");
  await db.update(projects).set({ health, updatedAt: new Date() }).where(eq(projects.id, input.projectId));
  const [loaded] = await listProjectUpdates(input.projectId);
  await notifyProjectAudience({
    projectId: input.projectId,
    actorId: input.authorId,
    title: "Project update",
    body: row.bodyMd.slice(0, 240),
    eventId: `project-update:${row.id}`,
  }).catch(() => undefined);
  if (input.authorId) {
    await notifyMentions({ body: row.bodyMd, actorId: input.authorId, projectId: input.projectId, eventId: `project-update:${row.id}:mention` }).catch(() => undefined);
  }
  await emitProjectEvent({ projectId: input.projectId, type: "project.update_created", actorId: input.authorId });
  if (!loaded || loaded.id !== row.id) {
    return { id: row.id, projectId: row.projectId, authorId: row.authorId, authorName: null, health: row.health, bodyMd: row.bodyMd, createdAt: row.createdAt.toISOString() };
  }
  return loaded;
}

export async function setProjectLabels(projectId: string, labelIds: string[]): Promise<void> {
  const unique = [...new Set(labelIds)];
  const db = getDb();
  if (unique.length > 0) {
    const found = await db.select({ id: labels.id }).from(labels).where(and(inArray(labels.id, unique), eq(labels.scope, "project")));
    if (found.length !== unique.length) throw new Error("Project labels only.");
  }
  await db.delete(projectLabelLinks).where(eq(projectLabelLinks.projectId, projectId));
  if (unique.length > 0) await db.insert(projectLabelLinks).values(unique.map((labelId) => ({ projectId, labelId })));
}

export async function listProjectTemplates(): Promise<ProjectTemplateRecord[]> {
  const rows = await getDb().select().from(projectTemplates).orderBy(asc(projectTemplates.name));
  return rows.map((row) => ({ id: row.id, name: row.name, defaults: row.defaults ?? {}, bodyMd: row.bodyMd }));
}

export async function getProjectTemplate(id: string): Promise<ProjectTemplateRecord | null> {
  const [row] = await getDb().select().from(projectTemplates).where(eq(projectTemplates.id, id)).limit(1);
  return row ? { id: row.id, name: row.name, defaults: row.defaults ?? {}, bodyMd: row.bodyMd } : null;
}

export async function saveProjectTemplate(input: { id?: string; name: string; defaults?: ProjectTemplateDefaults; bodyMd?: string; createdBy?: string | null }): Promise<ProjectTemplateRecord> {
  const name = input.name.trim();
  if (!name) throw new Error("A template needs a name.");
  const db = getDb();
  if (input.id) {
    await db.update(projectTemplates).set({ name, defaults: input.defaults ?? {}, bodyMd: input.bodyMd ?? "" }).where(eq(projectTemplates.id, input.id));
    const loaded = await getProjectTemplate(input.id);
    if (!loaded) throw new Error("Template not found.");
    return loaded;
  }
  const [row] = await db.insert(projectTemplates).values({ name, defaults: input.defaults ?? {}, bodyMd: input.bodyMd ?? "", createdBy: input.createdBy ?? null }).returning();
  if (!row) throw new Error("Failed to save the template");
  return { id: row.id, name: row.name, defaults: row.defaults ?? {}, bodyMd: row.bodyMd };
}

export async function deleteProjectTemplate(id: string): Promise<void> {
  await getDb().delete(projectTemplates).where(eq(projectTemplates.id, id));
}

export async function createProjectFromTemplate(templateId: string, name: string, actorId?: string | null): Promise<ProjectItem> {
  return createProject({ name, templateId, leadId: actorId ?? null });
}
