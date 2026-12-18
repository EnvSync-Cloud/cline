import { searchResultKey, getRedis } from "@cline/cache";
import { displayIssueKey } from "@cline/config/constants";
import { sql } from "drizzle-orm";
import { getDb } from "../client.js";
import { effectiveDocRole } from "./access.js";

export type SearchHit = {
  id: string;
  title: string;
  snippet: string;
  kind: "doc" | "issue";
  score: number;
  key?: string | null;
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

function issueHit(row: Record<string, unknown>, score = 0): SearchHit {
  const teamKey = text(row, "team_key");
  const number = Number(text(row, "number")) || 0;
  const rawTeamNumber = text(row, "team_number");
  const teamNumber = rawTeamNumber ? Number(rawTeamNumber) : null;
  return {
    id: text(row, "id"),
    title: text(row, "title"),
    snippet: text(row, "snippet"),
    kind: "issue",
    score,
    key: displayIssueKey({ number, teamKey: teamKey || null, teamNumber: teamNumber && Number.isFinite(teamNumber) ? teamNumber : null }),
  };
}

async function searchIssuesLike(query: string): Promise<SearchHit[]> {
  const pattern = `%${escapeLike(query)}%`;
  const result = await getDb().execute(sql`
    select i.id::text as id, i.title, i.number::text as number, i.team_number::text as team_number, t.key as team_key,
      left(coalesce(nullif(i.description, ''), i.comment_text), 180) as snippet
    from issues i
    left join teams t on t.id = i.team_id
    where i.trashed_at is null
      and (
        i.title ilike ${pattern}
        or i.description ilike ${pattern}
        or i.comment_text ilike ${pattern}
        or (coalesce(t.key, 'CLN') || '-' || i.number::text) ilike ${pattern}
        or (coalesce(t.key, 'CLN') || '-' || coalesce(i.team_number, i.number)::text) ilike ${pattern}
      )
    order by i.number desc
    limit 15
  `);
  return rowsOf(result).map((row) => issueHit(row));
}

async function searchIssuesByKey(query: string): Promise<SearchHit[]> {
  const pattern = `%${escapeLike(query)}%`;
  const result = await getDb().execute(sql`
    select i.id::text as id, i.title, i.number::text as number, i.team_number::text as team_number, t.key as team_key
    from issues i
    left join teams t on t.id = i.team_id
    where i.trashed_at is null
      and (
        (coalesce(t.key, 'CLN') || '-' || i.number::text) ilike ${pattern}
        or (coalesce(t.key, 'CLN') || '-' || coalesce(i.team_number, i.number)::text) ilike ${pattern}
      )
    order by i.number desc
    limit 15
  `);
  return rowsOf(result).map((row) => issueHit(row));
}

function mergeHits(primary: SearchHit[], extra: SearchHit[]): SearchHit[] {
  const seen = new Set(primary.map((hit) => hit.id));
  const merged = [...primary];
  for (const hit of extra) {
    if (seen.has(hit.id)) continue;
    seen.add(hit.id);
    merged.push(hit);
  }
  return merged.slice(0, 15);
}

async function searchIssues(query: string): Promise<SearchHit[]> {
  try {
    const result = await getDb().execute(sql`
      select i.id::text as id, i.title, i.number::text as number, i.team_number::text as team_number, t.key as team_key,
        pdb.score(i.id) as score,
        coalesce(pdb.snippet(i.description), pdb.snippet(i.comment_text), left(i.description, 180), '') as snippet
      from issues i
      left join teams t on t.id = i.team_id
      where i.trashed_at is null
        and (i.title ||| ${query} or i.description ||| ${query} or i.comment_text ||| ${query})
      order by score desc, i.number desc
      limit 15
    `);
    const ranked = rowsOf(result).map((row) => issueHit(row, Number(row.score) || 0));
    if (ranked.length > 0) {
      const keyed = await searchIssuesByKey(query).catch(() => []);
      return mergeHits(ranked, keyed);
    }
  } catch {
    // ParadeDB is optional. ILIKE covers title and team keys.
  }
  return searchIssuesLike(query);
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
