"use client";

import { createIssueAction, searchIssueOptionsAction, setIssueParentAction } from "@/lib/actions";
import { displayIssueKey } from "@cline/config/constants";
import type { BoardIssue } from "@cline/db";
import { cn } from "@cline/ui";
import { CornerLeftUp, Plus, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { StatusIcon } from "./status-icon";

export function SubIssues({
  issue,
  parent,
  subIssues,
  open,
  onOpenChange,
  onRefresh,
}: {
  issue: BoardIssue;
  parent: BoardIssue | null;
  subIssues: BoardIssue[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRefresh: () => void;
}) {
  const [mode, setMode] = useState<"new" | "existing">("new");
  const [title, setTitle] = useState("");
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<{ id: string; key: string; title: string }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const done = subIssues.filter((item) => item.state === "Done").length;

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open, mode]);

  useEffect(() => {
    if (!open || mode !== "existing") return;
    const handle = window.setTimeout(() => {
      void searchIssueOptionsAction(query, issue.id)
        .then(setHits)
        .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Search failed"));
    }, 180);
    return () => window.clearTimeout(handle);
  }, [open, mode, query, issue.id]);

  async function addNew() {
    try {
      await createIssueAction({ title, parentId: issue.id, teamId: issue.teamId, projectId: issue.projectId, boardId: issue.boardId });
      setTitle("");
      setError(null);
      onRefresh();
      inputRef.current?.focus();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not add the sub-issue");
    }
  }

  return (
    <section className="mt-2">
      {parent ? (
        <p className="mb-2 flex items-center gap-1.5 text-[12px] text-muted-foreground">
          <CornerLeftUp className="h-3 w-3" />
          Sub-issue of
          <Link href={`/issues/${displayIssueKey(parent)}`} className="text-foreground/80 hover:underline">
            {displayIssueKey(parent)} {parent.title}
          </Link>
        </p>
      ) : null}
      {subIssues.length > 0 ? (
        <div className="mb-1">
          <div className="flex items-center gap-2 py-1 text-[13px] font-medium text-foreground">
            Sub-issues
            <span className="text-[12px] font-normal text-muted-foreground">
              {done}/{subIssues.length}
            </span>
          </div>
          <ul className="flex flex-col">
            {subIssues.map((child) => (
              <li key={child.id} className="group -mx-2 flex items-center gap-2.5 rounded-md px-2 py-1.5 text-[13px] hover:bg-white/[0.04]">
                <StatusIcon name={child.workflowStateName || child.state} />
                <Link href={`/issues/${displayIssueKey(child)}`} className="flex min-w-0 flex-1 items-baseline gap-2">
                  <span className="shrink-0 text-[12px] text-muted-foreground">{displayIssueKey(child)}</span>
                  <span className="truncate">{child.title}</span>
                </Link>
                <button
                  type="button"
                  aria-label="Remove sub-issue"
                  className="rounded p-0.5 text-muted-foreground opacity-0 transition-opacity hover:text-foreground group-hover:opacity-100"
                  onClick={() =>
                    void setIssueParentAction(child.id, null)
                      .then(() => onRefresh())
                      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not remove the sub-issue"))
                  }
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {open ? (
        <div id="issue-composer-subissues" className="rounded-lg border border-white/[0.08] bg-white/[0.03] p-1.5">
          <div className="flex items-center gap-1 px-1 pb-1 text-[12px]">
            {(["new", "existing"] as const).map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setMode(item)}
                className={cn("rounded-md px-2 py-0.5 transition-colors", mode === item ? "bg-white/[0.08] text-foreground" : "text-muted-foreground hover:text-foreground")}
              >
                {item === "new" ? "New sub-issue" : "Link existing"}
              </button>
            ))}
            <button type="button" aria-label="Close" onClick={() => onOpenChange(false)} className="ml-auto rounded p-0.5 text-muted-foreground hover:text-foreground">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          {mode === "new" ? (
            <input
              ref={inputRef}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && title.trim()) {
                  event.preventDefault();
                  void addNew();
                }
                if (event.key === "Escape") onOpenChange(false);
              }}
              placeholder="Sub-issue title, then press Enter"
              className="h-8 w-full bg-transparent px-2 text-[13px] outline-none placeholder:text-muted-foreground/60"
            />
          ) : (
            <>
              <input
                ref={inputRef}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Escape") onOpenChange(false);
                }}
                placeholder="Search issues to link"
                className="h-8 w-full bg-transparent px-2 text-[13px] outline-none placeholder:text-muted-foreground/60"
              />
              <div className="max-h-48 overflow-y-auto">
                {hits.map((hit) => (
                  <button
                    key={hit.id}
                    type="button"
                    className="flex w-full items-baseline gap-2 rounded-md px-2 py-1.5 text-left text-[13px] hover:bg-white/[0.05]"
                    onClick={() =>
                      void setIssueParentAction(hit.id, issue.id)
                        .then(() => {
                          setHits((current) => current.filter((item) => item.id !== hit.id));
                          onRefresh();
                        })
                        .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not link the sub-issue"))
                    }
                  >
                    <span className="shrink-0 text-[12px] text-muted-foreground">{hit.key}</span>
                    <span className="truncate">{hit.title}</span>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      ) : (
        <button type="button" onClick={() => onOpenChange(true)} className="-mx-2 inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[13px] text-muted-foreground transition-colors hover:bg-white/[0.05] hover:text-foreground">
          <Plus className="h-3.5 w-3.5" />
          Add sub-issues
        </button>
      )}
      {error ? <p className="mt-2 text-xs text-destructive">{error}</p> : null}
    </section>
  );
}
