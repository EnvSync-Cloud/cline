"use client";

import type { BoardItem, ProjectItem, TeamItem, ViewItem } from "@cline/db";
import { registerShortcut } from "@cline/helpers/keyboard";
import {
  Avatar,
  AvatarFallback,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
  cn,
} from "@cline/ui";
import { createTeamAction } from "@/lib/actions";
import {
  ChevronRight,
  FileText,
  FolderKanban,
  Keyboard,
  Layers,
  LogOut,
  Plus,
  Search,
  Settings,
  SquareKanban,
  UserRound,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

const SHORTCUTS = [
  ["C", "New issue"],
  ["J / K", "Move in column"],
  ["Enter", "Open selected issue"],
  ["Esc", "Close dialogs"],
  ["S", "Cycle status"],
  ["1 – 4", "Set status"],
  ["⌘ K", "Command palette"],
  ["?", "This cheatsheet"],
];

function initials(name: string | null, email: string): string {
  const source = (name || email).trim();
  const parts = source.split(/[\s@._-]+/).filter(Boolean);
  const letters = `${parts[0]?.[0] ?? ""}${parts[1]?.[0] ?? ""}`;
  return (letters || source.slice(0, 2) || "?").toUpperCase();
}

function NavLink({
  href,
  icon,
  label,
  active,
  count,
  nested,
}: {
  href: string;
  icon?: ReactNode;
  label: string;
  active?: boolean;
  count?: number;
  nested?: boolean;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "flex items-center gap-2 rounded-md px-2 py-1 text-[13px]",
        nested && "pl-7",
        active ? "bg-sidebar-accent text-foreground" : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-foreground",
      )}
    >
      {icon ? <span className="text-muted-foreground">{icon}</span> : null}
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {count !== undefined ? <span className="text-[11px] tabular-nums text-muted-foreground">{count}</span> : null}
    </Link>
  );
}

function RailLink({ href, label, active, children }: { href: string; label: string; active?: boolean; children: ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Link
          href={href}
          aria-label={label}
          className={cn(
            "flex h-8 w-8 items-center justify-center rounded-md",
            active ? "bg-sidebar-accent text-foreground" : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-foreground",
          )}
        >
          {children}
        </Link>
      </TooltipTrigger>
      <TooltipContent side="right">{label}</TooltipContent>
    </Tooltip>
  );
}

function SectionLabel({ open, label, onToggle, onAdd }: { open: boolean; label: string; onToggle: () => void; onAdd?: () => void }) {
  return (
    <div className="mt-3 flex items-center">
      <button
        type="button"
        onClick={onToggle}
        className="flex min-w-0 flex-1 items-center gap-1 rounded-md px-1.5 py-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground hover:text-foreground"
      >
        <ChevronRight className={cn("h-3 w-3 shrink-0 transition-transform", open && "rotate-90")} />
        <span className="truncate">{label}</span>
      </button>
      {onAdd ? (
        <button type="button" aria-label={`New ${label.toLowerCase()}`} onClick={onAdd} className="rounded p-1 text-muted-foreground hover:bg-sidebar-accent hover:text-foreground">
          <Plus className="h-3.5 w-3.5" />
        </button>
      ) : null}
    </div>
  );
}

export function AppShell({
  email,
  name,
  userId,
  teams,
  boards,
  views,
  projects,
  teamCounts,
  children,
}: {
  email: string;
  name: string | null;
  userId: string;
  teams: TeamItem[];
  boards: BoardItem[];
  views: ViewItem[];
  projects: ProjectItem[];
  teamCounts: Record<string, number>;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const params = useSearchParams();
  const rail = pathname.startsWith("/docs");
  const displayName = name || email;
  const [teamsOpen, setTeamsOpen] = useState(true);
  const [projectsOpen, setProjectsOpen] = useState(true);
  const [viewsOpen, setViewsOpen] = useState(true);
  const [openTeams, setOpenTeams] = useState<Record<string, boolean>>({});
  const [teamDialog, setTeamDialog] = useState(false);
  const [cheatsheet, setCheatsheet] = useState(false);

  useEffect(() => {
    return registerShortcut("shift+?", (event) => {
      event.preventDefault();
      setCheatsheet(true);
    });
  }, []);

  const home = pathname === "/";
  const mine = home && params.get("scope") === "mine" && params.get("assignee") === userId;

  return (
    <TooltipProvider delayDuration={300}>
      <div className="flex min-h-screen bg-background text-foreground">
        <aside className={cn("flex shrink-0 flex-col border-r border-sidebar-border bg-sidebar", rail ? "w-12" : "w-60")}>
          <div className={cn("flex h-12 items-center border-b border-sidebar-border", rail ? "justify-center" : "px-3")}>
            <Link href="/" className="flex items-center gap-2 text-sm font-medium tracking-tight">
              <span className="flex h-5 w-5 items-center justify-center rounded bg-primary text-[10px] font-semibold text-primary-foreground">C</span>
              {rail ? null : <span>Cline</span>}
            </Link>
          </div>
          {rail ? (
            <nav className="flex flex-1 flex-col items-center gap-1 py-2">
              <RailLink href="/search" label="Search" active={pathname.startsWith("/search")}>
                <Search className="h-4 w-4" />
              </RailLink>
              <RailLink href={`/?scope=mine&assignee=${userId}`} label="My issues" active={mine}>
                <UserRound className="h-4 w-4" />
              </RailLink>
              <RailLink href="/" label="All issues" active={home && !params.get("scope") && !params.get("team") && !params.get("board") && !params.get("view")}>
                <SquareKanban className="h-4 w-4" />
              </RailLink>
              <RailLink href="/docs" label="Documents" active>
                <FileText className="h-4 w-4" />
              </RailLink>
              <RailLink href="/projects" label="Projects" active={pathname.startsWith("/projects")}>
                <FolderKanban className="h-4 w-4" />
              </RailLink>
              <RailLink href="/views" label="Views" active={pathname.startsWith("/views")}>
                <Layers className="h-4 w-4" />
              </RailLink>
              <RailLink href="/settings/invites" label="Invites" active={pathname.startsWith("/settings")}>
                <Settings className="h-4 w-4" />
              </RailLink>
            </nav>
          ) : (
            <nav className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-2 py-2">
              <NavLink href="/search" icon={<Search className="h-3.5 w-3.5" />} label="Search" active={pathname.startsWith("/search")} />
              <NavLink href={`/?scope=mine&assignee=${userId}`} icon={<UserRound className="h-3.5 w-3.5" />} label="My issues" active={mine} />
              <NavLink href="/docs" icon={<FileText className="h-3.5 w-3.5" />} label="Documents" active={pathname.startsWith("/docs")} />
              <SectionLabel open={viewsOpen} label="Views" onToggle={() => setViewsOpen((value) => !value)} />
              {viewsOpen ? (
                <>
                  <NavLink href="/views" icon={<Layers className="h-3.5 w-3.5" />} label="All views" active={pathname.startsWith("/views")} />
                  {views.map((view) => (
                    <NavLink key={view.id} href={`/?view=${view.id}`} label={view.name} nested active={home && params.get("view") === view.id} />
                  ))}
                </>
              ) : null}
              <SectionLabel open={teamsOpen} label="Teams" onToggle={() => setTeamsOpen((value) => !value)} onAdd={() => setTeamDialog(true)} />
              {teamsOpen
                ? teams.map((team) => {
                    const expanded = openTeams[team.id] !== false;
                    const teamBoards = boards.filter((board) => board.teamId === team.id);
                    return (
                      <div key={team.id}>
                        <button
                          type="button"
                          onClick={() => setOpenTeams((current) => ({ ...current, [team.id]: !expanded }))}
                          className="flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-[13px] text-foreground hover:bg-sidebar-accent"
                        >
                          <ChevronRight className={cn("h-3 w-3 shrink-0 text-muted-foreground transition-transform", expanded && "rotate-90")} />
                          <span className="h-2 w-2 shrink-0 rounded-sm" style={{ background: team.color }} />
                          <span className="min-w-0 flex-1 truncate">{team.name}</span>
                          <span className="text-[11px] tabular-nums text-muted-foreground">{teamCounts[team.id] ?? 0}</span>
                        </button>
                        {expanded ? (
                          <>
                            <NavLink href={`/?team=${team.id}`} label="Issues" nested active={home && params.get("team") === team.id && !params.get("board")} />
                            <NavLink href={`/projects?team=${team.id}`} label="Projects" nested active={pathname.startsWith("/projects") && params.get("team") === team.id} />
                            {teamBoards.map((board) => (
                              <NavLink key={board.id} href={`/?board=${board.id}`} label={board.name} nested active={home && params.get("board") === board.id} />
                            ))}
                          </>
                        ) : null}
                      </div>
                    );
                  })
                : null}
              <SectionLabel open={projectsOpen} label="Projects" onToggle={() => setProjectsOpen((value) => !value)} />
              {projectsOpen ? (
                <>
                  <NavLink href="/projects" icon={<FolderKanban className="h-3.5 w-3.5" />} label="All projects" active={pathname === "/projects" && !params.get("team")} />
                  {projects.map((project) => (
                    <NavLink key={project.id} href={`/?project=${project.id}`} label={project.name} count={project.issueCount} nested active={home && params.get("project") === project.id} />
                  ))}
                </>
              ) : null}
              <div className="mt-3">
                <NavLink href="/settings/invites" icon={<Settings className="h-3.5 w-3.5" />} label="Invites" active={pathname.startsWith("/settings")} />
              </div>
            </nav>
          )}
          <div className={cn("border-t border-sidebar-border p-2", rail && "flex justify-center")}>
            <DropdownMenu>
              <DropdownMenuTrigger className={cn("flex items-center gap-2 rounded-md text-left hover:bg-sidebar-accent", rail ? "p-1" : "w-full px-1.5 py-1.5")}>
                <Avatar>
                  <AvatarFallback>{initials(name, email)}</AvatarFallback>
                </Avatar>
                {rail ? null : (
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] text-foreground">{displayName}</span>
                    {name ? <span className="block truncate text-[11px] text-muted-foreground">{email}</span> : null}
                  </span>
                )}
              </DropdownMenuTrigger>
              <DropdownMenuContent side="top" align="start" className="w-56">
                <DropdownMenuLabel>
                  <span className="block truncate text-[13px] text-foreground">{displayName}</span>
                  {name ? <span className="block truncate text-[11px] font-normal">{email}</span> : null}
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => setCheatsheet(true)}>
                  <Keyboard className="h-3.5 w-3.5" />
                  Keyboard shortcuts
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <a href="/api/auth/logout">
                    <LogOut className="h-3.5 w-3.5" />
                    Sign out
                  </a>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </aside>
        <div className="flex min-w-0 flex-1 flex-col">{children}</div>
      </div>
      <TeamDialog open={teamDialog} onOpenChange={setTeamDialog} />
      <Dialog open={cheatsheet} onOpenChange={setCheatsheet}>
        <DialogContent data-cheatsheet>
          <DialogHeader>
            <DialogTitle>Keyboard shortcuts</DialogTitle>
            <DialogDescription>These work on the board when you are not typing.</DialogDescription>
          </DialogHeader>
          <ul className="flex flex-col gap-1.5">
            {SHORTCUTS.map(([keys, label]) => (
              <li key={keys} className="flex items-center justify-between gap-4 text-[13px]">
                <span>{label}</span>
                <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">{keys}</kbd>
              </li>
            ))}
          </ul>
        </DialogContent>
      </Dialog>
    </TooltipProvider>
  );
}

function TeamDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [key, setKey] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName("");
    setKey("");
    setError(null);
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New team</DialogTitle>
          <DialogDescription>The short key is used in issue identifiers, like DEV-12.</DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            const trimmedName = name.trim();
            const trimmedKey = key.trim().toUpperCase();
            if (!trimmedName || !trimmedKey) return;
            setPending(true);
            setError(null);
            void createTeamAction({ name: trimmedName, key: trimmedKey })
              .then(() => {
                onOpenChange(false);
                router.refresh();
              })
              .catch((cause: unknown) => {
                setError(cause instanceof Error ? cause.message : "Could not create the team");
              })
              .finally(() => setPending(false));
          }}
        >
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            Name
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
              autoFocus
              className="h-8 rounded-md border border-border bg-card px-2 text-sm text-foreground outline-none focus:ring-1 focus:ring-ring"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            Key
            <input
              value={key}
              onChange={(event) => setKey(event.target.value.toUpperCase())}
              required
              maxLength={8}
              placeholder="DEV"
              className="h-8 rounded-md border border-border bg-card px-2 font-mono text-sm uppercase text-foreground outline-none focus:ring-1 focus:ring-ring"
            />
          </label>
          {error ? <p className="text-xs text-red-300">{error}</p> : null}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              Create team
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
