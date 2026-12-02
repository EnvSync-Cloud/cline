"use client";

import { TimeZoneField } from "@/components/settings/time-zone-field";
import { setNotificationPrefAction, updateNotificationSettingsAction } from "@/lib/actions";
import { DIGEST_FREQUENCIES, NOTIFICATION_EVENTS, type DigestFrequency, type NotificationEvent } from "@cline/config";
import type { NotificationPrefRecord, NotificationSettingsRecord } from "@cline/db";
import { FormRow, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Switch, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, toast } from "@cline/ui";
import { useState } from "react";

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

  return (
    <div className="mx-auto w-full max-w-[680px] px-8 py-10">
      <h1 className="text-[22px] font-semibold tracking-tight text-foreground">Notifications</h1>
      <p className="mt-1 text-[13px] text-muted-foreground">Choose a channel per event. Delivery starts in a later phase. Slack webhooks stay hidden until they can be encrypted.</p>
      <Table className="mt-6">
        <TableHeader>
          <TableRow>
            <TableHead>Event</TableHead>
            <TableHead>In-app</TableHead>
            <TableHead>Email</TableHead>
            <TableHead>Slack</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {prefs.map((pref) => (
            <TableRow key={pref.eventType}>
              <TableCell>{EVENT_LABELS[pref.eventType]}</TableCell>
              {(["inApp", "email", "slack"] as const).map((channel) => (
                <TableCell key={channel}>
                  <Switch checked={pref[channel]} disabled={pending} label={`${EVENT_LABELS[pref.eventType]} ${channel}`} onCheckedChange={(checked) => void setChannel(pref.eventType, channel, checked)} />
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <div className="mt-8">
        <FormRow label="Quiet hours" description="Hold delivery until the window ends.">
          <Switch checked={settings.quietHoursEnabled} disabled={pending} label="Quiet hours" onCheckedChange={(checked) => void saveSettings({ quietHoursEnabled: checked })} />
        </FormRow>
        <FormRow label="Quiet hours start">
          <input
            type="time"
            value={clock(settings.quietStart)}
            disabled={pending || !settings.quietHoursEnabled}
            className="h-8 rounded-md border border-border bg-card px-2 text-xs"
            onChange={(event) => void saveSettings({ quietStart: event.target.value || null })}
          />
        </FormRow>
        <FormRow label="Quiet hours end">
          <input
            type="time"
            value={clock(settings.quietEnd)}
            disabled={pending || !settings.quietHoursEnabled}
            className="h-8 rounded-md border border-border bg-card px-2 text-xs"
            onChange={(event) => void saveSettings({ quietEnd: event.target.value || null })}
          />
        </FormRow>
        <FormRow label="Quiet hours time zone">
          <TimeZoneField value={settings.quietTz ?? ""} allowEmpty disabled={pending || !settings.quietHoursEnabled} onChange={(value) => void saveSettings({ quietTz: value || null })} />
        </FormRow>
        <FormRow label="Digest" description="Batch email instead of sending each event. Delivery is later.">
          <Select value={settings.digest} disabled={pending} onValueChange={(value) => void saveSettings({ digest: value as DigestFrequency })}>
            <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
            <SelectContent>
              {DIGEST_FREQUENCIES.map((item) => <SelectItem key={item} value={item}>{DIGEST_LABELS[item]}</SelectItem>)}
            </SelectContent>
          </Select>
        </FormRow>
        <FormRow label="Digest hour" description="Hour in the quiet-hours time zone, or the workspace zone.">
          <Select value={String(settings.digestHour)} disabled={pending || settings.digest === "off"} onValueChange={(value) => void saveSettings({ digestHour: Number(value) })}>
            <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
            <SelectContent>
              {Array.from({ length: 24 }, (_, hour) => (
                <SelectItem key={hour} value={String(hour)}>{`${String(hour).padStart(2, "0")}:00`}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormRow>
      </div>
    </div>
  );
}