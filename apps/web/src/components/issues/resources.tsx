"use client";

import { addIssueResourceAction, removeIssueResourceAction } from "@/lib/actions";
import type { ResourceKind } from "@cline/config/constants";
import type { IssueResourceRecord } from "@cline/db";
import { Button } from "@cline/ui";
import { useState } from "react";

export function Resources({ issueId, resources, onRefresh }: { issueId: string; resources: IssueResourceRecord[]; onRefresh: () => void }) {
  const [kind, setKind] = useState<ResourceKind>("link");
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [error, setError] = useState<string | null>(null);

  return (
    <section className="mt-8">
      <h2 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Resources</h2>
      {resources.length === 0 ? <p className="mt-2 text-xs text-muted-foreground">No links, pull requests, or branches yet.</p> : null}
      <ul className="mt-2 flex flex-col gap-1">
        {resources.map((resource) => (
          <li key={resource.id} className="flex items-center justify-between gap-2 text-xs">
            <span className="min-w-0 truncate">
              <span className="mr-2 uppercase text-muted-foreground">{resource.kind}</span>
              {resource.url ? (
                <a href={resource.url} className="hover:underline" target="_blank" rel="noreferrer">
                  {resource.title || resource.url}
                </a>
              ) : (
                resource.title
              )}
            </span>
            <button
              type="button"
              className="text-muted-foreground hover:text-foreground"
              onClick={() =>
                void removeIssueResourceAction(issueId, resource.id)
                  .then(() => onRefresh())
                  .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not remove the resource"))
              }
            >
              Remove
            </button>
          </li>
        ))}
      </ul>
      <form
        className="mt-3 flex flex-wrap gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void addIssueResourceAction({ issueId, kind, title, url: url || null })
            .then(() => {
              setTitle("");
              setUrl("");
              onRefresh();
            })
            .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not add the resource"));
        }}
      >
        <select value={kind} onChange={(event) => setKind(event.target.value as ResourceKind)} className="h-8 rounded-md border border-border bg-card px-2 text-xs" aria-label="Resource kind">
          <option value="link">Link</option>
          <option value="pr">Pull request</option>
          <option value="branch">Branch</option>
          <option value="attachment">Attachment</option>
        </select>
        <input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Title" className="h-8 w-36 rounded-md border border-border bg-card px-2 text-xs" />
        <input value={url} onChange={(event) => setUrl(event.target.value)} placeholder="URL" className="h-8 min-w-0 flex-1 rounded-md border border-border bg-card px-2 text-xs" />
        <Button type="submit" size="sm">
          Add
        </Button>
      </form>
      {error ? <p className="mt-2 text-xs text-destructive">{error}</p> : null}
    </section>
  );
}
