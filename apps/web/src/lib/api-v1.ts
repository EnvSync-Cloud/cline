import { getRedis } from "@cline/cache";
import {
  AGENT_COMMENT_KINDS,
  API_VERSION,
  WORKFLOW_STATES,
  displayIssueKey,
  openapiDocument,
  type WorkflowState,
} from "@cline/config";
import {
  createIssue,
  createIssueComment,
  createLabel,
  createProject,
  createProjectUpdate,
  delegateIssue,
  getDocById,
  getIssueById,
  getIssueByKey,
  getProject,
  linkIssues,
  listInitiatives,
  listIssueActivity,
  listIssueComments,
  listIssueRelations,
  listIssues,
  listLabels,
  listMembers,
  listPages,
  listProjectUpdates,
  listProjects,
  listReleases,
  listTeamCycles,
  listTeamMembers,
  listTeams,
  listViews,
  listWebhookDeliveries,
  setIssueTrashed,
  undelegateIssue,
  unlinkIssues,
  updateIssue,
  updateProject,
  noteUsage as noteUsageMetric,
  type BoardIssue,
} from "@cline/db";
import { agentPatchError, allowsScope, pageItems, takeRateLimit, type ApiNeed, type RateLimitResult, type RateLimitStore } from "@cline/helpers";
import { recordAudit } from "@cline/integrations";
import { ZodError, z } from "zod";
import { authenticateRequest, type ApiAuth } from "./api-auth";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const STABLE = "1970-01-01T00:00:00.000Z";

class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

function json(data: unknown, status = 200, extra?: Record<string, string>): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...extra },
  });
}

function fail(status: number, code: string, message: string, extra?: Record<string, string>): Response {
  return json({ error: { code, message } }, status, extra);
}

function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || request.headers.get("x-real-ip")?.trim() || "local";
}

async function redisStore(): Promise<RateLimitStore | null> {
  try {
    return await getRedis();
  } catch {
    return null;
  }
}

async function noteApiCall(store: RateLimitStore | null, userId: string) {
  // Usage is best-effort. A stale @cline/db require-cache (e.g. after rebuilding
  // the package while next dev is running) can leave noteUsage undefined and
  // must not 500 public endpoints like /api/v1/openapi.json.
  try {
    if (typeof noteUsageMetric === "function") {
      void noteUsageMetric("api_calls", userId === "public" ? null : userId).catch(() => undefined);
    }
  } catch {
    // ignore
  }
  if (!store?.available) return;
  const day = new Date().toISOString().slice(0, 10);
  for (const key of [`usage:api_calls:${day}`, `usage:api_calls:${day}:${userId}`]) {
    try {
      const next = Number((await store.get(key)) ?? "0") + 1;
      await store.set(key, String(Number.isFinite(next) ? next : 1), 45 * 24 * 60 * 60);
    } catch {
      // Phase 8 owns the durable usage table. This counter is best-effort.
    }
  }
}

function withRate(response: Response, limit: RateLimitResult): Response {
  const headers = new Headers(response.headers);
  headers.set("x-ratelimit-limit", String(limit.limit));
  headers.set("x-ratelimit-remaining", String(limit.remaining));
  headers.set("cache-control", "no-store");
  return new Response(response.body, { status: response.status, headers });
}

function paging(url: URL): { limit: number; cursor: string | null } {
  const raw = Number(url.searchParams.get("limit") ?? "50");
  return { limit: Number.isFinite(raw) ? raw : 50, cursor: url.searchParams.get("cursor") || null };
}

function listed<T extends { id: string }>(rows: T[], url: URL, at?: (row: T) => string) {
  const { limit, cursor } = paging(url);
  const hadCreatedAt = rows.some((row) => "createdAt" in row && typeof (row as { createdAt?: unknown }).createdAt === "string");
  const stamped = rows.map((row) => {
    const own = "createdAt" in row && typeof (row as { createdAt?: unknown }).createdAt === "string" ? (row as { createdAt: string }).createdAt : "";
    return { ...row, createdAt: at ? at(row) : own || STABLE };
  });
  const page = pageItems(stamped, limit, cursor);
  if (hadCreatedAt || at) return page;
  return {
    nextCursor: page.nextCursor,
    data: page.data.map((row) => {
      const { createdAt: _stamp, ...rest } = row;
      return rest;
    }),
  };
}

async function readBody(request: Request): Promise<unknown> {
  const text = await request.text();
  if (!text.trim()) return {};
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new ApiError(400, "validation", "Invalid JSON.");
  }
}

function deny(auth: ApiAuth, need: ApiNeed) {
  if (auth.isAgent && (need === "admin" || need === "issues:create" || need === "write")) {
    throw new ApiError(403, "forbidden", "Agents cannot change that.");
  }
  if (!allowsScope(auth.scopes, need)) throw new ApiError(403, "forbidden", "This token cannot do that.");
}

function publicIssue(issue: BoardIssue) {
  return { ...issue, key: displayIssueKey(issue) };
}

async function issueByRef(ref: string, allowTrashed = false): Promise<BoardIssue> {
  const issue = UUID.test(ref) ? await getIssueById(ref) : await getIssueByKey(ref);
  if (!issue || (!allowTrashed && issue.trashedAt)) throw new ApiError(404, "not_found", "Issue not found.");
  return issue;
}

async function audited(auth: ApiAuth, action: string, entityType: string, entityId: string | null) {
  try {
    await recordAudit({
      actorId: auth.user.id,
      action,
      entityType,
      entityId,
      metadata: { via: auth.via, appId: auth.appId, actorType: auth.isAgent ? "app" : "user" },
    });
  } catch (error) {
    console.error("[audit]", error instanceof Error ? error.message : error);
  }
}

function toError(error: unknown): Response {
  if (error instanceof ApiError) return fail(error.status, error.code, error.message);
  if (error instanceof ZodError) {
    const message = error.issues.map((issue) => issue.message).join(" ") || "Invalid request.";
    return fail(400, "validation", message);
  }
  if (error instanceof Error) {
    if (error.message === "Invalid cursor") return fail(400, "validation", "Invalid cursor.");
    if (/not found/i.test(error.message)) return fail(404, "not_found", error.message);
    if (/cannot|only an admin|not allowed|agents /i.test(error.message)) return fail(403, "forbidden", error.message);
    if (error.message.length > 240 || /sql|syntax|password|secret|token/i.test(error.message)) return fail(400, "bad_request", "Request failed.");
    return fail(400, "bad_request", error.message);
  }
  return fail(400, "bad_request", "Request failed.");
}

const stateSchema = z.enum(["Backlog", "Todo", "In Progress", "Done"]);
const uuid = z.string().uuid();

async function dispatch(request: Request, auth: ApiAuth, path: string[]): Promise<Response> {
  const url = new URL(request.url);
  const method = request.method;
  const [a, b, c, d] = path;

  if (path.length === 0 && method === "GET") {
    return json({ version: API_VERSION, openapi: "/api/v1/openapi.json" });
  }

  if (a === "users" && path.length === 1 && method === "GET") {
    deny(auth, "read");
    const members = await listMembers();
    return json(listed(members.map((member) => ({ id: member.id, name: member.name, email: member.email, role: member.role, status: member.status })), url));
  }
  if (a === "users" && b === "me" && path.length === 2 && method === "GET") {
    deny(auth, "read");
    const user = auth.user;
    return json({ id: user.id, name: user.name, email: user.email, role: user.role, status: user.status });
  }

  if (a === "issues" && path.length === 1 && method === "GET") {
    deny(auth, "read");
    const state = url.searchParams.get("state");
    if (state && !(WORKFLOW_STATES as readonly string[]).includes(state)) throw new ApiError(400, "validation", "Unknown state.");
    let rows = await listIssues({
      teamId: url.searchParams.get("teamId"),
      projectId: url.searchParams.get("projectId"),
      assigneeId: url.searchParams.get("assigneeId"),
      delegateAppId: url.searchParams.get("delegateAppId"),
      states: state ? [state as WorkflowState] : undefined,
      includeTrashed: false,
    });
    const q = url.searchParams.get("q")?.trim().toLowerCase();
    if (q) rows = rows.filter((issue) => issue.title.toLowerCase().includes(q) || displayIssueKey(issue).toLowerCase().includes(q));
    const page = listed(rows.map(publicIssue), url, (issue) => issue.createdAt);
    return json(page);
  }
  if (a === "issues" && path.length === 1 && method === "POST") {
    deny(auth, "issues:create");
    const body = z
      .object({
        title: z.string().trim().min(1).max(300),
        description: z.string().max(100_000).optional(),
        state: stateSchema.optional(),
        assigneeId: uuid.nullable().optional(),
        priority: z.string().max(40).nullable().optional(),
        estimate: z.number().nullable().optional(),
        teamId: uuid.nullable().optional(),
        projectId: uuid.nullable().optional(),
        cycleId: uuid.nullable().optional(),
        dueDate: z.string().nullable().optional(),
        parentId: uuid.nullable().optional(),
        labelIds: z.array(uuid).max(20).optional(),
      })
      .parse(await readBody(request));
    const created = await createIssue({ ...body, priority: body.priority ?? undefined, createdBy: auth.user.id, actorId: auth.user.id });
    await audited(auth, "issue.created", "issue", created.id);
    return json(publicIssue(created), 201);
  }
  if (a === "issues" && b && path.length === 2 && method === "GET") {
    deny(auth, "read");
    return json(publicIssue(await issueByRef(b)));
  }
  if (a === "issues" && b && path.length === 2 && method === "PATCH") {
    const issue = await issueByRef(b);
    const raw = await readBody(request);
    if (auth.isAgent) {
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new ApiError(400, "validation", "Invalid JSON.");
      const message = agentPatchError(auth.scopes, raw as Record<string, unknown>);
      if (message) throw new ApiError(403, "forbidden", message);
      const state = (raw as { state: string }).state;
      if (!(WORKFLOW_STATES as readonly string[]).includes(state)) throw new ApiError(400, "validation", "Unknown state.");
      const saved = await updateIssue({ id: issue.id, state: state as WorkflowState, actorId: auth.user.id });
      if (!saved) throw new ApiError(404, "not_found", "Issue not found.");
      await audited(auth, "issue.updated", "issue", issue.id);
      return json(publicIssue(saved));
    }
    deny(auth, "write");
    const body = z
      .object({
        title: z.string().trim().min(1).max(300).optional(),
        description: z.string().max(100_000).optional(),
        state: stateSchema.optional(),
        assigneeId: uuid.nullable().optional(),
        priority: z.string().max(40).nullable().optional(),
        estimate: z.number().nullable().optional(),
        teamId: uuid.nullable().optional(),
        projectId: uuid.nullable().optional(),
        cycleId: uuid.nullable().optional(),
        dueDate: z.string().nullable().optional(),
        parentId: uuid.nullable().optional(),
        delegateAppId: uuid.nullable().optional(),
      })
      .parse(raw);
    if (body.delegateAppId !== undefined) {
      if (body.delegateAppId) await delegateIssue({ issueId: issue.id, appId: body.delegateAppId, actorId: auth.user.id });
      else await undelegateIssue({ issueId: issue.id, actorId: auth.user.id });
    }
    const { delegateAppId: _delegate, ...rest } = body;
    const hasField = Object.values(rest).some((value) => value !== undefined);
    const saved = hasField ? await updateIssue({ id: issue.id, ...rest, actorId: auth.user.id }) : await getIssueById(issue.id);
    if (!saved) throw new ApiError(404, "not_found", "Issue not found.");
    if (hasField) await audited(auth, "issue.updated", "issue", issue.id);
    return json(publicIssue(saved));
  }
  if (a === "issues" && b && path.length === 2 && method === "DELETE") {
    deny(auth, "write");
    const issue = await issueByRef(b);
    const saved = await setIssueTrashed(issue.id, true);
    if (!saved) throw new ApiError(404, "not_found", "Issue not found.");
    await audited(auth, "issue.trashed", "issue", issue.id);
    return json(publicIssue(saved));
  }
  if (a === "issues" && b && c === "comments" && path.length === 3 && method === "GET") {
    deny(auth, "read");
    const issue = await issueByRef(b);
    return json(listed(await listIssueComments(issue.id), url));
  }
  if (a === "issues" && b && c === "comments" && path.length === 3 && method === "POST") {
    if (!allowsScope(auth.scopes, "comments:create")) throw new ApiError(403, "forbidden", "This token cannot do that.");
    const issue = await issueByRef(b);
    const body = z
      .object({
        body: z.string().trim().min(1).max(20_000),
        kind: z.enum(AGENT_COMMENT_KINDS).optional(),
        authorAppId: uuid.optional(),
      })
      .parse(await readBody(request));
    let authorAppId: string | null = null;
    let kind = body.kind ?? "comment";
    if (auth.isAgent) {
      if (!auth.appId) throw new ApiError(403, "forbidden", "Agent token is missing an application.");
      if (body.authorAppId && body.authorAppId !== auth.appId) throw new ApiError(403, "forbidden", "Agents cannot post as a different app.");
      authorAppId = auth.appId;
    } else if (body.authorAppId || (body.kind && body.kind !== "comment")) {
      throw new ApiError(403, "forbidden", "Only an agent token can post an agent comment.");
    } else {
      kind = "comment";
    }
    const comment = await createIssueComment({ issueId: issue.id, authorId: auth.user.id, body: body.body, authorAppId, kind });
    if (!authorAppId) await audited(auth, "comment.created", "issue_comment", comment.id);
    return json(comment, 201);
  }
  if (a === "issues" && b && c === "relations" && !d && method === "GET") {
    deny(auth, "read");
    const issue = await issueByRef(b);
    return json(listed(await listIssueRelations(issue.id), url));
  }
  if (a === "issues" && b && c === "relations" && !d && method === "POST") {
    deny(auth, "write");
    const issue = await issueByRef(b);
    const body = z.object({ relatedIssueId: z.string().min(1), type: z.enum(["related", "blocks"]) }).parse(await readBody(request));
    const other = await issueByRef(body.relatedIssueId);
    await linkIssues({ issueId: issue.id, relatedIssueId: other.id, type: body.type, actorId: auth.user.id });
    await audited(auth, "issue.linked", "issue", issue.id);
    return json({ ok: true }, 201);
  }
  if (a === "issues" && b && c === "relations" && d && method === "DELETE") {
    deny(auth, "write");
    const issue = await issueByRef(b);
    const relations = await listIssueRelations(issue.id);
    if (!relations.some((row) => row.id === d)) throw new ApiError(404, "not_found", "Relation not found.");
    await unlinkIssues({ id: d, actorId: auth.user.id });
    await audited(auth, "issue.unlinked", "issue", issue.id);
    return json({ ok: true });
  }
  if (a === "issues" && b && c === "activity" && path.length === 3 && method === "GET") {
    deny(auth, "read");
    const issue = await issueByRef(b);
    return json(listed(await listIssueActivity(issue.id), url));
  }

  if (a === "projects" && path.length === 1 && method === "GET") {
    deny(auth, "read");
    return json(listed(await listProjects(url.searchParams.get("teamId")), url));
  }
  if (a === "projects" && path.length === 1 && method === "POST") {
    deny(auth, "write");
    const body = z
      .object({
        name: z.string().trim().min(1).max(200),
        summary: z.string().max(2000).optional(),
        teamId: uuid.nullable().optional(),
        priority: z.string().max(40).optional(),
        targetDate: z.string().nullable().optional(),
      })
      .parse(await readBody(request));
    const created = await createProject(body);
    await audited(auth, "project.created", "project", created.id);
    return json(created, 201);
  }
  if (a === "projects" && b && path.length === 2 && method === "GET") {
    deny(auth, "read");
    const project = await getProject(b);
    if (!project) throw new ApiError(404, "not_found", "Project not found.");
    return json(project);
  }
  if (a === "projects" && b && path.length === 2 && method === "PATCH") {
    deny(auth, "write");
    const body = z
      .object({
        name: z.string().trim().min(1).max(200).optional(),
        summary: z.string().max(2000).optional(),
        priority: z.string().max(40).optional(),
        health: z.string().max(40).optional(),
        targetDate: z.string().nullable().optional(),
        startDate: z.string().nullable().optional(),
      })
      .parse(await readBody(request));
    await updateProject({ id: b, ...body });
    const project = await getProject(b);
    if (!project) throw new ApiError(404, "not_found", "Project not found.");
    await audited(auth, "project.updated", "project", b);
    return json(project);
  }
  if (a === "projects" && b === "updates" && !c && method === "GET") {
    deny(auth, "read");
    return json(listed(await listProjectUpdates(url.searchParams.get("projectId") ?? undefined), url));
  }
  if ((a === "project-updates" && path.length === 1 && method === "GET") || (a === "projects" && b && c === "updates" && !d && method === "GET")) {
    deny(auth, "read");
    const projectId = a === "projects" ? b : url.searchParams.get("projectId") ?? undefined;
    return json(listed(await listProjectUpdates(projectId), url));
  }
  if ((a === "project-updates" && path.length === 1 && method === "POST") || (a === "projects" && b && c === "updates" && !d && method === "POST")) {
    deny(auth, "write");
    const body = z.object({ projectId: uuid.optional(), health: z.string().min(1), bodyMd: z.string().trim().min(1).max(20_000) }).parse(await readBody(request));
    const projectId = body.projectId ?? (a === "projects" ? b : "");
    if (!projectId) throw new ApiError(400, "validation", "projectId is required.");
    const created = await createProjectUpdate({ projectId, authorId: auth.user.id, health: body.health, bodyMd: body.bodyMd });
    await audited(auth, "project_update.created", "project_update", created.id);
    return json(created, 201);
  }

  if (a === "teams" && path.length === 1 && method === "GET") {
    deny(auth, "read");
    return json(listed(await listTeams(), url));
  }
  if (a === "teams" && b && c === "members" && path.length === 3 && method === "GET") {
    deny(auth, "read");
    const members = (await listTeamMembers(b)).map((member) => ({ ...member, id: member.userId }));
    return json(listed(members, url));
  }
  if (a === "team-members" && path.length === 1 && method === "GET") {
    deny(auth, "read");
    const teamId = url.searchParams.get("teamId");
    if (!teamId) throw new ApiError(400, "validation", "teamId is required.");
    const members = (await listTeamMembers(teamId)).map((member) => ({ ...member, id: member.userId }));
    return json(listed(members, url));
  }

  if (a === "documents" && path.length === 1 && method === "GET") {
    deny(auth, "read");
    const pages = (await listPages()).map((page) => ({ ...page, createdAt: page.updatedAt }));
    return json(listed(pages, url));
  }
  if (a === "documents" && b && path.length === 2 && method === "GET") {
    deny(auth, "read");
    const doc = await getDocById(b);
    if (!doc || doc.kind !== "page") throw new ApiError(404, "not_found", "Document not found.");
    return json({
      id: doc.id,
      title: doc.title,
      updatedAt: doc.updatedAt,
      visibility: doc.visibility,
      icon: doc.icon,
      teamId: doc.teamId,
      projectId: doc.projectId,
      plainText: doc.plainText,
    });
  }

  if (a === "labels" && path.length === 1 && method === "GET") {
    deny(auth, "read");
    return json(listed(await listLabels(), url));
  }
  if (a === "labels" && path.length === 1 && method === "POST") {
    deny(auth, "write");
    const body = z.object({ name: z.string().trim().min(1).max(80), color: z.string().max(20).optional(), description: z.string().max(500).optional() }).parse(await readBody(request));
    const created = await createLabel(body);
    await audited(auth, "label.created", "label", created.id);
    return json(created, 201);
  }

  if (a === "cycles" && path.length === 1 && method === "GET") {
    deny(auth, "read");
    const cycles = (await listTeamCycles(url.searchParams.get("teamId") ?? undefined)).map((cycle) => ({ ...cycle, createdAt: cycle.startsAt ?? STABLE }));
    return json(listed(cycles, url));
  }
  if (a === "initiatives" && path.length === 1 && method === "GET") {
    deny(auth, "read");
    return json(listed(await listInitiatives(), url));
  }
  if (a === "views" && path.length === 1 && method === "GET") {
    deny(auth, "read");
    return json(listed(await listViews(), url));
  }
  if (a === "releases" && path.length === 1 && method === "GET") {
    deny(auth, "read");
    return json(listed(await listReleases(), url));
  }
  if (a === "webhooks" && path.length === 1 && method === "GET") {
    deny(auth, "admin");
    const appId = url.searchParams.get("appId") ?? undefined;
    return json(listed(await listWebhookDeliveries({ appId, limit: 100 }), url));
  }

  if (path.length > 0) throw new ApiError(404, "not_found", "Not found.");
  throw new ApiError(405, "method_not_allowed", "Method not allowed.");
}

export async function handleV1(request: Request, path: string[]): Promise<Response> {
  const store = await redisStore();
  if (request.method === "GET" && path.length === 1 && path[0] === "openapi.json") {
    const limit = await takeRateLimit({ key: `v1:openapi:${clientIp(request)}`, store });
    if (!limit.allowed) {
      return fail(429, "rate_limited", "Too many requests.", { "retry-after": String(limit.retryAfter), "x-ratelimit-limit": String(limit.limit), "x-ratelimit-remaining": "0" });
    }
    await noteApiCall(store, "public");
    return withRate(json(openapiDocument), limit);
  }
  const auth = await authenticateRequest(request);
  if (!auth) return fail(401, "unauthorized", "Authentication required.");
  const principal = auth.apiKeyId ?? auth.authorizationId ?? auth.user.id;
  const limit = await takeRateLimit({ key: `v1:${principal}`, store });
  if (!limit.allowed) {
    return fail(429, "rate_limited", "Too many requests.", { "retry-after": String(limit.retryAfter), "x-ratelimit-limit": String(limit.limit), "x-ratelimit-remaining": "0" });
  }
  await noteApiCall(store, auth.user.id);
  try {
    return withRate(await dispatch(request, auth, path), limit);
  } catch (error) {
    return withRate(toError(error), limit);
  }
}
