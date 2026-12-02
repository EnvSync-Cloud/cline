import { posthogEnv } from "@cline/config";

const WRITE_WORDS = /\b(insert|alter|drop|delete|update|create|truncate|grant|revoke|attach|detach|optimize|rename|replace|undrop|exchange|kill|system)\b/i;

export class HogQLError extends Error {
  readonly status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = "HogQLError";
    this.status = status;
  }
}

export type AnalyticsConnection = {
  configured: boolean;
  clientConfigured: boolean;
  queryConfigured: boolean;
  host: string;
  apiHost: string;
  projectId: string | null;
  missing: string[];
};

export type HogQLTable = {
  configured: true;
  columns: string[];
  types: string[];
  results: unknown[][];
  hogql: string;
  timings: unknown;
};

export type HogQLSetup = {
  configured: false;
  setup: {
    missing: string[];
    host: string;
    apiHost: string;
    projectId: string | null;
  };
};

export function analyticsStatus(): AnalyticsConnection {
  const env = posthogEnv();
  return {
    configured: env.queryConfigured,
    clientConfigured: env.clientConfigured,
    queryConfigured: env.queryConfigured,
    host: env.host,
    apiHost: env.apiHost,
    projectId: env.projectId || null,
    missing: [...env.missing],
  };
}

export function clampHogQLLimit(limit: number | undefined): number {
  if (limit == null || !Number.isFinite(limit)) return 100;
  return Math.min(1000, Math.max(1, Math.trunc(limit)));
}

function withoutComments(query: string): string {
  return query.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/--[^\n]*/g, " ");
}

function withoutStrings(query: string): string {
  return query.replace(/'(?:''|[^'])*'/g, " ").replace(/"(?:[^"]|"")*"/g, " ");
}

/** One read-only statement. Rejects writes and stacked statements. */
export function guardHogQL(query: string, limit?: number): string {
  const stripped = withoutComments(query).trim().replace(/;+\s*$/g, "").trim();
  const scanned = withoutStrings(stripped);
  if (!stripped) throw new HogQLError("Query is empty.");
  if (scanned.includes(";")) throw new HogQLError("Only a single statement is allowed.");
  if (!/^(select|with)\b/i.test(scanned)) throw new HogQLError("Query must start with SELECT or WITH.");
  if (WRITE_WORDS.test(scanned) || /\binto\s+(outfile|function)\b/i.test(scanned)) throw new HogQLError("Only read-only queries are allowed.");
  if (/\blimit\b/i.test(scanned)) return stripped;
  return `${stripped} LIMIT ${clampHogQLLimit(limit)}`;
}

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.map((item) => String(item)) : [];
}

function messageFrom(payload: unknown): string {
  if (!payload || typeof payload !== "object") return "";
  const record = payload as Record<string, unknown>;
  const detail = record.detail ?? record.error ?? record.message;
  if (typeof detail === "string") return detail.slice(0, 300);
  if (Array.isArray(detail)) {
    return detail
      .map((item) => (typeof item === "string" ? item : JSON.stringify(item)))
      .join("; ")
      .slice(0, 300);
  }
  return "";
}

function normalizeRows(results: unknown, columns: string[]): unknown[][] {
  if (!Array.isArray(results)) return [];
  return results.map((row) => {
    if (Array.isArray(row)) return row;
    if (row && typeof row === "object") {
      const record = row as Record<string, unknown>;
      if (columns.length > 0) return columns.map((column) => record[column]);
      return Object.values(record);
    }
    return [row];
  });
}

export async function runHogQLQuery(raw: string, limit?: number): Promise<HogQLTable | HogQLSetup> {
  const env = posthogEnv();
  if (!env.queryConfigured) {
    return {
      configured: false,
      setup: {
        missing: env.missing.filter((name) => name !== "NEXT_PUBLIC_POSTHOG_KEY"),
        host: env.host,
        apiHost: env.apiHost,
        projectId: env.projectId || null,
      },
    };
  }
  const query = guardHogQL(raw, limit);
  const cap = clampHogQLLimit(limit);
  const url = `${env.apiHost}/api/projects/${encodeURIComponent(env.projectId)}/query/`;
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(12_000),
      headers: {
        authorization: `Bearer ${env.personalApiKey}`,
        "content-type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({ query: { kind: "HogQLQuery", query } }),
    });
  } catch (error) {
    const name = error instanceof Error ? error.name : "";
    if (name === "TimeoutError" || name === "AbortError") throw new HogQLError("PostHog did not respond in time.", 504);
    throw new HogQLError("PostHog could not be reached.", 502);
  }
  if (response.status >= 300 && response.status < 400) throw new HogQLError("PostHog refused the query.", 502);
  const payload = (await response.json().catch(() => null)) as unknown;
  if (!response.ok) {
    throw new HogQLError(messageFrom(payload) || "PostHog rejected the query.", response.status >= 500 ? 502 : 400);
  }
  const record = payload && typeof payload === "object" ? (payload as Record<string, unknown>) : {};
  const columns = stringList(record.columns);
  return {
    configured: true,
    columns,
    types: stringList(record.types),
    results: normalizeRows(record.results, columns).slice(0, cap),
    hogql: typeof record.hogql === "string" ? record.hogql : query,
    timings: record.timings ?? null,
  };
}
