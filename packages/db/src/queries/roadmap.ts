import { and, asc, eq, isNull } from "drizzle-orm";
import { getDb } from "../client.js";
import { initiatives } from "../schema/initiatives.js";
import { issues } from "../schema/issues.js";
import { projects } from "../schema/projects.js";
import { publicSnapshots } from "../schema/docs.js";
import { publicRoadmaps } from "../schema/roadmap.js";
import { teams } from "../schema/workspace.js";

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

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] ?? char);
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

/** Read-only HTML. Null when the slug is missing or the roadmap is unpublished. */
export async function renderPublishedRoadmap(slug: string): Promise<{ title: string; html: string } | null> {
  const [roadmap] = await getDb().select().from(publicRoadmaps).where(and(eq(publicRoadmaps.slug, slug), eq(publicRoadmaps.published, true))).limit(1);
  if (!roadmap) return null;
  const db = getDb();
  const [projectRows, initiativeRows, issueRows] = await Promise.all([
    db
      .select({ name: projects.name, summary: projects.summary, status: projects.status, health: projects.health, targetDate: projects.targetDate })
      .from(projects)
      .where(eq(projects.publicOnRoadmap, true))
      .orderBy(asc(projects.name)),
    db
      .select({ name: initiatives.name, description: initiatives.description, status: initiatives.status, health: initiatives.health, targetDate: initiatives.targetDate })
      .from(initiatives)
      .where(eq(initiatives.publicOnRoadmap, true))
      .orderBy(asc(initiatives.name)),
    db
      .select({ number: issues.number, title: issues.title, state: issues.state, teamKey: teams.key })
      .from(issues)
      .leftJoin(teams, eq(issues.teamId, teams.id))
      .where(and(eq(issues.publicOnRoadmap, true), isNull(issues.trashedAt)))
      .orderBy(asc(issues.number))
      .limit(200),
  ]);
  const cards = (items: string[]) => items.join("") || `<div class="card">Nothing public yet.</div>`;
  const body = [
    `<h1>${escapeHtml(roadmap.title)}</h1>`,
    roadmap.summary ? `<p>${escapeHtml(roadmap.summary)}</p>` : "",
    `<h2>Initiatives</h2>`,
    cards(
      initiativeRows.map(
        (item) =>
          `<div class="card"><strong>${escapeHtml(item.name)}</strong><div class="key">${escapeHtml(item.status)} · ${escapeHtml(item.health)}${item.targetDate ? ` · ${escapeHtml(item.targetDate)}` : ""}</div><p>${escapeHtml(item.description)}</p></div>`,
      ),
    ),
    `<h2>Projects</h2>`,
    cards(
      projectRows.map(
        (item) =>
          `<div class="card"><strong>${escapeHtml(item.name)}</strong><div class="key">${escapeHtml(item.status)} · ${escapeHtml(item.health)}${item.targetDate ? ` · ${escapeHtml(item.targetDate)}` : ""}</div><p>${escapeHtml(item.summary)}</p></div>`,
      ),
    ),
    `<h2>Issues</h2>`,
    cards(issueRows.map((item) => `<div class="card"><div class="key">${escapeHtml(item.teamKey ?? "CLN")}-${item.number} · ${escapeHtml(item.state)}</div><div>${escapeHtml(item.title)}</div></div>`)),
  ].join("");
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(roadmap.title)}</title>
<style>
  body { margin: 0; background: #101114; color: #f4f4f5; font: 15px/1.55 ui-sans-serif, system-ui, sans-serif; }
  main { max-width: 720px; margin: 0 auto; padding: 48px 20px 80px; }
  h1 { font-size: 28px; font-weight: 560; letter-spacing: -0.02em; }
  h2 { margin: 28px 0 8px; font-size: 13px; letter-spacing: 0.04em; text-transform: uppercase; color: #a1a1aa; }
  p { white-space: pre-wrap; }
  .card { border: 1px solid #2a2c33; border-radius: 8px; padding: 10px 12px; margin-top: 8px; }
  .key { color: #a1a1aa; font-family: ui-monospace, monospace; font-size: 12px; }
</style>
</head>
<body><main>${body}</main></body>
</html>`;
  return { title: roadmap.title, html };
}
