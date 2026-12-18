import { displayIssueKey } from "@cline/config/constants";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { asRows, getDb } from "../client.js";
import { initiatives, initiativeProjects } from "../schema/initiatives.js";
import { issueLabels, issues } from "../schema/issues.js";
import { projectLabelLinks, projectTeams, projects } from "../schema/projects.js";
import { publicSnapshots } from "../schema/docs.js";
import { publicRoadmaps, roadmapViews } from "../schema/roadmap.js";
import { teams } from "../schema/workspace.js";
import {
  asRoadmapBucket,
  asRoadmapColumn,
  defaultRoadmapColumn,
  normalizeQuarter,
  publicBucketLabel,
  publicRoadmapHtml,
  type PublicRoadmapCard,
  type RoadmapBucket,
  type RoadmapColumn,
  type RoadmapLayout,
} from "./roadmap-public.js";

export type { PublicRoadmapCard, RoadmapBucket, RoadmapColumn, RoadmapLayout };

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export type PublicRoadmapRecord = {
  id: string;
  slug: string;
  title: string;
  summary: string;
  published: boolean;
  createdAt: string;
  updatedAt: string;
};

export type RoadmapFlag = { id: string; label: string; publicOnRoadmap: boolean };

function toRoadmap(row: typeof publicRoadmaps.$inferSelect): PublicRoadmapRecord {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    summary: row.summary,
    published: row.published,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function getPublicRoadmap(): Promise<PublicRoadmapRecord> {
  const db = getDb();
  const [existing] = await db.select().from(publicRoadmaps).orderBy(asc(publicRoadmaps.createdAt)).limit(1);
  if (existing) return toRoadmap(existing);
  const [created] = await db
    .insert(publicRoadmaps)
    .values({ slug: "roadmap", title: "Roadmap", summary: "", published: false })
    .returning();
  if (!created) throw new Error("Failed to create the roadmap");
  return toRoadmap(created);
}

export async function updatePublicRoadmap(input: { slug?: string; title?: string; summary?: string; published?: boolean }): Promise<PublicRoadmapRecord> {
  const current = await getPublicRoadmap();
  const slug = (input.slug ?? current.slug).trim().toLowerCase();
  if (!SLUG.test(slug)) throw new Error("Use a public URL of lowercase letters, numbers, and dashes.");
  const [snapshot] = await getDb().select({ slug: publicSnapshots.slug }).from(publicSnapshots).where(eq(publicSnapshots.slug, slug)).limit(1);
  if (snapshot) throw new Error("That public URL is already used by a published page.");
  const title = (input.title ?? current.title).trim();
  if (!title) throw new Error("The roadmap needs a title.");
  const [row] = await getDb()
    .update(publicRoadmaps)
    .set({
      slug,
      title,
      summary: input.summary ?? current.summary,
      published: input.published ?? current.published,
      updatedAt: new Date(),
    })
    .where(eq(publicRoadmaps.id, current.id))
    .returning();
  if (!row) throw new Error("Roadmap not found.");
  return toRoadmap(row);
}

export async function setRoadmapVisibility(input: { kind: "project" | "initiative" | "issue"; id: string; visible: boolean }): Promise<void> {
  const db = getDb();
  if (input.kind === "project") {
    await db.update(projects).set({ publicOnRoadmap: input.visible, updatedAt: new Date() }).where(eq(projects.id, input.id));
    return;
  }
  if (input.kind === "initiative") {
    await db.update(initiatives).set({ publicOnRoadmap: input.visible, updatedAt: new Date() }).where(eq(initiatives.id, input.id));
    return;
  }
  await db.update(issues).set({ publicOnRoadmap: input.visible, updatedAt: new Date() }).where(eq(issues.id, input.id));
}

export async function listRoadmapFlags(): Promise<{ projects: RoadmapFlag[]; initiatives: RoadmapFlag[]; issues: RoadmapFlag[] }> {
  const db = getDb();
  const [projectRows, initiativeRows, issueRows] = await Promise.all([
    db.select({ id: projects.id, name: projects.name, publicOnRoadmap: projects.publicOnRoadmap }).from(projects).orderBy(asc(projects.name)),
    db.select({ id: initiatives.id, name: initiatives.name, publicOnRoadmap: initiatives.publicOnRoadmap }).from(initiatives).orderBy(asc(initiatives.name)),
    db
      .select({ id: issues.id, number: issues.number, title: issues.title, publicOnRoadmap: issues.publicOnRoadmap, teamKey: teams.key })
      .from(issues)
      .leftJoin(teams, eq(issues.teamId, teams.id))
      .where(isNull(issues.trashedAt))
      .orderBy(asc(issues.number))
      .limit(300),
  ]);
  return {
    projects: projectRows.map((row) => ({ id: row.id, label: row.name, publicOnRoadmap: row.publicOnRoadmap })),
    initiatives: initiativeRows.map((row) => ({ id: row.id, label: row.name, publicOnRoadmap: row.publicOnRoadmap })),
    issues: issueRows.map((row) => ({
      id: row.id,
      label: `${row.teamKey ?? "CLN"}-${row.number} ${row.title}`,
      publicOnRoadmap: row.publicOnRoadmap,
    })),
  };
}

export type RoadmapFilters = {
  teamId?: string | null;
  projectId?: string | null;
  initiativeId?: string | null;
  labelId?: string | null;
};

export type RoadmapItem = {
  kind: "project" | "initiative" | "issue";
  id: string;
  title: string;
  key: string | null;
  href: string;
  status: string;
  publicSummary: string;
  quarter: string;
  bucket: RoadmapBucket | "";
  column: RoadmapColumn;
  publicBucket: PublicRoadmapCard["bucket"];
  publicOnRoadmap: boolean;
  teamIds: string[];
  projectIds: string[];
  initiativeIds: string[];
  labelIds: string[];
};

export type RoadmapViewRecord = {
  id: string;
  name: string;
  layout: RoadmapLayout;
  teamId: string | null;
  projectId: string | null;
  initiativeId: string | null;
  labelId: string | null;
  published: boolean;
};

export function roadmapItemVisible(item: RoadmapItem, filter: RoadmapFilters): boolean {
  if (filter.teamId && !item.teamIds.includes(filter.teamId)) return false;
  if (filter.projectId) {
    const hit = item.kind === "project" ? item.id === filter.projectId : item.projectIds.includes(filter.projectId);
    if (!hit) return false;
  }
  if (filter.initiativeId) {
    const hit = item.kind === "initiative" ? item.id === filter.initiativeId : item.initiativeIds.includes(filter.initiativeId);
    if (!hit) return false;
  }
  if (filter.labelId && !item.labelIds.includes(filter.labelId)) return false;
  return true;
}

export async function listRoadmapItems(): Promise<RoadmapItem[]> {
  const db = getDb();
  const [projectRows, initiativeRows, issueRows, projectTeamRows, initiativeProjectRows, issueProjectRows, projectLabelRows, issueLabelRows] = await Promise.all([
    db
      .select({
        id: projects.id,
        name: projects.name,
        status: projects.status,
        teamId: projects.teamId,
        publicSummary: projects.publicSummary,
        quarter: projects.roadmapQuarter,
        bucket: projects.roadmapBucket,
        column: projects.roadmapColumn,
        publicOnRoadmap: projects.publicOnRoadmap,
      })
      .from(projects)
      .orderBy(asc(projects.name)),
    db
      .select({
        id: initiatives.id,
        name: initiatives.name,
        status: initiatives.status,
        publicSummary: initiatives.publicSummary,
        quarter: initiatives.roadmapQuarter,
        bucket: initiatives.roadmapBucket,
        column: initiatives.roadmapColumn,
        publicOnRoadmap: initiatives.publicOnRoadmap,
      })
      .from(initiatives)
      .orderBy(asc(initiatives.name)),
    db
      .select({
        id: issues.id,
        title: issues.title,
        number: issues.number,
        state: issues.state,
        teamId: issues.teamId,
        teamKey: teams.key,
        teamNumber: issues.teamNumber,
        projectId: issues.projectId,
        publicSummary: issues.publicSummary,
        quarter: issues.roadmapQuarter,
        bucket: issues.roadmapBucket,
        column: issues.roadmapColumn,
        publicOnRoadmap: issues.publicOnRoadmap,
      })
      .from(issues)
      .leftJoin(teams, eq(issues.teamId, teams.id))
      .where(isNull(issues.trashedAt))
      .orderBy(asc(issues.number))
      .limit(400),
    db.select({ projectId: projectTeams.projectId, teamId: projectTeams.teamId }).from(projectTeams),
    db.select({ initiativeId: initiativeProjects.initiativeId, projectId: initiativeProjects.projectId }).from(initiativeProjects),
    db.execute(sql`select issue_id::text as issue_id, project_id::text as project_id from issue_projects`),
    db.select({ projectId: projectLabelLinks.projectId, labelId: projectLabelLinks.labelId }).from(projectLabelLinks),
    db.select({ issueId: issueLabels.issueId, labelId: issueLabels.labelId }).from(issueLabels),
  ]);
  const extraIssueProjects = asRows<{ issue_id: string; project_id: string }>(issueProjectRows);
  const projectTeamsById = new Map<string, string[]>();
  for (const row of projectTeamRows) {
    const list = projectTeamsById.get(row.projectId) ?? [];
    list.push(row.teamId);
    projectTeamsById.set(row.projectId, list);
  }
  const initiativesByProject = new Map<string, string[]>();
  const projectsByInitiative = new Map<string, string[]>();
  for (const row of initiativeProjectRows) {
    const projectsFor = projectsByInitiative.get(row.initiativeId) ?? [];
    projectsFor.push(row.projectId);
    projectsByInitiative.set(row.initiativeId, projectsFor);
    const initiativesFor = initiativesByProject.get(row.projectId) ?? [];
    initiativesFor.push(row.initiativeId);
    initiativesByProject.set(row.projectId, initiativesFor);
  }
  const teamsByProject = (projectId: string, fallback: string | null) => {
    const linked = projectTeamsById.get(projectId) ?? [];
    return [...new Set(fallback ? [fallback, ...linked] : linked)];
  };
  const items: RoadmapItem[] = [];
  for (const row of projectRows) {
    const column = asRoadmapColumn(row.column) || defaultRoadmapColumn(row.status);
    const done = defaultRoadmapColumn(row.status) === "later";
    items.push({
      kind: "project",
      id: row.id,
      title: row.name,
      key: null,
      href: `/projects/${row.id}`,
      status: row.status,
      publicSummary: row.publicSummary,
      quarter: row.quarter,
      bucket: asRoadmapBucket(row.bucket),
      column,
      publicBucket: publicBucketLabel({ bucket: row.bucket, column, done }),
      publicOnRoadmap: row.publicOnRoadmap,
      teamIds: teamsByProject(row.id, row.teamId),
      projectIds: [row.id],
      initiativeIds: initiativesByProject.get(row.id) ?? [],
      labelIds: projectLabelRows.filter((link) => link.projectId === row.id).map((link) => link.labelId),
    });
  }
  for (const row of initiativeRows) {
    const column = asRoadmapColumn(row.column) || defaultRoadmapColumn(row.status);
    const projectIds = projectsByInitiative.get(row.id) ?? [];
    const teamIds = [...new Set(projectIds.flatMap((projectId) => items.find((item) => item.kind === "project" && item.id === projectId)?.teamIds ?? []))];
    items.push({
      kind: "initiative",
      id: row.id,
      title: row.name,
      key: null,
      href: `/initiatives/${row.id}`,
      status: row.status,
      publicSummary: row.publicSummary,
      quarter: row.quarter,
      bucket: asRoadmapBucket(row.bucket),
      column,
      publicBucket: publicBucketLabel({ bucket: row.bucket, column, done: defaultRoadmapColumn(row.status) === "later" }),
      publicOnRoadmap: row.publicOnRoadmap,
      teamIds,
      projectIds,
      initiativeIds: [row.id],
      labelIds: [],
    });
  }
  for (const row of issueRows) {
    const column = asRoadmapColumn(row.column) || defaultRoadmapColumn(row.state);
    const projectIds = [...new Set([row.projectId, ...extraIssueProjects.filter((link) => link.issue_id === row.id).map((link) => link.project_id)].filter((id): id is string => Boolean(id)))];
    const initiativeIds = [...new Set(projectIds.flatMap((projectId) => initiativesByProject.get(projectId) ?? []))];
    items.push({
      kind: "issue",
      id: row.id,
      title: row.title,
      key: displayIssueKey({ number: row.number, teamKey: row.teamKey, teamNumber: row.teamNumber }),
      href: `/issues/${displayIssueKey({ number: row.number, teamKey: row.teamKey, teamNumber: row.teamNumber })}`,
      status: row.state,
      publicSummary: row.publicSummary,
      quarter: row.quarter,
      bucket: asRoadmapBucket(row.bucket),
      column,
      publicBucket: publicBucketLabel({ bucket: row.bucket, column, done: row.state === "Done" }),
      publicOnRoadmap: row.publicOnRoadmap,
      teamIds: row.teamId ? [row.teamId] : [],
      projectIds,
      initiativeIds,
      labelIds: issueLabelRows.filter((link) => link.issueId === row.id).map((link) => link.labelId),
    });
  }
  return items;
}

function toView(row: typeof roadmapViews.$inferSelect): RoadmapViewRecord {
  const layout = row.layout === "timeline" || row.layout === "list" ? row.layout : "columns";
  return {
    id: row.id,
    name: row.name,
    layout,
    teamId: row.teamId,
    projectId: row.projectId,
    initiativeId: row.initiativeId,
    labelId: row.labelId,
    published: row.published,
  };
}

export async function listRoadmapViews(): Promise<RoadmapViewRecord[]> {
  const rows = await getDb().select().from(roadmapViews).orderBy(asc(roadmapViews.name));
  return rows.map(toView);
}

export async function saveRoadmapView(input: {
  id?: string | null;
  name: string;
  layout: RoadmapLayout;
  teamId?: string | null;
  projectId?: string | null;
  initiativeId?: string | null;
  labelId?: string | null;
  createdBy?: string | null;
}): Promise<RoadmapViewRecord> {
  const name = input.name.trim();
  if (!name) throw new Error("A view needs a name.");
  const layout: RoadmapLayout = input.layout === "timeline" || input.layout === "list" ? input.layout : "columns";
  const values = {
    name,
    layout,
    teamId: input.teamId || null,
    projectId: input.projectId || null,
    initiativeId: input.initiativeId || null,
    labelId: input.labelId || null,
    updatedAt: new Date(),
  };
  if (input.id) {
    const [row] = await getDb().update(roadmapViews).set(values).where(eq(roadmapViews.id, input.id)).returning();
    if (!row) throw new Error("View not found.");
    return toView(row);
  }
  const [row] = await getDb()
    .insert(roadmapViews)
    .values({ ...values, createdBy: input.createdBy ?? null })
    .returning();
  if (!row) throw new Error("Could not save the view.");
  return toView(row);
}

export async function publishRoadmapView(id: string): Promise<RoadmapViewRecord> {
  const db = getDb();
  await db.update(roadmapViews).set({ published: false, updatedAt: new Date() }).where(eq(roadmapViews.published, true));
  const [row] = await db.update(roadmapViews).set({ published: true, updatedAt: new Date() }).where(eq(roadmapViews.id, id)).returning();
  if (!row) throw new Error("View not found.");
  return toView(row);
}

export async function deleteRoadmapView(id: string): Promise<void> {
  await getDb().delete(roadmapViews).where(eq(roadmapViews.id, id));
}

export async function updateRoadmapItem(input: {
  kind: "project" | "initiative" | "issue";
  id: string;
  publicSummary?: string;
  quarter?: string;
  bucket?: string;
  column?: string;
  publicOnRoadmap?: boolean;
}): Promise<void> {
  const patch: {
    publicSummary?: string;
    roadmapQuarter?: string;
    roadmapBucket?: string;
    roadmapColumn?: string;
    publicOnRoadmap?: boolean;
    updatedAt: Date;
  } = { updatedAt: new Date() };
  if (input.publicSummary !== undefined) patch.publicSummary = input.publicSummary.trim().slice(0, 280);
  if (input.quarter !== undefined) patch.roadmapQuarter = normalizeQuarter(input.quarter);
  if (input.bucket !== undefined) {
    const bucket = asRoadmapBucket(input.bucket);
    if (input.bucket && !bucket) throw new Error("Bucket must be Planned, Building, or Shipped.");
    patch.roadmapBucket = bucket;
  }
  if (input.column !== undefined) {
    const column = asRoadmapColumn(input.column);
    if (input.column && !column) throw new Error("Column must be Now, Next, or Later.");
    patch.roadmapColumn = column;
  }
  if (input.publicOnRoadmap !== undefined) patch.publicOnRoadmap = input.publicOnRoadmap;
  const db = getDb();
  const table = input.kind === "project" ? projects : input.kind === "initiative" ? initiatives : issues;
  const [row] = await db.update(table).set(patch).where(eq(table.id, input.id)).returning({ id: table.id });
  if (!row) throw new Error("Item not found.");
}

/** Read-only HTML. Null when the slug is missing or the roadmap is unpublished. */
export async function renderPublishedRoadmap(slug: string): Promise<{ title: string; html: string } | null> {
  const [roadmap] = await getDb().select().from(publicRoadmaps).where(and(eq(publicRoadmaps.slug, slug), eq(publicRoadmaps.published, true))).limit(1);
  if (!roadmap) return null;
  const [publishedView] = await getDb().select().from(roadmapViews).where(eq(roadmapViews.published, true)).limit(1);
  const filter: RoadmapFilters = publishedView
    ? { teamId: publishedView.teamId, projectId: publishedView.projectId, initiativeId: publishedView.initiativeId, labelId: publishedView.labelId }
    : {};
  const cards: PublicRoadmapCard[] = (await listRoadmapItems())
    .filter((item) => item.publicOnRoadmap && roadmapItemVisible(item, filter))
    .map((item) => ({ title: item.title, key: item.key, summary: item.publicSummary, quarter: item.quarter, bucket: item.publicBucket }));
  return { title: roadmap.title, html: publicRoadmapHtml({ title: roadmap.title, summary: roadmap.summary, cards }) };
}
