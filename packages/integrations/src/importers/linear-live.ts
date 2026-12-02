import { asArray, asRecord, textOf } from "@cline/helpers";
import { requestJson, type FetchLike } from "./http.js";

const ENDPOINT = "https://api.linear.app/graphql";
const MAX_PAGES = 20;

export type LinearLiveCredentials = { apiKey: string };
export type LiveDeps = { fetchImpl?: FetchLike; sleep?: (ms: number) => Promise<void> };

const TEAMS = `query($after: String) { teams(first: 50, after: $after) { nodes { id name key } pageInfo { hasNextPage endCursor } } }`;
const PROJECTS = `query($after: String) { projects(first: 50, after: $after) { nodes { id name description state targetDate teams { nodes { id } } projectMilestones { nodes { id name targetDate } } } pageInfo { hasNextPage endCursor } } }`;
const ISSUES = `query($after: String) { issues(first: 50, after: $after) { nodes { id identifier title description priority estimate state { name type } team { id name key } project { id name description state targetDate } assignee { email name displayName } labels { nodes { name } } cycle { name } parent { id } comments(first: 30) { nodes { id body user { email name displayName } } } relations { nodes { id type relatedIssue { id } } } attachments { nodes { id title url } } } pageInfo { hasNextPage endCursor } } }`;

function authorization(apiKey: string): string {
  const value = apiKey.trim();
  if (/^(bearer|basic)\s+/i.test(value)) return value;
  return value;
}

function nodesOf(value: unknown): unknown[] {
  return asArray(asRecord(value)?.nodes);
}

export function shapeLinearIssue(raw: unknown): Record<string, unknown> {
  const node = asRecord(raw) ?? {};
  const assignee = asRecord(node.assignee);
  const comments = nodesOf(node.comments).map((comment) => {
    const item = asRecord(comment) ?? {};
    const user = asRecord(item.user);
    return { id: item.id, body: item.body, user: user ? { email: user.email, name: textOf(user.name) || textOf(user.displayName) } : null };
  });
  return {
    id: node.id,
    identifier: node.identifier,
    title: node.title,
    description: node.description,
    priority: node.priority,
    estimate: node.estimate,
    state: node.state,
    team: node.team,
    project: node.project,
    assignee: assignee ? { email: assignee.email, name: textOf(assignee.name) || textOf(assignee.displayName) } : null,
    labels: nodesOf(node.labels),
    cycle: node.cycle,
    parent: node.parent,
    comments,
    relations: nodesOf(node.relations),
    attachments: nodesOf(node.attachments),
  };
}

export function shapeLinearProject(raw: unknown): Record<string, unknown> {
  const node = asRecord(raw) ?? {};
  const milestones = asRecord(node.projectMilestones);
  return {
    id: node.id,
    name: node.name,
    description: node.description,
    state: node.state,
    targetDate: node.targetDate,
    teamIds: nodesOf(node.teams).map((team) => textOf(asRecord(team)?.id)).filter(Boolean),
    projectMilestones: Array.isArray(milestones?.nodes) ? milestones.nodes : asArray(node.projectMilestones),
  };
}

async function connection(apiKey: string, query: string, root: string, deps: LiveDeps): Promise<unknown[]> {
  const collected: unknown[] = [];
  let after: string | null = null;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const result = await requestJson({
      fetchImpl: deps.fetchImpl,
      sleep: deps.sleep,
      url: ENDPOINT,
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json", Authorization: authorization(apiKey) },
      body: JSON.stringify({ query, variables: { after } }),
      secret: apiKey.trim(),
    });
    if (result.status < 200 || result.status >= 300) throw new Error(`Import source returned ${result.status}.`);
    const record = result.body && typeof result.body === "object" ? (result.body as { data?: Record<string, unknown>; errors?: unknown[] }) : {};
    const data = record.data?.[root];
    if (!data) throw new Error("Linear rejected the query.");
    collected.push(...nodesOf(data));
    const pageInfo = asRecord(asRecord(data)?.pageInfo);
    if (pageInfo?.hasNextPage !== true) break;
    const cursor = textOf(pageInfo.endCursor);
    if (!cursor) break;
    after = cursor;
  }
  return collected;
}

export async function fetchLinearWorkspace(auth: LinearLiveCredentials, deps: LiveDeps = {}): Promise<{ teams: unknown[]; projects: unknown[]; issues: unknown[] }> {
  const apiKey = auth.apiKey.trim();
  if (!apiKey) throw new Error("Linear live import needs an API key.");
  const [teams, projects, issues] = await Promise.all([
    connection(apiKey, TEAMS, "teams", deps),
    connection(apiKey, PROJECTS, "projects", deps),
    connection(apiKey, ISSUES, "issues", deps),
  ]);
  return { teams, projects: projects.map(shapeLinearProject), issues: issues.map(shapeLinearIssue) };
}
