"use server";

import { getIntegration, getIssueDetail, listConnectorCalls, listConnectorsFor, removeConnector, saveConnector, setConnectorEnabled, setSlackWebhookEnc, slackWebhookConfigured, updateIssue } from "@cline/db";
import { addIssueResource, createIssueComment } from "@cline/db";
import {
  assertSafeMcpUrl,
  calendarRedirectUri,
  clearCalendarTokens,
  getCalendarAccountSummary,
  getCalendarCredentials,
  getGithubMemberLink,
  githubOAuthConfigured,
  githubOAuthRedirectUri,
  listUpcomingEvents,
  refreshCalendarAccess,
  revokeGoogleToken,
  saveCalendarCredentials,
  saveRefreshedCalendarAccess,
  unlinkGithubAccount,
} from "@cline/integrations";
import { decryptSecret, encryptSecret } from "@cline/helpers";
import { z } from "zod";
import { actor, audit, requireAdmin } from "../action-context";
import { callStoredConnector, encodeConnectorSecrets, parseAuthType, parseTransport, testStoredConnector } from "../connector-runtime";

const saveSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().min(1).max(80),
  url: z.string().min(1).max(2000),
  transport: z.string(),
  authType: z.string(),
  secret: z.string().max(4000).optional(),
  headerName: z.string().max(40).optional(),
  headerValue: z.string().max(4000).optional(),
  enabled: z.boolean().optional(),
  allowedRoles: z.array(z.enum(["admin", "member"])).optional(),
});

async function ownedConnector(id: string, user: { id: string; role: "admin" | "member" }, workspace: boolean) {
  const rows = await listConnectorsFor(user, workspace ? "workspace" : "user");
  const row = rows.find((item) => item.id === id);
  if (!row) throw new Error("Connector not found");
  if (!workspace && row.ownerId !== user.id && user.role !== "admin") throw new Error("Connector not found");
  return row;
}

export async function listMyConnectorsAction() {
  const user = await actor();
  return listConnectorsFor(user);
}

export async function saveUserConnectorAction(input: z.infer<typeof saveSchema>) {
  const user = await actor();
  const parsed = saveSchema.parse(input);
  await assertSafeMcpUrl(parsed.url);
  if (parsed.id) await ownedConnector(parsed.id, user, false);
  const secrets = encodeConnectorSecrets({ authType: parseAuthType(parsed.authType), secret: parsed.secret, headerName: parsed.headerName, headerValue: parsed.headerValue });
  const saved = await saveConnector({
    id: parsed.id,
    scope: "user",
    ownerId: user.id,
    name: parsed.name,
    url: parsed.url,
    transport: parseTransport(parsed.transport),
    authType: parseAuthType(parsed.authType),
    ...secrets,
    enabled: parsed.enabled,
    createdBy: user.id,
  });
  await audit(parsed.id ? "mcp_connector.updated" : "mcp_connector.added", "mcp_connector", saved.id, { scope: "user", name: saved.name });
  return saved;
}

export async function saveWorkspaceConnectorAction(input: z.infer<typeof saveSchema>) {
  const admin = await requireAdmin();
  const parsed = saveSchema.parse(input);
  await assertSafeMcpUrl(parsed.url);
  const secrets = encodeConnectorSecrets({ authType: parseAuthType(parsed.authType), secret: parsed.secret, headerName: parsed.headerName, headerValue: parsed.headerValue });
  const saved = await saveConnector({
    id: parsed.id,
    scope: "workspace",
    ownerId: null,
    name: parsed.name,
    url: parsed.url,
    transport: parseTransport(parsed.transport),
    authType: parseAuthType(parsed.authType),
    ...secrets,
    enabled: parsed.enabled,
    allowedRoles: parsed.allowedRoles,
    createdBy: admin.id,
  });
  await audit(parsed.id ? "mcp_connector.updated" : "mcp_connector.added", "mcp_connector", saved.id, { scope: "workspace", name: saved.name });
  return saved;
}

export async function removeConnectorAction(id: string) {
  const user = await actor();
  const parsed = z.string().uuid().parse(id);
  const rows = await listConnectorsFor(user.role === "admin" ? user : user);
  const row = rows.find((item) => item.id === parsed) ?? (await listConnectorsFor(user, "workspace")).find((item) => item.id === parsed);
  if (!row) throw new Error("Connector not found");
  if (row.scope === "workspace" && user.role !== "admin") throw new Error("Only an admin can remove a workspace connector.");
  if (row.scope === "user" && row.ownerId !== user.id && user.role !== "admin") throw new Error("Connector not found");
  await removeConnector(parsed);
  await audit("mcp_connector.removed", "mcp_connector", parsed, { scope: row.scope });
}

export async function setConnectorEnabledAction(id: string, enabled: boolean) {
  const user = await actor();
  const parsed = z.object({ id: z.string().uuid(), enabled: z.boolean() }).parse({ id, enabled });
  const row = (await listConnectorsFor(user)).find((item) => item.id === parsed.id);
  if (!row) throw new Error("Connector not found");
  if (row.scope === "workspace" && user.role !== "admin") throw new Error("Only an admin can change a workspace connector.");
  if (row.scope === "user" && row.ownerId !== user.id && user.role !== "admin") throw new Error("Connector not found");
  return setConnectorEnabled(parsed.id, parsed.enabled);
}

export async function testConnectorAction(id: string) {
  const user = await actor();
  const parsed = z.string().uuid().parse(id);
  return testStoredConnector(parsed, user);
}

export async function callConnectorToolAction(input: { id: string; name: string; args?: Record<string, unknown>; issueId?: string | null; asComment?: boolean; asResource?: boolean }) {
  const user = await actor();
  const parsed = z
    .object({
      id: z.string().uuid(),
      name: z.string().min(1).max(120),
      args: z.record(z.unknown()).optional(),
      issueId: z.string().uuid().nullable().optional(),
      asComment: z.boolean().optional(),
      asResource: z.boolean().optional(),
    })
    .parse(input);
  try {
    const called = await callStoredConnector(parsed.id, user, parsed.name, parsed.args ?? {});
    const text = JSON.stringify(called.result, null, 2).slice(0, 6000);
    if (parsed.issueId && parsed.asComment) {
      await createIssueComment({ issueId: parsed.issueId, authorId: user.id, body: `MCP \`${parsed.name}\` on ${called.row.name}\n\n\`\`\`json\n${text}\n\`\`\`` });
    }
    if (parsed.issueId && parsed.asResource) {
      await addIssueResource({ issueId: parsed.issueId, kind: "link", title: `${called.row.name}: ${parsed.name}`, url: called.row.url, actorId: user.id });
    }
    await audit("mcp_connector.called", "mcp_connector", parsed.id, { tool: parsed.name, ok: true, issueId: parsed.issueId ?? null });
    return { ok: true as const, result: called.result };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Connector call failed";
    await audit("mcp_connector.called", "mcp_connector", parsed.id, { tool: parsed.name, ok: false, error: message });
    throw new Error(message);
  }
}

export async function loadAccountConnectionsAction() {
  const user = await actor();
  const [connectors, github, calendar, slack] = await Promise.all([
    listConnectorsFor(user, "user"),
    getGithubMemberLink(user.id),
    getCalendarAccountSummary(user.id),
    slackWebhookConfigured(user.id),
  ]);
  return {
    connectors,
    githubLogin: github.githubLogin,
    githubConnected: github.linked,
    githubName: github.name,
    githubAvatarUrl: github.avatarUrl,
    githubOAuthConfigured: githubOAuthConfigured(),
    githubRedirectUri: githubOAuthRedirectUri(),
    calendarConnected: calendar.connected,
    calendarConfigured: calendar.hasSecret,
    calendarEmail: calendar.email,
    calendarClientId: calendar.clientId,
    calendarCredentialSource: calendar.source,
    calendarRedirectUri: calendarRedirectUri(),
    slackConfigured: slack,
  };
}

export async function saveCalendarCredentialsAction(input: { clientId: string; clientSecret?: string }) {
  const user = await actor();
  const parsed = z.object({ clientId: z.string().min(1).max(300), clientSecret: z.string().max(500).optional() }).parse(input);
  await saveCalendarCredentials(user.id, parsed.clientId, parsed.clientSecret);
  await audit("calendar.credentials_saved", "user", user.id);
}

export async function disconnectGithubAccountAction() {
  const user = await actor();
  await unlinkGithubAccount(user.id);
  await audit("github.account_unlinked", "user", user.id);
}

export async function listCalendarEventsAction() {
  const user = await actor();
  const row = await getIntegration("google_calendar", "user", user.id);
  if (!row?.accessEnc || row.status === "disconnected") throw new Error("Calendar is not connected.");
  const access = decryptSecret(row.accessEnc);
  try {
    return await listUpcomingEvents(access);
  } catch (error) {
    if (!row.refreshEnc) throw error instanceof Error ? error : new Error("Could not read Google Calendar.");
    const credentials = await getCalendarCredentials(user.id);
    if (!credentials) throw new Error("Google Calendar client is not configured.");
    const refreshed = await refreshCalendarAccess(decryptSecret(row.refreshEnc), credentials);
    await saveRefreshedCalendarAccess(user.id, refreshed);
    return listUpcomingEvents(refreshed.accessToken);
  }
}

export async function disconnectCalendarAction() {
  const user = await actor();
  const row = await getIntegration("google_calendar", "user", user.id);
  const token = row?.refreshEnc ?? row?.accessEnc;
  if (token) await revokeGoogleToken(decryptSecret(token));
  await clearCalendarTokens(user.id);
  await audit("calendar.disconnected", "user", user.id);
}

export async function setSlackWebhookAction(url: string) {
  const user = await actor();
  const parsed = z.string().max(2000).parse(url);
  const trimmed = parsed.trim();
  if (!trimmed) {
    await setSlackWebhookEnc(user.id, null);
    await audit("slack.webhook_set", "user", user.id, { configured: false });
    return { configured: false };
  }
  await assertSafeMcpUrl(trimmed);
  if (!trimmed.startsWith("https://")) throw new Error("Slack webhook must be https.");
  await setSlackWebhookEnc(user.id, encryptSecret(trimmed));
  await audit("slack.webhook_set", "user", user.id, { configured: true });
  return { configured: true };
}

export async function linkCalendarToIssueAction(input: { issueKey: string; dueDate: string }) {
  const user = await actor();
  const parsed = z.object({ issueKey: z.string().min(1), dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}/) }).parse(input);
  const detail = await getIssueDetail(parsed.issueKey);
  if (!detail) throw new Error("Issue not found.");
  const dueDate = parsed.dueDate.slice(0, 10);
  await updateIssue({ id: detail.issue.id, actorId: user.id, dueDate });
  await audit("calendar.linked", "issue", detail.issue.id, { dueDate });
  return { issueId: detail.issue.id, dueDate };
}

export async function loadWorkspaceConnectorsAction() {
  const admin = await requireAdmin();
  const [connectors, calls] = await Promise.all([listConnectorsFor(admin, "workspace"), listConnectorCalls(30)]);
  return { connectors, calls };
}
