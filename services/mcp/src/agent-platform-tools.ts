import { AGENT_COMMENT_KINDS, WORKFLOW_STATES, type WorkflowState } from "@cline/config";
import {
  createIssueComment,
  createOAuthApp,
  delegateIssue,
  getIssueById,
  getIssueByKey,
  getOAuthAppById,
  listAssignableAgents,
  listAuthorizationsForUser,
  listDelegatedIssues,
  listOAuthApps,
  listOAuthAuthorizations,
  listWebhookDeliveries,
  revokeAuthorization,
  rotateOAuthClientSecret,
  rotateWebhookSecret,
  setOAuthAppEnabled,
  undelegateIssue,
  updateIssue,
  updateOAuthApp,
} from "@cline/db";
import { agentPatchError } from "@cline/helpers";
import { installAgentHooks, recordAudit, replayDlq, webhookQueueStatus } from "@cline/integrations";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { requireAdmin, requireUser } from "./actor.js";

installAgentHooks();

const uuid = z.string().uuid();

function jsonText(value: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }] };
}

function failure(error: unknown) {
  return { isError: true as const, content: [{ type: "text" as const, text: error instanceof Error ? error.message : "Tool failed" }] };
}

async function audited(action: string, entityType: string, entityId: string, metadata?: Record<string, unknown>) {
  const actor = requireUser();
  await recordAudit({
    actorId: actor.id,
    action,
    entityType,
    entityId,
    metadata: { ...metadata, appId: actor.appId ?? null, actorType: actor.isAgent ? "app" : "user" },
  });
}

async function issueByRef(ref: string) {
  const issue = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(ref) ? await getIssueById(ref) : await getIssueByKey(ref);
  if (!issue) throw new Error("Issue not found.");
  return issue;
}

function friendly(error: unknown): Error {
  const code = (error as { code?: string; cause?: { code?: string } }).code ?? (error as { cause?: { code?: string } }).cause?.code;
  if (code === "23503") return new Error("That connector or logo was not found.");
  return error instanceof Error ? error : new Error("Tool failed");
}

export function registerAgentPlatformTools(server: McpServer) {
  server.tool("delegate_issue", "Delegate an issue to an enabled agent app. The human assignee stays the same.", { issueId: z.string().min(1), appId: uuid }, async ({ issueId, appId }) => {
    try {
      const actor = requireUser();
      if (actor.isAgent) throw new Error("Agents cannot delegate or reassign an issue.");
      const issue = await issueByRef(issueId);
      return jsonText(await delegateIssue({ issueId: issue.id, appId, actorId: actor.id, actorIsAgent: false }));
    } catch (error) {
      return failure(error);
    }
  });

  server.tool("undelegate_issue", "Clear the agent delegate on an issue.", { issueId: z.string().min(1) }, async ({ issueId }) => {
    try {
      const actor = requireUser();
      if (actor.isAgent) throw new Error("Agents cannot delegate or reassign an issue.");
      const issue = await issueByRef(issueId);
      return jsonText(await undelegateIssue({ issueId: issue.id, actorId: actor.id, actorIsAgent: false }));
    } catch (error) {
      return failure(error);
    }
  });

  server.tool(
    "list_delegated_issues",
    "List issues delegated to an agent. Members see issues they assigned or own.",
    { appId: uuid.optional(), mine: z.boolean().optional() },
    async ({ appId, mine }) => {
      try {
        const actor = requireUser();
        const scopedApp = actor.isAgent ? actor.appId ?? undefined : appId;
        const userId = actor.isAgent || actor.role !== "admin" || mine ? actor.id : undefined;
        return jsonText(await listDelegatedIssues({ appId: scopedApp, userId }));
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.tool(
    "post_agent_comment",
    "Post a thought, question, response, or comment as an agent app.",
    { issueId: z.string().min(1), body: z.string().min(1), kind: z.enum(AGENT_COMMENT_KINDS).optional(), authorAppId: uuid.optional() },
    async ({ issueId, body, kind, authorAppId }) => {
      try {
        const actor = requireUser();
        const issue = await issueByRef(issueId);
        let appId = authorAppId ?? null;
        if (actor.isAgent) {
          if (!actor.appId) throw new Error("Agent token is missing an application.");
          if (appId && appId !== actor.appId) throw new Error("Agents cannot post as a different app.");
          appId = actor.appId;
        } else if (!appId) {
          throw new Error("authorAppId is required.");
        } else {
          const app = await getOAuthAppById(appId);
          if (!app?.isAgent || !app.enabled) throw new Error("That agent cannot post.");
        }
        return jsonText(await createIssueComment({ issueId: issue.id, authorId: actor.id, body, authorAppId: appId, kind: kind ?? "comment" }));
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.tool(
    "set_agent_issue_state",
    "Move a delegated issue to a non-terminal state. Agents cannot complete, cancel, or reassign.",
    { issueId: z.string().min(1), state: z.enum(WORKFLOW_STATES) },
    async ({ issueId, state }) => {
      try {
        const actor = requireUser();
        if (!actor.isAgent) throw new Error("Only an agent token can call this tool.");
        const message = agentPatchError(actor.scopes, { state });
        if (message) throw new Error(message);
        const issue = await issueByRef(issueId);
        const saved = await updateIssue({ id: issue.id, state: state as WorkflowState, actorId: actor.id });
        if (!saved) throw new Error("Issue not found.");
        await audited("issue.updated", "issue", issue.id, { state });
        return jsonText(saved);
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.tool("list_assignable_agents", "List enabled agent apps that can be delegated issues.", {}, async () => {
    try {
      requireUser();
      return jsonText(await listAssignableAgents());
    } catch (error) {
      return failure(error);
    }
  });

  server.tool("list_oauth_apps", "List registered OAuth applications. Secrets are omitted.", {}, async () => {
    try {
      requireAdmin();
      return jsonText(await listOAuthApps());
    } catch (error) {
      return failure(error);
    }
  });

  server.tool("get_oauth_app", "Get one OAuth application. Secrets are omitted.", { id: uuid }, async ({ id }) => {
    try {
      requireAdmin();
      const app = await getOAuthAppById(id);
      if (!app) return failure(new Error("Application not found."));
      return jsonText(app);
    } catch (error) {
      return failure(error);
    }
  });

  server.tool(
    "create_oauth_app",
    "Register an OAuth application. The client secret is returned once.",
    {
      name: z.string().min(1),
      description: z.string().optional(),
      developer: z.string().optional(),
      developerUrl: z.string().optional(),
      redirectUris: z.array(z.string()).min(1).max(10),
      scopes: z.array(z.string()).min(1),
      webhookUrl: z.string().nullable().optional(),
      isAgent: z.boolean().optional(),
      agentMcpConnectorId: uuid.nullable().optional(),
      logoMediaId: uuid.nullable().optional(),
    },
    async (input) => {
      try {
        const admin = requireAdmin();
        const created = await createOAuthApp({ ...input, createdBy: admin.id });
        await audited("oauth_app.created", "oauth_app", created.app.id, { name: created.app.name });
        return jsonText(created);
      } catch (error) {
        return failure(friendly(error));
      }
    },
  );

  server.tool(
    "update_oauth_app",
    "Update an OAuth application. A new webhook secret is returned only when one is generated.",
    {
      id: uuid,
      name: z.string().min(1).optional(),
      description: z.string().optional(),
      developer: z.string().optional(),
      developerUrl: z.string().optional(),
      redirectUris: z.array(z.string()).min(1).max(10).optional(),
      scopes: z.array(z.string()).min(1).optional(),
      webhookUrl: z.string().nullable().optional(),
      isAgent: z.boolean().optional(),
      agentMcpConnectorId: uuid.nullable().optional(),
      logoMediaId: uuid.nullable().optional(),
    },
    async (input) => {
      try {
        requireAdmin();
        const updated = await updateOAuthApp(input);
        await audited("oauth_app.updated", "oauth_app", updated.app.id);
        return jsonText(updated);
      } catch (error) {
        return failure(friendly(error));
      }
    },
  );

  server.tool("rotate_oauth_secret", "Rotate an OAuth client secret. The new secret is returned once.", { id: uuid }, async ({ id }) => {
    try {
      requireAdmin();
      const rotated = await rotateOAuthClientSecret(id);
      await audited("oauth_app.updated", "oauth_app", id, { rotated: "client_secret" });
      return jsonText(rotated);
    } catch (error) {
      return failure(error);
    }
  });

  server.tool("rotate_webhook_secret", "Rotate the webhook signing secret. The new secret is returned once.", { id: uuid }, async ({ id }) => {
    try {
      requireAdmin();
      const rotated = await rotateWebhookSecret(id);
      await audited("oauth_app.updated", "oauth_app", id, { rotated: "webhook_secret" });
      return jsonText(rotated);
    } catch (error) {
      return failure(error);
    }
  });

  server.tool("set_oauth_app_enabled", "Enable an OAuth app or trip its kill switch. Disabling revokes tokens and stops webhooks.", { id: uuid, enabled: z.boolean() }, async ({ id, enabled }) => {
    try {
      requireAdmin();
      const app = await setOAuthAppEnabled(id, enabled);
      await audited(enabled ? "oauth_app.updated" : "oauth_app.disabled", "oauth_app", id, { enabled });
      return jsonText(app);
    } catch (error) {
      return failure(error);
    }
  });

  server.tool("list_oauth_authorizations", "List live OAuth grants. Admin only.", { appId: uuid.optional() }, async ({ appId }) => {
    try {
      requireAdmin();
      return jsonText(await listOAuthAuthorizations({ appId }));
    } catch (error) {
      return failure(error);
    }
  });

  server.tool("revoke_oauth_authorization", "Revoke an OAuth grant and its tokens.", { id: uuid }, async ({ id }) => {
    try {
      const admin = requireAdmin();
      const result = await revokeAuthorization(id, { id: admin.id, role: admin.role });
      await audited("oauth.authorization_revoked", "oauth_authorization", id, { appId: result.appId, userId: result.userId });
      return jsonText({ ok: true });
    } catch (error) {
      return failure(error);
    }
  });

  server.tool("list_my_oauth_authorizations", "List OAuth apps the signed-in user has authorized.", {}, async () => {
    try {
      const actor = requireUser();
      return jsonText(await listAuthorizationsForUser(actor.id));
    } catch (error) {
      return failure(error);
    }
  });

  server.tool("revoke_my_oauth_authorization", "Revoke one of your OAuth grants.", { id: uuid }, async ({ id }) => {
    try {
      const actor = requireUser();
      if (actor.isAgent) throw new Error("Agents cannot revoke authorizations.");
      const result = await revokeAuthorization(id, { id: actor.id, role: actor.role });
      await audited("oauth.authorization_revoked", "oauth_authorization", id, { appId: result.appId });
      return jsonText({ ok: true });
    } catch (error) {
      return failure(error);
    }
  });

  server.tool("webhook_queue_status", "Admin: whether the AMQP webhook bus is enabled and current queue depths.", {}, async () => {
    try {
      requireAdmin();
      return jsonText(await webhookQueueStatus());
    } catch (error) {
      return failure(error);
    }
  });

  server.tool("replay_webhook_dlq", "Admin: replay messages from the webhook dead-letter queue.", { limit: z.number().int().min(1).max(500).optional() }, async ({ limit }) => {
    try {
      const admin = requireAdmin();
      const result = await replayDlq({ limit });
      await audited("webhook.dlq_replayed", "webhook_dlq", admin.id, { replayed: result.replayed, limit: limit ?? 50 });
      return jsonText(result);
    } catch (error) {
      return failure(error);
    }
  });

  server.tool("list_webhook_deliveries", "List outbound agent webhook deliveries.", { appId: uuid.optional(), limit: z.number().int().min(1).max(100).optional() }, async ({ appId, limit }) => {
    try {
      requireAdmin();
      return jsonText(await listWebhookDeliveries({ appId, limit }));
    } catch (error) {
      return failure(error);
    }
  });
}
