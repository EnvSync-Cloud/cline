import { desc, eq } from "drizzle-orm";
import { getDb } from "../client.js";
import { issueActivity } from "../schema/issue-core.js";
import { issues } from "../schema/issues.js";
import { projectUpdates, projects } from "../schema/projects.js";
import { releases } from "../schema/releases.js";
import { users } from "../schema/auth.js";
import { teams } from "../schema/workspace.js";

export type PulseItem = {
  id: string;
  kind: "issue" | "project_update" | "release";
  title: string;
  detail: string;
  createdAt: string;
  href: string | null;
};

export async function listPulse(teamId?: string | null): Promise<PulseItem[]> {
  const db = getDb();
  const activity = await db
    .select({
      id: issueActivity.id,
      type: issueActivity.type,
      createdAt: issueActivity.createdAt,
      issueId: issues.id,
      issueTitle: issues.title,
      issueNumber: issues.number,
      teamId: issues.teamId,
      teamKey: teams.key,
      teamNumber: issues.teamNumber,
      actorName: users.name,
    })
    .from(issueActivity)
    .innerJoin(issues, eq(issueActivity.issueId, issues.id))
    .leftJoin(teams, eq(issues.teamId, teams.id))
    .leftJoin(users, eq(issueActivity.actorId, users.id))
    .orderBy(desc(issueActivity.createdAt))
    .limit(80);
  const updates = await db
    .select({
      id: projectUpdates.id,
      bodyMd: projectUpdates.bodyMd,
      health: projectUpdates.health,
      createdAt: projectUpdates.createdAt,
      projectId: projects.id,
      projectName: projects.name,
      teamId: projects.teamId,
      authorName: users.name,
    })
    .from(projectUpdates)
    .innerJoin(projects, eq(projectUpdates.projectId, projects.id))
    .leftJoin(users, eq(projectUpdates.authorId, users.id))
    .orderBy(desc(projectUpdates.createdAt))
    .limit(40);
  const releaseRows = teamId
    ? []
    : await db.select().from(releases).orderBy(desc(releases.createdAt)).limit(20);
  const items: PulseItem[] = [];
  for (const row of activity) {
    if (teamId && row.teamId !== teamId) continue;
    const key = row.teamKey && row.teamNumber ? `${row.teamKey}-${row.teamNumber}` : `CLN-${row.issueNumber}`;
    items.push({
      id: `activity:${row.id}`,
      kind: "issue",
      title: `${key} ${row.issueTitle}`,
      detail: `${row.actorName || "Someone"} · ${row.type.replaceAll("_", " ")}`,
      createdAt: row.createdAt.toISOString(),
      href: `/issues/${key}`,
    });
  }
  for (const row of updates) {
    if (teamId && row.teamId !== teamId) continue;
    items.push({
      id: `update:${row.id}`,
      kind: "project_update",
      title: row.projectName,
      detail: `${row.authorName || "Someone"} · ${row.health} · ${row.bodyMd.slice(0, 140)}`,
      createdAt: row.createdAt.toISOString(),
      href: `/projects/${row.projectId}`,
    });
  }
  for (const row of releaseRows) {
    items.push({
      id: `release:${row.id}`,
      kind: "release",
      title: row.name,
      detail: `${row.status} · ${row.tagName || row.version || "untagged"}`,
      createdAt: row.createdAt.toISOString(),
      href: `/releases/${row.id}`,
    });
  }
  return items.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)).slice(0, 100);
}
