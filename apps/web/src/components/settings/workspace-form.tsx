"use client";

import { cropLogoToPng } from "@/lib/crop-logo";
import { clearWorkspaceLogoAction, setWorkspaceLogoAction, updateWorkspaceAction } from "@/lib/actions";
import { APPROVED_EVENT_TYPES, WORKSPACE_MEDIA_OWNER_ID } from "@cline/config";
import type { WorkspaceSettingsRecord } from "@cline/db";
import { cn, toast } from "@cline/ui";
import { X } from "lucide-react";
import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import {
  SettingsCheck,
  SettingsPage,
  SettingsRow,
  SettingsSection,
  SettingsSelect,
  SettingsSwitch,
  settingsButtonClass,
  settingsDangerButtonClass,
  settingsInputClass,
  settingsPrimaryButtonClass,
} from "./settings-card";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const EVENT_COPY: Record<string, [string, string]> = {
  "issue.created": ["Issue created", "A new issue is filed"],
  "issue.state_changed": ["Issue status changed", "An issue moves to another status"],
  "project.status_changed": ["Project status changed", "A project moves to another status"],
  "project.update_created": ["Project update posted", "A new project update is published"],
  "member.invited": ["Member invited", "Someone is invited to the workspace"],
  "member.suspended": ["Member suspended", "A member loses access"],
  "webhook.github": ["GitHub activity", "Pushes, pull requests and reviews"],
  "webhook.betterstack": ["Better Stack alerts", "Incidents from Better Stack"],
};

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : "Could not save.";
}

function normalizeDomain(value: string): string {
  return value.trim().toLowerCase().replace(/^@/, "");
}

export function WorkspaceForm({ settings, logoUrl }: { settings: WorkspaceSettingsRecord; logoUrl: string | null }) {
  const zones = useMemo(() => Intl.supportedValuesOf("timeZone"), []);
  const [name, setName] = useState(settings.name);
  const [savedName, setSavedName] = useState(settings.name);
  const [timezone, setTimezone] = useState(settings.timezone);
  const [zoneQuery, setZoneQuery] = useState<string | null>(null);
  const [month, setMonth] = useState(String(settings.fiscalYearStartMonth));
  const [domains, setDomains] = useState(settings.allowedEmailDomains);
  const [domainDraft, setDomainDraft] = useState("");
  const [restrict, setRestrict] = useState(settings.domainPolicy === "restrict_invites");
  const [events, setEvents] = useState(settings.approvedEvents);
  const [announcements, setAnnouncements] = useState(settings.announcementChannelEnabled);
  const [logo, setLogo] = useState(logoUrl);
  const [pending, setPending] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const zoneMatches = zones.filter((zone) => zone.toLowerCase().includes((zoneQuery ?? "").trim().toLowerCase())).slice(0, 8);
  const dirty = name.trim() !== savedName && name.trim().length > 0;

  async function save(patch: Parameters<typeof updateWorkspaceAction>[0], ok = "Workspace updated") {
    setPending(true);
    try {
      await updateWorkspaceAction(patch);
      toast(ok);
      return true;
    } catch (error) {
      toast("Could not save", messageOf(error));
      return false;
    } finally {
      setPending(false);
    }
  }

  function uploadLogo(file: File) {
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
  }

  function addDomain() {
    const next = normalizeDomain(domainDraft);
    if (!next.includes(".")) {
      toast("Enter a domain", "Use a name like example.com.");
      return;
    }
    const merged = [...new Set([...domains, next])];
    setDomains(merged);
    setDomainDraft("");
    void save({ allowedEmailDomains: merged });
  }

  return (
    <SettingsPage title="Workspace" description="Manage your workspace name, logo, calendar and who can join.">
      <SettingsSection title="General">
        <SettingsRow label="Logo" description="Square image, cropped to 256×256.">
          <input
            ref={fileRef}
            type="file"
            hidden
            accept="image/png,image/jpeg,image/webp,image/gif"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) uploadLogo(file);
            }}
          />
          <button
            type="button"
            aria-label="Change logo"
            disabled={pending}
            onClick={() => fileRef.current?.click()}
            className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-[10px] border border-white/[0.09] bg-[#5e6ad2]/25 text-[13px] font-semibold text-foreground transition-opacity hover:opacity-80 disabled:opacity-50"
          >
            {logo ? <img src={logo} alt="" className="h-full w-full object-cover" /> : name.slice(0, 2).toUpperCase()}
          </button>
          <button type="button" disabled={pending} className={settingsButtonClass} onClick={() => fileRef.current?.click()}>
            Upload logo
          </button>
          {logo ? (
            <button
              type="button"
              disabled={pending}
              className="px-2 text-[13px] text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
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
            </button>
          ) : null}
        </SettingsRow>

        <SettingsRow label="Workspace name" description="Shown in the sidebar and in invite emails.">
          <form
            className="flex items-center gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (!dirty) return;
              void save({ name: name.trim() }).then((ok) => {
                if (ok) setSavedName(name.trim());
              });
            }}
          >
            <input value={name} onChange={(event) => setName(event.target.value)} className={cn(settingsInputClass, "w-52")} maxLength={80} required aria-label="Workspace name" />
            <button type="submit" disabled={pending || !dirty} className={dirty ? settingsPrimaryButtonClass : cn(settingsButtonClass, "text-muted-foreground")}>
              Save
            </button>
          </form>
        </SettingsRow>

        <SettingsRow label="Time zone" description="Used for workspace dates, cycles and digests.">
          <div className="relative w-60">
            <input
              value={zoneQuery ?? timezone}
              onChange={(event) => setZoneQuery(event.target.value)}
              onFocus={(event) => {
                setZoneQuery("");
                event.currentTarget.select();
              }}
              onBlur={() => window.setTimeout(() => setZoneQuery(null), 120)}
              aria-label="Time zone"
              className={cn(settingsInputClass, "w-full")}
            />
            {zoneQuery !== null ? (
              <div className="absolute right-0 z-20 mt-1 max-h-48 w-full overflow-auto rounded-lg border border-white/[0.09] bg-surface-overlay p-1 shadow-xl">
                {zoneMatches.length === 0 ? <div className="px-2 py-1.5 text-[12px] text-muted-foreground">No matching time zone</div> : null}
                {zoneMatches.map((zone) => (
                  <button
                    key={zone}
                    type="button"
                    className={cn("block w-full rounded-md px-2 py-1 text-left text-[13px] hover:bg-white/[0.07]", zone === timezone && "text-foreground")}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => {
                      setTimezone(zone);
                      setZoneQuery(null);
                      void save({ timezone: zone });
                    }}
                  >
                    {zone}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        </SettingsRow>

        <SettingsRow label="First month of fiscal year" description="Where your fiscal year starts for roadmaps and reports.">
          <SettingsSelect
            value={month}
            aria-label="First month of fiscal year"
            className="w-40"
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
          </SettingsSelect>
        </SettingsRow>
      </SettingsSection>

      <SettingsSection title="Member onboarding">
        <div className="px-4 py-3">
          <div className="flex items-center justify-between gap-6">
            <div className="min-w-0">
              <div className="text-[13px] font-medium text-foreground">Approved email domains</div>
              <p className="mt-0.5 text-[12px] leading-snug text-muted-foreground">Leave empty to invite anyone. Otherwise only exact domain matches can join.</p>
            </div>
            <form
              className="flex shrink-0 items-center gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                addDomain();
              }}
            >
              <input value={domainDraft} onChange={(event) => setDomainDraft(event.target.value)} placeholder="example.com" aria-label="Add domain" className={cn(settingsInputClass, "w-44")} />
              <button type="submit" disabled={pending} className={settingsButtonClass}>
                Add domain
              </button>
            </form>
          </div>
          {domains.length > 0 ? (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {domains.map((domain) => (
                <span key={domain} className="inline-flex h-6 items-center gap-1 rounded-full border border-white/[0.09] bg-white/[0.04] pl-2.5 pr-1 text-[12px] text-foreground">
                  {domain}
                  <button
                    type="button"
                    aria-label={`Remove ${domain}`}
                    className="flex h-4 w-4 items-center justify-center rounded-full text-muted-foreground hover:bg-white/[0.1] hover:text-foreground"
                    onClick={() => {
                      const merged = domains.filter((item) => item !== domain);
                      setDomains(merged);
                      void save({ allowedEmailDomains: merged });
                    }}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          ) : null}
        </div>
        <SettingsRow label="Restrict invites to these domains" description="Block invitations to addresses outside the approved list.">
          <SettingsSwitch
            checked={restrict}
            label="Restrict invites to these domains"
            onCheckedChange={(checked) => {
              setRestrict(checked);
              void save({ domainPolicy: checked ? "restrict_invites" : "off" });
            }}
          />
        </SettingsRow>
      </SettingsSection>

      <SettingsSection title="Approved events" description="Events sent to Discord and email. With none selected, every event keeps flowing to the current channels. Audit entries are always recorded.">
        <div className="grid grid-cols-2 gap-1 p-2">
          {APPROVED_EVENT_TYPES.map((event) => {
            const [title, hint] = EVENT_COPY[event] ?? [event, ""];
            const checked = events.includes(event);
            return (
              <button
                key={event}
                type="button"
                role="checkbox"
                aria-checked={checked}
                aria-label={title}
                className="flex items-start gap-2.5 rounded-md px-2.5 py-2 text-left transition-colors hover:bg-white/[0.04]"
                onClick={() => {
                  const next = checked ? events.filter((item) => item !== event) : [...events, event];
                  setEvents(next);
                  void save({ approvedEvents: next });
                }}
              >
                <SettingsCheck checked={checked} label={title} />
                <span className="min-w-0">
                  <span className="block text-[13px] font-medium leading-4 text-foreground">{title}</span>
                  <span className="mt-0.5 block text-[12px] leading-snug text-muted-foreground">{hint}</span>
                </span>
              </button>
            );
          })}
        </div>
      </SettingsSection>

      <SettingsSection title="Announcements">
        <SettingsRow label="Workspace announcements" description="Enable workspace-wide announcements.">
          <SettingsSwitch
            checked={announcements}
            label="Workspace announcements"
            onCheckedChange={(checked) => {
              setAnnouncements(checked);
              void save({ announcementChannelEnabled: checked });
            }}
          />
        </SettingsRow>
      </SettingsSection>

      <SettingsSection title="Danger zone" tone="danger">
        <SettingsRow label="Export workspace data" description="Download a copy of your issues, projects and documents.">
          <Link href="/settings/administration/import-export" className={settingsButtonClass}>
            Export data
          </Link>
        </SettingsRow>
        <SettingsRow label="Transfer ownership" description="Hand this workspace over to another admin.">
          <Link href="/settings/administration/permissions" className={settingsDangerButtonClass}>
            Transfer ownership
          </Link>
        </SettingsRow>
      </SettingsSection>
    </SettingsPage>
  );
}
