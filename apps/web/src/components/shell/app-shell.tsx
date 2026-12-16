"use client";

import type { TeamTreeNode } from "@cline/db";
import { resetAnalytics } from "@/lib/analytics/client";
import { useDisplayName, usePreferences } from "@/components/providers/preferences-provider";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  TooltipProvider,
  cn,
} from "@cline/ui";
import { ShortcutsProvider } from "@/components/shortcuts/shortcuts-provider";
import { TOGGLE_SIDEBAR_EVENT, openCommandMenu, openShortcutsSheet, requestCompose } from "@/lib/shortcuts/events";
import { Keyboard, LogOut } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { CustomizeSidebarDialog } from "./customize-sidebar-dialog";
import { MobileMenuBar, OverlayPanel, OverlayScrim, useOverlayDrawer } from "./overlay-drawer";
import { WorkspaceLive } from "./workspace-live";
import { SidebarPrefsProvider } from "./sidebar-prefs";
import { Sidebar, readSidebarState, writeSidebarState, type SidebarState } from "./sidebar";
import { WorkspaceMenu } from "./workspace-menu";

const SIDEBAR_HIDDEN_KEY = "cline:sidebar-hidden";
const SIDEBAR_WIDTH_KEY = "cline:sidebar-width";
const SIDEBAR_WIDTH_DEFAULT = 244;
const SIDEBAR_WIDTH_MIN = 220;
const SIDEBAR_WIDTH_MAX = 360;

function clampSidebarWidth(value: number): number {
  if (!Number.isFinite(value)) return SIDEBAR_WIDTH_DEFAULT;
  return Math.min(SIDEBAR_WIDTH_MAX, Math.max(SIDEBAR_WIDTH_MIN, Math.round(value)));
}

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
  reviewCount,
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
  reviewCount: number;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const { narrow, open: drawerOpen, setOpen: setDrawerOpen, panelRef, openerRef } = useOverlayDrawer();
  const rail = pathname.startsWith("/docs/") && !narrow;
  const isSettings = pathname.startsWith("/settings");
  const nameOf = useDisplayName();
  const { preferences, updatePreferences } = usePreferences();
  const displayName = nameOf({ name, email });
  const [sidebar, setSidebar] = useState<SidebarState>(() => sidebarFrom(preferences.uiState));
  const [sidebarHidden, setSidebarHidden] = useState(false);
  const [sidebarWidth, setSidebarWidth] = useState(SIDEBAR_WIDTH_DEFAULT);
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
    try {
      setSidebarHidden(window.localStorage.getItem(SIDEBAR_HIDDEN_KEY) === "1");
      const storedWidth = window.localStorage.getItem(SIDEBAR_WIDTH_KEY);
      if (storedWidth) setSidebarWidth(clampSidebarWidth(Number(storedWidth)));
    } catch {
      // Storage can be unavailable; the sidebar simply stays visible.
    }
    function toggle() {
      if (window.matchMedia("(max-width: 767px)").matches) {
        setDrawerOpen((value) => !value);
        return;
      }
      setSidebarHidden((value) => {
        const next = !value;
        try {
          window.localStorage.setItem(SIDEBAR_HIDDEN_KEY, next ? "1" : "0");
        } catch {
          // Ignore storage failures.
        }
        return next;
      });
    }
    window.addEventListener(TOGGLE_SIDEBAR_EVENT, toggle);
    return () => window.removeEventListener(TOGGLE_SIDEBAR_EVENT, toggle);
  }, [setDrawerOpen]);

  function startSidebarResize(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = sidebarWidth;
    let latest = startWidth;
    const previousCursor = document.body.style.cursor;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    function move(moveEvent: PointerEvent) {
      latest = clampSidebarWidth(startWidth + moveEvent.clientX - startX);
      setSidebarWidth(latest);
    }
    function up() {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      document.body.style.cursor = previousCursor;
      document.body.style.userSelect = "";
      try {
        window.localStorage.setItem(SIDEBAR_WIDTH_KEY, String(latest));
      } catch {
        // Ignore storage failures; the width still applies for this session.
      }
    }
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  function resetSidebarWidth() {
    setSidebarWidth(SIDEBAR_WIDTH_DEFAULT);
    try {
      window.localStorage.removeItem(SIDEBAR_WIDTH_KEY);
    } catch {
      // Ignore storage failures.
    }
  }

  function updateSidebar(next: SidebarState) {
    setSidebar(next);
    writeSidebarState(next);
    updatePreferences({ uiState: next });
  }

  return (
    <SidebarPrefsProvider>
    <TooltipProvider delayDuration={300}>
      <WorkspaceLive />
      <div className={cn("flex text-foreground", isSettings ? "h-dvh overflow-hidden bg-background md:h-auto md:min-h-screen md:overflow-visible" : "h-dvh overflow-hidden bg-sidebar md:h-screen")}>
        <OverlayScrim open={!isSettings && drawerOpen} label="Close menu" onClose={() => setDrawerOpen(false)} />
        {isSettings || (sidebarHidden && !narrow) ? null : (
        <OverlayPanel
          id="app-sidebar"
          testId="app-sidebar"
          open={drawerOpen}
          narrow={narrow}
          panelRef={panelRef}
          label="Workspace"
          className={cn("bg-sidebar", rail && "md:w-12")}
          style={rail ? undefined : { width: sidebarWidth }}
          onNavigate={() => setDrawerOpen(false)}
        >
          {rail ? null : (
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize sidebar"
              title="Drag to resize, double-click to reset"
              onPointerDown={startSidebarResize}
              onDoubleClick={resetSidebarWidth}
              className="absolute inset-y-0 -right-1 z-20 hidden w-2 cursor-col-resize md:block"
            />
          )}
          <WorkspaceMenu
            name={workspaceName}
            logoUrl={logoUrl}
            isAdmin={role === "admin"}
            rail={rail}
            onSearch={() => {
              setDrawerOpen(false);
              openCommandMenu();
            }}
            onCompose={() => {
              setDrawerOpen(false);
              requestCompose();
            }}
          />
          <Sidebar rail={rail} userId={userId} teams={teams} isAdmin={role === "admin"} state={sidebar} onChange={updateSidebar} inboxUnread={unread} reviewCount={reviewCount} />
          <div className={cn("border-t border-border/40 px-2 py-1.5", rail && "flex justify-center border-0 px-0 py-2")}>
            <DropdownMenu>
              <DropdownMenuTrigger className={cn("flex items-center gap-2 rounded-md text-left hover:bg-sidebar-accent", rail ? "p-1" : "h-8 w-full px-1.5")}>
                <Avatar className="h-5 w-5">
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
                <DropdownMenuItem onSelect={openShortcutsSheet}>
                  <Keyboard className="h-3.5 w-3.5" />
                  Keyboard shortcuts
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
          </div>
        </OverlayPanel>
        )}
        {isSettings ? (
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">{children}</div>
        ) : (
          <main className={cn("flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-background [&_.min-h-screen]:min-h-full", "md:my-2 md:mr-2 md:rounded-lg md:border md:border-border/60 md:shadow-[0_1px_2px_rgba(0,0,0,0.3)]", sidebarHidden && "md:ml-2")}>
            <MobileMenuBar openerRef={openerRef} open={drawerOpen} controls="app-sidebar" title={workspaceName} onOpen={() => setDrawerOpen(true)} />
            <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto">{children}</div>
          </main>
        )}
      </div>
      <ShortcutsProvider actorName={displayName} />
      <CustomizeSidebarDialog />
    </TooltipProvider>
    </SidebarPrefsProvider>
  );
}
