"use client";

import { addReleaseIssuesAction, createReleaseAction, markReleaseReleasedAction, pushReleaseTagAction, removeReleaseIssueAction, updateReleaseAction } from "@/lib/actions";
import type { ReleaseRecord, ReleaseTree } from "@cline/db";
import { ReleaseTreeView } from "@/components/releases/release-tree";
import { Button, Input, Textarea, toast } from "@cline/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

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
              {release.tagName ? ` · ${release.tagName}` : ""} · {release.issueIds.length} issues
            </p>
            {trees[release.id] ? <div className="mt-2"><ReleaseTreeView tree={trees[release.id] as ReleaseTree} compact /></div> : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ReleaseEditor({ release, repos = [], isAdmin = false }: { release: ReleaseRecord; repos?: { id: string; fullName: string }[]; isAdmin?: boolean }) {
  const router = useRouter();
  const [name, setName] = useState(release.name);
  const [version, setVersion] = useState(release.version);
  const [tagName, setTagName] = useState(release.tagName);
  const [notes, setNotes] = useState(release.notesMd);
  const [date, setDate] = useState(release.releaseDate?.slice(0, 10) ?? "");
  const [repoId, setRepoId] = useState(release.repoId ?? "");
  const [issueId, setIssueId] = useState("");
  const [pending, setPending] = useState(false);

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
      <Input value={name} onChange={(event) => setName(event.target.value)} aria-label="Name" />
      <div className="flex flex-wrap gap-2">
        <Input value={version} onChange={(event) => setVersion(event.target.value)} placeholder="Version" />
        <Input value={tagName} onChange={(event) => setTagName(event.target.value)} placeholder="Tag" />
        <input type="date" className={field} value={date} onChange={(event) => setDate(event.target.value)} aria-label="Release date" />
      </div>
      <Textarea value={notes} onChange={(event) => setNotes(event.target.value)} aria-label="Notes" />
      <div className="flex gap-2">
        <Button disabled={pending} onClick={() => void run(() => updateReleaseAction({ id: release.id, name, version, tagName, notesMd: notes, releaseDate: date || null, repoId: repoId || null }), "Release saved")}>
          Save
        </Button>
        {release.status === "released" ? null : (
          <Button disabled={pending} onClick={() => void run(() => markReleaseReleasedAction(release.id, date || null), "Marked released")}>
            Mark released
          </Button>
        )}
      </div>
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
      <ul className="flex flex-col gap-1 text-sm">
        {release.issueIds.map((id) => (
          <li key={id} className="flex items-center justify-between">
            <Link href={`/issues/${id}`} className="hover:underline">
              {id}
            </Link>
            <Button size="sm" variant="ghost" onClick={() => void run(() => removeReleaseIssueAction(release.id, id), "Issue removed")}>
              Remove
            </Button>
          </li>
        ))}
      </ul>
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void run(async () => {
            await addReleaseIssuesAction(release.id, [issueId.trim()]);
            setIssueId("");
          }, "Issue linked");
        }}
      >
        <Input value={issueId} onChange={(event) => setIssueId(event.target.value)} placeholder="Issue id" required />
        <Button type="submit" size="sm" disabled={pending}>
          Link issue
        </Button>
      </form>
    </div>
  );
}
