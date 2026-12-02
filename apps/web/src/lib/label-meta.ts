import { getDb, labels, projectLabelLinks } from "@cline/db";

/** Extra per-label facts the settings table shows: created date and, for project labels, project usage. */
export async function getLabelMeta(scope: "issue" | "project"): Promise<{ createdAt: Record<string, string>; projectUsage: Record<string, number> }> {
  const db = getDb();
  const rows = await db.select({ id: labels.id, createdAt: labels.createdAt }).from(labels);
  const createdAt: Record<string, string> = {};
  for (const row of rows) createdAt[row.id] = row.createdAt.toISOString();
  const projectUsage: Record<string, number> = {};
  if (scope === "project") {
    const links = await db.select({ labelId: projectLabelLinks.labelId }).from(projectLabelLinks);
    for (const link of links) projectUsage[link.labelId] = (projectUsage[link.labelId] ?? 0) + 1;
  }
  return { createdAt, projectUsage };
}
