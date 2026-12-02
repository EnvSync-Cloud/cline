import { assertSafeMcpUrl } from "../mcp-client.js";
import { requestJson, type FetchLike } from "./http.js";

const PAGE = 50;
const MAX_PAGES = 20;
const FIELDS = ["summary", "description", "status", "priority", "issuetype", "labels", "assignee", "parent", "comment", "issuelinks", "attachment", "project", "customfield_10016", "customfield_10020"];

export type JiraLiveCredentials = { siteUrl: string; email: string; apiToken: string };
export type LiveDeps = { fetchImpl?: FetchLike; sleep?: (ms: number) => Promise<void> };
export type JiraLivePayload = { projects: unknown[]; issues: unknown[] };

function authHeader(email: string, apiToken: string): string {
  return `Basic ${Buffer.from(`${email}:${apiToken}`, "utf8").toString("base64")}`;
}

export async function jiraOrigin(siteUrl: string): Promise<string> {
  const trimmed = siteUrl.trim();
  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let checked: URL;
  try {
    checked = await assertSafeMcpUrl(withProtocol);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Site URL is not valid.";
    throw new Error(message.replaceAll("MCP connector", "Jira site").replaceAll("MCP host", "Jira host").replaceAll("Connector URL", "Site URL"));
  }
  return checked.origin;
}

function searchParams(mode: "classic" | "jql", cursor: { startAt: number; nextPageToken: string }): string {
  const params = new URLSearchParams();
  params.set("jql", "ORDER BY created ASC");
  params.set("maxResults", String(PAGE));
  if (mode === "classic") params.set("startAt", String(cursor.startAt));
  else if (cursor.nextPageToken) params.set("nextPageToken", cursor.nextPageToken);
  if (mode === "classic") params.set("fields", FIELDS.join(","));
  else for (const field of FIELDS) params.append("fields", field);
  return params.toString();
}

async function getOk(origin: string, path: string, headers: Record<string, string>, deps: LiveDeps, secret: string) {
  const result = await requestJson({ fetchImpl: deps.fetchImpl, sleep: deps.sleep, url: `${origin}${path}`, headers, secret });
  if (result.status < 200 || result.status >= 300) throw new Error(`Import source returned ${result.status}.`);
  return result.body;
}

/** Live Jira Cloud REST v3 fetch. `origin` must already be a safe origin. */
export async function fetchJiraAt(origin: string, auth: JiraLiveCredentials, deps: LiveDeps = {}): Promise<JiraLivePayload> {
  const email = auth.email.trim();
  const apiToken = auth.apiToken.trim();
  if (!email || !apiToken) throw new Error("Jira live import needs a site URL, email, and API token.");
  const headers = { Accept: "application/json", Authorization: authHeader(email, apiToken) };
  const projects: unknown[] = [];
  let projectStart = 0;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const body = (await getOk(origin, `/rest/api/3/project/search?startAt=${projectStart}&maxResults=${PAGE}`, headers, deps, apiToken)) as { values?: unknown[]; isLast?: boolean };
    const values = Array.isArray(body?.values) ? body.values : [];
    if (values.length === 0) break;
    projects.push(...values);
    if (body?.isLast === true || values.length < PAGE) break;
    projectStart += values.length;
  }
  const issues: unknown[] = [];
  let mode: "classic" | "jql" = "classic";
  let startAt = 0;
  let nextPageToken = "";
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const path = mode === "classic" ? "/rest/api/3/search" : "/rest/api/3/search/jql";
    const result = await requestJson({
      fetchImpl: deps.fetchImpl,
      sleep: deps.sleep,
      url: `${origin}${path}?${searchParams(mode, { startAt, nextPageToken })}`,
      headers,
      secret: apiToken,
    });
    if (mode === "classic" && (result.status === 410 || result.status === 404)) {
      mode = "jql";
      page -= 1;
      continue;
    }
    if (result.status < 200 || result.status >= 300) throw new Error(`Import source returned ${result.status}.`);
    const record = result.body && typeof result.body === "object" ? (result.body as { issues?: unknown[]; nextPageToken?: string; isLast?: boolean; total?: number }) : {};
    const batch = Array.isArray(record.issues) ? record.issues : [];
    issues.push(...batch);
    if (batch.length === 0) break;
    if (mode === "jql") {
      nextPageToken = typeof record.nextPageToken === "string" ? record.nextPageToken : "";
      if (record.isLast !== false || !nextPageToken) break;
    } else {
      startAt += batch.length;
      if (typeof record.total === "number" && startAt >= record.total) break;
      if (batch.length < PAGE) break;
    }
  }
  return { projects, issues };
}

export async function fetchJiraCloud(auth: JiraLiveCredentials, deps: LiveDeps = {}): Promise<JiraLivePayload> {
  if (!auth.siteUrl.trim() || !auth.email.trim() || !auth.apiToken.trim()) throw new Error("Jira live import needs a site URL, email, and API token.");
  return fetchJiraAt(await jiraOrigin(auth.siteUrl), auth, deps);
}
