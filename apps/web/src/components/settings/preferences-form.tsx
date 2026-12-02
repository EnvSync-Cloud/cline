"use client";

import { usePreferences } from "@/components/providers/preferences-provider";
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
import { FormRow, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Switch, toast } from "@cline/ui";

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

  return (
    <div className="mx-auto w-full max-w-[680px] px-8 py-10">
      <h1 className="text-[22px] font-semibold tracking-tight text-foreground">Preferences</h1>
      <p className="mt-1 text-[13px] text-muted-foreground">How Cline looks and how you write. Changes save immediately.</p>
      <div className="mt-4">
        <FormRow label="Default home view" description="Where / sends you.">
          <Select value={preferences.defaultHomeView} onValueChange={(value) => save({ defaultHomeView: value as HomeView })}>
            <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
            <SelectContent>
              {HOME_VIEWS.map((view) => <SelectItem key={view} value={view}>{HOME_LABELS[view]}</SelectItem>)}
            </SelectContent>
          </Select>
        </FormRow>
        <FormRow label="Display names" description="Full name or first name, everywhere names appear.">
          <Select value={preferences.displayNameMode} onValueChange={(value) => save({ displayNameMode: value as DisplayNameMode })}>
            <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
            <SelectContent>
              {DISPLAY_NAME_MODES.map((mode) => <SelectItem key={mode} value={mode}>{NAME_LABELS[mode]}</SelectItem>)}
            </SelectContent>
          </Select>
        </FormRow>
        <FormRow label="First day of the week" description="Used by date inputs.">
          <Select value={String(preferences.firstDayOfWeek)} onValueChange={(value) => save({ firstDayOfWeek: Number(value) as 0 | 1 | 6 })}>
            <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
            <SelectContent>
              {(["0", "1", "6"] as const).map((day) => <SelectItem key={day} value={day}>{DAY_LABELS[day]}</SelectItem>)}
            </SelectContent>
          </Select>
        </FormRow>
        <FormRow label="Convert text emoticons into emojis" description=":) becomes a Twemoji in comments and descriptions.">
          <Switch checked={preferences.convertEmoticons} label="Convert emoticons" onCheckedChange={(checked) => save({ convertEmoticons: checked })} />
        </FormRow>
        <FormRow label="Send comments on" description="Which key posts a comment.">
          <Select value={preferences.commentSendKey} onValueChange={(value) => save({ commentSendKey: value as CommentSendKey })}>
            <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
            <SelectContent>
              {COMMENT_SEND_KEYS.map((key) => <SelectItem key={key} value={key}>{SEND_LABELS[key]}</SelectItem>)}
            </SelectContent>
          </Select>
        </FormRow>
        <FormRow label="Font size">
          <Select value={preferences.fontSize} onValueChange={(value) => save({ fontSize: value as FontSize })}>
            <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
            <SelectContent>
              {FONT_SIZES.map((size) => <SelectItem key={size} value={size}>{FONT_LABELS[size]}</SelectItem>)}
            </SelectContent>
          </Select>
        </FormRow>
        <FormRow label="Use pointer cursors">
          <Switch checked={preferences.pointerCursors} label="Pointer cursors" onCheckedChange={(checked) => save({ pointerCursors: checked })} />
        </FormRow>
        <FormRow label="Underline links">
          <Switch checked={preferences.underlineLinks} label="Underline links" onCheckedChange={(checked) => save({ underlineLinks: checked })} />
        </FormRow>
        <FormRow label="Disable animated images & emoji" description="Stops motion and holds animated emoji on the first frame.">
          <Switch checked={preferences.disableAnimated} label="Disable animation" onCheckedChange={(checked) => save({ disableAnimated: checked })} />
        </FormRow>
        <FormRow label="Interface theme" description="More themes coming soon">
          <Select value="dark" disabled>
            <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="dark">Dark</SelectItem>
            </SelectContent>
          </Select>
        </FormRow>
        <FormRow label="Diagram style" description="Mermaid color, or a strict UML look for diagram blocks.">
          <Select value={preferences.diagramStyle} onValueChange={(value) => save({ diagramStyle: value as DiagramStyle })}>
            <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
            <SelectContent>
              {DIAGRAM_STYLES.map((style) => <SelectItem key={style} value={style}>{DIAGRAM_LABELS[style]}</SelectItem>)}
            </SelectContent>
          </Select>
        </FormRow>
      </div>
    </div>
  );
}