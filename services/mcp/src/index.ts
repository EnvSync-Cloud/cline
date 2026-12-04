import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { displayIssueKey, getEnv, WORKFLOW_STATES, type WorkflowState } from "@cline/config";
import {
  authenticateOAuthAccessToken,
  authenticatePersonalApiKey,
  createFolder,
  createIssue,
  createPage,
  deletePage,
  getBoardData,
  getDocById,
  getIssueDetail,
  listDocsForMcp,
  listTeamTree,
  migrateOnBoot,
  updateDoc,
  updateIssue,
  noteUsage,
} from "@cline/db";
import { constantTimeEqual } from "@cline/helpers";
import { recordAudit } from "@cline/integrations";
import { z } from "zod";
import { bindActor, currentActor, requireAdmin, resolveActor, runWithActor, type McpActor } from "./actor.js";
import { registerIssueTools } from "./issue-tools.js";
import { registerPlanningTools } from "./planning-tools.js";
import { registerInboxSyncTools } from "./inbox-sync-tools.js";
import { registerIntegrationTools } from "./integration-tools.js";
import { registerSecurityTools } from "./security-tools.js";
import { registerAgentPlatformTools } from "./agent-platform-tools.js";
import { registerAnalyticsTools } from "./analytics-tools.js";
import { registerAgentTools } from "./agent-tools.js";
import { registerObservabilityTools } from "./observability-tools.js";
import { registerUsageExportTools } from "./usage-export-tools.js";
import { registerPreferenceTools } from "./preferences-tools.js";
import { assertToolScope } from "./scopes.js";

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
  const register = server.tool.bind(server);
  server.tool = ((...args: unknown[]) => {
    const name = String(args[0] ?? "");
    const index = args.length - 1;
    const handler = args[index];
    if (typeof handler === "function") {
      args[index] = async (...inner: unknown[]) => {
        try {
          assertToolScope(name);
        } catch (error) {
          return failure(error);
        }
        void noteUsage("mcp_calls", optionalActorId()).catch(() => undefined);
        return (handler as (...values: unknown[]) => unknown)(...inner);
      };
    }
    return (register as (...values: unknown[]) => unknown)(...args);
  }) as typeof server.tool;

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

  server.tool(
    "create_doc",
    "Create a document. Pass plainText to write the body into the editor (plain text or markdown). Pass teamId or projectId to file it with that team or project.",
    {
      title: z.string().min(1),
      plainText: z.string().optional(),
      teamId: z.string().uuid().nullable().optional(),
      projectId: z.string().uuid().nullable().optional(),
      folderId: z.string().uuid().nullable().optional(),
      parentId: z.string().uuid().nullable().optional(),
      icon: z.string().max(32).nullable().optional(),
    },
    async ({ title, plainText, teamId, projectId, folderId, parentId, icon }) => {
      try {
        const actor = currentActor();
        let doc = await createPage({
          title,
          createdBy: actor.id,
          teamId: teamId ?? null,
          projectId: projectId ?? null,
          folderId: folderId ?? null,
          parentId: parentId ?? null,
          icon: icon ?? null,
        });
        if (plainText !== undefined) {
          const updated = await updateDoc({ id: doc.id, plainText, updatedBy: actor.id });
          if (updated) doc = updated;
        }
        await recordAudit({ actorId: actor.id, action: "doc.created", entityType: "doc", entityId: doc.id, metadata: { title: doc.title } });
        return jsonText(doc);
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.tool(
    "update_doc",
    "Update a document title, body, icon, team, project, or folder. plainText replaces the editor body and its Yjs snapshot.",
    {
      id: z.string().uuid(),
      title: z.string().min(1).optional(),
      plainText: z.string().optional(),
      icon: z.string().max(32).nullable().optional(),
      teamId: z.string().uuid().nullable().optional(),
      projectId: z.string().uuid().nullable().optional(),
      folderId: z.string().uuid().nullable().optional(),
      rank: z.string().min(1).max(64).optional(),
    },
    async ({ id, title, plainText, icon, teamId, projectId, folderId, rank }) => {
      try {
        const actor = currentActor();
        const doc = await updateDoc({ id, title, plainText, icon, teamId, projectId, folderId, rank, updatedBy: actor.id });
        if (!doc) return failure(new Error("Document not found"));
        return jsonText(doc);
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.tool(
    "delete_doc",
    "Delete a standalone document. Issue descriptions stay with their issues. Child documents must be moved first. Admin only.",
    { id: z.string().uuid() },
    async ({ id }) => {
      try {
        const actor = requireAdmin();
        const removed = await deletePage(id);
        if (!removed) return failure(new Error("Document not found"));
        await recordAudit({ actorId: actor.id, action: "doc.deleted", entityType: "doc", entityId: removed.id, metadata: { title: removed.title } });
        return jsonText(removed);
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.tool(
    "create_folder",
    "Create a document folder.",
    { name: z.string().trim().min(1).max(80), parentId: z.string().uuid().nullable().optional() },
    async ({ name, parentId }) => {
      try {
        const actor = currentActor();
        const folder = await createFolder({ name, parentId: parentId ?? null, createdBy: actor.id });
        await recordAudit({ actorId: actor.id, action: "folder.created", entityType: "folder", entityId: folder.id, metadata: { name: folder.name } });
        return jsonText(folder);
      } catch (error) {
        return failure(error);
      }
    },
  );

  registerIssueTools(server);
  registerPlanningTools(server);
  registerInboxSyncTools(server);
  registerIntegrationTools(server);
  registerPreferenceTools(server);
  registerSecurityTools(server);
  registerAgentPlatformTools(server);
  registerUsageExportTools(server);
  registerAnalyticsTools(server);
  registerObservabilityTools(server);
  registerAgentTools(server);
  return server;
}

function clientIp(request: IncomingMessage): string {
  const forwarded = request.headers["x-forwarded-for"];
  const first = Array.isArray(forwarded) ? forwarded[0] : forwarded?.split(",")[0];
  const realIp = request.headers["x-real-ip"];
  const candidate = first?.trim() || (typeof realIp === "string" ? realIp : "") || request.socket.remoteAddress || "";
  return candidate.replace(/^::ffff:/, "");
}

type Gate = { ok: false } | { ok: true; pat: McpActor | null };

async function authorize(request: IncomingMessage): Promise<Gate> {
  const env = getEnv();
  const apiKey = env.MCP_API_KEY;
  const allow = env.MCP_ALLOWED_IPS.split(",").map((item) => item.trim()).filter(Boolean);
  const header = request.headers.authorization ?? "";
  const bearer = header.startsWith("Bearer ") ? header.slice("Bearer ".length).trim() : "";
  const alt = typeof request.headers["x-api-key"] === "string" ? request.headers["x-api-key"].trim() : "";
  const ipAllowed = allow.length === 0 || allow.includes(clientIp(request));
  if (bearer.startsWith("cln_pat_")) {
    const found = await authenticatePersonalApiKey(bearer, clientIp(request) || null);
    if (!found || !ipAllowed) return { ok: false };
    if (found.user.role !== "admin" && found.user.role !== "member") return { ok: false };
    return {
      ok: true,
      pat: { id: found.user.id, email: found.user.email, role: found.user.role, status: found.user.status, scopes: found.scopes, apiKeyId: found.keyId },
    };
  }
  if (bearer.startsWith("cln_oat_")) {
    const found = await authenticateOAuthAccessToken(bearer);
    if (!found || !ipAllowed) return { ok: false };
    if (found.user.role !== "admin" && found.user.role !== "member") return { ok: false };
    return {
      ok: true,
      pat: {
        id: found.user.id,
        email: found.user.email,
        role: found.user.role,
        status: found.user.status,
        scopes: found.scopes,
        appId: found.appId,
        authorizationId: found.authorizationId,
        actorType: found.actor,
        isAgent: found.isAgent,
      },
    };
  }
  if (!apiKey && allow.length === 0) return { ok: false };
  if (apiKey) {
    const presented = bearer || alt;
    if (!presented || !constantTimeEqual(presented, apiKey)) return { ok: false };
  }
  if (!ipAllowed) return { ok: false };
  return { ok: true, pat: null };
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
    if ((path === "/health" || path === "/health/") && request.method === "GET") {
      response.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
      response.end(JSON.stringify({ ok: true }));
      return;
    }
    const forwardedProto = request.headers["x-forwarded-proto"];
    const proto = (typeof forwardedProto === "string" && forwardedProto.split(",")[0]?.trim()) || "http";
    const host = request.headers.host ?? `localhost:${env.MCP_PORT}`;
    const resourceMetadataUrl = `${proto}://${host}/.well-known/oauth-protected-resource`;
    if (path === "/.well-known/oauth-protected-resource" || path === "/.well-known/oauth-protected-resource/mcp") {
      // RFC 9728: points MCP clients at the web app's OAuth server (and its DCR endpoint when enabled).
      response.writeHead(200, { "content-type": "application/json", "cache-control": "no-store", "access-control-allow-origin": "*" });
      response.end(
        JSON.stringify({
          resource: `${proto}://${host}/mcp`,
          authorization_servers: [env.APP_ORIGIN.replace(/\/+$/, "")],
          bearer_methods_supported: ["header"],
          scopes_supported: ["read", "write", "issues:create", "comments:create", "admin"],
        }),
      );
      return;
    }
    if (path !== "/mcp" && path !== "/mcp/") {
      response.writeHead(404, { "content-type": "application/json" });
      response.end(JSON.stringify({ error: "Not found" }));
      return;
    }
    const gate = await authorize(request);
    if (!gate.ok) {
      response.writeHead(401, { "content-type": "application/json", "www-authenticate": `Bearer resource_metadata="${resourceMetadataUrl}"` });
      response.end(JSON.stringify({ error: "Unauthorized" }));
      return;
    }
    const mcp = createMcpServer();
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    response.on("close", () => {
      void transport.close().catch(() => undefined);
      void mcp.close().catch(() => undefined);
    });
    let actor: McpActor | null = gate.pat;
    if (!actor) {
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
    console.error(`[mcp] HTTP listening on :${env.MCP_PORT} at /mcp and /health`);
  });
}

await migrateOnBoot();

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
