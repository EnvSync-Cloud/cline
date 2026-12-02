"use client";

import type { TeamTreeNode } from "@cline/db";
import { cn, Popover, PopoverContent, PopoverTrigger } from "@cline/ui";
import { Bot, Box, ChevronDown, FileText, FolderKanban, Inbox, Layers, Orbit, MoreHorizontal, Repeat, Sparkles, UserRound, Workflow } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { NavItem } from "./nav-item";
import { TeamTree } from "./team-tree";

const STORAGE_KEY = "cline.sidebar.v1";

export type SidebarState = {
  workspace: boolean;
  teams: boolean;
  teamsOpen: Record<string, boolean>;
};

export const defaultSidebarState = (): SidebarState => ({ workspace: true, teams: true, teamsOpen: {} });

export function readSidebarState(): SidebarState {
  if (typeof window === "undefined") return defaultSidebarState();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultSidebarState();
    const parsed = JSON.parse(raw) as Partial<SidebarState>;
    return {
      workspace: parsed.workspace !== false,
      teams: parsed.teams !== false,
      teamsOpen: parsed.teamsOpen ?? {},
    };
  } catch {
    return defaultSidebarState();
  }
}

export function writeSidebarState(state: SidebarState) {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

const MORE = [
  ["/initiatives", "Initiatives"],
  ["/cycles", "Cycles"],
  ["/releases", "Releases"],
  ["/sprints", "Sprints"],
  ["/settings/issues/labels", "Labels"],
  ["/settings/issues/templates", "Templates"],
  ["/announcements", "Announcements"],
  ["/media", "Media"],
  ["/settings/administration/usage", "Usage"],
] as const;

export function Sidebar({
  rail,
  userId,
  teams,
  isAdmin,
  state,
  onChange,
  inboxUnread = 0,
}: {
  rail: boolean;
  userId: string;
  teams: TeamTreeNode[];
  isAdmin: boolean;
  state: SidebarState;
  onChange: (state: SidebarState) => void;
  inboxUnread?: number;
}) {
  const pathname = usePathname();
  if (rail) {
    return (
      <nav className="flex flex-1 flex-col items-center gap-1 py-2">
        <Rail href="/inbox" label="Inbox" active={pathname.startsWith("/inbox")} icon={<Inbox className="h-4 w-4" />} badge={inboxUnread} />
        <Rail href={`/my-issues`} label="My issues" active={pathname.startsWith("/my-issues")} icon={<span className="text-xs">Me</span>} />
        <Rail href="/docs" label="Documents" active={pathname.startsWith("/docs")} icon={<FileText className="h-4 w-4" />} />
        <Rail href="/projects" label="Projects" active={pathname.startsWith("/projects")} icon={<FolderKanban className="h-4 w-4" />} />
      </nav>
    );
  }
  return (
    <nav className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-2 py-2">
      <NavItem href="/pulse" icon={<Sparkles className="h-3.5 w-3.5" />} label="Pulse" active={pathname.startsWith("/pulse")} />
      <NavItem href="/inbox" icon={<Inbox className="h-3.5 w-3.5" />} label="Inbox" active={pathname.startsWith("/inbox")} badge={inboxUnread} />
      <NavItem href="/my-issues" icon={<UserRound className="h-3.5 w-3.5" />} label="My issues" active={pathname.startsWith("/my-issues")} />
      <NavItem href="/reviews" icon={<Orbit className="h-3.5 w-3.5" />} label="Reviews" active={pathname.startsWith("/reviews")} />
      <NavItem href="/docs" icon={<FileText className="h-3.5 w-3.5" />} label="Documents" active={pathname.startsWith("/docs")} />
      <NavItem href="/agent" icon={<Bot className="h-3.5 w-3.5" />} label="Agent" active={pathname.startsWith("/agent")} />
      <Section
        label="Workspace"
        open={state.workspace}
        onToggle={() => onChange({ ...state, workspace: !state.workspace })}
      />
      {state.workspace ? (
        <>
          <NavItem href="/projects" icon={<Box className="h-3.5 w-3.5" />} label="Projects" active={pathname.startsWith("/projects")} />
          <NavItem href="/views" icon={<Layers className="h-3.5 w-3.5" />} label="Views" active={pathname.startsWith("/views")} />
          <NavItem href="/automations" icon={<Workflow className="h-3.5 w-3.5" />} label="Automations" active={pathname.startsWith("/automations")} />
          <Popover>
            <PopoverTrigger className="flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-[13px] text-sidebar-foreground hover:bg-sidebar-accent hover:text-foreground">
              <MoreHorizontal className="h-3.5 w-3.5 text-muted-foreground" />
              More
            </PopoverTrigger>
            <PopoverContent align="start" className="w-44 p-1">
              {MORE.map(([href, label]) => (
                <Link key={href} href={href} className="block rounded px-2 py-1 text-[13px] hover:bg-accent">
                  {label}
                </Link>
              ))}
            </PopoverContent>
          </Popover>
        </>
      ) : null}
      <Section label="Your teams" open={state.teams} onToggle={() => onChange({ ...state, teams: !state.teams })} />
      {state.teams ? (
        <TeamTree
          nodes={teams}
          isAdmin={isAdmin}
          open={state.teamsOpen}
          onToggle={(id) => onChange({ ...state, teamsOpen: { ...state.teamsOpen, [id]: state.teamsOpen[id] === false } })}
        />
      ) : null}
      <div className="mt-3 pt-2">
        <NavItem href="/initiatives" icon={<Orbit className="h-3.5 w-3.5" />} label="Initiatives" active={pathname.startsWith("/initiatives")} />
        <NavItem href="/cycles" icon={<Repeat className="h-3.5 w-3.5" />} label="Cycles" active={pathname.startsWith("/cycles")} />
      </div>
      <span className="sr-only">{userId}</span>
    </nav>
  );
}

function Section({ label, open, onToggle }: { label: string; open: boolean; onToggle: () => void }) {
  return (
    <button type="button" onClick={onToggle} className="group mt-4 flex items-center gap-1 rounded-md px-2 py-1 text-[12px] font-medium text-muted-foreground hover:text-foreground">
      {label}
      <ChevronDown className={cn("h-3 w-3 transition-transform", !open && "-rotate-90")} />
    </button>
  );
}

function Rail({ href, label, active, icon, badge = 0 }: { href: string; label: string; active?: boolean; icon: React.ReactNode; badge?: number }) {
  return (
    <Link href={href} aria-label={badge > 0 ? `${label}, ${badge} unread` : label} className={cn("relative flex h-8 w-8 items-center justify-center rounded-md", active ? "bg-sidebar-accent text-foreground" : "text-sidebar-foreground hover:bg-sidebar-accent")}>
      {icon}
      {badge > 0 ? <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-primary" /> : null}
    </Link>
  );
}
