import { displayIssueKey } from "@cline/config";
import {
  claimWebhookDelivery,
  createIssueComment,
  failWebhookDelivery,
  getConnectorSecret,
  getIssueById,
  getOAuthAppById,
  getWebhookDelivery,
  enqueueWebhookDelivery,
  listDueWebhookDeliveries,
  listIssueComments,
  listMentionableApps,
  loadWebhookConfig,
  markWebhookAttempt,
  registerAgentComment,
  registerAgentEvent,
  registerMentionScan,
} from "@cline/db";
import { decryptSecret, mentionedAppIds, signClineWebhook } from "@cline/helpers";
import { assertSafeMcpUrl, callRemoteTool, connectorHeaders, listRemoteTools } from "./mcp-client.js";
import { recordAudit } from "./fanout.js";

let installed = false;

function assertDeliveryUrl(raw: string): URL {
  const url = new URL(raw);
  if (url.username || url.password) throw new Error("Webhook URL cannot include user info.");
  const host = url.hostname.toLowerCase();
  if (host === "169.254.169.254" || host === "metadata.google.internal" || host.endsWith(".metadata.google.internal")) {
    throw new Error("Webhook URL is not allowed.");
  }
  const local = host === "localhost" || host === "127.0.0.1" || host === "::1";
  if (url.protocol !== "https:" && !(url.protocol === "http:" && local)) throw new Error("Webhook URL must be https, or http on localhost.");
  return url;
}

async function postSigned(id: string, target: string, secret: string, body: string): Promise<void> {
  let url: URL;
  try {
    url = assertDeliveryUrl(target);
  } catch (error) {
    await markWebhookAttempt(id, { ok: false, responseCode: null, error: error instanceof Error ? error.message : "Invalid webhook URL" });
    return;
  }
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = signClineWebhook(secret, body, timestamp);
  try {
    const response = await fetch(url, {
      method: "POST",
      redirect: "manual",
      signal: AbortSignal.timeout(5000),
      headers: {
        "content-type": "application/json",
        "user-agent": "Cline-Webhooks/1",
        "Cline-Signature": signature,
        "Cline-Timestamp": String(timestamp),
        "Cline-Delivery": id,
      },
      body,
    });
    if (response.status >= 300 && response.status < 400) {
      await markWebhookAttempt(id, { ok: false, responseCode: response.status, error: "Redirects are not followed" });
      return;
    }
    const ok = response.status >= 200 && response.status < 300;
    await markWebhookAttempt(id, { ok, responseCode: response.status, error: ok ? null : `HTTP ${response.status}` });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Delivery failed";
    await markWebhookAttempt(id, { ok: false, responseCode: null, error: message.slice(0, 300) });
  }
}

export async function attemptWebhookDelivery(id: string): Promise<void> {
  const claimed = await claimWebhookDelivery(id);
  if (!claimed) return;
  const row = await getWebhookDelivery(id);
  if (!row || row.status !== "pending") return;
  const config = await loadWebhookConfig(row.appId);
  if (!config?.enabled) {
    await failWebhookDelivery(id, "Application is disabled");
    return;
  }
  if (!config.url || !config.secretEnc) {
    await failWebhookDelivery(id, "Webhook is not configured");
    return;
  }
  let secret = "";
  try {
    secret = decryptSecret(config.secretEnc);
  } catch {
    await failWebhookDelivery(id, "Webhook secret could not be read");
    return;
  }
  await postSigned(id, config.url, secret, JSON.stringify(row.payload));
}

async function runConnector(connectorId: string, appId: string, actorId: string | null, issueId: string, payload: unknown) {
  const row = await getConnectorSecret(connectorId);
  if (!row?.enabled) return;
  const authorId = actorId ?? (await getOAuthAppById(appId))?.createdBy ?? null;
  if (!authorId) return;
  try {
    await assertSafeMcpUrl(row.url);
    const config = { url: row.url, transport: row.transport, headers: connectorHeaders(row), timeoutMs: 4000 };
    const preferred = ["on_cline_event", "handle_event", "on_issue"];
    const tools = row.tools.length > 0 ? row.tools : await listRemoteTools(config);
    const name = preferred.find((item) => tools.some((tool) => tool.name === item)) ?? tools[0]?.name;
    if (!name) return;
    const result = await callRemoteTool(config, name, { event: payload as Record<string, unknown> });
    const text = JSON.stringify(result).slice(0, 2000);
    await createIssueComment({
      issueId,
      authorId,
      authorAppId: appId,
      kind: "response",
      body: `Connector \`${name}\` returned:\n\n${text}`,
    });
  } catch (error) {
    console.error("[agent] connector action failed", error instanceof Error ? error.message : "failed");
  }
}

export async function dispatchAgentEvent(event: {
  type: "issue.delegated" | "issue.mentioned";
  issueId: string;
  appId: string;
  actorId: string | null;
  commentId?: string | null;
}): Promise<void> {
  const config = await loadWebhookConfig(event.appId);
  if (!config?.enabled) return;
  const issue = await getIssueById(event.issueId);
  if (!issue) return;
  const comments = await listIssueComments(event.issueId);
  const comment = event.commentId ? comments.find((item) => item.id === event.commentId) ?? null : null;
  const payload = {
    event: event.type,
    actorId: event.actorId,
    app: { id: event.appId, name: config.name },
    issue: {
      id: issue.id,
      key: displayIssueKey(issue),
      title: issue.title,
      description: issue.description,
      state: issue.state,
      assigneeId: issue.assigneeId,
      delegateAppId: issue.delegateAppId,
      teamId: issue.teamId,
      projectId: issue.projectId,
    },
    comment: comment ? { id: comment.id, body: comment.body, kind: comment.kind, authorAppId: comment.authorAppId } : null,
    recentComments: comments.slice(-5).map((item) => ({ id: item.id, body: item.body, kind: item.kind, authorAppId: item.authorAppId, createdAt: item.createdAt })),
  };
  if (config.url && config.secretEnc) {
    const id = await enqueueWebhookDelivery({ appId: event.appId, event: event.type, payload });
    const { isAmqpEnabled, publishOutbound } = await import("./rabbitmq.js");
    if (isAmqpEnabled()) {
      const published = await publishOutbound("agent", {
        id,
        kind: "outbound",
        provider: "agent",
        event: event.type,
        receivedAt: new Date().toISOString(),
        attempts: 0,
        payload,
        deliveryId: id,
        route: "agent",
      });
      if (published.ok) {
        if (config.connectorId) await runConnector(config.connectorId, event.appId, event.actorId, event.issueId, payload);
        return;
      }
    }
    await attemptWebhookDelivery(id);
  }
  if (config.connectorId) await runConnector(config.connectorId, event.appId, event.actorId, event.issueId, payload);
}

export function installAgentHooks(): void {
  if (installed) return;
  installed = true;
  registerAgentEvent(async (event) => {
    if (event.type === "issue.undelegated") {
      await recordAudit({ actorId: event.actorId, action: "issue.undelegated", entityType: "issue", entityId: event.issueId, metadata: { appId: event.appId } });
      return;
    }
    if (event.type === "issue.delegated") {
      await recordAudit({ actorId: event.actorId, action: "issue.delegated", entityType: "issue", entityId: event.issueId, metadata: { appId: event.appId, actorType: "user" } });
      await dispatchAgentEvent({ type: "issue.delegated", issueId: event.issueId, appId: event.appId, actorId: event.actorId, commentId: event.commentId });
      return;
    }
    await dispatchAgentEvent({ type: "issue.mentioned", issueId: event.issueId, appId: event.appId, actorId: event.actorId, commentId: event.commentId });
  });
  registerMentionScan(async (event) => {
    const apps = await listMentionableApps();
    for (const appId of mentionedAppIds(event.body, apps)) {
      await dispatchAgentEvent({ type: "issue.mentioned", issueId: event.issueId, appId, actorId: event.actorId, commentId: event.commentId ?? null });
    }
  });
  registerAgentComment(async (event) => {
    await recordAudit({
      actorId: event.authorId,
      action: "agent.comment",
      entityType: "issue_comment",
      entityId: event.commentId,
      metadata: { appId: event.appId, kind: event.kind, actorType: "app", issueId: event.issueId },
    });
  });
}

export async function runWebhookJob(): Promise<{ processed: number }> {
  const due = await listDueWebhookDeliveries();
  for (const row of due) await attemptWebhookDelivery(row.id);
  return { processed: due.length };
}