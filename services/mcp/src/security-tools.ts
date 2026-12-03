import { API_KEY_SCOPES, MEDIA_OWNER_TYPES } from "@cline/config";
import {
  canUseConnector,
  createPersonalApiKey,
  deletePasskey,
  getConnectorSecret,
  getMediaUsage,
  getWorkspaceSettings,
  listApiKeys,
  listConnectorsFor,
  listMembers,
  listDeviceSessions,
  listMedia,
  listPasskeys,
  markMediaDeleted,
  passkeyAdoption,
  removeConnector,
  renamePasskey,
  revokeDeviceSession,
  revokeEverySession,
  revokeOtherDeviceSessions,
  revokePersonalApiKey,
  saveConnector,
  setConnectorEnabled,
  storeConnectorTools,
  effectiveSessionTtlSeconds,
  updateSecurityPolicy,
} from "@cline/db";
import { encryptSecret } from "@cline/helpers";
import { assertSafeMcpUrl, callRemoteTool, connectorHeaders, deleteStoredObject, listRemoteTools, recordAudit } from "@cline/integrations";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { requireAdmin, requireUser } from "./actor.js";

const uuid = z.string().uuid();

function jsonText(value: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }] };
}

function failure(error: unknown) {
  return { isError: true as const, content: [{ type: "text" as const, text: error instanceof Error ? error.message : "Tool failed" }] };
}

async function audited(action: string, entityType: string, entityId: string, metadata?: Record<string, unknown>) {
  await recordAudit({ actorId: requireUser().id, action, entityType, entityId, metadata });
}

function parseTransport(value: string) {
  if (value === "sse" || value === "streamable_http") return value;
  throw new Error("Unknown MCP transport.");
}

function parseAuthType(value: string) {
  if (value === "none" || value === "bearer" || value === "header") return value;
  throw new Error("Unknown MCP auth type.");
}

function encodeSecrets(authType: string, secret?: string, headerName?: string, headerValue?: string) {
  if (authType === "none") return { secretEnc: null as string | null, headersEnc: null as string | null };
  if (authType === "bearer") {
    const trimmed = secret?.trim() ?? "";
    if (!trimmed) return {};
    return { secretEnc: encryptSecret(trimmed), headersEnc: null as string | null };
  }
  const name = headerName?.trim() ?? "";
  const value = headerValue?.trim() ?? "";
  if (!value) return {};
  if (!/^[A-Za-z0-9-]{1,40}$/.test(name)) throw new Error("Header name must be letters, numbers, or hyphens.");
  return { secretEnc: null as string | null, headersEnc: encryptSecret(JSON.stringify({ [name]: value })) };
}

async function loadForCall(id: string, purpose: "call" | "test") {
  const user = requireUser();
  const row = await getConnectorSecret(id);
  if (!row) throw new Error("Connector not found");
  if (row.scope === "user" && row.ownerId !== user.id && user.role !== "admin") throw new Error("Connector not found");
  if (row.scope === "workspace" && user.role !== "admin" && !canUseConnector(row, user)) throw new Error("You cannot use this connector.");
  if (purpose === "call" && !canUseConnector(row, user)) throw new Error("This connector is disabled.");
  await assertSafeMcpUrl(row.url);
  return { row, config: { url: row.url, transport: row.transport, headers: connectorHeaders(row) } };
}

export function registerSecurityTools(server: McpServer) {
  server.tool("list_members", "List workspace members and the teams they belong to. Omits suspension reasons. Admin only.", {}, async () => {
    try {
      requireAdmin();
      const members = await listMembers();
      return jsonText(members.map(({ suspendReason: _reason, ...member }) => member));
    } catch (error) {
      return failure(error);
    }
  });
  server.tool("list_passkeys", "List the signed-in user's passkeys. Credential material is omitted.", {}, async () => {
    try {
      return jsonText(await listPasskeys(requireUser().id));
    } catch (error) {
      return failure(error);
    }
  });

  server.tool("rename_passkey", "Rename one of your passkeys.", { id: uuid, deviceName: z.string().min(1).max(80) }, async ({ id, deviceName }) => {
    try {
      const user = requireUser();
      await renamePasskey(id, user.id, deviceName);
      await audited("passkey.renamed", "passkey", id, { deviceName });
      return jsonText({ ok: true });
    } catch (error) {
      return failure(error);
    }
  });

  server.tool("remove_passkey", "Remove one of your passkeys. OIDC sign-in is left intact.", { id: uuid }, async ({ id }) => {
    try {
      const user = requireUser();
      await deletePasskey(id, user.id);
      await audited("passkey.removed", "passkey", id);
      return jsonText({ ok: true });
    } catch (error) {
      return failure(error);
    }
  });

  server.tool("list_api_keys", "List your personal API keys. Secrets are never returned.", {}, async () => {
    try {
      return jsonText(await listApiKeys(requireUser().id));
    } catch (error) {
      return failure(error);
    }
  });

  server.tool(
    "create_api_key",
    "Create a personal API key. The token is returned once and is not stored or logged.",
    { name: z.string().min(1).max(80), scopes: z.array(z.enum(API_KEY_SCOPES)).min(1), expiresAt: z.string().datetime().nullable().optional() },
    async ({ name, scopes, expiresAt }) => {
      try {
        const user = requireUser();
        const created = await createPersonalApiKey({ userId: user.id, name, scopes, expiresAt: expiresAt ? new Date(expiresAt) : null });
        await audited("api_key.created", "api_key", created.id, { prefix: created.prefix, scopes: created.scopes });
        return jsonText({ id: created.id, prefix: created.prefix, token: created.token });
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.tool("revoke_api_key", "Revoke a personal API key. Admins may revoke another user's key.", { id: uuid }, async ({ id }) => {
    try {
      const user = requireUser();
      const ownerId = await revokePersonalApiKey(id, user.id, user.role === "admin");
      await audited("api_key.revoked", "api_key", id, { ownerId });
      return jsonText({ ok: true });
    } catch (error) {
      return failure(error);
    }
  });

  server.tool("list_sessions", "List your active device sessions.", {}, async () => {
    try {
      return jsonText(await listDeviceSessions(requireUser().id));
    } catch (error) {
      return failure(error);
    }
  });

  server.tool("revoke_session", "Revoke a device session. Admins may revoke another user's session.", { id: uuid }, async ({ id }) => {
    try {
      const user = requireUser();
      const revoked = await revokeDeviceSession(id, user);
      await audited("session.revoked", "session", revoked.sessionId, { userId: revoked.userId });
      return jsonText(revoked);
    } catch (error) {
      return failure(error);
    }
  });

  server.tool("revoke_other_sessions", "Revoke every other session for the signed-in user. Pass the session id to keep.", { keepId: uuid }, async ({ keepId }) => {
    try {
      const user = requireUser();
      const count = await revokeOtherDeviceSessions(user.id, keepId);
      await audited("session.revoked", "user", user.id, { others: count });
      return jsonText({ count });
    } catch (error) {
      return failure(error);
    }
  });

  server.tool("connectors_list", "List MCP connectors you can see, without secrets.", { scope: z.enum(["workspace", "user"]).optional() }, async ({ scope }) => {
    try {
      return jsonText(await listConnectorsFor(requireUser(), scope));
    } catch (error) {
      return failure(error);
    }
  });

  server.tool(
    "connectors_save",
    "Save a user or workspace MCP connector. Secrets are encrypted and not returned. Workspace connectors are admin-only.",
    {
      id: uuid.optional(),
      scope: z.enum(["workspace", "user"]),
      name: z.string().min(1).max(80),
      url: z.string().min(1).max(2000),
      transport: z.enum(["streamable_http", "sse"]),
      authType: z.enum(["none", "bearer", "header"]),
      secret: z.string().max(4000).optional(),
      headerName: z.string().max(40).optional(),
      headerValue: z.string().max(4000).optional(),
      enabled: z.boolean().optional(),
      allowedRoles: z.array(z.enum(["admin", "member"])).optional(),
    },
    async (input) => {
      try {
        const user = requireUser();
        if (input.scope === "workspace") requireAdmin();
        await assertSafeMcpUrl(input.url);
        const secrets = encodeSecrets(parseAuthType(input.authType), input.secret, input.headerName, input.headerValue);
        const saved = await saveConnector({
          id: input.id,
          scope: input.scope,
          ownerId: input.scope === "user" ? user.id : null,
          name: input.name,
          url: input.url,
          transport: parseTransport(input.transport),
          authType: parseAuthType(input.authType),
          ...secrets,
          enabled: input.enabled,
          allowedRoles: input.allowedRoles,
          createdBy: user.id,
        });
        await audited(input.id ? "mcp_connector.updated" : "mcp_connector.added", "mcp_connector", saved.id, { scope: saved.scope, name: saved.name });
        return jsonText(saved);
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.tool("connectors_remove", "Remove an MCP connector. Workspace connectors are admin-only.", { id: uuid }, async ({ id }) => {
    try {
      const user = requireUser();
      const row = await getConnectorSecret(id);
      if (!row) throw new Error("Connector not found");
      if (row.scope === "workspace") requireAdmin();
      if (row.scope === "user" && row.ownerId !== user.id && user.role !== "admin") throw new Error("Connector not found");
      await removeConnector(id);
      await audited("mcp_connector.removed", "mcp_connector", id, { scope: row.scope });
      return jsonText({ ok: true });
    } catch (error) {
      return failure(error);
    }
  });

  server.tool("connectors_set_enabled", "Enable or disable an MCP connector.", { id: uuid, enabled: z.boolean() }, async ({ id, enabled }) => {
    try {
      const user = requireUser();
      const row = await getConnectorSecret(id);
      if (!row) throw new Error("Connector not found");
      if (row.scope === "workspace") requireAdmin();
      if (row.scope === "user" && row.ownerId !== user.id && user.role !== "admin") throw new Error("Connector not found");
      const saved = await setConnectorEnabled(id, enabled);
      await audited("mcp_connector.updated", "mcp_connector", id, { enabled });
      return jsonText(saved);
    } catch (error) {
      return failure(error);
    }
  });

  server.tool("connectors_list_tools", "Connect to an MCP server and cache its tool list. Works while the connector is disabled.", { id: uuid }, async ({ id }) => {
    try {
      requireUser();
      const loaded = await loadForCall(id, "test");
      try {
        const tools = await listRemoteTools(loaded.config);
        const saved = await storeConnectorTools(id, tools, null);
        await audited("mcp_connector.tested", "mcp_connector", id, { tools: tools.length });
        return jsonText(saved.tools);
      } catch (error) {
        const message = error instanceof Error ? error.message : "Connection failed";
        await storeConnectorTools(id, [], message);
        throw new Error(message);
      }
    } catch (error) {
      return failure(error);
    }
  });

  server.tool(
    "connectors_call_tool",
    "Call a tool on an enabled MCP connector. The result is not logged.",
    { id: uuid, name: z.string().min(1).max(120), args: z.record(z.string(), z.unknown()).optional() },
    async ({ id, name, args }) => {
      try {
        requireUser();
        const loaded = await loadForCall(id, "call");
        const result = await callRemoteTool(loaded.config, name, args ?? {});
        await audited("mcp_connector.called", "mcp_connector", id, { tool: name, ok: true });
        return jsonText(result);
      } catch (error) {
        const message = error instanceof Error ? error.message : "Connector call failed";
        try {
          await audited("mcp_connector.called", "mcp_connector", id, { tool: name, ok: false, error: message });
        } catch {
          /* actor may already have failed */
        }
        return failure(new Error(message));
      }
    },
  );

  server.tool("get_security_policy", "Read the session lifetime, member API key policy, and passkey adoption. Admin only.", {}, async () => {
    try {
      requireAdmin();
      const [settings, adoption, ttl] = await Promise.all([getWorkspaceSettings(), passkeyAdoption(), effectiveSessionTtlSeconds()]);
      return jsonText({ sessionTtlSeconds: settings.sessionTtlSeconds, effectiveTtl: ttl, allowMemberApiKeys: settings.allowMemberApiKeys, adoption });
    } catch (error) {
      return failure(error);
    }
  });

  server.tool(
    "set_security_policy",
    "Set the session lifetime in seconds, or null for the default, and whether members may create API keys. Admin only.",
    { sessionTtlSeconds: z.number().int().nullable(), allowMemberApiKeys: z.boolean() },
    async (input) => {
      try {
        const admin = requireAdmin();
        const saved = await updateSecurityPolicy({ ...input, updatedBy: admin.id });
        await audited("workspace.updated", "workspace", "security", { sessionTtlSeconds: saved.sessionTtlSeconds, allowMemberApiKeys: saved.allowMemberApiKeys });
        return jsonText({ sessionTtlSeconds: saved.sessionTtlSeconds, allowMemberApiKeys: saved.allowMemberApiKeys });
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.tool("revoke_all_sessions", "Revoke every device session in the workspace. Admin only.", {}, async () => {
    try {
      const admin = requireAdmin();
      const count = await revokeEverySession();
      await audited("session.revoked", "workspace", "all", { count, by: admin.id });
      return jsonText({ count });
    } catch (error) {
      return failure(error);
    }
  });

  server.tool(
    "media_list",
    "List workspace files and what they are linked to.",
    { mime: z.string().max(80).optional(), ownerType: z.enum(MEDIA_OWNER_TYPES).optional(), uploadedBy: uuid.optional(), orphaned: z.boolean().optional() },
    async (input) => {
      try {
        requireUser();
        return jsonText(await listMedia(input));
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.tool("media_delete", "Soft-delete a file and remove it from object storage. Pass confirm when it still has links.", { id: uuid, confirm: z.boolean().optional() }, async ({ id, confirm }) => {
    try {
      const user = requireUser();
      const usage = await getMediaUsage(id);
      if (usage.length > 0 && !confirm) throw new Error("This file is still linked. Confirm to delete it.");
      const rows = await listMedia({ includeDeleted: false });
      const media = rows.find((row) => row.id === id);
      if (!media) throw new Error("File not found");
      const stored = await deleteStoredObject(media.objectKey);
      const deleted = await markMediaDeleted(id);
      if (!deleted) throw new Error("File not found");
      await audited("media.deleted", "media", id, { objectKey: media.objectKey, links: usage.length, r2: stored.deleted, r2Skipped: stored.skipped, by: user.id });
      return jsonText({ id, r2Skipped: stored.skipped });
    } catch (error) {
      return failure(error);
    }
  });
}
