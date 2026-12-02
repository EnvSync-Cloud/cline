"use client";

import { connectGitHubAction, disconnectGitHubAction, importGitHubReposAction, installRepoWebhookAction, saveRepoAction, setGithubLoginAction } from "@/lib/actions";
import type { RepoRecord } from "@cline/db";
import { Button, Input, toast } from "@cline/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { GithubConnections } from "./github-connections";

type RepoRow = RepoRecord;

export function GithubSettings({
  login,
  connected,
  isAdmin,
  repos,
  teams,
  boards,
  projects,
}: {
  login: string;
  connected: boolean;
  isAdmin: boolean;
  repos: RepoRow[];
  teams: { id: string; name: string }[];
  boards: { id: string; name: string }[];
  projects: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [githubLogin, setGithubLogin] = useState(login);
  const [token, setToken] = useState("");
  const [rows, setRows] = useState(repos);
  const [pending, setPending] = useState(false);

  async function run(work: () => Promise<unknown>, ok: string) {
    setPending(true);
    try {
      await work();
      toast(ok);
      setToken("");
      router.refresh();
    } catch (error) {
      toast("GitHub", error instanceof Error ? error.message : "Could not save.");
    } finally {
      setPending(false);
    }
  }

  function patch(id: string, next: Partial<RepoRow>) {
    setRows((current) => current.map((row) => (row.id === id ? { ...row, ...next } : row)));
  }

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <GithubConnections />
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void run(() => setGithubLoginAction(githubLogin), "GitHub login saved");
        }}
      >
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Your GitHub login
          <Input value={githubLogin} onChange={(event) => setGithubLogin(event.target.value)} placeholder="octocat" />
        </label>
        <Button type="submit" disabled={pending}>
          Save login
        </Button>
      </form>
      {isAdmin ? (
        <form
          className="flex flex-col gap-2 rounded-md border border-border p-3"
          onSubmit={(event) => {
            event.preventDefault();
            void run(() => connectGitHubAction(token), "GitHub connected");
          }}
        >
          <p className="text-sm">{connected ? "A workspace token is stored." : "No workspace token yet."}</p>
          <Input type="password" value={token} onChange={(event) => setToken(event.target.value)} placeholder="GitHub token" autoComplete="off" aria-label="GitHub token" />
          <div className="flex gap-2">
            <Button type="submit" disabled={pending || !token.trim()}>
              Save token
            </Button>
            <Button type="button" variant="ghost" disabled={pending || !connected} onClick={() => void run(() => disconnectGitHubAction(), "Disconnected")}>
              Disconnect
            </Button>
            <Button type="button" variant="ghost" disabled={pending || !connected} onClick={() => void run(() => importGitHubReposAction(), "Repos imported")}>
              Import repos
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">The token is encrypted and is not shown again. Import and webhook install call GitHub only when you click them.</p>
        </form>
      ) : (
        <p className="text-sm text-muted-foreground">An admin connects the workspace GitHub token.</p>
      )}
      <ul className="flex flex-col gap-3">
        {rows.map((repo) => (
          <li key={repo.id} className="rounded-md border border-border p-3 text-sm">
            <p className="font-medium">{repo.fullName}</p>
            <p className="text-xs text-muted-foreground">
              {repo.defaultBranch} · {repo.hasWebhookSecret ? "webhook installed" : "no webhook"} · last sync {repo.lastSyncedAt ? new Date(repo.lastSyncedAt).toLocaleString() : "never"}
            </p>
            {isAdmin ? (
              <div className="mt-2 flex flex-wrap gap-2">
                <select className="h-8 rounded-md border border-border bg-card px-2 text-xs" value={repo.teamId ?? ""} onChange={(event) => patch(repo.id, { teamId: event.target.value || null })} aria-label="Team">
                  <option value="">No team</option>
                  {teams.map((team) => (
                    <option key={team.id} value={team.id}>
                      {team.name}
                    </option>
                  ))}
                </select>
                <select className="h-8 rounded-md border border-border bg-card px-2 text-xs" value={repo.boardId ?? ""} onChange={(event) => patch(repo.id, { boardId: event.target.value || null })} aria-label="Board">
                  <option value="">No board</option>
                  {boards.map((board) => (
                    <option key={board.id} value={board.id}>
                      {board.name}
                    </option>
                  ))}
                </select>
                <select className="h-8 rounded-md border border-border bg-card px-2 text-xs" value={repo.projectId ?? ""} onChange={(event) => patch(repo.id, { projectId: event.target.value || null })} aria-label="Project">
                  <option value="">No project</option>
                  {projects.map((project) => (
                    <option key={project.id} value={project.id}>
                      {project.name}
                    </option>
                  ))}
                </select>
                <select className="h-8 rounded-md border border-border bg-card px-2 text-xs" value={repo.syncDirection} onChange={(event) => patch(repo.id, { syncDirection: event.target.value === "bidirectional" ? "bidirectional" : "inbound" })} aria-label="Sync direction">
                  <option value="inbound">Inbound</option>
                  <option value="bidirectional">Bidirectional</option>
                </select>
                <label className="flex items-center gap-1 text-xs">
                  <input type="checkbox" checked={repo.syncEnabled} onChange={(event) => patch(repo.id, { syncEnabled: event.target.checked })} />
                  Sync
                </label>
                <Button
                  size="sm"
                  disabled={pending}
                  onClick={() =>
                    void run(
                      () =>
                        saveRepoAction({
                          fullName: repo.fullName,
                          defaultBranch: repo.defaultBranch,
                          teamId: repo.teamId,
                          boardId: repo.boardId,
                          projectId: repo.projectId,
                          syncEnabled: repo.syncEnabled,
                          syncDirection: repo.syncDirection,
                        }),
                      "Repo saved",
                    )
                  }
                >
                  Save
                </Button>
                <Button size="sm" variant="ghost" disabled={pending || !connected} onClick={() => void run(() => installRepoWebhookAction(repo.id), "Webhook installed")}>
                  Install webhook
                </Button>
              </div>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
