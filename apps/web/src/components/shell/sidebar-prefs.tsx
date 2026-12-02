"use client";

import { Bot, Box, FileText, Inbox, Layers, Orbit, Repeat, Sparkles, UserRound, Workflow, type LucideIcon } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

export const SIDEBAR_PREFS_KEY = "cline:sidebar-prefs:v1";

export type SidebarVisibility = "always" | "badged" | "hidden";
export type SidebarBadgeStyle = "count" | "dot" | "none";
export type SidebarSectionId = "personal" | "workspace";

export type SidebarItemDef = {
  id: string;
  label: string;
  href: string;
  icon: LucideIcon;
  section: SidebarSectionId;
};

/** Every top-level item of the main sidebar, in its default order. */
export const SIDEBAR_ITEMS: SidebarItemDef[] = [
  { id: "pulse", label: "Pulse", href: "/pulse", icon: Sparkles, section: "personal" },
  { id: "inbox", label: "Inbox", href: "/inbox", icon: Inbox, section: "personal" },
  { id: "my-issues", label: "My issues", href: "/my-issues", icon: UserRound, section: "personal" },
  { id: "reviews", label: "Reviews", href: "/reviews", icon: Orbit, section: "personal" },
  { id: "docs", label: "Documents", href: "/docs", icon: FileText, section: "personal" },
  { id: "agent", label: "Agent", href: "/agent", icon: Bot, section: "personal" },
  { id: "projects", label: "Projects", href: "/projects", icon: Box, section: "workspace" },
  { id: "views", label: "Views", href: "/views", icon: Layers, section: "workspace" },
  { id: "automations", label: "Automations", href: "/automations", icon: Workflow, section: "workspace" },
  { id: "initiatives", label: "Initiatives", href: "/initiatives", icon: Orbit, section: "workspace" },
  { id: "cycles", label: "Cycles", href: "/cycles", icon: Repeat, section: "workspace" },
];

export const SIDEBAR_ITEM_BY_ID: Record<string, SidebarItemDef> = Object.fromEntries(SIDEBAR_ITEMS.map((item) => [item.id, item]));

export type SidebarPrefs = {
  badgeStyle: SidebarBadgeStyle;
  order: Record<SidebarSectionId, string[]>;
  visibility: Record<string, SidebarVisibility>;
};

export function defaultSidebarPrefs(): SidebarPrefs {
  return {
    badgeStyle: "count",
    order: {
      personal: SIDEBAR_ITEMS.filter((item) => item.section === "personal").map((item) => item.id),
      workspace: SIDEBAR_ITEMS.filter((item) => item.section === "workspace").map((item) => item.id),
    },
    visibility: Object.fromEntries(SIDEBAR_ITEMS.map((item) => [item.id, "always" as SidebarVisibility])),
  };
}

function orderFor(section: SidebarSectionId, stored: unknown): string[] {
  const known = SIDEBAR_ITEMS.filter((item) => item.section === section).map((item) => item.id);
  const kept = Array.isArray(stored) ? stored.filter((id): id is string => typeof id === "string" && known.includes(id)) : [];
  const unique = kept.filter((id, index) => kept.indexOf(id) === index);
  return [...unique, ...known.filter((id) => !unique.includes(id))];
}

/** Merge whatever was stored with the current item list so new/removed items never break the sidebar. */
export function sanitizeSidebarPrefs(raw: unknown): SidebarPrefs {
  const base = defaultSidebarPrefs();
  if (!raw || typeof raw !== "object") return base;
  const value = raw as Partial<{ badgeStyle: unknown; order: Record<string, unknown>; visibility: Record<string, unknown> }>;
  const badgeStyle: SidebarBadgeStyle = value.badgeStyle === "dot" || value.badgeStyle === "none" || value.badgeStyle === "count" ? value.badgeStyle : "count";
  const visibility = { ...base.visibility };
  for (const id of Object.keys(visibility)) {
    const stored = value.visibility?.[id];
    if (stored === "always" || stored === "badged" || stored === "hidden") visibility[id] = stored;
  }
  return {
    badgeStyle,
    order: { personal: orderFor("personal", value.order?.personal), workspace: orderFor("workspace", value.order?.workspace) },
    visibility,
  };
}

type SidebarPrefsContextValue = {
  prefs: SidebarPrefs;
  hydrated: boolean;
  setBadgeStyle: (style: SidebarBadgeStyle) => void;
  setVisibility: (id: string, visibility: SidebarVisibility) => void;
  reorder: (section: SidebarSectionId, id: string, beforeId: string | null) => void;
  reset: () => void;
  customizeOpen: boolean;
  openCustomize: () => void;
  closeCustomize: () => void;
  setCustomizeOpen: (open: boolean) => void;
};

const SidebarPrefsContext = createContext<SidebarPrefsContextValue | null>(null);

export function SidebarPrefsProvider({ children }: { children: ReactNode }) {
  // Server and first client render both use the defaults; stored prefs are applied after mount (no hydration mismatch).
  const [prefs, setPrefs] = useState<SidebarPrefs>(defaultSidebarPrefs);
  const [hydrated, setHydrated] = useState(false);
  const [customizeOpen, setCustomizeOpen] = useState(false);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(SIDEBAR_PREFS_KEY);
      if (raw) setPrefs(sanitizeSidebarPrefs(JSON.parse(raw)));
    } catch {
      // Corrupt storage falls back to the defaults.
    }
    setHydrated(true);
    function onStorage(event: StorageEvent) {
      if (event.key !== SIDEBAR_PREFS_KEY) return;
      try {
        setPrefs(event.newValue ? sanitizeSidebarPrefs(JSON.parse(event.newValue)) : defaultSidebarPrefs());
      } catch {
        setPrefs(defaultSidebarPrefs());
      }
    }
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const commit = useCallback((update: (current: SidebarPrefs) => SidebarPrefs) => {
    setPrefs((current) => {
      const next = update(current);
      try {
        window.localStorage.setItem(SIDEBAR_PREFS_KEY, JSON.stringify(next));
      } catch {
        // Private mode or full storage: keep the in-memory change.
      }
      return next;
    });
  }, []);

  const value = useMemo<SidebarPrefsContextValue>(
    () => ({
      prefs,
      hydrated,
      setBadgeStyle: (badgeStyle) => commit((current) => ({ ...current, badgeStyle })),
      setVisibility: (id, visibility) => commit((current) => ({ ...current, visibility: { ...current.visibility, [id]: visibility } })),
      reorder: (section, id, beforeId) =>
        commit((current) => {
          const without = current.order[section].filter((entry) => entry !== id);
          const index = beforeId ? without.indexOf(beforeId) : -1;
          if (index === -1) without.push(id);
          else without.splice(index, 0, id);
          return { ...current, order: { ...current.order, [section]: without } };
        }),
      reset: () => commit(() => defaultSidebarPrefs()),
      customizeOpen,
      openCustomize: () => setCustomizeOpen(true),
      closeCustomize: () => setCustomizeOpen(false),
      setCustomizeOpen,
    }),
    [prefs, hydrated, customizeOpen, commit],
  );

  return <SidebarPrefsContext.Provider value={value}>{children}</SidebarPrefsContext.Provider>;
}

export function useSidebarPrefs(): SidebarPrefsContextValue {
  const value = useContext(SidebarPrefsContext);
  if (!value) throw new Error("useSidebarPrefs must be used inside SidebarPrefsProvider");
  return value;
}

/** Whether an item should render in the sidebar given its visibility and (optional) unread badge. */
export function isItemShown(visibility: SidebarVisibility, badge = 0): boolean {
  if (visibility === "always") return true;
  if (visibility === "badged") return badge > 0;
  return false;
}
