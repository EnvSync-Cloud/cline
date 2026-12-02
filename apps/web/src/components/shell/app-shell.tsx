"use client";

import type { TeamTreeNode } from "@cline/db";
import { useDisplayName, usePreferences } from "@/components/providers/preferences-provider";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  TooltipProvider,
  cn,
} from "@cline/ui";
import { registerShortcut } from "@cline/helpers/keyboard";
import { Keyboard, LogOut } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { CustomizeSidebarDialog } from "./customize-sidebar-dialog";
import { SidebarPrefsProvider } from "./sidebar-prefs";
import { Sidebar, readSidebarState, writeSidebarState, type SidebarState } from "./sidebar";
import { WorkspaceMenu } from "./workspace-menu";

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
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "") || "?").toUpperCase();
}

function sidebarFrom(ui: Record<string, unknown>): SidebarState {
  const teamsOpen = ui.teamsOpen;
  return {
    workspace: ui.workspace !== false,
    teams: ui.teams !== false,
    teamsOpen: teamsOpen && typeof teamsOpen === "object" && !Array.isArray(teamsOpen) ? (teamsOpen as Record<string, boolean>) : {},
  };
}

export function AppShell({
  email,
  name,
  avatarUrl,
  userId,
  role,
  workspaceName,
  logoUrl,
  teams,
  inboxUnread,
  children,
}: {
  email: string;
  name: string | null;
  avatarUrl: string | null;
  userId: string;
  role: "admin" | "member";
  workspaceName: string;
  logoUrl: string | null;
  teams: TeamTreeNode[];
  inboxUnread: number;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const rail = pathname.startsWith("/docs/");
  const isSettings = pathname.startsWith("/settings");
  const nameOf = useDisplayName();
  const { preferences, updatePreferences } = usePreferences();
  const displayName = nameOf({ name, email });
  const [sidebar, setSidebar] = useState<SidebarState>(() => sidebarFrom(preferences.uiState));
  const [cheatsheet, setCheatsheet] = useState(false);
  const [unread, setUnread] = useState(inboxUnread);
  const migratedSidebar = useRef(false);

  useEffect(() => {
    if (migratedSidebar.current || Object.keys(preferences.uiState).length > 0) return;
    migratedSidebar.current = true;
    const local = readSidebarState();
    if (Object.keys(local).length === 0) return;
    setSidebar(local);
    updatePreferences({ uiState: local });
  }, [preferences.uiState, updatePreferences]);

  useEffect(() => {
    setUnread(inboxUnread);
  }, [inboxUnread]);

  useEffect(() => {
    let closed = false;
    async function pull() {
      try {
        const response = await fetch("/api/inbox/unread", { cache: "no-store" });
        if (!response.ok) return;
        const body = (await response.json()) as { count?: number };
        if (!closed) setUnread(Number(body.count) || 0);
      } catch {
        // The badge keeps the last server count when the poll fails.
      }
    }
    const timer = window.setInterval(() => void pull(), 15000);
    let source: EventSource | null = null;
    try {
      source = new EventSource("/api/inbox/stream");
      source.onmessage = () => void pull();
      source.onerror = () => source?.close();
    } catch {
      source = null;
    }
    return () => {
      closed = true;
      window.clearInterval(timer);
      source?.close();
    };
  }, []);

  useEffect(() => {
    return registerShortcut("shift+?", (event) => {
      event.preventDefault();
      setCheatsheet(true);
    });
  }, []);

  function updateSidebar(next: SidebarState) {
    setSidebar(next);
    writeSidebarState(next);
    updatePreferences({ uiState: next });
  }

  function openPalette() {
    if (pathname === "/") {
      window.dispatchEvent(new Event("cline:open-palette"));
      return;
    }
    router.push("/?palette=1");
  }

  function compose() {
    if (pathname === "/") {
      window.dispatchEvent(new Event("cline:compose"));
      return;
    }
    router.push(`/?compose=${Date.now()}`);
  }

  return (
    <SidebarPrefsProvider>
    <TooltipProvider delayDuration={300}>
      <div className={cn("flex text-foreground", isSettings ? "min-h-screen bg-background" : "h-screen overflow-hidden bg-sidebar")}>
        {isSettings ? null : (
        <aside className={cn("flex shrink-0 flex-col bg-sidebar", rail ? "w-12" : "w-60")}>
          <WorkspaceMenu name={workspaceName} logoUrl={logoUrl} isAdmin={role === "admin"} rail={rail} onSearch={openPalette} onCompose={compose} />
          <Sidebar rail={rail} userId={userId} teams={teams} isAdmin={role === "admin"} state={sidebar} onChange={updateSidebar} inboxUnread={unread} />
          <div className={cn("p-2", rail && "flex justify-center")}>
            <DropdownMenu>
              <DropdownMenuTrigger className={cn("flex items-center gap-2 rounded-md text-left hover:bg-sidebar-accent", rail ? "p-1" : "w-full px-1.5 py-1.5")}>
                <Avatar>
                  {avatarUrl ? <AvatarImage src={avatarUrl} alt="" /> : null}
                  <AvatarFallback>{initials(name, email)}</AvatarFallback>
                </Avatar>
                {rail ? null : <span className="min-w-0 flex-1 truncate text-[13px]">{displayName}</span>}
              </DropdownMenuTrigger>
              <DropdownMenuContent side="top" align="start" className="w-56">
                <DropdownMenuLabel>
                  <span className="block truncate text-[13px] text-foreground">{displayName}</span>
                  <span className="block truncate text-[11px] font-normal">{email}</span>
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
        )}
        {isSettings ? (
          <div className="flex min-w-0 flex-1 flex-col">{children}</div>
        ) : (
          <main className="my-2 mr-2 flex min-w-0 flex-1 flex-col overflow-y-auto rounded-lg border border-border/60 bg-background shadow-[0_1px_2px_rgba(0,0,0,0.3)] [&_.min-h-screen]:min-h-full">
            {children}
          </main>
        )}
      </div>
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
      <CustomizeSidebarDialog />
    </TooltipProvider>
    </SidebarPrefsProvider>
  );
}
