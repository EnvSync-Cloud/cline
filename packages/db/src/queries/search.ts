import { searchResultKey, getRedis } from "@cline/cache";
import { displayIssueKey } from "@cline/config/constants";
import type { SQL } from "drizzle-orm";
import { getDb } from "../client.js";
import { mergeDrafts, normalizeQuery, paradeFailure, type SearchDraft, type SearchHit } from "./search-match.js";
import { docBm25Sql, docBodySql, docPrefixSql, issueBm25Sql, issueBodySql, issueLexicalSql } from "./search-sql.js";

export type { SearchHit } from "./search-match.js";

export type SearchRunner = (query: SQL) => Promise<Record<string, unknown>[]>;

const ISSUE_LIMIT = 15;
const DOC_LIMIT = 15;

export async function searchWorkspace(query: string, userId: string): Promise<SearchHit[]> {
  const trimmed = normalizeQuery(query);
  if (!trimmed) return [];
  const cache = await getRedis();
  const key = searchResultKey(trimmed, userId);
  const cached = await cache.get(key);
  if (cached) {
    try {
      const parsed = JSON.parse(cached) as SearchHit[];
      if (Array.isArray(parsed)) return parsed;
    } catch {
      // Ignore a corrupt cache entry and query Postgres.
    }
  }
  const hits = await runSearch(trimmed, userId, executeSql);
  await cache.set(key, JSON.stringify(hits), 20);
  return hits;
}

/**
 * BM25 and the deliberate prefix/key statements. Body ILIKE runs only when ParadeDB throws.
 * An empty BM25 result is merged with prefix and key hits, not replaced by a body scan.
 */
export async function runSearch(query: string, userId: string, run: SearchRunner): Promise<SearchHit[]> {
  const trimmed = normalizeQuery(query);
  if (!trimmed) return [];
  const [issues, docs] = await Promise.all([searchIssues(trimmed, userId, run), searchDocs(trimmed, userId, run)]);
  return [...issues, ...docs];
}

async function searchDocs(query: string, userId: string, run: SearchRunner): Promise<SearchHit[]> {
  const lexicalPromise = run(docPrefixSql(userId, query))
    .then((rows) => docsFrom(rows, false))
    .catch((error: unknown) => {
      logSearch("doc prefix search failed", error);
      return [] as SearchDraft[];
    });
  try {
    const ranked = docsFrom(await run(docBm25Sql(userId, query)), true);
    return mergeDrafts([...ranked, ...(await lexicalPromise)], query, DOC_LIMIT);
  } catch (error) {
    const lexical = await lexicalPromise;
    if (!paradeFailure(error)) {
      logSearch("document bm25 search failed", error);
      return mergeDrafts(lexical, query, DOC_LIMIT);
    }
    try {
      const body = docsFrom(await run(docBodySql(userId, query)), false);
      return mergeDrafts([...body, ...lexical], query, DOC_LIMIT);
    } catch (bodyError) {
      logSearch("document search failed", bodyError);
      return mergeDrafts(lexical, query, DOC_LIMIT);
    }
  }
}

async function searchIssues(query: string, userId: string, run: SearchRunner): Promise<SearchHit[]> {
  const lexicalPromise = run(issueLexicalSql(userId, query))
    .then((rows) => issuesFrom(rows, false))
    .catch((error: unknown) => {
      logSearch("issue key search failed", error);
      return [] as SearchDraft[];
    });
  try {
    const ranked = issuesFrom(await run(issueBm25Sql(userId, query)), true);
    return mergeDrafts([...ranked, ...(await lexicalPromise)], query, ISSUE_LIMIT);
  } catch (error) {
    const lexical = await lexicalPromise;
    if (!paradeFailure(error)) {
      logSearch("issue bm25 search failed", error);
      return mergeDrafts(lexical, query, ISSUE_LIMIT);
    }
    try {
      const body = issuesFrom(await run(issueBodySql(userId, query)), false);
      return mergeDrafts([...body, ...lexical], query, ISSUE_LIMIT);
    } catch (bodyError) {
      logSearch("issue search failed", bodyError);
      return mergeDrafts(lexical, query, ISSUE_LIMIT);
    }
  }
}

async function executeSql(query: SQL): Promise<Record<string, unknown>[]> {
  return rowsOf(await getDb().execute(query));
}

function docsFrom(rows: Record<string, unknown>[], bm25: boolean): SearchDraft[] {
  return rows
    .map((row) => ({
      id: text(row, "id"),
      title: text(row, "title") || "Untitled",
      snippet: text(row, "snippet"),
      kind: "doc" as const,
      bm25: bm25 ? numberValue(row.score) : 0,
      folder: text(row, "folder") || null,
      updatedAt: timeValue(row.updated_at),
    }))
    .filter((row) => row.id);
}

function issuesFrom(rows: Record<string, unknown>[], bm25: boolean): SearchDraft[] {
  return rows
    .map((row) => {
      const teamNumberText = text(row, "team_number");
      const teamNumber = teamNumberText ? numberValue(teamNumberText) : null;
      return {
        id: text(row, "id"),
        title: text(row, "title"),
        snippet: text(row, "snippet"),
        kind: "issue" as const,
        bm25: bm25 ? numberValue(row.score) : 0,
        key: displayIssueKey({
          number: numberValue(row.number),
          teamKey: text(row, "team_key") || null,
          teamNumber: teamNumber != null && Number.isFinite(teamNumber) ? teamNumber : null,
        }),
        number: issueNumber(row.number),
        status: text(row, "status") || null,
        priority: text(row, "priority") || null,
      };
    })
    .filter((row) => row.id);
}

function logSearch(message: string, error: unknown) {
  const detail = error instanceof Error ? error.message : "unknown";
  console.error(message, detail.slice(0, 300));
}

function text(row: Record<string, unknown>, key: string) {
  const value = row[key];
  return value == null ? "" : String(value);
}

function issueNumber(value: unknown): number | null {
  if (typeof value !== "number" && typeof value !== "string") return null;
  const number = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(number) || number <= 0) return null;
  return number;
}

function numberValue(value: unknown): number {
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) ? number : 0;
}

function timeValue(value: unknown): string | null {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString();
  if (typeof value === "string" && value.trim()) {
    const date = new Date(value);
    if (!Number.isNaN(date.getTime())) return date.toISOString();
  }
  return null;
}

function rowsOf(result: unknown): Record<string, unknown>[] {
  const list = Array.isArray(result)
    ? result
    : result && typeof result === "object" && "rows" in result && Array.isArray((result as { rows: unknown }).rows)
      ? (result as { rows: unknown[] }).rows
      : [];
  return list.filter((row): row is Record<string, unknown> => Boolean(row) && typeof row === "object");
}
