import { ISSUE_KEY_PREFIX, parseIssueKey } from "@cline/config/constants";

/** Ranked command-palette and `/search` hit. Cache entries are per user. */
export type SearchHit = {
  id: string;
  title: string;
  snippet: string;
  kind: "doc" | "issue";
  score: number;
  key?: string | null;
  /** Workflow state name, or the legacy issue state. */
  status?: string | null;
  priority?: string | null;
  /** Folder path, up to the folder and two parents. */
  folder?: string | null;
  updatedAt?: string | null;
};

export type SearchDraft = {
  id: string;
  title: string;
  snippet: string;
  kind: "doc" | "issue";
  bm25: number;
  key?: string | null;
  /** Global `issues.number`, kept so a bare-number query can outrank titles when the display key differs. */
  number?: number | null;
  status?: string | null;
  priority?: string | null;
  folder?: string | null;
  updatedAt?: string | null;
};

export type IssueTeamAccess = {
  visibility: "public" | "restricted" | "private";
  archived: boolean;
  member: boolean;
  /** Member of the parent team. Only restricted teams honor this. */
  parentMember: boolean;
};

/**
 * Spec for the issue visibility SQL.
 * Admins see every non-trashed issue, including private and archived teams
 * (`canSeeIssue` with a null team set in `agent-context.ts`).
 * Members see unteamed issues and issues on teams `listTeamsForUser` returns:
 * public, direct membership, or a restricted team whose parent they belong to.
 * Archived teams are omitted from that list, so members do not see them.
 */
export type IssueAccess = {
  viewerRole: "admin" | "member";
  trashed: boolean;
  team: IssueTeamAccess | null;
};

export type KeyPlan = {
  /** Uppercase LIKE pattern, already escaped, or null when the query is not key-shaped. */
  keyPrefix: string | null;
  bareNumber: number | null;
  exact: { teamKey: string; number: number } | null;
};

const MAX_QUERY = 200;
const MAX_ISSUE_NUMBER = 2_147_483_647;

function emptyKeyPlan(): KeyPlan {
  return { keyPrefix: null, bareNumber: null, exact: null };
}

function issueNumberInRange(number: number): boolean {
  return Number.isInteger(number) && number > 0 && number <= MAX_ISSUE_NUMBER;
}

export function normalizeQuery(query: string): string {
  return query.trim().replace(/\s+/g, " ").slice(0, MAX_QUERY);
}

export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

export function likePrefix(query: string): string {
  return `${escapeLike(query)}%`;
}

export function likeWordPrefix(query: string): string {
  return `% ${escapeLike(query)}%`;
}

export function likeContains(query: string): string {
  return `%${escapeLike(query)}%`;
}

/** Key lookup is separate from BM25. Titles and prose stay on the text paths. */
export function keyPlan(query: string): KeyPlan {
  const trimmed = normalizeQuery(query);
  if (/^\d+$/.test(trimmed)) {
    const number = Number(trimmed);
    if (!issueNumberInRange(number)) return emptyKeyPlan();
    return { keyPrefix: null, bareNumber: number, exact: null };
  }
  const parsed = parseIssueKey(trimmed);
  if (parsed) {
    if (!issueNumberInRange(parsed.number)) return emptyKeyPlan();
    return {
      keyPrefix: `${escapeLike(parsed.teamKey)}-${parsed.number}%`,
      bareNumber: null,
      exact: { teamKey: parsed.teamKey, number: parsed.number },
    };
  }
  if (/^[A-Za-z][A-Za-z0-9]{1,5}$/.test(trimmed) || /^[A-Za-z][A-Za-z0-9]{0,5}-$/.test(trimmed)) {
    return { keyPrefix: `${escapeLike(trimmed.toUpperCase())}%`, bareNumber: null, exact: null };
  }
  return { keyPrefix: null, bareNumber: null, exact: null };
}

export function titlePrefixKind(title: string, query: string): "exact" | "start" | "word" | null {
  const text = title.trim().toLowerCase();
  const needle = normalizeQuery(query).toLowerCase();
  if (!needle || !text) return null;
  if (text === needle) return "exact";
  if (text.startsWith(needle)) return "start";
  const words = text.split(/\s+/);
  for (let index = 1; index < words.length; index += 1) {
    if (words.slice(index).join(" ").startsWith(needle)) return "word";
  }
  return null;
}

export function folderMatches(folder: string | null | undefined, query: string): boolean {
  if (!folder) return false;
  if (titlePrefixKind(folder, query)) return true;
  return folder.split(/\s*\/\s*/).some((part) => titlePrefixKind(part, query) != null);
}

export function canViewIssue(access: IssueAccess): boolean {
  if (access.trashed) return false;
  if (access.viewerRole === "admin") return true;
  if (!access.team) return true;
  if (access.team.archived) return false;
  if (access.team.visibility === "public") return true;
  if (access.team.member) return true;
  if (access.team.visibility === "restricted" && access.team.parentMember) return true;
  return false;
}

/**
 * Body `ILIKE` is only for a missing ParadeDB operator. An empty BM25 result stays empty
 * for title/body text; title prefix and key lookup are separate statements.
 */
export function paradeFailure(error: unknown): boolean {
  const text = errorChain(error).toLowerCase();
  return text.includes("|||") || text.includes("pg_search") || text.includes("paradedb") || text.includes("pdb.") || text.includes("bm25");
}

function errorChain(error: unknown): string {
  const parts: string[] = [];
  let current: unknown = error;
  const seen = new Set<unknown>();
  while (current && typeof current === "object" && !seen.has(current)) {
    seen.add(current);
    const record = current as { message?: unknown; code?: unknown; cause?: unknown };
    if (typeof record.message === "string") parts.push(record.message);
    if (typeof record.code === "string") parts.push(record.code);
    current = record.cause;
  }
  if (typeof error === "string") parts.push(error);
  return parts.join("\n");
}

export function cleanSnippet(value: string, query: string, limit = 180): string {
  const stripped = value
    .replace(/<[^>]+>/g, " ")
    .replace(/\*\*/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!stripped) return "";
  const needle = normalizeQuery(query).toLowerCase();
  const at = needle ? stripped.toLowerCase().indexOf(needle) : -1;
  if (at < 0) return clipEnds(stripped, 0, limit);
  const start = Math.max(0, at - 48);
  return clipEnds(stripped, start, limit);
}

function clipEnds(value: string, start: number, limit: number): string {
  const slice = value.slice(start, start + limit).trim();
  const prefix = start > 0 ? "…" : "";
  const end = start + limit < value.length ? "…" : "";
  return `${prefix}${slice}${end}`;
}

function keyBoost(row: Pick<SearchDraft, "key" | "number">, query: string): number {
  const key = row.key?.trim() ?? "";
  const plan = keyPlan(query);
  const normalized = key.toUpperCase();
  const needle = normalizeQuery(query).toUpperCase();
  let score = 0;
  if (key && plan.exact && normalized === `${plan.exact.teamKey}-${plan.exact.number}`) score += 1_000;
  else if (key && plan.exact && plan.exact.teamKey === ISSUE_KEY_PREFIX && normalized.endsWith(`-${plan.exact.number}`) && normalized.startsWith(`${ISSUE_KEY_PREFIX}-`)) score += 1_000;
  if (plan.bareNumber != null) {
    const suffix = key ? normalized.match(/^[A-Z][A-Z0-9]{0,5}-(\d+)$/) : null;
    const suffixHit = Boolean(suffix && Number(suffix[1]) === plan.bareNumber);
    const globalHit = row.number != null && row.number === plan.bareNumber;
    if (suffixHit || globalHit) score += 800;
  }
  if (key && plan.keyPrefix && needle && normalized.startsWith(needle) && normalized !== needle) score += 500;
  return score;
}

function titleBoost(title: string, query: string): number {
  const kind = titlePrefixKind(title, query);
  if (kind === "exact") return 450;
  if (kind === "start") {
    const gap = title.trim().length - normalizeQuery(query).length;
    return 300 + Math.max(0, 48 - gap);
  }
  if (kind === "word") return 220;
  return 0;
}

export function rankScore(row: Pick<SearchDraft, "title" | "key" | "folder" | "bm25" | "number">, query: string): number {
  const bm25 = Number.isFinite(row.bm25) ? Math.min(Math.max(row.bm25, 0), 80) : 0;
  const folder = folderMatches(row.folder, query) ? 120 : 0;
  return keyBoost(row, query) + titleBoost(row.title, query) + folder + bm25;
}

export function shapeHit(row: SearchDraft, query: string): SearchHit {
  return {
    id: row.id,
    title: row.title.trim() || "Untitled",
    snippet: cleanSnippet(row.snippet, query),
    kind: row.kind,
    score: rankScore(row, query),
    key: blank(row.key),
    status: blank(row.status),
    priority: blank(row.priority),
    folder: blank(row.folder),
    updatedAt: blank(row.updatedAt),
  };
}

function blank(value: string | null | undefined): string | null {
  const text = value?.trim();
  return text ? text : null;
}

function preferSnippet(current: string, next: string, query: string): string {
  const a = cleanSnippet(current, query);
  const b = cleanSnippet(next, query);
  if (!a) return next;
  if (!b) return current;
  const needle = normalizeQuery(query).toLowerCase();
  const aHit = Boolean(needle && a.toLowerCase().includes(needle));
  const bHit = Boolean(needle && b.toLowerCase().includes(needle));
  if (aHit !== bHit) return aHit ? current : next;
  return a.length >= b.length ? current : next;
}

export function mergeDrafts(rows: SearchDraft[], query: string, limit: number): SearchHit[] {
  const byId = new Map<string, SearchDraft>();
  for (const row of rows) {
    if (!row.id) continue;
    const id = `${row.kind}:${row.id}`;
    const prev = byId.get(id);
    if (!prev) {
      byId.set(id, row);
      continue;
    }
    byId.set(id, {
      ...prev,
      title: prev.title || row.title,
      snippet: preferSnippet(prev.snippet, row.snippet, query),
      bm25: Math.max(prev.bm25, row.bm25),
      key: blank(prev.key) ?? blank(row.key),
      number: prev.number ?? row.number,
      status: blank(prev.status) ?? blank(row.status),
      priority: blank(prev.priority) ?? blank(row.priority),
      folder: blank(prev.folder) ?? blank(row.folder),
      updatedAt: blank(prev.updatedAt) ?? blank(row.updatedAt),
    });
  }
  return [...byId.values()]
    .map((row) => shapeHit(row, query))
    .sort((a, b) => b.score - a.score || a.title.localeCompare(b.title) || a.id.localeCompare(b.id))
    .slice(0, limit);
}
