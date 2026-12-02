"use client";

import type { BoardItem, TeamItem, ViewItem } from "@cline/db";
import { createTeamAction } from "@/lib/actions";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { ReactNode } from "react";

function Item({ href, children, active }: { href: string; children: ReactNode; active?: boolean }) {
  return (
    <Link href={href} className={`block rounded-md px-2 py-1 ${active ? "bg-accent text-foreground" : "text-muted-foreground hover:bg-accent hover:text-foreground"}`}>
      {children}
    </Link>
  );
}

export function AppShell({
  email,
  userId,
  teams,
  boards,
  views,
  children,
}: {
  email: string;
  userId: string;
  teams: TeamItem[];
  boards: BoardItem[];
  views: ViewItem[];
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <aside className="flex w-60 shrink-0 flex-col border-r border-border bg-sidebar">
        <div className="px-3 py-3 text-sm font-medium">Cline</div>
        <nav className="flex flex-1 flex-col gap-0.5 overflow-y-auto px-2 pb-3 text-[13px]">
          <Item href={`/search`} active={pathname.startsWith("/search")}>
            Search
          </Item>
          <Item href={`/?scope=mine&assignee=${userId}`} active={false}>
            My issues
          </Item>
          <Item href="/docs" active={pathname.startsWith("/docs")}>
            Documents
          </Item>
          <p className="px-2 pb-1 pt-4 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">Workspace</p>
          <Item href="/projects" active={pathname.startsWith("/projects")}>
            Projects
          </Item>
          <Item href="/views" active={pathname.startsWith("/views")}>
            Views
          </Item>
          {views.map((view) => (
            <Item key={view.id} href={`/?view=${view.id}`}>
              <span className="pl-3">{view.name}</span>
            </Item>
          ))}
          <p className="px-2 pb-1 pt-4 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">Teams</p>
          {teams.map((team) => (
            <div key={team.id} className="mb-1">
              <div className="flex items-center gap-2 px-2 py-1 text-foreground">
                <span className="h-2 w-2 rounded-sm" style={{ background: team.color }} />
                {team.name}
              </div>
              <Item href={`/?team=${team.id}`}>
                <span className="pl-4">Issues</span>
              </Item>
              <Item href={`/projects?team=${team.id}`}>
                <span className="pl-4">Projects</span>
              </Item>
              {boards
                .filter((board) => board.teamId === team.id)
                .map((board) => (
                  <Item key={board.id} href={`/?board=${board.id}`}>
                    <span className="pl-4">{board.name}</span>
                  </Item>
                ))}
            </div>
          ))}
          <button
            type="button"
            className="mt-1 rounded-md px-2 py-1 text-left text-muted-foreground hover:bg-accent hover:text-foreground"
            onClick={() => {
              const name = window.prompt("Team name");
              const key = window.prompt("Short key, like DEV");
              if (!name || !key) return;
              void createTeamAction({ name, key }).then(() => router.refresh());
            }}
          >
            + New team
          </button>
          <Item href="/settings/invites" active={pathname.startsWith("/settings")}>
            Invites
          </Item>
        </nav>
        <div className="space-y-1 border-t border-border px-3 py-3 text-[11px] text-muted-foreground">
          <p>c new · j/k move · s status · 1–4 · ⌘K</p>
          <p className="truncate">{email}</p>
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">{children}</div>
    </div>
  );
}
