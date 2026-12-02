import { CONNECTOR_SCOPES, MCP_AUTH_TYPES, MCP_TRANSPORTS, type ConnectorScope, type McpAuthType, type McpTransport } from "@cline/config";
import { and, desc, eq } from "drizzle-orm";
import { getDb } from "../client.js";
import { auditLogs, mcpConnectors, users, type CachedMcpTool } from "../schema/index.js";

export type ConnectorView = {
  id: string;
  scope: ConnectorScope;
  ownerId: string | null;
  name: string;
  slug: string;
  url: string;
  transport: McpTransport;
  authType: McpAuthType;
  enabled: boolean;
  status: string;
  lastError: string | null;
  tools: CachedMcpTool[];
  toolsCheckedAt: string | null;
  allowedRoles: string[];
  hasSecret: boolean;
  createdAt: string;
};

export type ConnectorSecret = ConnectorView & {
  secretEnc: string | null;
  headersEnc: string | null;
};

function slugify(name: string) {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48);
  return base || "connector";
}

function toView(row: typeof mcpConnectors.$inferSelect): ConnectorView {
  return {
    id: row.id,
    scope: row.scope,
    ownerId: row.ownerId,
    name: row.name,
    slug: row.slug,
    url: row.url,
    transport: row.transport,
    authType: row.authType,
    enabled: row.enabled,
    status: row.status,
    lastError: row.lastError,
    tools: row.toolsCache ?? [],
    toolsCheckedAt: row.toolsCheckedAt?.toISOString() ?? null,
    allowedRoles: row.allowedRoles ?? ["admin", "member"],
    hasSecret: Boolean(row.secretEnc || row.headersEnc),
    createdAt: row.createdAt.toISOString(),
  };
}

export function canUseConnector(row: ConnectorView, user: { id: string; role: "admin" | "member" }) {
  if (!row.enabled) return false;
  if (row.scope === "user") return row.ownerId === user.id || user.role === "admin";
  if (user.role === "admin") return true;
  return row.allowedRoles.includes(user.role);
}

export async function listConnectorsFor(user: { id: string; role: "admin" | "member" }, scope?: ConnectorScope): Promise<ConnectorView[]> {
  const filters = [];
  if (scope === "workspace") filters.push(eq(mcpConnectors.scope, "workspace"));
  else if (scope === "user") filters.push(and(eq(mcpConnectors.scope, "user"), eq(mcpConnectors.ownerId, user.id)));
  else if (user.role !== "admin") {
    filters.push(and(eq(mcpConnectors.scope, "user"), eq(mcpConnectors.ownerId, user.id)));
  }
  const rows = await getDb().select().from(mcpConnectors).where(filters.length ? and(...filters) : undefined).orderBy(desc(mcpConnectors.createdAt));
  const views = rows.map(toView);
  if (scope || user.role === "admin") return views;
  const workspace = await getDb().select().from(mcpConnectors).where(eq(mcpConnectors.scope, "workspace"));
  const seen = new Set(views.map((row) => row.id));
  for (const row of workspace.map(toView)) {
    if (!seen.has(row.id) && canUseConnector(row, user)) views.push(row);
  }
  return views;
}

export async function getConnectorSecret(id: string): Promise<ConnectorSecret | null> {
  const [row] = await getDb().select().from(mcpConnectors).where(eq(mcpConnectors.id, id)).limit(1);
  if (!row) return null;
  return { ...toView(row), secretEnc: row.secretEnc, headersEnc: row.headersEnc };
}

async function uniqueSlug(scope: ConnectorScope, ownerId: string | null, name: string, ignoreId?: string) {
  const base = slugify(name);
  for (let i = 0; i < 20; i += 1) {
    const slug = i === 0 ? base : `${base}-${i + 1}`;
    const filters = [eq(mcpConnectors.scope, scope), eq(mcpConnectors.slug, slug)];
    if (scope === "user" && ownerId) filters.push(eq(mcpConnectors.ownerId, ownerId));
    const [existing] = await getDb().select({ id: mcpConnectors.id }).from(mcpConnectors).where(and(...filters)).limit(1);
    if (!existing || existing.id === ignoreId) return slug;
  }
  return `${base}-${Date.now().toString(36)}`;
}

export async function saveConnector(input: {
  id?: string;
  scope: ConnectorScope;
  ownerId: string | null;
  name: string;
  url: string;
  transport: McpTransport;
  authType: McpAuthType;
  secretEnc?: string | null;
  headersEnc?: string | null;
  enabled?: boolean;
  allowedRoles?: string[];
  createdBy: string;
}): Promise<ConnectorView> {
  if (!CONNECTOR_SCOPES.includes(input.scope)) throw new Error("Unknown connector scope.");
  if (!MCP_TRANSPORTS.includes(input.transport)) throw new Error("Unknown MCP transport.");
  if (!MCP_AUTH_TYPES.includes(input.authType)) throw new Error("Unknown MCP auth type.");
  const name = input.name.trim();
  if (!name || name.length > 80) throw new Error("Name the connector in 80 characters or fewer.");
  const url = input.url.trim();
  if (!url) throw new Error("A connector URL is required.");
  const allowedRoles = (input.allowedRoles ?? ["admin", "member"]).filter((role) => role === "admin" || role === "member");
  if (input.scope === "workspace" && allowedRoles.length === 0) throw new Error("Choose who can use this connector.");
  if (input.id) {
    const [existing] = await getDb().select().from(mcpConnectors).where(eq(mcpConnectors.id, input.id)).limit(1);
    if (!existing) throw new Error("Connector not found");
    const [row] = await getDb()
      .update(mcpConnectors)
      .set({
        name,
        slug: existing.slug,
        url,
        transport: input.transport,
        authType: input.authType,
        secretEnc: input.secretEnc === undefined ? existing.secretEnc : input.secretEnc,
        headersEnc: input.headersEnc === undefined ? existing.headersEnc : input.headersEnc,
        enabled: input.enabled ?? existing.enabled,
        allowedRoles: input.scope === "workspace" ? allowedRoles : existing.allowedRoles,
        status: "unknown",
        lastError: null,
      })
      .where(eq(mcpConnectors.id, input.id))
      .returning();
    if (!row) throw new Error("Could not save the connector");
    return toView(row);
  }
  const slug = await uniqueSlug(input.scope, input.ownerId, name);
  const [row] = await getDb()
    .insert(mcpConnectors)
    .values({
      scope: input.scope,
      ownerId: input.ownerId,
      name,
      slug,
      url,
      transport: input.transport,
      authType: input.authType,
      secretEnc: input.secretEnc ?? null,
      headersEnc: input.headersEnc ?? null,
      enabled: input.enabled ?? true,
      allowedRoles,
      createdBy: input.createdBy,
    })
    .returning();
  if (!row) throw new Error("Could not save the connector");
  return toView(row);
}

export async function setConnectorEnabled(id: string, enabled: boolean) {
  const [row] = await getDb().update(mcpConnectors).set({ enabled }).where(eq(mcpConnectors.id, id)).returning();
  if (!row) throw new Error("Connector not found");
  return toView(row);
}

export async function removeConnector(id: string) {
  const [row] = await getDb().delete(mcpConnectors).where(eq(mcpConnectors.id, id)).returning({ id: mcpConnectors.id, scope: mcpConnectors.scope, ownerId: mcpConnectors.ownerId });
  if (!row) throw new Error("Connector not found");
  return row;
}

export async function storeConnectorTools(id: string, tools: CachedMcpTool[], error: string | null) {
  const [row] = await getDb()
    .update(mcpConnectors)
    .set({
      toolsCache: tools,
      toolsCheckedAt: new Date(),
      status: error ? "error" : "ok",
      lastError: error,
    })
    .where(eq(mcpConnectors.id, id))
    .returning();
  if (!row) throw new Error("Connector not found");
  return toView(row);
}

export async function listConnectorCalls(limit = 30) {
  const rows = await getDb()
    .select({
      id: auditLogs.id,
      actorId: auditLogs.actorId,
      actorEmail: users.email,
      entityId: auditLogs.entityId,
      metadata: auditLogs.metadata,
      createdAt: auditLogs.createdAt,
    })
    .from(auditLogs)
    .leftJoin(users, eq(users.id, auditLogs.actorId))
    .where(eq(auditLogs.action, "mcp_connector.called"))
    .orderBy(desc(auditLogs.createdAt))
    .limit(limit);
  return rows.map((row) => ({
    id: row.id,
    actorId: row.actorId,
    actorEmail: row.actorEmail,
    connectorId: row.entityId,
    metadata: row.metadata,
    createdAt: row.createdAt.toISOString(),
  }));
}
