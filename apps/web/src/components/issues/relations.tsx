"use client";

import { linkIssuesAction, searchIssueOptionsAction, unlinkIssuesAction } from "@/lib/actions";
import type { RelationType } from "@cline/config/constants";
import type { IssueRelationRecord } from "@cline/db";
import { Button } from "@cline/ui";
import Link from "next/link";
import { useState } from "react";

const GROUPS: { type: IssueRelationRecord["type"]; label: string; create?: RelationType }[] = [
  { type: "blocked_by", label: "Blocked by" },
  { type: "blocks", label: "Blocks", create: "blocks" },
  { type: "related", label: "Related", create: "related" },
];

export function Relations({ issueId, relations, onRefresh }: { issueId: string; relations: IssueRelationRecord[]; onRefresh: () => void }) {
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<RelationType>("related");
  const [hits, setHits] = useState<{ id: string; key: string; title: string }[]>([]);
  const [error, setError] = useState<string | null>(null);

  return (
    <section className="mt-8">
      <h2 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Relations</h2>
      {GROUPS.map((group) => {
        const rows = relations.filter((relation) => relation.type === group.type);
        return (
          <div key={group.type} className="mt-3">
            <p className="text-xs text-muted-foreground">{group.label}</p>
            {rows.length === 0 ? <p className="mt-1 text-xs text-muted-foreground">None</p> : null}
            {rows.map((relation) => (
              <div key={relation.id} className="mt-1 flex items-center justify-between gap-2 text-xs">
                <Link href={`/issues/${relation.otherKey}`} className="truncate hover:underline">
                  <span className="mr-2 font-mono text-muted-foreground">{relation.otherKey}</span>
                  {relation.otherTitle}
                  <span className="ml-2 text-muted-foreground">{relation.otherState}</span>
                </Link>
                <button
                  type="button"
                  className="text-muted-foreground hover:text-foreground"
                  onClick={() =>
                    void unlinkIssuesAction(issueId, relation.id)
                      .then(() => onRefresh())
                      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not unlink"))
                  }
                >
                  Unlink
                </button>
              </div>
            ))}
          </div>
        );
      })}
      <form
        className="mt-3 flex flex-wrap gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void searchIssueOptionsAction(query, issueId)
            .then(setHits)
            .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Search failed"));
        }}
      >
        <select value={kind} onChange={(event) => setKind(event.target.value as RelationType)} className="h-8 rounded-md border border-border bg-card px-2 text-xs" aria-label="Relation type">
          <option value="related">Related</option>
          <option value="blocks">Blocks</option>
        </select>
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Find an issue" className="h-8 min-w-0 flex-1 rounded-md border border-border bg-card px-2 text-xs" />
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
            void linkIssuesAction({ issueId, relatedIssueId: hit.id, type: kind })
              .then(() => {
                setHits([]);
                onRefresh();
              })
              .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not link the issue"))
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
