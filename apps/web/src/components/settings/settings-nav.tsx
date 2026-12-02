"use client";

import { cn } from "@cline/ui";
import Link from "next/link";
import { usePathname } from "next/navigation";

const GROUPS: { label: string; admin?: boolean; items: [string, string][] }[] = [
  {
    label: "Personal",
    items: [
      ["/settings/account/preferences", "Preferences"],
      ["/settings/account/profile", "Profile"],
      ["/settings/account/notifications", "Notifications"],
      ["/settings/account/security", "Security & access"],
      ["/settings/account/connections", "Connected accounts"],
    ],
  },
  {
    label: "Issues",
    items: [
      ["/settings/issues/labels", "Labels"],
      ["/settings/issues/templates", "Templates"],
    ],
  },
  {
    label: "Projects",
    items: [
      ["/settings/projects/labels", "Labels"],
      ["/settings/projects/templates", "Templates"],
      ["/settings/projects/statuses", "Statuses"],
      ["/settings/projects/updates", "Updates"],
    ],
  },
  {
    label: "Features",
    items: [
      ["/settings/features/initiatives", "Initiatives"],
      ["/settings/features/documents", "Documents"],
      ["/settings/features/releases", "Releases"],
      ["/settings/features/roadmap", "Roadmap"],
      ["/settings/features/emojis", "Emojis"],
    ],
  },
  {
    label: "Integrations",
    items: [
      ["/settings/integrations", "All integrations"],
      ["/settings/integrations/github", "GitHub"],
    ],
  },
  {
    label: "Administration",
    admin: true,
    items: [
      ["/settings/administration/workspace", "Workspace"],
      ["/settings/administration/teams", "Teams"],
      ["/settings/administration/members", "Members"],
      ["/settings/administration/permissions", "Permissions"],
      ["/settings/administration/workflows", "Workflows"],
      ["/settings/administration/scripts", "Scripts"],
      ["/settings/administration/security", "Security"],
      ["/settings/administration/mcp", "MCP connectors"],
      ["/settings/administration/api", "API"],
      ["/settings/administration/applications", "Applications"],
      ["/settings/administration/usage", "Usage & limits"],
      ["/settings/administration/import-export", "Import & export"],
    ],
  },
];

export function SettingsNav({ isAdmin }: { isAdmin: boolean }) {
  const pathname = usePathname();
  return (
    <aside className="flex w-60 shrink-0 flex-col overflow-y-auto border-r border-sidebar-border bg-sidebar">
      <div className="px-3 py-3">
        <Link
          href="/"
          className="inline-flex items-center rounded-md px-1.5 py-1 text-[13px] text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
        >
          ← Back to app
        </Link>
      </div>
      <div className="flex-1 py-1">
      {GROUPS.filter((group) => !group.admin || isAdmin).map((group) => (
        <div key={group.label} className="mb-4">
          <p className="px-4 pb-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{group.label}</p>
          {group.items.map(([href, label]) => {
            if (!isAdmin && href === "/settings/features/emojis") return null;
            const active = pathname === href || (href !== "/settings/integrations" && pathname.startsWith(`${href}/`));
            return (
              <Link
                key={href}
                href={href}
                className={cn(
                  "block px-4 py-1 text-[13px]",
                  active ? "bg-accent text-foreground" : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
                )}
              >
                {label}
              </Link>
            );
          })}
        </div>
      ))}
      </div>
    </aside>
  );
}
