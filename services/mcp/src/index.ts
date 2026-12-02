import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { displayIssueKey, getEnv, WORKFLOW_STATES, type WorkflowState } from "@cline/config";
import {
  createIssue,
  createPage,
  getBoardData,
  getDocById,
  getIssueDetail,
  listDocsForMcp,
  listTeamTree,
  migrate,
  updateDoc,
  updateIssue,
} from "@cline/db";
import { recordAudit } from "@cline/integrations";
import { z } from "zod";
import { bindActor, currentActor, resolveActor, runWithActor } from "./actor.js";
import { registerIssueTools } from "./issue-tools.js";
import { registerPhase4Tools } from "./phase4-tools.js";
import { registerPhase5Tools } from "./phase5-tools.js";
import { registerPreferenceTools } from "./preferences-tools.js";

const stateSchema = z.enum(WORKFLOW_STATES);

function jsonText(value: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }] };
}

function failure(error: unknown) {
  return {
    isError: true as const,
    content: [{ type: "text" as const, text: error instanceof Error ? error.message : "Tool failed" }],
  };
}

function optionalActorId(): string | undefined {
  try {
    return currentActor().id;
  } catch {
    return undefined;
  }
}

function createMcpServer() {
  const server = new McpServer({ name: "cline", version: "0.0.0" });

  server.tool(
    "list_issues",
    "List issues. Optional state is one of Backlog, Todo, In Progress, Done.",
    { state: stateSchema.optional(), query: z.string().optional() },
    async ({ state, query }) => {
      try {
        const board = await getBoardData();
        const needle = query?.trim().toLowerCase();
        const issues = board.issues.filter((issue) => {
          if (state && issue.state !== state) return false;
          if (!needle) return true;
          const key = displayIssueKey(issue).toLowerCase();
          return issue.title.toLowerCase().includes(needle) || key.includes(needle) || `cln-${issue.number}`.includes(needle);
        });
        return jsonText(issues);
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.tool(
    "get_issue",
    "Get one issue by id or key, including relations, projects, sub-issues, resources, and time.",
    { id: z.string().optional(), key: z.string().optional() },
    async ({ id, key }) => {
      try {
        const ref = id || key;
        if (!ref) return failure(new Error("Pass an issue id or key."));
        const detail = await getIssueDetail(ref);
        if (!detail) return failure(new Error("Issue not found"));
        return jsonText(detail);
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.tool(
    "create_issue",
    "Create an issue in a fixed workflow state.",
    {
      title: z.string().min(1),
      state: stateSchema.optional(),
      points: z.number().int().nullable().optional(),
      estimate: z.number().nullable().optional(),
      priority: z.string().optional(),
      description: z.string().optional(),
      assigneeId: z.string().uuid().nullable().optional(),
      teamId: z.string().uuid().nullable().optional(),
      boardId: z.string().uuid().nullable().optional(),
      projectId: z.string().uuid().nullable().optional(),
      dueDate: z.string().nullable().optional(),
      parentId: z.string().uuid().nullable().optional(),
      labelIds: z.array(z.string().uuid()).optional(),
    },
    async ({ title, state, points, estimate, priority, description, assigneeId, teamId, boardId, projectId, dueDate, parentId, labelIds }) => {
      try {
        const actorId = optionalActorId();
        const issue = await createIssue({
          title,
          state,
          points: points ?? null,
          estimate,
          priority,
          description,
          assigneeId,
          teamId,
          boardId,
          projectId,
          dueDate,
          parentId,
          labelIds,
          createdBy: actorId ?? null,
          actorId,
        });
        if (actorId) await recordAudit({ actorId, action: "issue.created", entityType: "issue", entityId: issue.id, metadata: { number: issue.number } });
        return jsonText(issue);
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.tool(
    "update_issue",
    "Update an issue title, state, points, estimate, or other properties.",
    {
      id: z.string().uuid(),
      title: z.string().min(1).optional(),
      state: stateSchema.optional(),
      points: z.number().int().nullable().optional(),
      estimate: z.number().nullable().optional(),
      priority: z.string().nullable().optional(),
      description: z.string().optional(),
      assigneeId: z.string().uuid().nullable().optional(),
      cycleId: z.string().uuid().nullable().optional(),
      teamId: z.string().uuid().nullable().optional(),
      boardId: z.string().uuid().nullable().optional(),
      projectId: z.string().uuid().nullable().optional(),
      dueDate: z.string().nullable().optional(),
      parentId: z.string().uuid().nullable().optional(),
    },
    async ({ id, title, state, points, estimate, priority, description, assigneeId, cycleId, teamId, boardId, projectId, dueDate, parentId }) => {
      try {
        const actorId = optionalActorId();
        const issue = await updateIssue({
          id,
          title,
          state: state as WorkflowState | undefined,
          points,
          estimate,
          priority,
          description,
          assigneeId,
          cycleId,
          teamId,
          boardId,
          projectId,
          dueDate,
          parentId,
          actorId,
        });
        if (!issue) return failure(new Error("Issue not found"));
        if (actorId) {
          await recordAudit({
            actorId,
            action: state ? "issue.state_changed" : "issue.updated",
            entityType: "issue",
            entityId: issue.id,
            metadata: { fields: Object.keys({ title, state, points, estimate, priority, description, assigneeId, cycleId, teamId, boardId, projectId, dueDate, parentId }).filter((key) => ({ title, state, points, estimate, priority, description, assigneeId, cycleId, teamId, boardId, projectId, dueDate, parentId } as Record<string, unknown>)[key] !== undefined) },
          });
        }
        return jsonText(issue);
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.tool("list_teams", "List teams and sub-teams with shortcodes.", {}, async () => {
    try {
      return jsonText(await listTeamTree({ id: "00000000-0000-4000-8000-000000000001", role: "admin" }));
    } catch (error) {
      return failure(error);
    }
  });

  server.tool("list_docs", "List documents and issue descriptions.", {}, async () => {
    try {
      const rows = await listDocsForMcp();
      return jsonText(rows.map((row) => ({ ...row, updatedAt: row.updatedAt.toISOString() })));
    } catch (error) {
      return failure(error);
    }
  });

  server.tool("get_doc", "Read a document title and extracted plain text.", { id: z.string().uuid() }, async ({ id }) => {
    try {
      const doc = await getDocById(id);
      if (!doc) return failure(new Error("Document not found"));
      return jsonText(doc);
    } catch (error) {
      return failure(error);
    }
  });

  server.tool("create_doc", "Create a standalone document.", { title: z.string().min(1) }, async ({ title }) => {
    try {
      return jsonText(await createPage({ title }));
    } catch (error) {
      return failure(error);
    }
  });

  server.tool(
    "update_doc",
    "Update a document title and/or replace its extracted plain text.",
    { id: z.string().uuid(), title: z.string().min(1).optional(), plainText: z.string().optional() },
    async ({ id, title, plainText }) => {
      try {
        const doc = await updateDoc({ id, title, plainText });
        if (!doc) return failure(new Error("Document not found"));
        return jsonText(doc);
      } catch (error) {
        return failure(error);
      }
    },
  );

  registerIssueTools(server);
  registerPhase4Tools(server);
  registerPhase5Tools(server);
  registerPreferenceTools(server);
  return server;
}

function clientIp(request: IncomingMessage): string {
  const forwarded = request.headers["x-forwarded-for"];
  const first = Array.isArray(forwarded) ? forwarded[0] : forwarded?.split(",")[0];
  const realIp = request.headers["x-real-ip"];
  const candidate = first?.trim() || (typeof realIp === "string" ? realIp : "") || request.socket.remoteAddress || "";
  return candidate.replace(/^::ffff:/, "");
}

function authorized(request: IncomingMessage): boolean {
  const env = getEnv();
  const apiKey = env.MCP_API_KEY;
  const allow = env.MCP_ALLOWED_IPS.split(",").map((item) => item.trim()).filter(Boolean);
  if (!apiKey && allow.length === 0) return false;
  if (apiKey) {
    const header = request.headers.authorization ?? "";
    const bearer = header.startsWith("Bearer ") ? header.slice("Bearer ".length) : "";
    const alt = typeof request.headers["x-api-key"] === "string" ? request.headers["x-api-key"] : "";
    if (bearer !== apiKey && alt !== apiKey) return false;
  }
  if (allow.length > 0 && !allow.includes(clientIp(request))) return false;
  return true;
}

async function readJson(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > 1_000_000) throw new Error("Request body is too large");
    chunks.push(buffer);
  }
  if (chunks.length === 0) return undefined;
  const raw = Buffer.concat(chunks).toString("utf8");
  if (!raw) return undefined;
  return JSON.parse(raw) as unknown;
}

async function startHttp() {
  const env = getEnv();
  const http = createServer(async (request, response) => {
    const url = request.url ?? "/";
    const path = url.split("?")[0] ?? "/";
    if (path !== "/mcp" && path !== "/mcp/") {
      response.writeHead(404, { "content-type": "application/json" });
      response.end(JSON.stringify({ error: "Not found" }));
      return;
    }
    if (!authorized(request)) {
      response.writeHead(401, { "content-type": "application/json" });
      response.end(JSON.stringify({ error: "Unauthorized" }));
      return;
    }
    const mcp = createMcpServer();
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    response.on("close", () => {
      void transport.close().catch(() => undefined);
      void mcp.close().catch(() => undefined);
    });
    let actor: Awaited<ReturnType<typeof resolveActor>> | null = null;
    const headerId = request.headers["x-cline-user-id"];
    const headerEmail = request.headers["x-cline-user-email"];
    const pinned = (typeof headerId === "string" && headerId.trim()) || (typeof headerEmail === "string" && headerEmail.trim());
    try {
      actor = await resolveActor(request);
    } catch (error) {
      if (pinned) {
        response.writeHead(401, { "content-type": "application/json" });
        response.end(JSON.stringify({ error: error instanceof Error ? error.message : "Unauthorized" }));
        return;
      }
    }
    try {
      const body = request.method === "POST" ? await readJson(request) : undefined;
      await mcp.connect(transport);
      if (actor) await runWithActor(actor, () => transport.handleRequest(request, response, body));
      else await transport.handleRequest(request, response, body);
    } catch (error) {
      if (!response.headersSent) {
        response.writeHead(400, { "content-type": "application/json" });
        response.end(JSON.stringify({ error: error instanceof Error ? error.message : "Bad request" }));
      }
    }
  });
  http.listen(env.MCP_PORT, "0.0.0.0", () => {
    console.error(`[mcp] HTTP listening on :${env.MCP_PORT} at /mcp`);
  });
}

await migrate();

if (process.argv.includes("--stdio")) {
  try {
    bindActor(await resolveActor());
  } catch (error) {
    console.error("[mcp] no actor", error instanceof Error ? error.message : "unavailable");
  }
  const mcp = createMcpServer();
  await mcp.connect(new StdioServerTransport());
} else {
  await startHttp();
}

export type { ServerResponse };
