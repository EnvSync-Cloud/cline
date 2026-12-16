"use client";

import { MobileMenuBar, OverlayPanel, OverlayScrim, useOverlayDrawer } from "@/components/shell/overlay-drawer";
import type { ReactNode } from "react";
import { SettingsNav, type SettingsNavTeam } from "./settings-nav";

export function SettingsFrame({ isAdmin, teams, children }: { isAdmin: boolean; teams: SettingsNavTeam[]; children: ReactNode }) {
  const { narrow, open, setOpen, panelRef, openerRef } = useOverlayDrawer();
  return (
    <div className="flex h-full min-h-0 overflow-hidden bg-surface-base md:h-screen">
      <OverlayScrim open={open} label="Close settings menu" onClose={() => setOpen(false)} />
      <OverlayPanel
        id="settings-nav"
        open={open}
        narrow={narrow}
        panelRef={panelRef}
        label="Settings"
        className="w-[244px] bg-surface-base"
        onNavigate={() => setOpen(false)}
      >
        <SettingsNav isAdmin={isAdmin} teams={teams} />
      </OverlayPanel>
      <main className="flex min-w-0 flex-1 flex-col overflow-hidden bg-surface-panel md:m-2 md:ml-0 md:rounded-lg md:border md:border-white/[0.06] md:shadow-[0_1px_2px_rgba(0,0,0,0.3)]">
        <MobileMenuBar
          openerRef={openerRef}
          open={open}
          controls="settings-nav"
          title="Settings"
          label="Open settings menu"
          onOpen={() => setOpen(true)}
          className="border-white/[0.06] bg-surface-panel"
        />
        <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
      </main>
    </div>
  );
}
