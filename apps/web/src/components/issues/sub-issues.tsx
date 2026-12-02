"use client";

import { createIssueAction, searchIssueOptionsAction, setIssueParentAction } from "@/lib/actions";
import { displayIssueKey } from "@cline/config/constants";
import type { BoardIssue } from "@cline/db";
import { Button } from "@cline/ui";
import Link from "next/link";
import { useState } from "react";

export function SubIssues({
  issue,
  parent,
  subIssues,
  onRefresh,
}: {
  issue: BoardIssue;
  parent: BoardIssue | null;
  subIssues: BoardIssue[];
  onRefresh: () => void;
}) {
  const [title, setTitle] = useState("");
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<{ id: string; key: string; title: string }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const done = subIssues.filter((item) => item.state === "Done").length;

  async function addNew() {
    try {
      await createIssueAction({ title, parentId: issue.id, teamId: issue.teamId, projectId: issue.projectId, boardId: issue.boardId });
      setTitle("");
      setError(null);
      onRefresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not add the sub-issue");
    }
  }

  return (
    <section className="mt-8">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          Sub-issues {subIssues.length > 0 ? `${done}/${subIssues.length}` : ""}
        </h2>
      </div>
      {parent ? (
        <p className="mb-2 text-xs text-muted-foreground">
          Parent{" "}
          <Link href={`/issues/${displayIssueKey(parent)}`} className="font-mono text-foreground hover:underline">
            {displayIssueKey(parent)}
          </Link>{" "}
          {parent.title}
        </p>
      ) : null}
      <div className="mt-2 flex flex-col gap-2">
        {subIssues.map((child) => (
          <div key={child.id} className="flex items-center justify-between gap-2 text-xs">
            <Link href={`/issues/${displayIssueKey(child)}`} className="truncate hover:underline">
              <span className="mr-2 font-mono text-muted-foreground">{displayIssueKey(child)}</span>
              {child.title}
            </Link>
            <button
              type="button"
              className="text-muted-foreground hover:text-foreground"
              onClick={() =>
                void setIssueParentAction(child.id, null)
                  .then(() => onRefresh())
                  .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not remove the sub-issue"))
              }
            >
              Remove
            </button>
          </div>
        ))}
      </div>
      <form
        className="mt-3 flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (title.trim()) void addNew();
        }}
      >
        <input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="+ Add sub-issue" className="h-8 flex-1 rounded-md border border-border bg-card px-2 text-xs" />
        <Button type="submit" size="sm" disabled={!title.trim()}>
          Add
        </Button>
      </form>
      <form
        className="mt-2 flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void searchIssueOptionsAction(query, issue.id)
            .then(setHits)
            .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Search failed"));
        }}
      >
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Link an existing issue" className="h-8 flex-1 rounded-md border border-border bg-card px-2 text-xs" />
        <Button type="submit" size="sm" variant="outline">
          Search
        </Button>
      </form>
      {hits.map((hit) => (
        <button
          key={hit.id}
          type="button"
          className="mt-1 block w-full rounded px-2 py-1 text-left text-xs hover:bg-accent"
          onClick={() =>
            void setIssueParentAction(hit.id, issue.id)
              .then(() => {
                setHits([]);
                onRefresh();
              })
              .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not link the sub-issue"))
          }
        >
          <span className="mr-2 font-mono text-muted-foreground">{hit.key}</span>
          {hit.title}
        </button>
      ))}
      {error ? <p className="mt-2 text-xs text-destructive">{error}</p> : null}
    </section>
  );
}
