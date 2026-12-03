import { randomBytes } from "node:crypto";
import { ANNOUNCEMENT_SCOPES, getEnv, INTEGRATION_PROVIDERS, PROJECT_WEBHOOK_EVENTS, SYNC_DIRECTIONS } from "@cline/config";
import {
  createAnnouncement,
  disconnectIntegration,
  getIssueDetail,
  getProjectWebhook,
  getRepoById,
  getWorkspaceSettings,
  listAnnouncements,
  listExternalLinks,
  listInbox,
  listInboxEvents,
  listIntegrations,
  listLinkedPrs,
  listOpenReviews,
  listProjectWebhooks,
  listPulse,
  listRepos,
  listTeamMembers,
  logDeliveryFailure,
  markAnnouncementRead,
  markNotificationDone,
  markNotificationRead,
  projectAudience,
  saveIntegration,
  saveProjectWebhook,
  saveRepo,
  setAnnouncementPinned,
  setGithubLogin,
  setProjectWebhookEnabled,
  snoozeNotification,
  unreadCount,
  updateWorkspaceSettings,
} from "@cline/db";
import { decryptSecret, encryptSecret } from "@cline/helpers";
import { createRepoWebhook, listRemoteRepos, pushReleaseTag, recordAudit, runRepositorySync, sendProjectEvent, syncIssuesToSheet, workspaceGithubToken } from "@cline/integrations";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { requireAdmin, requireUser } from "./actor.js";

const uuid = z.string().uuid();
const scope = z.enum(ANNOUNCEMENT_SCOPES);
const direction = z.enum(SYNC_DIRECTIONS);
const hookEvent = z.enum(PROJECT_WEBHOOK_EVENTS);

function jsonText(value: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }] };
}

function failure(error: unknown) {
  return { isError: true as const, content: [{ type: "text" as const, text: error instanceof Error ? error.message : "Tool failed" }] };
}

async function audited(action: string, entityType: string, entityId: string, metadata?: Record<string, unknown>) {
  await recordAudit({ actorId: requireUser().id, action, entityType, entityId, metadata });
}

async function read(work: () => Promise<unknown>) {
  try {
    requireUser();
    return jsonText(await work());
  } catch (error) {
    return failure(error);
  }
}

async function write(action: string, entityType: string, entityId: string, work: () => Promise<unknown>, metadata?: Record<string, unknown>) {
  try {
    requireUser();
    const value = await work();
    await audited(action, entityType, entityId, metadata);
    return jsonText(value ?? { ok: true });
  } catch (error) {
    return failure(error);
  }
}

async function resolveIssueId(issue: string): Promise<string> {
  if (z.string().uuid().safeParse(issue).success) return issue;
  const detail = await getIssueDetail(issue);
  if (!detail) throw new Error("Issue not found.");
  return detail.issue.id;
}

export function registerInboxSyncTools(server: McpServer) {
  server.tool("list_inbox", "List the signed-in user's inbox for the Priority or Other tab.", { tab: z.enum(["priority", "other"]).optional() }, async ({ tab }) => read(() => listInbox(requireUser().id, tab === "other" ? "other" : "priority")));
  server.tool("unread_count", "Count unread inbox notifications for the signed-in user.", {}, async () => read(() => unreadCount(requireUser().id)));
  server.tool("mark_notification_read", "Mark one of your notifications read or unread.", { id: uuid, read: z.boolean().optional() }, async ({ id, read }) => write(read === false ? "notification.unread" : "notification.read", "notification", id, () => markNotificationRead(id, requireUser().id, read !== false)));
  server.tool("mark_notification_done", "Mark one of your notifications done.", { id: uuid }, async ({ id }) => write("notification.done", "notification", id, () => markNotificationDone(id, requireUser().id)));
  server.tool("snooze_notification", "Snooze one of your notifications until an ISO time.", { id: uuid, until: z.string() }, async ({ id, until }) => write("notification.snoozed", "notification", id, () => snoozeNotification(id, requireUser().id, new Date(until)), { until }));
  server.tool("list_announcements", "List announcements visible in a scope.", { scope: scope.optional(), teamId: uuid.optional(), projectId: uuid.optional() }, async (input) => read(() => listAnnouncements({ userId: requireUser().id, ...input })));
  server.tool(
    "create_announcement",
    "Post a workspace, team, or project announcement. Notifies that audience.",
    { scope, teamId: uuid.nullable().optional(), projectId: uuid.nullable().optional(), title: z.string().min(1), bodyMd: z.string().optional(), pinned: z.boolean().optional() },
    async (input) =>
      write("announcement.created", "announcement", "new", async () => {
        const user = requireUser();
        if (input.scope === "team" && input.teamId && user.role !== "admin") {
          const members = await listTeamMembers(input.teamId);
          if (!members.some((member) => member.userId === user.id && member.status === "active")) throw new Error("Join the team before posting.");
        }
        if (input.scope === "project" && input.projectId && user.role !== "admin") {
          const people = await projectAudience(input.projectId);
          if (!people.includes(user.id)) throw new Error("You cannot post to this project.");
        }
        return createAnnouncement({ ...input, authorId: user.id });
      }, { scope: input.scope }),
  );
  server.tool("pin_announcement", "Pin or unpin an announcement.", { id: uuid, pinned: z.boolean() }, async ({ id, pinned }) => write("announcement.pinned", "announcement", id, () => setAnnouncementPinned(id, pinned), { pinned }));
  server.tool("mark_announcement_read", "Mark an announcement read for the signed-in user.", { id: uuid }, async ({ id }) => write("announcement.read", "announcement", id, () => markAnnouncementRead(id, requireUser().id)));
  server.tool("list_linked_prs", "List pull requests linked to an issue. Pass an issue id or key.", { issue: z.string().min(1) }, async ({ issue }) => read(async () => listLinkedPrs(await resolveIssueId(issue))));
  server.tool("list_external_links", "List branch, pull request, and issue links.", { issueId: uuid.optional() }, async ({ issueId }) => read(() => listExternalLinks(issueId)));
  server.tool("list_repos", "List connected GitHub repositories and their board mapping.", {}, async () => read(() => listRepos()));
  server.tool(
    "save_repo",
    "Map a GitHub repo to a team, board, or project. Admin only.",
    { fullName: z.string().min(3), defaultBranch: z.string().optional(), teamId: uuid.nullable().optional(), boardId: uuid.nullable().optional(), projectId: uuid.nullable().optional(), syncEnabled: z.boolean().optional(), syncDirection: direction.optional() },
    async (input) => write("repo.saved", "repo", input.fullName, async () => {
      requireAdmin();
      return saveRepo(input);
    }),
  );
  server.tool("connect_github", "Store an encrypted GitHub token. Does not call GitHub. Admin only.", { token: z.string().min(1), login: z.string().optional() }, async ({ token, login }) =>
    write("integration.connected", "integration", "github", async () => {
      const admin = requireAdmin();
      await saveIntegration({ provider: "github", scope: "workspace", userId: admin.id, externalLogin: login?.trim() || null, accessEnc: encryptSecret(token.trim()), status: "connected" });
      return { ok: true };
    }),
  );
  server.tool("disconnect_integration", "Clear a workspace integration token. Admin only.", { provider: z.enum(INTEGRATION_PROVIDERS) }, async ({ provider }) =>
    write("integration.disconnected", "integration", provider, async () => {
      requireAdmin();
      await disconnectIntegration(provider, "workspace");
      return { ok: true };
    }),
  );
  server.tool("list_integrations", "List integration status without secrets.", {}, async () => read(() => listIntegrations()));
  server.tool("list_github_remote_repos", "List repos visible to the stored GitHub token. Admin only. Calls GitHub.", {}, async () =>
    read(async () => {
      requireAdmin();
      const token = await workspaceGithubToken();
      if (!token) return { ok: false, skipped: "GitHub is not configured" };
      return listRemoteRepos(token);
    }),
  );
  server.tool("install_repo_webhook", "Create a GitHub webhook for a saved repo. Admin only. Calls GitHub.", { repoId: uuid }, async ({ repoId }) =>
    write("repo.webhook_installed", "repo", repoId, async () => {
      requireAdmin();
      const repo = await getRepoById(repoId);
      if (!repo) throw new Error("Repo not found.");
      const token = await workspaceGithubToken();
      if (!token) throw new Error("GitHub is not configured");
      const secret = randomBytes(24).toString("base64url");
      const result = await createRepoWebhook(token, repo.fullName, `${getEnv().APP_ORIGIN}/api/webhooks/github`, secret);
      if (!result.ok) throw new Error(result.error);
      return saveRepo({
        fullName: repo.fullName,
        defaultBranch: repo.defaultBranch,
        connectionId: repo.connectionId,
        teamId: repo.teamId,
        boardId: repo.boardId,
        projectId: repo.projectId,
        syncEnabled: repo.syncEnabled,
        syncDirection: repo.syncDirection,
        webhookSecretEnc: encryptSecret(secret),
      });
    }),
  );
  server.tool("list_project_webhooks", "List Discord project webhooks without URLs.", {}, async () => read(() => listProjectWebhooks()));
  server.tool(
    "save_project_webhook",
    "Save an encrypted Discord webhook. Admin only.",
    { id: uuid.optional(), projectId: uuid.nullable().optional(), url: z.string().min(8), events: z.array(hookEvent).optional(), enabled: z.boolean().optional() },
    async (input) =>
      write("project.webhook_saved", "project_webhook", input.id ?? "new", async () => {
        requireAdmin();
        if (!input.url.trim().startsWith("https://")) throw new Error("Discord webhook URLs start with https://");
        return saveProjectWebhook({ id: input.id, projectId: input.projectId ?? null, urlEnc: encryptSecret(input.url.trim()), events: input.events, enabled: input.enabled ?? true });
      }),
  );
  server.tool("set_project_webhook_enabled", "Enable or disable a Discord project webhook. Admin only.", { id: uuid, enabled: z.boolean() }, async ({ id, enabled }) =>
    write("project.webhook_enabled", "project_webhook", id, async () => {
      requireAdmin();
      await setProjectWebhookEnabled(id, enabled);
      return { ok: true };
    }, { enabled }),
  );
  server.tool("test_project_webhook", "Send a Discord test event. Admin only. Skips when no URL is saved.", { id: uuid }, async ({ id }) =>
    write("project.webhook_tested", "project_webhook", id, async () => {
      requireAdmin();
      const row = await getProjectWebhook(id);
      if (!row?.urlEnc) return { ok: false, skipped: "Add a Discord webhook URL first." };
      try {
        await sendProjectEvent(decryptSecret(row.urlEnc), { project: "Cline", kind: "test", body: "Test event from Cline project updates.", to: "Test" });
        return { ok: true };
      } catch (error) {
        const message = error instanceof Error ? error.message : "Discord webhook failed";
        await logDeliveryFailure("discord", message);
        throw new Error(message);
      }
    }),
  );
  server.tool("list_pulse", "List recent issue activity, project updates, and releases.", { teamId: uuid.optional() }, async ({ teamId }) => read(() => listPulse(teamId)));
  server.tool("list_reviews", "List open linked pull requests for the signed-in user's GitHub login.", {}, async () => read(() => listOpenReviews(requireUser().id)));
  server.tool("list_inbox_events", "List captured webhook inbox events.", { limit: z.number().int().min(1).max(100).optional() }, async ({ limit }) => read(() => listInboxEvents(limit ?? 50)));
  server.tool("run_repo_sync", "Reconcile mapped GitHub repos. Admin only. No-ops when GitHub is not configured.", {}, async () =>
    write("repo.sync_ran", "integration", "github", async () => {
      requireAdmin();
      return runRepositorySync();
    }),
  );
  server.tool("push_release_tag", "Create a GitHub tag and release for a Cline release. Admin only.", { releaseId: uuid }, async ({ releaseId }) =>
    write("release.tag_push_requested", "release", releaseId, async () => {
      requireAdmin();
      return pushReleaseTag(releaseId);
    }),
  );
  server.tool("set_automations", "Turn workspace branch auto-link and repo sync on or off. Admin only.", { branchAutoLink: z.boolean().optional(), repoSyncEnabled: z.boolean().optional() }, async (input) =>
    write("automation.updated", "workspace", "settings", async () => {
      const admin = requireAdmin();
      return updateWorkspaceSettings({ ...input, updatedBy: admin.id });
    }, input),
  );
  server.tool("list_automations", "Read branch auto-link, repo sync, and webhook flags.", {}, async () =>
    read(async () => {
      const settings = await getWorkspaceSettings();
      const [repos, hooks] = await Promise.all([listRepos(), listProjectWebhooks()]);
      return {
        branchAutoLink: settings.branchAutoLink,
        repoSyncEnabled: settings.repoSyncEnabled,
        syncingRepos: repos.filter((repo) => repo.syncEnabled).length,
        discordHooks: hooks.filter((hook) => hook.enabled && hook.hasUrl).length,
      };
    }),
  );
  server.tool("set_github_login", "Set the signed-in user's GitHub login used by Reviews.", { login: z.string() }, async ({ login }) => write("user.github_login", "user", requireUser().id, () => setGithubLogin(requireUser().id, login), { login: login.trim() }));
  server.tool("sync_google_sheet", "Write issues and projects into the connected Google Sheet. Admin only.", { spreadsheetId: z.string().optional() }, async ({ spreadsheetId }) =>
    write("google_sheets.sync", "integration", "google_sheets", async () => {
      requireAdmin();
      return syncIssuesToSheet(spreadsheetId);
    }),
  );
}
