"use client";

import { ObjectAsk } from "@/components/agent/object-ask";
import { restoreIssueAction, trashIssueAction } from "@/lib/actions";
import { displayIssueKey } from "@cline/config/constants";
import type { BoardIssue } from "@cline/db";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger, Tooltip, TooltipContent, TooltipTrigger, cn, toast } from "@cline/ui";
import { ChevronRight, GitBranch, Hash, Link2, MoreHorizontal, Plug, Star, Trash2, Undo2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";

const STAR_KEY = "cline:starred-issues";

function slug(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
    .replace(/-+$/g, "");
}

function IconButton({ label, onClick, children, active }: { label: string; onClick?: () => void; children: ReactNode; active?: boolean }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={label}
          onClick={onClick}
          className={cn("inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-white/[0.06] hover:text-foreground", active && "text-amber-300 hover:text-amber-200")}
        >
          {children}
        </button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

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
  const [error, setError] = useState<string | null>(null);
  const [starred, setStarred] = useState(false);
  const teamHref = issue.teamKey ? `/teams/${issue.teamKey}/issues` : "/";
  const teamName = issue.teamName ?? "Workspace";

  useEffect(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem(STAR_KEY) ?? "[]") as string[];
      setStarred(saved.includes(issue.id));
    } catch {
      setStarred(false);
    }
  }, [issue.id]);

  function toggleStar() {
    const next = !starred;
    setStarred(next);
    try {
      const saved = new Set(JSON.parse(window.localStorage.getItem(STAR_KEY) ?? "[]") as string[]);
      if (next) saved.add(issue.id);
      else saved.delete(issue.id);
      window.localStorage.setItem(STAR_KEY, JSON.stringify([...saved]));
    } catch {
      /* storage unavailable */
    }
  }

  function copy(text: string, label: string) {
    void navigator.clipboard
      .writeText(text)
      .then(() => toast(`${label} copied`))
      .catch(() => toast(`Could not copy ${label.toLowerCase()}`));
  }

  function toggleTrash() {
    const run = issue.trashedAt ? restoreIssueAction(issue.id) : trashIssueAction(issue.id);
    void run
      .then((saved) => {
        if (saved) onChange(saved);
        setError(null);
      })
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not update trash"));
  }

  const branch = `${key.toLowerCase()}-${slug(issue.title)}`.replace(/-+$/g, "");

  return (
    <header className="relative flex h-11 shrink-0 items-stretch border-b border-white/[0.06]">
      <div className="flex min-w-0 flex-1 items-center gap-1 px-4 text-[13px] text-muted-foreground">
        <Link href={teamHref} className="inline-flex shrink-0 items-center gap-1.5 rounded-md px-1.5 py-1 hover:bg-white/[0.05] hover:text-foreground">
          <span className="inline-flex h-4 w-4 items-center justify-center rounded bg-indigo-500/80 text-[9px] font-semibold uppercase text-white">{teamName.slice(0, 1)}</span>
          <span className="max-w-[140px] truncate">{teamName}</span>
        </Link>
        <ChevronRight className="h-3 w-3 shrink-0 opacity-50" />
        <Link href={teamHref} className="shrink-0 rounded-md px-1.5 py-1 hover:bg-white/[0.05] hover:text-foreground">
          Issues
        </Link>
        <ChevronRight className="h-3 w-3 shrink-0 opacity-50" />
        <span className="flex min-w-0 items-center gap-1.5 px-1.5">
          <span className="shrink-0 text-foreground/80">{key}</span>
          <span className="truncate text-muted-foreground">{issue.title}</span>
        </span>
        {issue.trashedAt ? <span className="shrink-0 rounded bg-white/[0.06] px-1.5 py-0.5 text-[10px]">Trash</span> : null}
        {embedded ? null : (
          <div className="ml-1 flex shrink-0 items-center">
            <IconButton label={starred ? "Remove from favorites" : "Add to favorites"} onClick={toggleStar} active={starred}>
              <Star className={cn("h-3.5 w-3.5", starred && "fill-current")} />
            </IconButton>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button type="button" aria-label="More actions" className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-white/[0.06] hover:text-foreground data-[state=open]:bg-white/[0.06]">
                  <MoreHorizontal className="h-3.5 w-3.5" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-48">
                <DropdownMenuItem className="text-[13px]" onSelect={() => copy(window.location.href, "Link")}>
                  <Link2 className="h-3.5 w-3.5" />
                  Copy link
                </DropdownMenuItem>
                <DropdownMenuItem className="text-[13px]" onSelect={() => window.dispatchEvent(new Event("cline:run-mcp"))}>
                  <Plug className="h-3.5 w-3.5" />
                  Run MCP tool…
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem className={cn("text-[13px]", !issue.trashedAt && "text-red-400 focus:text-red-300")} onSelect={toggleTrash}>
                  {issue.trashedAt ? <Undo2 className="h-3.5 w-3.5" /> : <Trash2 className="h-3.5 w-3.5" />}
                  {issue.trashedAt ? "Restore" : "Move to trash"}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        )}
      </div>
      {embedded ? null : (
        <div className="flex shrink-0 items-center px-2">
          <ObjectAsk kind="issue" contextId={issue.id} playbooks={["triage", "docs"]} />
        </div>
      )}
      <div className="hidden w-[220px] shrink-0 items-center justify-end gap-0.5 border-l border-white/[0.06] px-3 lg:flex">
        <IconButton label="Copy link" onClick={() => copy(window.location.href, "Link")}>
          <Link2 className="h-3.5 w-3.5" />
        </IconButton>
        <IconButton label="Copy issue ID" onClick={() => copy(key, "Issue ID")}>
          <Hash className="h-3.5 w-3.5" />
        </IconButton>
        <IconButton label="Copy git branch name" onClick={() => copy(branch, "Branch name")}>
          <GitBranch className="h-3.5 w-3.5" />
        </IconButton>
      </div>
      {error ? <p className="absolute right-4 top-12 text-xs text-destructive">{error}</p> : null}
    </header>
  );
}
