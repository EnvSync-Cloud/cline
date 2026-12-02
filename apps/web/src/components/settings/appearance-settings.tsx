"use client";

import { usePreferences } from "@/components/providers/preferences-provider";
import { THEMES, themeIdFromUnknown, type ThemeSwatches } from "@/lib/themes";
import { cn } from "@cline/ui";
import { Check } from "lucide-react";
import { SettingsPage, SettingsRow, SettingsSection } from "./settings-card";

function ThemePreview({ swatches }: { swatches: ThemeSwatches }) {
  return (
    <div className="overflow-hidden rounded-[6px] border" style={{ background: swatches.base, borderColor: swatches.line }}>
      <div className="flex h-[88px]">
        <div className="flex w-9 shrink-0 flex-col gap-1.5 px-1.5 pt-2" style={{ background: swatches.base, boxShadow: `inset -1px 0 0 ${swatches.line}` }}>
          <span className="h-1.5 w-4 rounded-[2px]" style={{ background: swatches.accent }} />
          <span className="h-1 w-5 rounded-[2px]" style={{ background: swatches.ink, opacity: 0.45 }} />
          <span className="h-1 w-4 rounded-[2px]" style={{ background: swatches.ink, opacity: 0.28 }} />
          <span className="h-1 w-5 rounded-[2px]" style={{ background: swatches.ink, opacity: 0.28 }} />
        </div>
        <div className="min-w-0 flex-1" style={{ background: swatches.panel }}>
          <div className="h-5" style={{ background: swatches.raised, boxShadow: `inset 0 -1px 0 ${swatches.line}` }} />
          <div className="flex flex-col gap-1.5 px-2.5 pt-2">
            <span className="h-1.5 w-[72%] rounded-[2px]" style={{ background: swatches.ink, opacity: 0.9 }} />
            <span className="h-1.5 w-[48%] rounded-[2px]" style={{ background: swatches.ink, opacity: 0.35 }} />
            <span className="h-1.5 w-[60%] rounded-[2px]" style={{ background: swatches.ink, opacity: 0.35 }} />
          </div>
        </div>
      </div>
    </div>
  );
}

export function AppearanceSettings() {
  const { preferences, setTheme } = usePreferences();
  const active = themeIdFromUnknown(preferences.uiState.theme);

  return (
    <SettingsPage title="Appearance" description="Choose an interface theme. It applies immediately and saves to your account.">
      <section>
        <div className="mb-2 px-0.5">
          <h2 className="text-[13px] font-medium text-foreground">Interface theme</h2>
          <p className="mt-0.5 text-[12px] text-muted-foreground">Four dark palettes. The indigo accent stays the same.</p>
        </div>
        <div className="grid grid-cols-2 gap-3" role="group" aria-label="Interface theme">
          {THEMES.map((theme) => {
            const selected = theme.id === active;
            return (
              <button
                key={theme.id}
                type="button"
                data-theme-card={theme.id}
                aria-pressed={selected}
                onClick={() => setTheme(theme.id)}
                className={cn(
                  "relative rounded-[8px] border bg-surface-panel p-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                  selected ? "border-primary ring-2 ring-primary" : "border-line hover:border-line-strong",
                )}
              >
                <ThemePreview swatches={theme.swatches} />
                <div className="mt-2 px-0.5 pr-5">
                  <div className="text-[13px] font-medium text-ink">{theme.name}</div>
                  <p className="mt-0.5 text-[12px] leading-snug text-ink-muted">{theme.description}</p>
                </div>
                {selected ? (
                  <span className="absolute right-3 top-3 flex h-4 w-4 items-center justify-center rounded-full bg-primary text-primary-foreground">
                    <Check className="h-3 w-3" strokeWidth={3} />
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </section>
      <SettingsSection title="Accent and density">
        <SettingsRow label="Accent" description="Focus, selection, and the active theme ring">
          <span className="inline-flex items-center gap-2 text-[13px] text-ink-muted">
            <span className="h-3 w-3 rounded-full bg-primary" />
            Indigo
          </span>
        </SettingsRow>
        <SettingsRow label="Density" description="Interface type stays at 13px with compact rows">
          <span className="text-[13px] text-ink-muted">Compact</span>
        </SettingsRow>
      </SettingsSection>
    </SettingsPage>
  );
}
