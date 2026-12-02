"use client";

import { cn } from "@cline/ui";
import {
  Activity,
  ArrowLeft,
  ArrowUpDown,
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
  ImageIcon,
  Plug,
  Puzzle,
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

type NavItem = [href: string, label: string, icon: LucideIcon];

const GROUPS: { label: string; icon: LucideIcon; admin?: boolean; items: NavItem[] }[] = [
  {
    label: "Account",
    icon: User,
    items: [
      ["/settings/account/preferences", "Preferences", SlidersHorizontal],
      ["/settings/account/profile", "Profile", User],
      ["/settings/account/notifications", "Notifications", Bell],
      ["/settings/account/security", "Security & access", ShieldCheck],
      ["/settings/account/connections", "Connected accounts", Link2],
    ],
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
    ],
  },
  {
    label: "Issues",
    icon: CircleDot,
    items: [
      ["/settings/issues/labels", "Labels", Tag],
      ["/settings/issues/templates", "Templates", LayoutTemplate],
    ],
  },
  {
    label: "Projects",
    icon: Blocks,
    items: [
      ["/settings/projects/labels", "Labels", Tag],
      ["/settings/projects/templates", "Templates", LayoutTemplate],
      ["/settings/projects/statuses", "Statuses", CircleDot],
      ["/settings/projects/updates", "Updates", Activity],
    ],
  },
  {
    label: "Features",
    icon: Rocket,
    items: [
      ["/settings/features/initiatives", "Initiatives", Target],
      ["/settings/features/documents", "Documents", FileText],
      ["/settings/features/releases", "Releases", Rocket],
      ["/settings/features/roadmap", "Roadmap", MapIcon],
      ["/settings/features/emojis", "Emojis", Smile],
    ],
  },
  {
    label: "Integrations",
    icon: Puzzle,
    items: [
      ["/settings/integrations", "All integrations", Puzzle],
      ["/settings/integrations/github", "GitHub", Github],
    ],
  },
];

export function SettingsNav({ isAdmin }: { isAdmin: boolean }) {
  const pathname = usePathname();
  return (
    <aside className="flex w-[244px] shrink-0 flex-col bg-[#0f1012]">
      <div className="px-2 pb-1 pt-3">
        <Link
          href="/"
          className="flex items-center gap-2 rounded-md px-2.5 py-1.5 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-white/[0.05] hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to app
        </Link>
      </div>
      <nav className="flex-1 overflow-y-auto px-2 pb-8">
        {GROUPS.filter((group) => !group.admin || isAdmin).map((group) => {
          const GroupIcon = group.icon;
          return (
            <div key={group.label}>
              <p className="flex items-center gap-1.5 px-2.5 pb-1 pt-4 text-[11px] font-medium text-muted-foreground/75">
                <GroupIcon className="h-3 w-3" />
                {group.label}
              </p>
              <div className="flex flex-col gap-px">
                {group.items.map(([href, label, Icon]) => {
                  if (!isAdmin && href === "/settings/features/emojis") return null;
                  const active = pathname === href || (href !== "/settings/integrations" && pathname.startsWith(`${href}/`));
                  return (
                    <Link
                      key={href}
                      href={href}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "flex h-7 items-center gap-2 rounded-md px-2.5 text-[13px] transition-colors",
                        active ? "bg-white/[0.07] font-medium text-foreground" : "text-muted-foreground hover:bg-white/[0.04] hover:text-foreground",
                      )}
                    >
                      <Icon className={cn("h-3.5 w-3.5 shrink-0", active ? "text-foreground" : "text-muted-foreground/80")} />
                      <span className="truncate">{label}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>
    </aside>
  );
}
