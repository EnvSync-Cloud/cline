"use client";

import { cropLogoToPng } from "@/lib/crop-logo";
import { clearWorkspaceLogoAction, setWorkspaceLogoAction, updateWorkspaceAction } from "@/lib/actions";
import { APPROVED_EVENT_TYPES, WORKSPACE_MEDIA_OWNER_ID } from "@cline/config";
import type { WorkspaceSettingsRecord } from "@cline/db";
import { Button, Checkbox, FormRow, Input, Label, Switch, toast } from "@cline/ui";
import { useMemo, useState } from "react";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : "Could not save.";
}

export function WorkspaceForm({ settings, logoUrl }: { settings: WorkspaceSettingsRecord; logoUrl: string | null }) {
  const zones = useMemo(() => Intl.supportedValuesOf("timeZone"), []);
  const [name, setName] = useState(settings.name);
  const [timezone, setTimezone] = useState(settings.timezone);
  const [zoneQuery, setZoneQuery] = useState("");
  const [month, setMonth] = useState(String(settings.fiscalYearStartMonth));
  const [domains, setDomains] = useState(settings.allowedEmailDomains);
  const [domainDraft, setDomainDraft] = useState("");
  const [restrict, setRestrict] = useState(settings.domainPolicy === "restrict_invites");
  const [events, setEvents] = useState(settings.approvedEvents);
  const [announcements, setAnnouncements] = useState(settings.announcementChannelEnabled);
  const [logo, setLogo] = useState(logoUrl);
  const [pending, setPending] = useState(false);

  const zoneMatches = zones.filter((zone) => zone.toLowerCase().includes(zoneQuery.toLowerCase())).slice(0, 8);

  async function save(patch: Parameters<typeof updateWorkspaceAction>[0], ok = "Workspace updated") {
    setPending(true);
    try {
      await updateWorkspaceAction(patch);
      toast(ok);
    } catch (error) {
      toast("Could not save", messageOf(error));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-2xl px-8 py-8">
      <h1 className="text-sm font-medium">Workspace</h1>
      <p className="mt-1 text-xs text-muted-foreground">Name, logo, calendar, and who can be invited.</p>

      <div className="mt-6 flex items-center gap-4">
        <div className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-md border border-border bg-secondary text-sm">
          {logo ? <img src={logo} alt="" className="h-full w-full object-cover" /> : name.slice(0, 2).toUpperCase()}
        </div>
        <div className="flex flex-col gap-2">
          <Label className="text-xs text-muted-foreground">Logo, cropped to 256×256</Label>
          <div className="flex gap-2">
            <Input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              className="max-w-xs text-xs"
              disabled={pending}
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (!file) return;
                setPending(true);
                void (async () => {
                  try {
                    const blob = await cropLogoToPng(file);
                    const presign = await fetch("/api/uploads/presign", {
                      method: "POST",
                      headers: { "content-type": "application/json" },
                      body: JSON.stringify({
                        contentType: "image/png",
                        ownerType: "workspace",
                        ownerId: WORKSPACE_MEDIA_OWNER_ID,
                        byteSize: blob.size,
                        fileName: "logo.png",
                      }),
                    });
                    const body = (await presign.json()) as { id?: string; uploadUrl?: string; headers?: Record<string, string>; error?: string };
                    if (!presign.ok || !body.id || !body.uploadUrl) throw new Error(body.error ?? "Could not prepare the upload.");
                    const uploaded = await fetch(body.uploadUrl, { method: "PUT", headers: body.headers ?? { "content-type": "image/png" }, body: blob });
                    if (!uploaded.ok) throw new Error("The logo upload was rejected.");
                    await setWorkspaceLogoAction(body.id);
                    setLogo(`/api/media/${body.id}`);
                    toast("Logo updated");
                  } catch (error) {
                    toast("Could not update the logo", messageOf(error));
                  } finally {
                    setPending(false);
                  }
                })();
              }}
            />
            {logo ? (
              <Button
                type="button"
                variant="ghost"
                disabled={pending}
                onClick={() => {
                  setPending(true);
                  void clearWorkspaceLogoAction()
                    .then(() => {
                      setLogo(null);
                      toast("Logo removed");
                    })
                    .catch((error: unknown) => toast("Could not remove the logo", messageOf(error)))
                    .finally(() => setPending(false));
                }}
              >
                Remove
              </Button>
            ) : null}
          </div>
        </div>
      </div>

      <form
        className="mt-4"
        onSubmit={(event) => {
          event.preventDefault();
          void save({ name });
        }}
      >
        <FormRow label="Name" description="Shown in the sidebar. Admins can also edit it there.">
          <div className="flex gap-2">
            <Input value={name} onChange={(event) => setName(event.target.value)} className="w-48" maxLength={80} required />
            <Button type="submit" disabled={pending}>
              Save
            </Button>
          </div>
        </FormRow>
      </form>

      <FormRow label="Time zone" description="IANA zone used for workspace dates.">
        <div className="relative w-56">
          <Input
            value={zoneQuery || timezone}
            onChange={(event) => setZoneQuery(event.target.value)}
            onFocus={() => setZoneQuery(timezone)}
            aria-label="Time zone"
          />
          {zoneQuery ? (
            <div className="absolute z-10 mt-1 max-h-40 w-full overflow-auto rounded-md border border-border bg-popover p-1 shadow-lg">
              {zoneMatches.map((zone) => (
                <button
                  key={zone}
                  type="button"
                  className="block w-full rounded px-2 py-1 text-left text-xs hover:bg-accent"
                  onClick={() => {
                    setTimezone(zone);
                    setZoneQuery("");
                    void save({ timezone: zone });
                  }}
                >
                  {zone}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      </FormRow>

      <FormRow label="First month of fiscal year">
        <select
          className="h-8 rounded-md border border-border bg-card px-2 text-xs"
          value={month}
          onChange={(event) => {
            setMonth(event.target.value);
            void save({ fiscalYearStartMonth: Number(event.target.value) });
          }}
        >
          {MONTHS.map((label, index) => (
            <option key={label} value={String(index + 1)}>
              {label}
            </option>
          ))}
        </select>
      </FormRow>

      <div className="border-b border-border py-4">
        <div className="text-sm">Member onboarding</div>
        <p className="mt-1 text-xs text-muted-foreground">When the list is empty, every domain can be invited. A non-empty list allows exact domain matches only.</p>
        <div className="mt-3 flex gap-2">
          <Input
            value={domainDraft}
            placeholder="example.com"
            className="w-56"
            onChange={(event) => setDomainDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              event.preventDefault();
              const next = domainDraft.trim().toLowerCase().replace(/^@/, "");
              if (!next.includes(".")) return;
              const merged = [...new Set([...domains, next])];
              setDomains(merged);
              setDomainDraft("");
              void save({ allowedEmailDomains: merged });
            }}
          />
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              const next = domainDraft.trim().toLowerCase().replace(/^@/, "");
              if (!next.includes(".")) {
                toast("Enter a domain", "Use a name like example.com.");
                return;
              }
              const merged = [...new Set([...domains, next])];
              setDomains(merged);
              setDomainDraft("");
              void save({ allowedEmailDomains: merged });
            }}
          >
            Add domain
          </Button>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {domains.map((domain) => (
            <button
              key={domain}
              type="button"
              className="rounded-full border border-border px-2 py-0.5 text-xs"
              onClick={() => {
                const merged = domains.filter((item) => item !== domain);
                setDomains(merged);
                void save({ allowedEmailDomains: merged });
              }}
            >
              {domain} ×
            </button>
          ))}
        </div>
        <div className="mt-4 flex items-center justify-between gap-4">
          <p className="text-xs text-muted-foreground">Restrict invites to these domains</p>
          <Switch
            checked={restrict}
            label="Restrict invites to these domains"
            onCheckedChange={(checked) => {
              setRestrict(checked);
              void save({ domainPolicy: checked ? "restrict_invites" : "off" });
            }}
          />
        </div>
      </div>

      <div className="border-b border-border py-4">
        <div className="text-sm">Approved events</div>
        <p className="mt-1 max-w-md text-xs text-muted-foreground">External Discord and email fan-out. An empty list keeps the current channels. Audit rows are always stored.</p>
        <div className="mt-3 grid gap-2">
          {APPROVED_EVENT_TYPES.map((event) => (
            <label key={event} className="flex items-center gap-2 text-xs">
              <Checkbox
                checked={events.includes(event)}
                label={event}
                onCheckedChange={(checked) => {
                  const next = checked ? [...events, event] : events.filter((item) => item !== event);
                  setEvents(next);
                  void save({ approvedEvents: next });
                }}
              />
              {event}
            </label>
          ))}
        </div>
      </div>

      <FormRow label="Announcements" description="Workspace announcement channel. Delivery arrives in a later phase.">
        <Switch
          checked={announcements}
          label="Announcements"
          onCheckedChange={(checked) => {
            setAnnouncements(checked);
            void save({ announcementChannelEnabled: checked });
          }}
        />
      </FormRow>

      <div className="mt-8 rounded-md border border-destructive/40 p-4">
        <h2 className="text-sm text-destructive">Danger zone</h2>
        <div className="mt-3 flex flex-col gap-2 text-sm">
          <a className="text-foreground underline" href="/settings/administration/import-export">
            Export workspace data
          </a>
          <a className="text-foreground underline" href="/settings/administration/permissions">
            Transfer ownership
          </a>
        </div>
      </div>
    </div>
  );
}
