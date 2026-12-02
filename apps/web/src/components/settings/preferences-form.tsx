"use client";

import { usePreferences } from "@/components/providers/preferences-provider";
import { themeIdFromUnknown, THEMES } from "@/lib/themes";
import {
  COMMENT_SEND_KEYS,
  DIAGRAM_STYLES,
  DISPLAY_NAME_MODES,
  FONT_SIZES,
  HOME_VIEWS,
  type CommentSendKey,
  type DiagramStyle,
  type DisplayNameMode,
  type FontSize,
  type HomeView,
} from "@cline/config";
import { useSidebarPrefs } from "@/components/shell/sidebar-prefs";
import { toast } from "@cline/ui";
import Link from "next/link";
import { SettingsPage, SettingsRow, SettingsSection, SettingsSwitch } from "./settings-card";
import { RowSelect, settingsGhostButtonClass } from "./settings-kit";

const HOME_LABELS: Record<HomeView, string> = {
  my_issues: "My issues",
  inbox: "Inbox",
  active_team: "Active team",
  projects: "Projects",
  docs: "Documents",
  pulse: "Pulse",
};

const NAME_LABELS: Record<DisplayNameMode, string> = { full: "Full name", first: "First name" };
const DAY_LABELS: Record<string, string> = { "0": "Sunday", "1": "Monday", "6": "Saturday" };
const SEND_LABELS: Record<CommentSendKey, string> = { enter: "Enter", shift_enter: "Shift+Enter", cmd_enter: "Cmd+Enter" };
const FONT_LABELS: Record<FontSize, string> = { small: "Small", default: "Default", large: "Large" };
const DIAGRAM_LABELS: Record<DiagramStyle, string> = { mermaid: "Mermaid", uml: "UML" };

export function PreferencesForm() {
  const { preferences, updatePreferences } = usePreferences();

  function save(patch: Parameters<typeof updatePreferences>[0], label = "Saved") {
    updatePreferences(patch);
    toast(label);
  }

  const { openCustomize } = useSidebarPrefs();
  const opts = <T extends string>(values: readonly T[], labels: Record<T, string>) => values.map((value) => ({ value, label: labels[value] }));
  const themeName = THEMES.find((theme) => theme.id === themeIdFromUnknown(preferences.uiState.theme))?.name ?? "Linear Dark";

  return (
    <SettingsPage title="Preferences" description="How Cline looks and how you write. Changes save immediately.">
      <SettingsSection title="General">
        <SettingsRow label="Default home view" description="Where / sends you">
          <RowSelect label="Default home view" value={preferences.defaultHomeView} options={opts(HOME_VIEWS, HOME_LABELS)} onChange={(value) => save({ defaultHomeView: value as HomeView })} />
        </SettingsRow>
        <SettingsRow label="Display names" description="Full name or first name, everywhere names appear">
          <RowSelect label="Display names" value={preferences.displayNameMode} options={opts(DISPLAY_NAME_MODES, NAME_LABELS)} onChange={(value) => save({ displayNameMode: value as DisplayNameMode })} />
        </SettingsRow>
        <SettingsRow label="First day of the week" description="Used by date pickers">
          <RowSelect label="First day of the week" value={String(preferences.firstDayOfWeek)} options={(["0", "1", "6"] as const).map((day) => ({ value: day, label: DAY_LABELS[day] }))} onChange={(value) => save({ firstDayOfWeek: Number(value) as 0 | 1 | 6 })} />
        </SettingsRow>
        <SettingsRow label="Convert text emoticons into emojis" description=":) becomes an emoji in comments and descriptions">
          <SettingsSwitch checked={preferences.convertEmoticons} label="Convert emoticons" onCheckedChange={(checked) => save({ convertEmoticons: checked })} />
        </SettingsRow>
        <SettingsRow label="Send comments on" description="Which key posts a comment">
          <RowSelect label="Send comments on" value={preferences.commentSendKey} options={opts(COMMENT_SEND_KEYS, SEND_LABELS)} onChange={(value) => save({ commentSendKey: value as CommentSendKey })} />
        </SettingsRow>
      </SettingsSection>

      <SettingsSection title="Interface and theme">
        <SettingsRow label="App sidebar" description="Order, visibility and badges of sidebar items">
          <button type="button" className={settingsGhostButtonClass} onClick={openCustomize}>
            Customize
          </button>
        </SettingsRow>
        <SettingsRow label="Font size">
          <RowSelect label="Font size" value={preferences.fontSize} options={opts(FONT_SIZES, FONT_LABELS)} onChange={(value) => save({ fontSize: value as FontSize })} />
        </SettingsRow>
        <SettingsRow label="Use pointer cursors" description="Show a hand cursor over interactive elements">
          <SettingsSwitch checked={preferences.pointerCursors} label="Pointer cursors" onCheckedChange={(checked) => save({ pointerCursors: checked })} />
        </SettingsRow>
        <SettingsRow label="Underline links" description="Underline links in descriptions and comments">
          <SettingsSwitch checked={preferences.underlineLinks} label="Underline links" onCheckedChange={(checked) => save({ underlineLinks: checked })} />
        </SettingsRow>
        <SettingsRow label="Disable animated images & emoji" description="Holds animated emoji on the first frame">
          <SettingsSwitch checked={preferences.disableAnimated} label="Disable animation" onCheckedChange={(checked) => save({ disableAnimated: checked })} />
        </SettingsRow>
        <SettingsRow label="Interface theme" description="Color palette for the whole app">
          <Link href="/settings/account/appearance" className={settingsGhostButtonClass}>
            {themeName}
          </Link>
        </SettingsRow>
        <SettingsRow label="Diagram style" description="Mermaid color, or a strict UML look">
          <RowSelect label="Diagram style" value={preferences.diagramStyle} options={opts(DIAGRAM_STYLES, DIAGRAM_LABELS)} onChange={(value) => save({ diagramStyle: value as DiagramStyle })} />
        </SettingsRow>
      </SettingsSection>
    </SettingsPage>
  );
}
