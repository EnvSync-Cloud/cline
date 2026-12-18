"use client";

import type { TeamTreeNode } from "@cline/db";
import { cn, Popover, PopoverContent, PopoverTrigger } from "@cline/ui";
import { ChevronDown, FileText, FolderKanban, Inbox, MoreHorizontal, SlidersHorizontal } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { NavItem } from "./nav-item";
import { SIDEBAR_ITEM_BY_ID, isItemShown, useSidebarPrefs } from "./sidebar-prefs";
import { TeamTree } from "./team-tree";

const STORAGE_KEY = "cline.sidebar.v1";

export type SidebarState = {
  workspace: boolean;
  teams: boolean;
  teamsOpen: Record<string, boolean>;
};

const defaultSidebarState = (): SidebarState => ({ workspace: true, teams: true, teamsOpen: {} });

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
  ["/roadmap", "Roadmap"],
  ["/cycles", "Cycles"],
  ["/releases", "Releases"],
  ["/settings/issues/labels", "Labels"],
  ["/settings/issues/templates", "Templates"],
  ["/announcements", "Announcements"],
  ["/media", "Media"],
  ["/settings/administration/usage", "Usage"],
  ["/analytics", "Analytics"],
] as const;

export function Sidebar({
  rail,
  userId,
  teams,
  isAdmin,
  state,
  onChange,
  inboxUnread = 0,
  reviewCount = 0,
}: {
  rail: boolean;
  userId: string;
  teams: TeamTreeNode[];
  isAdmin: boolean;
  state: SidebarState;
  onChange: (state: SidebarState) => void;
  inboxUnread?: number;
  reviewCount?: number;
}) {
  const pathname = usePathname();
  const { prefs, openCustomize } = useSidebarPrefs();
  const badgeOf = (id: string) => (id === "inbox" ? inboxUnread : id === "reviews" ? reviewCount : 0);
  const shown = (id: string) => isItemShown(prefs.visibility[id] ?? "always", badgeOf(id));
  const renderItem = (id: string) => {
    const item = SIDEBAR_ITEM_BY_ID[id];
    if (!item || !shown(id)) return null;
    const Icon = item.icon;
    return (
      <NavItem
        key={id}
        href={item.href}
        icon={<Icon className="h-3.5 w-3.5" />}
        label={item.label}
        active={pathname.startsWith(item.href)}
        badge={badgeOf(id)}
        badgeStyle={prefs.badgeStyle}
      />
    );
  };
  const tucked = prefs.order.workspace.filter((id) => !shown(id)).map((id) => SIDEBAR_ITEM_BY_ID[id]).filter((item) => item !== undefined);
  const tuckedHrefs = new Set(tucked.map((item) => item.href));
  const moreLinks = [...tucked.map((item) => [item.href, item.label] as const), ...MORE.filter(([href]) => !tuckedHrefs.has(href) && !prefs.order.workspace.some((id) => SIDEBAR_ITEM_BY_ID[id]?.href === href))];
  if (rail) {
    return (
      <nav className="flex flex-1 flex-col items-center gap-1 py-2">
        {shown("inbox") ? <Rail href="/inbox" label="Inbox" active={pathname.startsWith("/inbox")} icon={<Inbox className="h-4 w-4" />} badge={prefs.badgeStyle === "none" ? 0 : inboxUnread} /> : null}
        {shown("my-issues") ? <Rail href={`/my-issues`} label="My issues" active={pathname.startsWith("/my-issues")} icon={<span className="text-xs">Me</span>} /> : null}
        {shown("docs") ? <Rail href="/docs" label="Documents" active={pathname.startsWith("/docs")} icon={<FileText className="h-4 w-4" />} /> : null}
        {shown("projects") ? <Rail href="/projects" label="Projects" active={pathname.startsWith("/projects")} icon={<FolderKanban className="h-4 w-4" />} /> : null}
      </nav>
    );
  }
  return (
    <nav aria-label="Primary" className="flex min-h-0 flex-1 flex-col gap-px overflow-y-auto px-2 pb-2 pt-1 [&>*]:shrink-0">
      {prefs.order.personal.map(renderItem)}
      <Section
        label="Workspace"
        open={state.workspace}
        onToggle={() => onChange({ ...state, workspace: !state.workspace })}
      />
      {state.workspace ? (
        <>
          {prefs.order.workspace.map(renderItem)}
          <Popover>
            <PopoverTrigger className="flex h-7 w-full items-center gap-2 rounded-md px-2 text-left text-[13px] text-sidebar-foreground hover:bg-sidebar-accent hover:text-foreground">
              <MoreHorizontal className="h-3.5 w-3.5 text-muted-foreground" />
              More
            </PopoverTrigger>
            <PopoverContent align="start" className="w-44 p-1">
              {moreLinks.map(([href, label]) => (
                <Link key={href} href={href} className="block rounded px-2 py-1 text-[13px] hover:bg-accent">
                  {label}
                </Link>
              ))}
              <div className="-mx-1 my-1 h-px bg-border" />
              <button type="button" onClick={openCustomize} className="flex w-full items-center gap-2 rounded px-2 py-1 text-left text-[13px] text-muted-foreground hover:bg-accent hover:text-foreground">
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Customize sidebar
              </button>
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
      <span className="sr-only">{userId}</span>
    </nav>
  );
}

function Section({ label, open, onToggle }: { label: string; open: boolean; onToggle: () => void }) {
  return (
    <button type="button" onClick={onToggle} aria-expanded={open} className="group mt-2 flex h-7 w-full items-center gap-1 rounded-md px-2 text-left text-[12px] font-medium text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground">
      {label}
      <ChevronDown className={cn("h-3 w-3 opacity-70 transition-transform", !open && "-rotate-90")} />
    </button>
  );
}

function Rail({ href, label, active, icon, badge = 0 }: { href: string; label: string; active?: boolean; icon: ReactNode; badge?: number }) {
  return (
    <Link href={href} aria-label={badge > 0 ? `${label}, ${badge} unread` : label} className={cn("relative flex h-8 w-8 items-center justify-center rounded-md", active ? "bg-sidebar-accent text-foreground" : "text-sidebar-foreground hover:bg-sidebar-accent")}>
      {icon}
      {badge > 0 ? <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-muted-foreground" /> : null}
    </Link>
  );
}
