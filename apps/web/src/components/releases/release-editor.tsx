"use client";

import { ObjectAsk } from "@/components/agent/object-ask";
import { addReleaseIssueKeyAction, addReleaseScopeAction, createReleaseAction, draftReleaseNotesAction, draftReleaseWithAgentAction, markReleaseReleasedAction, publishReleaseAction, pushReleaseTagAction, removeReleaseIssueAction, updateReleaseAction, waiveReleaseIssueAction, waiveReleasePullAction } from "@/lib/actions";
import type { ReleaseGate, ReleaseRecord, ReleaseTree } from "@cline/db";
import { ReleaseTreeView } from "@/components/releases/release-tree";
import { Button, Input, Textarea, cn, toast } from "@cline/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

const field = "h-8 rounded-md border border-border bg-card px-2 text-xs";

export function ReleaseList({ releases, trees = {} }: { releases: ReleaseRecord[]; trees?: Record<string, ReleaseTree | null> }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [version, setVersion] = useState("");
  const [tagName, setTagName] = useState("");
  const [pending, setPending] = useState(false);
  return (
    <div className="mx-auto max-w-3xl px-6 py-6">
      <form
        className="mb-4 flex flex-wrap gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          setPending(true);
          void createReleaseAction({ name, version, tagName })
            .then((release) => router.push(`/releases/${release.id}`))
            .catch((error: unknown) => toast("Could not create", error instanceof Error ? error.message : "Could not create."))
            .finally(() => setPending(false));
        }}
      >
        <Input value={name} onChange={(event) => setName(event.target.value)} placeholder="Release name" required />
        <Input value={version} onChange={(event) => setVersion(event.target.value)} placeholder="Version" />
        <Input value={tagName} onChange={(event) => setTagName(event.target.value)} placeholder="Tag" />
        <Button type="submit" disabled={pending}>
          Create
        </Button>
      </form>
      <ul>
        {releases.map((release) => (
          <li key={release.id} className="border-b border-border py-3">
            <Link href={`/releases/${release.id}`} className="text-sm hover:underline">
              {release.name}
            </Link>
            <p className="text-xs text-muted-foreground">
              {release.status}
              {release.gateReady ? " · ready" : ""}
              {release.tagName ? ` · ${release.tagName}` : ""} · {release.issueIds.length} issues
              {release.publishedAt && release.version ? (
                <>
                  {" · "}
                  <Link href={`/changelog/${encodeURIComponent(release.version)}`} className="hover:underline">
                    Changelog
                  </Link>
                </>
              ) : null}
            </p>
            {trees[release.id] ? <div className="mt-2"><ReleaseTreeView tree={trees[release.id] as ReleaseTree} compact /></div> : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ReleaseEditor({
  release,
  gate,
  repos = [],
  projects = [],
  cycles = [],
  isAdmin = false,
}: {
  release: ReleaseRecord;
  gate: ReleaseGate;
  repos?: { id: string; fullName: string }[];
  projects?: { id: string; name: string }[];
  cycles?: { id: string; name: string }[];
  isAdmin?: boolean;
}) {
  const router = useRouter();
  const [name, setName] = useState(release.name);
  const [version, setVersion] = useState(release.version);
  const [tagName, setTagName] = useState(release.tagName);
  const [notes, setNotes] = useState(release.notesMd);
  const [date, setDate] = useState(release.releaseDate?.slice(0, 10) ?? "");
  const [repoId, setRepoId] = useState(release.repoId ?? "");
  const [issueKey, setIssueKey] = useState("");
  const [projectId, setProjectId] = useState("");
  const [cycleId, setCycleId] = useState("");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    setNotes(release.notesMd);
  }, [release.notesMd]);

  async function run(work: () => Promise<unknown>, ok: string) {
    setPending(true);
    try {
      await work();
      toast(ok);
      router.refresh();
    } catch (error) {
      toast("Could not save", error instanceof Error ? error.message : "Could not save.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4 px-6 py-6">
      <section className={cn("rounded-md border px-3 py-2 text-sm", gate.ready ? "border-emerald-500/40" : "border-amber-500/40")} aria-label="Release gate">
        <p className="font-medium">{gate.ready ? "Ready to publish" : "Blocked"}</p>
        {gate.blockers.length > 0 ? (
          <ul className="mt-1 flex flex-col gap-0.5 text-xs text-muted-foreground">
            {gate.blockers.map((blocker) => (
              <li key={`${blocker.kind}:${blocker.id || blocker.label}`}>{blocker.label}</li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-xs text-muted-foreground">Every issue is done or waived, and every pull request is merged or waived.</p>
        )}
      </section>
      <Input value={name} onChange={(event) => setName(event.target.value)} aria-label="Name" />
      <div className="flex flex-wrap gap-2">
        <Input value={version} onChange={(event) => setVersion(event.target.value)} placeholder="Version" />
        <Input value={tagName} onChange={(event) => setTagName(event.target.value)} placeholder="Tag" />
        <input type="date" className={field} value={date} onChange={(event) => setDate(event.target.value)} aria-label="Release date" />
      </div>
      <Textarea value={notes} onChange={(event) => setNotes(event.target.value)} aria-label="Notes" />
      <div className="flex flex-wrap gap-2">
        <Button disabled={pending} onClick={() => void run(() => updateReleaseAction({ id: release.id, name, version, tagName, notesMd: notes, releaseDate: date || null, repoId: repoId || null }), "Release saved")}>
          Save
        </Button>
        <Button disabled={pending} variant="outline" onClick={() => void run(() => draftReleaseNotesAction(release.id), "Draft saved")}>
          Draft notes
        </Button>
        <ObjectAsk kind="release" contextId={release.id} playbooks={["notes", "docs"]} />
        <Button
          disabled={pending}
          variant="outline"
          onClick={() => {
            setPending(true);
            void draftReleaseWithAgentAction(release.id)
              .then((result) => {
                toast(result.agent ? "Notes rewritten" : "Draft saved", result.agent ? undefined : "No agent provider is configured, so the grouped notes were kept.");
                router.refresh();
              })
              .catch((error: unknown) => toast("Could not save", error instanceof Error ? error.message : "Could not save."))
              .finally(() => setPending(false));
          }}
        >
          Draft with agent
        </Button>
        {release.status === "released" ? null : (
          <Button disabled={pending} onClick={() => void run(() => markReleaseReleasedAction(release.id, date || null), "Marked released")}>
            Mark released
          </Button>
        )}
        <Button disabled={pending || !gate.ready} onClick={() => void run(() => publishReleaseAction(release.id), "Changelog published")}>
          Publish
        </Button>
      </div>
      {release.publishedAt && release.version ? (
        <p className="text-xs text-muted-foreground">
          Published{" "}
          <Link href={`/changelog/${encodeURIComponent(release.version)}`} className="hover:underline">
            /changelog/{release.version}
          </Link>
        </p>
      ) : null}
      <label className="flex flex-col gap-1 text-xs text-muted-foreground">
        GitHub repo
        <select className={field} value={repoId} onChange={(event) => setRepoId(event.target.value)} aria-label="GitHub repo">
          <option value="">None</option>
          {repos.map((repo) => (
            <option key={repo.id} value={repo.id}>
              {repo.fullName}
            </option>
          ))}
        </select>
      </label>
      {isAdmin ? (
        <Button disabled={pending || !repoId} onClick={() => void run(() => pushReleaseTagAction(release.id), "Tag requested")}>
          Create tag on GitHub
        </Button>
      ) : null}
      <p className="text-xs text-muted-foreground">
        Status: {release.status}
        {release.tagPushedAt ? ` · tag pushed ${new Date(release.tagPushedAt).toLocaleString()}` : ""}
      </p>
      <ul className="flex flex-col gap-3 text-sm">
        {gate.issues.map((issue) => (
          <li key={issue.id} className="rounded-md border border-border px-3 py-2">
            <div className="flex items-center justify-between gap-2">
              <Link href={`/issues/${issue.key}`} className="min-w-0 truncate hover:underline">
                <span className="text-muted-foreground">{issue.key}</span> {issue.title}
              </Link>
              <span className="shrink-0 text-xs text-muted-foreground">{issue.waived ? "Waived" : issue.state}</span>
            </div>
            {issue.pulls.length > 0 ? (
              <ul className="mt-2 flex flex-col gap-1 text-xs">
                {issue.pulls.map((pull) => (
                  <li key={pull.id} className="flex items-center justify-between gap-2">
                    {pull.url ? (
                      <a href={pull.url} target="_blank" rel="noreferrer" className="min-w-0 truncate hover:underline">
                        {pull.title || `#${pull.externalId}`} · {pull.waived ? "waived" : pull.state}
                      </a>
                    ) : (
                      <span className="min-w-0 truncate">
                        {pull.title || `#${pull.externalId}`} · {pull.waived ? "waived" : pull.state}
                      </span>
                    )}
                    <Button size="sm" variant="ghost" onClick={() => void run(() => waiveReleasePullAction(release.id, pull.id, !pull.waived), pull.waived ? "Waiver removed" : "Pull request waived")}>
                      {pull.waived ? "Undo" : "Waive"}
                    </Button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-xs text-muted-foreground">No pull requests</p>
            )}
            <div className="mt-2 flex gap-2">
              <Button size="sm" variant="ghost" onClick={() => void run(() => waiveReleaseIssueAction(release.id, issue.id, !issue.waived), issue.waived ? "Waiver removed" : "Issue waived")}>
                {issue.waived ? "Undo waive" : "Waive issue"}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => void run(() => removeReleaseIssueAction(release.id, issue.id), "Issue removed")}>
                Remove
              </Button>
            </div>
          </li>
        ))}
      </ul>
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          const key = issueKey.trim();
          if (!key) return;
          void run(async () => {
            await addReleaseIssueKeyAction(release.id, key);
            setIssueKey("");
          }, "Issue linked");
        }}
      >
        <Input value={issueKey} onChange={(event) => setIssueKey(event.target.value)} placeholder="CLN-123" aria-label="Issue key" required />
        <Button type="submit" size="sm" disabled={pending}>
          Link issue
        </Button>
      </form>
      <div className="flex flex-wrap gap-2">
        <select className={field} value={projectId} onChange={(event) => setProjectId(event.target.value)} aria-label="Project">
          <option value="">Project</option>
          {projects.map((project) => (
            <option key={project.id} value={project.id}>
              {project.name}
            </option>
          ))}
        </select>
        <Button size="sm" variant="outline" disabled={pending || !projectId} onClick={() => void run(() => addReleaseScopeAction(release.id, { projectId }), "Project issues linked")}>
          Add project issues
        </Button>
        <select className={field} value={cycleId} onChange={(event) => setCycleId(event.target.value)} aria-label="Cycle">
          <option value="">Cycle</option>
          {cycles.map((cycle) => (
            <option key={cycle.id} value={cycle.id}>
              {cycle.name}
            </option>
          ))}
        </select>
        <Button size="sm" variant="outline" disabled={pending || !cycleId} onClick={() => void run(() => addReleaseScopeAction(release.id, { cycleId }), "Cycle issues linked")}>
          Add cycle issues
        </Button>
      </div>
    </div>
  );
}
