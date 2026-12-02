"use client";

import { TimeZoneField } from "@/components/settings/time-zone-field";
import { setNotificationPrefAction, updateNotificationSettingsAction } from "@/lib/actions";
import { DIGEST_FREQUENCIES, NOTIFICATION_EVENTS, type DigestFrequency, type NotificationEvent } from "@cline/config";
import type { NotificationPrefRecord, NotificationSettingsRecord } from "@cline/db";
import { cn, toast } from "@cline/ui";
import { Bell, ChevronRight, Mail, Slack, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { SettingsPage, SettingsRow, SettingsSection, SettingsSwitch, settingsInputClass } from "./settings-card";
import { RowSelect } from "./settings-kit";

type Channel = "inApp" | "email" | "slack";
const CHANNELS: { key: Channel; label: string; icon: LucideIcon; hint: string }[] = [
  { key: "inApp", label: "Inbox", icon: Bell, hint: "Notifications in your Cline inbox" },
  { key: "email", label: "Email", icon: Mail, hint: "Sent to your account email" },
  { key: "slack", label: "Slack", icon: Slack, hint: "Direct messages from the Cline Slack app" },
];

const EVENT_LABELS: Record<NotificationEvent, string> = {
  mention: "Mentions",
  assignment: "Assignments",
  status_change: "Status changes",
  comment: "Comments",
  project_update: "Project updates",
  announcement: "Announcements",
  due_date: "Due dates",
  pr_review: "PR reviews",
  team_update: "Team updates",
};

const DIGEST_LABELS: Record<DigestFrequency, string> = { off: "Off", daily: "Daily", weekly: "Weekly" };

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : "Could not save.";
}

function clock(value: string | null): string {
  return value ? value.slice(0, 5) : "";
}

export function NotificationsForm({
  initialPrefs,
  initialSettings,
}: {
  initialPrefs: NotificationPrefRecord[];
  initialSettings: NotificationSettingsRecord;
}) {
  const [prefs, setPrefs] = useState(initialPrefs);
  const [settings, setSettings] = useState(initialSettings);
  const [pending, setPending] = useState(false);

  async function setChannel(eventType: NotificationEvent, channel: "inApp" | "email" | "slack", checked: boolean) {
    const previous = prefs;
    setPrefs((current) => current.map((item) => (item.eventType === eventType ? { ...item, [channel]: checked } : item)));
    setPending(true);
    try {
      await setNotificationPrefAction({ eventType, [channel]: checked });
      toast("Saved");
    } catch (error) {
      setPrefs(previous);
      toast("Could not save", messageOf(error));
    } finally {
      setPending(false);
    }
  }

  async function saveSettings(patch: Partial<NotificationSettingsRecord>, ok = "Saved") {
    const previous = settings;
    const next = { ...settings, ...patch };
    setSettings(next);
    setPending(true);
    try {
      const saved = await updateNotificationSettingsAction({
        quietHoursEnabled: next.quietHoursEnabled,
        quietStart: next.quietStart,
        quietEnd: next.quietEnd,
        quietTz: next.quietTz,
        digest: next.digest,
        digestHour: next.digestHour,
      });
      setSettings(saved);
      toast(ok);
    } catch (error) {
      setSettings(previous);
      toast("Could not save", messageOf(error));
    } finally {
      setPending(false);
    }
  }

  const [open, setOpen] = useState<Channel | null>(null);

  async function setAll(channel: Channel, checked: boolean) {
    for (const pref of prefs) if (pref[channel] !== checked) await setChannel(pref.eventType, channel, checked);
  }

  return (
    <SettingsPage title="Notifications" description="Choose where you hear about the work that matters to you.">
      <SettingsSection title="Notification channels" description="Pick which events reach each channel.">
        {CHANNELS.map(({ key, label, icon: Icon, hint }) => {
          const on = prefs.filter((pref) => pref[key]).length;
          const expanded = open === key;
          return (
            <div key={key}>
              <button type="button" onClick={() => setOpen(expanded ? null : key)} aria-expanded={expanded} className="flex min-h-[56px] w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-white/[0.02]">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-line-strong bg-surface-hover text-ink-muted">
                  <Icon className="h-4 w-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-medium text-ink">{label}</span>
                  <span className="mt-0.5 flex items-center gap-1.5 text-[12px] text-ink-muted">
                    <span className="h-1.5 w-1.5 rounded-full" style={{ background: on ? "#4cb782" : "hsl(var(--ink-faint))" }} />
                    {on ? (on === prefs.length ? "Enabled" : `Enabled for ${on} of ${prefs.length} events`) : "Disabled"}
                  </span>
                </span>
                <ChevronRight className={cn("h-4 w-4 text-ink-faint transition-transform", expanded ? "rotate-90" : "")} />
              </button>
              {expanded ? (
                <div className="border-t border-surface-hover bg-surface-panel pb-1">
                  <div className="flex h-[40px] items-center justify-between px-4 pl-[60px]">
                    <span className="text-[12px] text-ink-faint">{hint}</span>
                    <SettingsSwitch label={`All ${label} notifications`} checked={on === prefs.length} disabled={pending} onCheckedChange={(checked) => void setAll(key, checked)} />
                  </div>
                  {prefs.map((pref) => (
                    <div key={pref.eventType} className="flex h-[36px] items-center justify-between px-4 pl-[60px]">
                      <span className="text-[13px] text-ink">{EVENT_LABELS[pref.eventType]}</span>
                      <SettingsSwitch label={`${EVENT_LABELS[pref.eventType]} ${label}`} checked={pref[key]} disabled={pending} onCheckedChange={(checked) => void setChannel(pref.eventType, key, checked)} />
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          );
        })}
      </SettingsSection>

      <SettingsSection title="Quiet hours" description="Hold delivery until the window ends.">
        <SettingsRow label="Enable quiet hours">
          <SettingsSwitch checked={settings.quietHoursEnabled} disabled={pending} label="Quiet hours" onCheckedChange={(checked) => void saveSettings({ quietHoursEnabled: checked })} />
        </SettingsRow>
        {settings.quietHoursEnabled ? (
          <>
            <SettingsRow label="Window" description="Start and end time">
              <input type="time" value={clock(settings.quietStart)} disabled={pending} aria-label="Quiet hours start" className={cn(settingsInputClass, "w-[104px] [color-scheme:dark]")} onChange={(event) => void saveSettings({ quietStart: event.target.value || null })} />
              <span className="text-[12px] text-ink-faint">to</span>
              <input type="time" value={clock(settings.quietEnd)} disabled={pending} aria-label="Quiet hours end" className={cn(settingsInputClass, "w-[104px] [color-scheme:dark]")} onChange={(event) => void saveSettings({ quietEnd: event.target.value || null })} />
            </SettingsRow>
            <SettingsRow label="Time zone">
              <TimeZoneField value={settings.quietTz ?? ""} allowEmpty disabled={pending} onChange={(value) => void saveSettings({ quietTz: value || null })} />
            </SettingsRow>
          </>
        ) : null}
      </SettingsSection>

      <SettingsSection title="Email digest" description="Batch email into one summary instead of sending each event.">
        <SettingsRow label="Frequency">
          <RowSelect label="Digest frequency" value={settings.digest} options={DIGEST_FREQUENCIES.map((item) => ({ value: item, label: DIGEST_LABELS[item] }))} onChange={(value) => void saveSettings({ digest: value as DigestFrequency })} />
        </SettingsRow>
        {settings.digest !== "off" ? (
          <SettingsRow label="Delivery hour" description="In the quiet-hours time zone, or the workspace zone">
            <RowSelect
              label="Digest hour"
              value={String(settings.digestHour)}
              options={Array.from({ length: 24 }, (_, hour) => ({ value: String(hour), label: `${String(hour).padStart(2, "0")}:00` }))}
              onChange={(value) => void saveSettings({ digestHour: Number(value) })}
            />
          </SettingsRow>
        ) : null}
      </SettingsSection>
    </SettingsPage>
  );
}
