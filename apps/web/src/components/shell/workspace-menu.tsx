"use client";

import { resetAnalytics } from "@/lib/analytics/client";
import { updateWorkspaceNameAction } from "@/lib/actions";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger, cn } from "@cline/ui";
import { LogOut, PenLine, Search, Settings, SlidersHorizontal, UserPlus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useSidebarPrefs } from "./sidebar-prefs";

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "") || name.slice(0, 1) || "C").toUpperCase();
}

function NameField({ name, isAdmin }: { name: string; isAdmin: boolean }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(name);
  const [error, setError] = useState<string | null>(null);
  if (!isAdmin) return <span className="truncate text-sm font-medium text-foreground">{name}</span>;
  if (!editing) {
    return (
      <button
        type="button"
        className="min-w-0 flex-1 truncate rounded px-1 text-left text-sm font-medium text-foreground hover:bg-sidebar-accent"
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
    <span className="flex h-5 w-5 items-center justify-center rounded bg-primary text-[10px] font-semibold text-primary-foreground">{initials(name)}</span>
  );
  return (
    <div className={cn("flex h-12 items-center gap-1 border-b border-sidebar-border", rail ? "justify-center" : "px-2")}>
      <DropdownMenu>
        <DropdownMenuTrigger className="rounded-md p-1 hover:bg-sidebar-accent" aria-label="Workspace menu">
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
        <>
          <button type="button" aria-label="Search" onClick={onSearch} className="rounded-md p-1.5 text-muted-foreground hover:bg-sidebar-accent hover:text-foreground">
            <Search className="h-3.5 w-3.5" />
          </button>
          <button type="button" aria-label="New issue" onClick={onCompose} className="rounded-md p-1.5 text-muted-foreground hover:bg-sidebar-accent hover:text-foreground">
            <PenLine className="h-3.5 w-3.5" />
          </button>
        </>
      )}
    </div>
  );
}
