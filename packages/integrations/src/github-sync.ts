import {
  applySyncedIssue,
  getIssueSyncRow,
  getRepoByFullName,
  getRepoById,
  getRelease,
  getWorkspaceSettings,
  listSyncRepos,
  registerIssueMutationHook,
  markReleaseTagPushed,
  registerRepoSyncRunner,
  touchRepoSync,
} from "@cline/db";
import { clineToGithubPatch, githubExternalKey, mapGithubIssue, parseGithubExternalKey } from "@cline/helpers";
import { recordAudit } from "./fanout.js";
import { createRemoteRelease, createRemoteTag, defaultBranchSha, listRemoteIssues, updateRemoteIssue } from "./github-api.js";
import { workspaceGithubToken } from "./github-auth.js";

export async function pushIssueToGithub(issueId: string, origin: "user" | "github"): Promise<{ ok: boolean; skipped?: string; error?: string }> {
  if (origin === "github") return { ok: true, skipped: "inbound" };
  const row = await getIssueSyncRow(issueId);
  if (!row?.externalKey || row.source !== "github") return { ok: true, skipped: "not a github issue" };
  const parsed = parseGithubExternalKey(row.externalKey);
  if (!parsed) return { ok: true, skipped: "unmapped" };
  const repo = await getRepoByFullName(parsed.fullName);
  const settings = await getWorkspaceSettings();
  if (!settings.repoSyncEnabled || !repo?.syncEnabled || repo.syncDirection !== "bidirectional") return { ok: true, skipped: "sync off" };
  const token = await workspaceGithubToken();
  if (!token) return { ok: true, skipped: "GitHub is not configured" };
  const result = await updateRemoteIssue(token, parsed.fullName, parsed.number, clineToGithubPatch({ title: row.title, description: row.description, state: row.state }));
  if (!result.ok) {
    await recordAudit({ action: "github.push_failed", entityType: "issue", entityId: issueId, metadata: { error: result.error } });
    return { ok: false, error: result.error };
  }
  return { ok: true };
}

export async function runRepositorySync(): Promise<{ ran: boolean; updated: number; skipped?: string }> {
  const settings = await getWorkspaceSettings();
  if (!settings.repoSyncEnabled) return { ran: true, updated: 0, skipped: "sync off" };
  const token = await workspaceGithubToken();
  if (!token) return { ran: true, updated: 0, skipped: "GitHub is not configured" };
  const repos = await listSyncRepos();
  let updated = 0;
  for (const repo of repos) {
    const remote = await listRemoteIssues(token, repo.fullName);
    if (!remote.ok) continue;
    for (const issue of remote.data) {
      const mapped = mapGithubIssue(issue as { number?: number; title?: string; body?: string | null; state?: string; updated_at?: string });
      if (!mapped) continue;
      const applied = await applySyncedIssue({
        externalKey: githubExternalKey(repo.fullName, mapped.number),
        title: mapped.title,
        description: mapped.body,
        state: mapped.state === "closed" ? "Done" : "In Progress",
        teamId: repo.teamId,
        boardId: repo.boardId,
        projectId: repo.projectId,
        githubUpdatedAt: mapped.updatedAt ? new Date(mapped.updatedAt) : null,
        eventId: `reconcile:${repo.fullName}#${mapped.number}:${mapped.updatedAt ?? mapped.title}`,
      });
      if (!applied.skipped) updated += 1;
    }
    await touchRepoSync(repo.id);
  }
  return { ran: true, updated };
}

export async function pushReleaseTag(releaseId: string): Promise<{ ok: boolean; skipped?: string; error?: string }> {
  const release = await getRelease(releaseId);
  if (!release) return { ok: false, error: "Release not found" };
  if (!release.repoId) return { ok: false, skipped: "This release has no repo" };
  const repo = await getRepoById(release.repoId);
  if (!repo) return { ok: false, error: "Repo not found" };
  const token = await workspaceGithubToken();
  if (!token) return { ok: false, skipped: "GitHub is not configured" };
  const tag = release.tagName || release.version || release.name;
  const shaResult = release.targetSha ? { ok: true as const, data: release.targetSha } : await defaultBranchSha(token, repo.fullName, repo.defaultBranch);
  if (!shaResult.ok) return { ok: false, error: shaResult.error };
  const tagged = await createRemoteTag(token, repo.fullName, tag, shaResult.data);
  if (!tagged.ok) return { ok: false, error: tagged.error };
  const notes = release.publishedAt ? release.publishedNotes : release.notesMd;
  const created = await createRemoteRelease(token, repo.fullName, { tag, name: release.name, body: notes, sha: shaResult.data });
  if (!created.ok && !created.error.includes("422")) return { ok: false, error: created.error };
  await markReleaseTagPushed(releaseId);
  await recordAudit({ action: "release.tag_pushed", entityType: "release", entityId: releaseId, metadata: { repo: repo.fullName, tag } });
  return { ok: true };
}

export function installGithubSync(): void {
  registerIssueMutationHook((issueId, origin) => pushIssueToGithub(issueId, origin).then(() => undefined));
  registerRepoSyncRunner(() => runRepositorySync());
}
