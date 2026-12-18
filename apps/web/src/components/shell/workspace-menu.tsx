"use client";

import { ClineMark } from "@/components/brand/cline-mark";
import { resetAnalytics } from "@/lib/analytics/client";
import { updateWorkspaceNameAction } from "@/lib/actions";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger, cn } from "@cline/ui";
import { LogOut, PenLine, Search, Settings, SlidersHorizontal, UserPlus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useSidebarPrefs } from "./sidebar-prefs";

function NameField({ name, isAdmin }: { name: string; isAdmin: boolean }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(name);
  const [error, setError] = useState<string | null>(null);
  if (!isAdmin) return <span className="min-w-0 flex-1 truncate px-1 text-[13px] font-semibold text-foreground">{name}</span>;
  if (!editing) {
    return (
      <button
        type="button"
        className="min-w-0 flex-1 truncate rounded px-1 py-0.5 text-left text-[13px] font-semibold text-foreground hover:bg-sidebar-accent"
        onClick={() => {
          setDraft(name);
          setError(null);
          setEditing(true);
        }}
      >
        {name}
      </button>
    );
  }
  return (
    <input
      autoFocus
      value={draft}
      aria-label="Workspace name"
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => {
        const next = draft.trim();
        setEditing(false);
        if (!next || next === name) return;
        void updateWorkspaceNameAction(next)
          .then(() => router.refresh())
          .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not rename the workspace"));
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter") (event.target as HTMLInputElement).blur();
        if (event.key === "Escape") {
          setDraft(name);
          setEditing(false);
        }
      }}
      className={cn("h-7 min-w-0 flex-1 rounded border border-border bg-card px-1 text-sm", error && "border-red-400")}
    />
  );
}

export function WorkspaceMenu({
  name,
  logoUrl,
  isAdmin,
  rail,
  onSearch,
  onCompose,
}: {
  name: string;
  logoUrl: string | null;
  isAdmin: boolean;
  rail: boolean;
  onSearch: () => void;
  onCompose: () => void;
}) {
  const { openCustomize } = useSidebarPrefs();
  const mark = logoUrl ? (
    <img src={logoUrl} alt="" className="h-5 w-5 rounded object-cover" />
  ) : (
    <ClineMark className="h-5 w-5" />
  );
  return (
    <div data-testid="workspace-block" className={cn("shrink-0", rail ? "flex h-[52px] items-center justify-center pt-1" : "flex flex-col gap-1 px-2 pb-1 pt-2")}>
      <div className={cn("flex items-center gap-1", rail ? "" : "h-8")}>
      <DropdownMenu>
        <DropdownMenuTrigger className="-ml-1 shrink-0 rounded-md p-1 hover:bg-sidebar-accent" aria-label="Workspace menu">
          {mark}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-52">
          <DropdownMenuItem asChild>
            <Link href={isAdmin ? "/settings/administration/workspace" : "/settings/account/preferences"}>
              <Settings className="h-3.5 w-3.5" />
              Settings
            </Link>
          </DropdownMenuItem>
          {isAdmin ? (
            <DropdownMenuItem asChild>
              <Link href="/settings/administration/members">
                <UserPlus className="h-3.5 w-3.5" />
                Invite members
              </Link>
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem onSelect={openCustomize}>
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Customize sidebar
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem asChild>
            <a href="/api/auth/logout" onClick={() => resetAnalytics()}>
              <LogOut className="h-3.5 w-3.5" />
              Sign out
            </a>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {rail ? null : <NameField name={name} isAdmin={isAdmin} />}
      {rail ? null : (
        <button type="button" aria-label="New issue" onClick={onCompose} className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-sidebar-border bg-sidebar-accent/40 text-foreground/80 shadow-[0_1px_1px_rgba(0,0,0,0.25)] hover:bg-sidebar-accent hover:text-foreground">
          <PenLine className="h-3.5 w-3.5" />
        </button>
      )}
      </div>
      {rail ? null : (
        <button
          type="button"
          aria-label="Search"
          onClick={onSearch}
          className="flex h-7 w-full items-center gap-2 rounded-md border border-sidebar-border bg-sidebar-accent/30 px-2 text-[12px] text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
        >
          <Search className="h-3.5 w-3.5 shrink-0" />
          <span className="min-w-0 flex-1 truncate text-left">Search or jump…</span>
          <kbd className="shrink-0 font-sans text-[11px] text-muted-foreground/80">⌘K</kbd>
        </button>
      )}
    </div>
  );
}
