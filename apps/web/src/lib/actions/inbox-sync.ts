"use server";

import { randomBytes } from "node:crypto";
import { getEnv } from "@cline/config";
import {
  createAnnouncement,
  disconnectIntegration,
  getProjectWebhook,
  getRepoById,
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
  setGithubAskEnabled,
  setGithubLogin,
  setProjectWebhookEnabled,
  snoozeNotification,
  updateWorkspaceSettings,
} from "@cline/db";
import { decryptSecret, encryptSecret } from "@cline/helpers";
import { createRepoWebhook, listRemoteRepos, pushReleaseTag, sendProjectEvent } from "@cline/integrations";
import { revalidatePath } from "next/cache";
import { actor, actorId, audit, requireAdmin } from "../action-context";

function refresh() {
  revalidatePath("/", "layout");
}

export async function markInboxReadAction(id: string, read: boolean) {
  const userId = await actorId();
  await markNotificationRead(id, userId, read);
  await audit(read ? "notification.read" : "notification.unread", "notification", id);
  refresh();
}

export async function markInboxDoneAction(id: string) {
  const userId = await actorId();
  await markNotificationDone(id, userId);
  await audit("notification.done", "notification", id);
  refresh();
}

export async function snoozeInboxAction(id: string, until: string) {
  const userId = await actorId();
  await snoozeNotification(id, userId, new Date(until));
  await audit("notification.snoozed", "notification", id, { until });
  refresh();
}

export async function createAnnouncementAction(input: { scope: "workspace" | "team" | "project"; teamId?: string | null; projectId?: string | null; title: string; bodyMd?: string; pinned?: boolean }) {
  const user = await actor();
  if (input.scope === "team" && input.teamId && user.role !== "admin") {
    const members = await listTeamMembers(input.teamId);
    if (!members.some((member) => member.userId === user.id && member.status === "active")) throw new Error("Join the team before posting.");
  }
  if (input.scope === "project" && input.projectId && user.role !== "admin") {
    const people = await projectAudience(input.projectId);
    if (!people.includes(user.id)) throw new Error("You cannot post to this project.");
  }
  const row = await createAnnouncement({ ...input, authorId: user.id });
  await audit("announcement.created", "announcement", row.id, { scope: input.scope });
  refresh();
  return row;
}

export async function pinAnnouncementAction(id: string, pinned: boolean) {
  await actorId();
  await setAnnouncementPinned(id, pinned);
  await audit("announcement.pinned", "announcement", id, { pinned });
  refresh();
}

export async function markAnnouncementReadAction(id: string) {
  const userId = await actorId();
  await markAnnouncementRead(id, userId);
  refresh();
}

export async function setGithubLoginAction(login: string) {
  const userId = await actorId();
  await setGithubLogin(userId, login);
  await audit("user.github_login", "user", userId, { login: login.trim() });
  refresh();
}

export async function connectGitHubAction(token: string, login?: string) {
  const admin = await requireAdmin();
  const trimmed = token.trim();
  if (!trimmed) throw new Error("Paste a GitHub token.");
  await saveIntegration({
    provider: "github",
    scope: "workspace",
    userId: admin.id,
    externalLogin: login?.trim() || null,
    accessEnc: encryptSecret(trimmed),
    status: "connected",
  });
  await audit("integration.connected", "integration", "github", { provider: "github" });
  refresh();
}

export async function disconnectGitHubAction() {
  await requireAdmin();
  await disconnectIntegration("github", "workspace");
  await audit("integration.disconnected", "integration", "github");
  refresh();
}

export async function importGitHubReposAction() {
  await requireAdmin();
  const token = await githubToken();
  const result = await listRemoteRepos(token);
  if (!result.ok) throw new Error(result.error);
  const known = new Set((await listRepos()).map((repo) => repo.fullName));
  let added = 0;
  for (const repo of result.data) {
    if (known.has(repo.fullName)) continue;
    await saveRepo({ fullName: repo.fullName, defaultBranch: repo.defaultBranch, syncEnabled: false });
    added += 1;
  }
  await audit("github.repos_imported", "integration", "github", { count: added });
  refresh();
  return added;
}

export async function saveRepoAction(input: { fullName: string; teamId?: string | null; boardId?: string | null; projectId?: string | null; syncEnabled?: boolean; syncDirection?: "inbound" | "bidirectional"; defaultBranch?: string }) {
  await requireAdmin();
  const repo = await saveRepo(input);
  await audit("repo.saved", "repo", repo.id, { fullName: repo.fullName, syncEnabled: repo.syncEnabled });
  refresh();
  return repo;
}

export async function installRepoWebhookAction(repoId: string) {
  await requireAdmin();
  const repo = await getRepoById(repoId);
  if (!repo) throw new Error("Repo not found.");
  const secret = randomBytes(24).toString("base64url");
  const result = await createRepoWebhook((await githubToken()), repo.fullName, `${getEnv().APP_ORIGIN}/api/webhooks/github`, secret);
  if (!result.ok) throw new Error(result.error);
  await saveRepo({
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
  await audit("repo.webhook_installed", "repo", repo.id);
  refresh();
}

async function githubToken(): Promise<string> {
  const { workspaceGithubToken } = await import("@cline/integrations");
  const token = await workspaceGithubToken();
  if (!token) throw new Error("GitHub is not configured");
  return token;
}

export async function saveDiscordWebhookAction(input: { id?: string; projectId?: string | null; url: string; events: string[]; enabled: boolean }) {
  await requireAdmin();
  const url = input.url.trim();
  if (!url.startsWith("https://")) throw new Error("Discord webhook URLs start with https://");
  const row = await saveProjectWebhook({ id: input.id, projectId: input.projectId ?? null, urlEnc: encryptSecret(url), events: input.events, enabled: input.enabled });
  await audit("project.webhook_saved", "project_webhook", row.id, { projectId: row.projectId, events: row.events });
  refresh();
  return row;
}

export async function setDiscordWebhookEnabledAction(id: string, enabled: boolean) {
  await requireAdmin();
  await setProjectWebhookEnabled(id, enabled);
  await audit("project.webhook_enabled", "project_webhook", id, { enabled });
  refresh();
}

export async function testDiscordWebhookAction(id: string) {
  await requireAdmin();
  const row = await getProjectWebhook(id);
  if (!row?.urlEnc) throw new Error("Add a Discord webhook URL first.");
  try {
    await sendProjectEvent(decryptSecret(row.urlEnc), { project: "Cline", kind: "test", body: "Test event from Cline project updates.", to: "Test" });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Discord webhook failed";
    await logDeliveryFailure("discord", message);
    throw new Error(message);
  }
  await audit("project.webhook_tested", "project_webhook", id);
}

export async function setAutomationAction(patch: { branchAutoLink?: boolean; repoSyncEnabled?: boolean; githubAskEnabled?: boolean }) {
  const admin = await requireAdmin();
  if (patch.githubAskEnabled !== undefined) await setGithubAskEnabled(patch.githubAskEnabled, admin.id);
  const rest: { branchAutoLink?: boolean; repoSyncEnabled?: boolean } = {};
  if (patch.branchAutoLink !== undefined) rest.branchAutoLink = patch.branchAutoLink;
  if (patch.repoSyncEnabled !== undefined) rest.repoSyncEnabled = patch.repoSyncEnabled;
  if (Object.keys(rest).length > 0) await updateWorkspaceSettings({ ...rest, updatedBy: admin.id });
  await audit("automation.updated", "workspace", "settings", patch);
  refresh();
}

export async function pushReleaseTagAction(releaseId: string) {
  await requireAdmin();
  const result = await pushReleaseTag(releaseId);
  if (!result.ok && !result.skipped) throw new Error(result.error || "Could not push the tag");
  await audit("release.tag_push_requested", "release", releaseId, { skipped: result.skipped ?? null });
  refresh();
  return result;
}
