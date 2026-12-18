import { sql } from "drizzle-orm";
import { getDb } from "../client.js";
import { users } from "../schema/auth.js";
import { initiatives } from "../schema/initiatives.js";
import { projects } from "../schema/projects.js";
import { ilike, or } from "drizzle-orm";

export type CatalogHit = {
  id: string;
  title: string;
  kind: "project" | "initiative" | "release" | "member";
  href: string;
};

function like(value: string) {
  return `%${value.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

function rowsOf(result: unknown): Record<string, unknown>[] {
  const list = Array.isArray(result)
    ? result
    : result && typeof result === "object" && "rows" in result && Array.isArray((result as { rows: unknown }).rows)
      ? (result as { rows: unknown[] }).rows
      : [];
  return list.filter((row): row is Record<string, unknown> => Boolean(row) && typeof row === "object");
}

async function rankedNames(query: string, table: "projects" | "initiatives" | "releases", extra: string): Promise<{ id: string; title: string }[] | null> {
  try {
    const result = await getDb().execute(sql`
      select id::text as id, name as title, pdb.score(id) as score
      from ${sql.raw(table)}
      where name ||| ${query} or ${sql.raw(extra)} ||| ${query}
      order by score desc, name asc
      limit 8
    `);
    return rowsOf(result).map((row) => ({ id: String(row.id ?? ""), title: String(row.title ?? "") })).filter((row) => row.id);
  } catch {
    return null;
  }
}

export async function searchCatalog(query: string): Promise<CatalogHit[]> {
  const text = query.trim();
  if (!text) return [];
  const pattern = like(text);
  const db = getDb();
  const [projectRanked, initiativeRanked, releaseRanked, memberRows] = await Promise.all([
    rankedNames(text, "projects", "summary"),
    rankedNames(text, "initiatives", "description"),
    rankedNames(text, "releases", "version"),
    db
      .select({ id: users.id, name: users.name, email: users.email })
      .from(users)
      .where(or(ilike(users.name, pattern), ilike(users.email, pattern)))
      .limit(8),
  ]);
  const projectRows =
    projectRanked ??
    (await db.select({ id: projects.id, title: projects.name }).from(projects).where(or(ilike(projects.name, pattern), ilike(projects.summary, pattern))).limit(8));
  const initiativeRows =
    initiativeRanked ??
    (await db.select({ id: initiatives.id, title: initiatives.name }).from(initiatives).where(or(ilike(initiatives.name, pattern), ilike(initiatives.description, pattern))).limit(8));
  const releaseRows =
    releaseRanked ??
    rowsOf(
      await db.execute(sql`
        select id::text as id, name as title
        from releases
        where name ilike ${pattern} or version ilike ${pattern}
        order by name asc
        limit 8
      `),
    ).map((row) => ({ id: String(row.id ?? ""), title: String(row.title ?? "") }));
  return [
    ...projectRows.map((row) => ({ id: row.id, title: row.title, kind: "project" as const, href: `/projects/${row.id}` })),
    ...initiativeRows.map((row) => ({ id: row.id, title: row.title, kind: "initiative" as const, href: `/initiatives/${row.id}` })),
    ...releaseRows.map((row) => ({ id: row.id, title: row.title, kind: "release" as const, href: `/releases/${row.id}` })),
    ...memberRows.map((row) => ({ id: row.id, title: row.name?.trim() || row.email, kind: "member" as const, href: "/settings/administration/members" })),
  ];
}
