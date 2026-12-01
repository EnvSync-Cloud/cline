import { searchResultKey, getRedis } from "@cline/cache";
import { sql } from "drizzle-orm";
import { getDb } from "../client.js";
import { effectiveDocRole } from "./access.js";

export type SearchHit = {
  id: string;
  title: string;
  snippet: string;
  kind: "doc" | "issue";
  score: number;
};

function escapeLike(value: string) {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

export async function searchWorkspace(query: string, userId: string): Promise<SearchHit[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const cache = await getRedis();
  const key = searchResultKey(trimmed, userId);
  const cached = await cache.get(key);
  if (cached) {
    try {
      return JSON.parse(cached) as SearchHit[];
    } catch {
      // Ignore a corrupt cache entry and query Postgres.
    }
  }
  const hits = await searchUncached(trimmed, userId);
  await cache.set(key, JSON.stringify(hits), 20);
  return hits;
}

async function searchUncached(query: string, userId: string): Promise<SearchHit[]> {
  const db = getDb();
  try {
    const result = await db.execute(sql`
      select d.id::text as id, d.title, coalesce(pdb.snippet(d.plain_text), left(d.plain_text, 180)) as snippet, pdb.score(d.id) as score
      from docs d
      where d.kind = 'page'
        and (d.title ||| ${query} or d.plain_text ||| ${query})
        and effective_doc_role(d.id, ${userId}::uuid) is not null
      order by score desc, d.id asc
      limit 25
    `);
    const docs = rowsOf(result).map((row) => ({
      id: text(row, "id"),
      title: text(row, "title"),
      snippet: text(row, "snippet"),
      kind: "doc" as const,
      score: Number(row.score) || 0,
    }));
    return [...docs, ...(await searchIssues(query))];
  } catch {
    return fallbackSearch(query, userId);
  }
}

async function fallbackSearch(query: string, userId: string): Promise<SearchHit[]> {
  const pattern = `%${escapeLike(query)}%`;
  const db = getDb();
  const result = await db.execute(sql`
    select id::text as id, title, left(plain_text, 180) as snippet
    from docs
    where kind = 'page' and (title ilike ${pattern} or plain_text ilike ${pattern})
    limit 50
  `);
  const docs: SearchHit[] = [];
  for (const row of rowsOf(result)) {
    const id = text(row, "id");
    const role = await effectiveDocRole(id, userId);
    if (!role) continue;
    docs.push({ id, title: text(row, "title"), snippet: text(row, "snippet"), kind: "doc", score: 0 });
    if (docs.length >= 25) break;
  }
  return [...docs, ...(await searchIssues(query))];
}

async function searchIssues(query: string): Promise<SearchHit[]> {
  const pattern = `%${escapeLike(query)}%`;
  const result = await getDb().execute(sql`
    select id::text as id, title, number
    from issues
    where title ilike ${pattern} or ('CLN-' || number::text) ilike ${pattern}
    order by number desc
    limit 15
  `);
  return rowsOf(result).map((row) => ({
    id: text(row, "id"),
    title: `CLN-${text(row, "number")} ${text(row, "title")}`,
    snippet: "",
    kind: "issue" as const,
    score: 0,
  }));
}

function text(row: Record<string, unknown>, key: string) {
  const value = row[key];
  return value == null ? "" : String(value);
}

function rowsOf(result: unknown): Record<string, unknown>[] {
  const list = Array.isArray(result)
    ? result
    : result && typeof result === "object" && "rows" in result && Array.isArray((result as { rows: unknown }).rows)
      ? (result as { rows: unknown[] }).rows
      : [];
  return list.filter((row): row is Record<string, unknown> => Boolean(row) && typeof row === "object");
}
