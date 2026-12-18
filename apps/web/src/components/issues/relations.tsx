"use client";

import { linkIssuesAction, searchIssueOptionsAction, unlinkIssuesAction } from "@/lib/actions";
import type { IssueRelationRecord } from "@cline/db";
import { Popover, PopoverContent, PopoverTrigger, cn } from "@cline/ui";
import { Plus, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { RAIL_POPOVER } from "./rail-picker";
import { StatusIcon } from "./status-icon";

type Kind = "related" | "blocks" | "blocked_by";

const KINDS: { value: Kind; label: string }[] = [
  { value: "blocked_by", label: "Blocked by" },
  { value: "blocks", label: "Blocks" },
  { value: "related", label: "Related" },
];

export function Relations({ issueId, relations, onRefresh }: { issueId: string; relations: IssueRelationRecord[]; onRefresh: () => void }) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<Kind>("related");
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<{ id: string; key: string; title: string }[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const handle = window.setTimeout(() => {
      void searchIssueOptionsAction(query, issueId)
        .then(setHits)
        .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Search failed"));
    }, 180);
    return () => window.clearTimeout(handle);
  }, [open, query, issueId]);

  function link(otherId: string) {
    const input = kind === "blocked_by" ? { issueId: otherId, relatedIssueId: issueId, type: "blocks" as const } : { issueId, relatedIssueId: otherId, type: kind };
    void linkIssuesAction(input)
      .then(() => {
        setOpen(false);
        setQuery("");
        onRefresh();
      })
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not link the issue"));
  }

  return (
    <section>
      <div className="mb-1 flex items-center justify-between">
        <h2 className="text-[11px] font-medium text-muted-foreground">Related</h2>
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <button type="button" aria-label="Link an issue" className="rounded p-0.5 text-muted-foreground hover:bg-white/[0.06] hover:text-foreground">
              <Plus className="h-3.5 w-3.5" />
            </button>
          </PopoverTrigger>
          <PopoverContent align="end" side="bottom" sideOffset={4} collisionPadding={12} className={RAIL_POPOVER}>
            <div className="flex gap-1 border-b border-white/[0.08] px-2 py-1.5 text-[12px]">
              {KINDS.map((item) => (
                <button key={item.value} type="button" onClick={() => setKind(item.value)} className={cn("rounded-md px-2 py-0.5", kind === item.value ? "bg-white/[0.08] text-foreground" : "text-muted-foreground hover:text-foreground")}>
                  {item.label}
                </button>
              ))}
            </div>
            <input autoFocus value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Link issue..." className="h-9 w-full border-b border-white/[0.08] bg-transparent px-3 text-[13px] outline-none placeholder:text-muted-foreground" />
            <div className="max-h-56 overflow-y-auto p-1">
              {hits.map((hit) => (
                <button key={hit.id} type="button" className="flex h-7 w-full items-center gap-2 rounded-md px-2 text-left text-[13px] hover:bg-white/[0.06]" onClick={() => link(hit.id)}>
                  <span className="shrink-0 text-[12px] text-muted-foreground">{hit.key}</span>
                  <span className="truncate">{hit.title}</span>
                </button>
              ))}
            </div>
            {error ? <p className="px-2 py-1 text-xs text-destructive">{error}</p> : null}
          </PopoverContent>
        </Popover>
      </div>
      <ul className="-mx-1.5 flex flex-col">
        {relations.map((relation) => (
          <li key={relation.id} className="group flex items-center gap-2 rounded-md px-1.5 py-1 text-[13px] hover:bg-white/[0.04]">
            <StatusIcon name={relation.otherState} />
            <Link href={`/issues/${relation.otherKey}`} title={`${relation.type === "blocked_by" ? "Blocked by" : relation.type === "blocks" ? "Blocks" : relation.type === "duplicate" ? "Duplicate of" : relation.type === "duplicated_by" ? "Duplicated by" : "Related to"} ${relation.otherKey}`} className="min-w-0 flex-1 truncate">
              {relation.otherTitle}
            </Link>
            <button
              type="button"
              aria-label="Unlink"
              className="rounded p-0.5 text-muted-foreground opacity-0 hover:text-foreground group-hover:opacity-100"
              onClick={() =>
                void unlinkIssuesAction(issueId, relation.id)
                  .then(() => onRefresh())
                  .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not unlink"))
              }
            >
              <X className="h-3 w-3" />
            </button>
          </li>
        ))}
      </ul>
      {error && !open ? <p className="mt-1 text-xs text-destructive">{error}</p> : null}
    </section>
  );
}
