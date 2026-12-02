"use client";

import { displayIssueKey } from "@cline/config/constants";
import { Button } from "@cline/ui";
import type { BoardIssue } from "@cline/db";
import Link from "next/link";
import { useState } from "react";
import { restoreIssueAction, trashIssueAction, updateIssueAction } from "@/lib/actions";

export function IssueHeader({
  issue,
  embedded,
  onChange,
}: {
  issue: BoardIssue;
  embedded?: boolean;
  onChange: (issue: BoardIssue) => void;
}) {
  const key = displayIssueKey(issue);
  const [title, setTitle] = useState(issue.title);
  const [error, setError] = useState<string | null>(null);
  const teamHref = issue.teamKey ? `/teams/${issue.teamKey}/issues` : "/";

  async function saveTitle() {
    const next = title.trim() || "Untitled";
    if (next === issue.title) return;
    try {
      const saved = await updateIssueAction({ id: issue.id, title: next });
      if (saved) onChange(saved);
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not rename the issue");
    }
  }

  return (
    <header className="border-b border-border px-6 py-4">
      <nav className="flex items-center gap-1.5 text-xs text-muted-foreground">
        {issue.teamName ? (
          <Link href={teamHref} className="hover:text-foreground">
            {issue.teamName}
          </Link>
        ) : (
          <span>Workspace</span>
        )}
        <span>›</span>
        <span className="font-mono text-foreground">{key}</span>
        {issue.trashedAt ? <span className="rounded bg-secondary px-1.5 py-0.5 text-[10px]">Trash</span> : null}
      </nav>
      <div className="mt-2 flex items-start gap-3">
        <input
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          onBlur={() => void saveTitle()}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              (event.target as HTMLInputElement).blur();
            }
          }}
          aria-label="Title"
          className="min-w-0 flex-1 bg-transparent text-xl font-medium outline-none"
        />
        {embedded ? null : (
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              const run = issue.trashedAt ? restoreIssueAction(issue.id) : trashIssueAction(issue.id);
              void run
                .then((saved) => {
                  if (saved) onChange(saved);
                })
                .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not update trash"));
            }}
          >
            {issue.trashedAt ? "Restore" : "Trash"}
          </Button>
        )}
      </div>
      {error ? <p className="mt-2 text-xs text-destructive">{error}</p> : null}
    </header>
  );
}
