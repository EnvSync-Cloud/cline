"use client";

import type { TeamTreeNode } from "@cline/db";
import { cn, Emoji } from "@cline/ui";
import { ChevronRight, MoreHorizontal } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { NavItem } from "./nav-item";

export function TeamTree({
  nodes,
  open,
  onToggle,
  isAdmin,
  depth = 0,
}: {
  nodes: TeamTreeNode[];
  open: Record<string, boolean>;
  onToggle: (id: string) => void;
  isAdmin: boolean;
  depth?: number;
}) {
  const pathname = usePathname();
  return (
    <div className="flex flex-col gap-0.5">
      {nodes.map((team) => {
        const expanded = open[team.id] !== false;
        return (
          <div key={team.id} style={{ paddingLeft: depth ? 8 : 0 }}>
            <div className="group flex items-center">
              <button type="button" onClick={() => onToggle(team.id)} className="flex min-w-0 flex-1 items-center gap-1.5 rounded-md px-1.5 py-1 text-left text-[13px] hover:bg-sidebar-accent">
                <ChevronRight className={cn("h-3 w-3 shrink-0 text-muted-foreground transition-transform", expanded && "rotate-90")} />
                {team.icon ? <Emoji value={team.icon} className="text-sm leading-none" /> : <span className="h-2 w-2 shrink-0 rounded-sm" style={{ background: team.color }} />}
                <span className="min-w-0 flex-1 truncate">{team.name}</span>
                <span className="text-[11px] tabular-nums text-muted-foreground">{team.issueCount}</span>
              </button>
              {isAdmin ? (
                <Link href={`/settings/administration/teams/${team.key}`} aria-label={`${team.name} settings`} className="rounded p-1 text-muted-foreground opacity-0 hover:bg-sidebar-accent hover:text-foreground group-hover:opacity-100">
                  <MoreHorizontal className="h-3.5 w-3.5" />
                </Link>
              ) : null}
            </div>
            {expanded ? (
              <div className="mb-1">
                <NavItem href={`/teams/${team.key}/home`} label="Home" nested active={pathname === `/teams/${team.key}/home`} />
                <NavItem href={`/teams/${team.key}/issues`} label="Issues" nested active={pathname === `/teams/${team.key}/issues`} />
                <NavItem href={`/teams/${team.key}/projects`} label="Projects" nested active={pathname === `/teams/${team.key}/projects`} />
                <NavItem href={`/teams/${team.key}/docs`} label="Documents" nested active={pathname === `/teams/${team.key}/docs`} />
                <NavItem href={`/teams/${team.key}/views`} label="Views" nested active={pathname === `/teams/${team.key}/views`} />
                <NavItem href={`/teams/${team.key}/sprints`} label="Sprints" nested active={pathname === `/teams/${team.key}/sprints`} />
                <NavItem href={`/teams/${team.key}/cycles`} label="Cycles" nested active={pathname === `/teams/${team.key}/cycles`} />
                {team.children.length > 0 ? <TeamTree nodes={team.children} open={open} onToggle={onToggle} isAdmin={isAdmin} depth={depth + 1} /> : null}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
