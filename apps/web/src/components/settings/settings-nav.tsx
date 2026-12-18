"use client";

import { cn } from "@cline/ui";
import { useMemo, useRef, useState } from "react";
import {
  Activity,
  ArrowLeft,
  ArrowUpDown,
  BarChart3,
  Bell,
  Blocks,
  Building2,
  CircleDot,
  Code2,
  FileText,
  Gauge,
  Github,
  KeyRound,
  LayoutGrid,
  LayoutTemplate,
  Link2,
  Map as MapIcon,
  Palette,
  ImageIcon,
  Plug,
  Plus,
  Puzzle,
  Search,
  X,
  Rocket,
  Settings2,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Smile,
  SquareTerminal,
  Tag,
  Target,
  User,
  UserCog,
  Users,
  Workflow,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

type NavItem = [href: string, label: string, icon: LucideIcon, keywords?: string];

const GROUPS: { label: string; icon: LucideIcon; admin?: boolean; items: NavItem[] }[] = [
  {
    label: "Personal",
    icon: User,
    items: [
      ["/settings/account/preferences", "Preferences", SlidersHorizontal],
      ["/settings/account/appearance", "Appearance", Palette, "theme dark interface palette"],
      ["/settings/account/profile", "Profile", User],
      ["/settings/account/notifications", "Notifications", Bell],
      ["/settings/account/security", "Security & access", ShieldCheck],
      ["/settings/account/connections", "Connected accounts", Link2],
    ]
  },
  {
    label: "Issues",
    icon: CircleDot,
    items: [
      ["/settings/issues/labels", "Labels", Tag],
      ["/settings/issues/templates", "Templates", LayoutTemplate],
    ]
  },
  {
    label: "Projects",
    icon: Blocks,
    items: [
      ["/settings/projects/labels", "Labels", Tag],
      ["/settings/projects/templates", "Templates", LayoutTemplate],
      ["/settings/projects/statuses", "Statuses", CircleDot],
      ["/settings/projects/updates", "Updates", Activity],
    ]
  },
  {
    label: "Features",
    icon: Rocket,
    items: [
      ["/settings/features/initiatives", "Initiatives", Target],
      ["/settings/features/documents", "Documents", FileText],
      ["/settings/features/releases", "Releases", Rocket],
      ["/settings/features/roadmap", "Roadmap", MapIcon],
      ["/settings/features/knowledge", "Knowledge", Search, "pinecone embeddings reindex rag"],
      ["/settings/features/emojis", "Emojis", Smile],
    ]
  },
  {
    label: "Integrations",
    icon: Puzzle,
    items: [
      ["/settings/integrations", "All integrations", Puzzle],
      ["/settings/integrations/mcp", "MCP", Plug, "claude cursor ai client mcp server"],
      ["/settings/integrations/github", "GitHub", Github],
      ["/settings/integrations/opentelemetry", "OpenTelemetry", Activity],
      ["/settings/integrations/posthog", "PostHog", BarChart3, "analytics hogql"],
    ]
  },
  {
    label: "Administration",
    icon: Settings2,
    admin: true,
    items: [
      ["/settings/administration/workspace", "Workspace", Building2],
      ["/settings/administration/teams", "Teams", Users],
      ["/settings/administration/members", "Members", UserCog],
      ["/settings/administration/permissions", "Permissions", KeyRound],
      ["/settings/administration/workflows", "Workflows", Workflow],
      ["/settings/administration/scripts", "Scripts", SquareTerminal],
      ["/settings/administration/security", "Security", Shield],
      ["/settings/administration/mcp", "MCP connectors", Plug],
      ["/settings/administration/media", "Media", ImageIcon],
      ["/settings/administration/api", "API", Code2],
      ["/settings/administration/applications", "Applications", LayoutGrid],
      ["/settings/administration/usage", "Usage & limits", Gauge],
      ["/settings/administration/import-export", "Import & export", ArrowUpDown],
    ]
  },
];

export type SettingsNavTeam = { id: string; key: string; name: string; color: string };

export function SettingsNav({ isAdmin, teams = [] }: { isAdmin: boolean; teams?: SettingsNavTeam[] }) {
  const pathname = usePathname();
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const q = query.trim().toLowerCase();

  const groups = useMemo(
    () =>
      GROUPS.filter((group) => !group.admin || isAdmin)
        .map((group) => ({
          ...group,
          items: group.items.filter(([href, label, , keywords]) => {
            if (!isAdmin && href === "/settings/features/emojis") return false;
            const haystack = `${label} ${group.label} ${keywords ?? ""}`.toLowerCase();
            return !q || haystack.includes(q);
          }),
        }))
        .filter((group) => group.items.length > 0),
    [isAdmin, q],
  );
  const shownTeams = isAdmin ? teams.filter((team) => !q || team.name.toLowerCase().includes(q) || team.key.toLowerCase().includes(q) || "your teams".includes(q)) : [];
  const nothing = groups.length === 0 && shownTeams.length === 0;

  const itemClass = (active: boolean) =>
    cn("flex h-7 items-center gap-2 rounded-md px-2.5 text-[13px] transition-colors", active ? "bg-white/[0.07] font-medium text-foreground" : "text-muted-foreground hover:bg-white/[0.04] hover:text-foreground");

  return (
    <div className="flex min-h-0 w-full flex-1 flex-col overflow-hidden">
      <div className="px-2 pb-1 pt-3">
        <Link
          href="/"
          className="flex items-center gap-2 rounded-md px-2.5 py-1.5 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-white/[0.05] hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to app
        </Link>
        <div className="relative mt-1.5 px-0.5">
          <Search className="pointer-events-none absolute left-[11px] top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-faint" />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                if (query) setQuery("");
                else inputRef.current?.blur();
              }
            }}
            placeholder="Search..."
            aria-label="Search settings"
            className="h-[30px] w-full rounded-[6px] border border-line bg-surface-raised pl-8 pr-7 text-[13px] text-ink outline-none transition-colors placeholder:text-ink-faint hover:border-line-strong focus:border-[#5e6ad2]/70"
          />
          {query ? (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => {
                setQuery("");
                inputRef.current?.focus();
              }}
              className="absolute right-[7px] top-1/2 flex h-4 w-4 -translate-y-1/2 items-center justify-center rounded text-ink-faint hover:bg-line hover:text-ink"
            >
              <X className="h-3 w-3" />
            </button>
          ) : null}
        </div>
      </div>
      <nav className="flex-1 overflow-y-auto px-2 pb-8">
        {nothing ? <p className="px-2.5 pt-4 text-[12px] text-ink-faint">No settings match “{query.trim()}”</p> : null}
        {groups.map((group) => {
          const GroupIcon = group.icon;
          return (
            <div key={group.label}>
              <p className="flex items-center gap-1.5 px-2.5 pb-1 pt-4 text-[11px] font-medium text-muted-foreground/75">
                <GroupIcon className="h-3 w-3" />
                {group.label}
              </p>
              <div className="flex flex-col gap-px">
                {group.items.map(([href, label, Icon]) => {
                  const active =
                    pathname === href ||
                    (href !== "/settings/integrations" && pathname.startsWith(`${href}/`)) ||
                    (href === "/settings/account/appearance" && (pathname === "/settings/appearance" || pathname.startsWith("/settings/appearance/")));
                  return (
                    <Link key={href} href={href} aria-current={active ? "page" : undefined} className={itemClass(active)}>
                      <Icon className={cn("h-3.5 w-3.5 shrink-0", active ? "text-foreground" : "text-muted-foreground/80")} />
                      <span className="truncate">{label}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          );
        })}
        {isAdmin && (shownTeams.length > 0 || !q) ? (
          <div>
            <p className="flex items-center gap-1.5 px-2.5 pb-1 pt-4 text-[11px] font-medium text-muted-foreground/75">
              <Users className="h-3 w-3" />
              Your teams
            </p>
            <div className="flex flex-col gap-px">
              {shownTeams.map((team) => {
                const href = `/settings/administration/teams/${team.key}`;
                const active = pathname === href || pathname.startsWith(`${href}/`);
                return (
                  <Link key={team.id} href={href} aria-current={active ? "page" : undefined} className={itemClass(active)}>
                    <span className="flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-[4px] text-[8px] font-semibold text-white" style={{ background: team.color }}>
                      {team.name.slice(0, 1).toUpperCase()}
                    </span>
                    <span className="truncate">{team.name}</span>
                  </Link>
                );
              })}
              {!q ? (
                <Link href="/settings/administration/teams" className={itemClass(false)}>
                  <Plus className="h-3.5 w-3.5 shrink-0 text-muted-foreground/80" />
                  <span className="truncate">Create a team</span>
                </Link>
              ) : null}
            </div>
          </div>
        ) : null}
      </nav>
    </div>
  );
}
