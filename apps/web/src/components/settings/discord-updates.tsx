"use client";

import { saveDiscordWebhookAction, setDiscordWebhookEnabledAction, testDiscordWebhookAction } from "@/lib/actions";
import type { ProjectWebhookRecord } from "@cline/db";
import { cn, toast } from "@cline/ui";
import { Box, Globe, Send } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { SettingsRow, SettingsSection, SettingsSwitch, settingsButtonClass, settingsInputClass, settingsPrimaryButtonClass } from "./settings-card";
import { RowSelect, SettingsShell } from "./settings-kit";

const EVENTS = [
  ["project.status_changed", "Project status changed", "Post when a project moves to another status"],
  ["project.update_created", "Project update posted", "Post when someone publishes a project update"],
] as const;

export function DiscordUpdates({ hooks, projects, isAdmin }: { hooks: ProjectWebhookRecord[]; projects: { id: string; name: string }[]; isAdmin: boolean }) {
  const router = useRouter();
  const [url, setUrl] = useState("");
  const [projectId, setProjectId] = useState("");
  const [events, setEvents] = useState<string[]>(EVENTS.map(([key]) => key));
  const [pending, setPending] = useState(false);

  async function run(work: () => Promise<unknown>, ok: string, reset = false) {
    setPending(true);
    try {
      await work();
      toast(ok);
      if (reset) setUrl("");
      router.refresh();
    } catch (error) {
      toast("Discord", error instanceof Error ? error.message : "Could not save.");
    } finally {
      setPending(false);
    }
  }

  const scopeName = (id: string | null) => (id ? projects.find((project) => project.id === id)?.name || "Project" : "Workspace default");

  return (
    <SettingsShell title="Project updates" description="Send project status changes and new project updates to Discord. A project webhook overrides the workspace default.">
      {!isAdmin ? (
        <SettingsSection>
          <SettingsRow label="Discord webhooks" description="Only workspace admins can add or change Discord webhooks." />
        </SettingsSection>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void run(() => saveDiscordWebhookAction({ projectId: projectId || null, url, events, enabled: true }), "Webhook saved", true);
          }}
        >
          <SettingsSection title="Add Discord webhook" description="Paste a channel webhook URL from Discord → Channel settings → Integrations.">
            <div className="flex flex-col gap-1.5 px-4 py-3">
              <label htmlFor="discord-url" className="text-[13px] font-medium text-foreground">
                Webhook URL
              </label>
              <input id="discord-url" value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://discord.com/api/webhooks/…" autoComplete="off" className={cn(settingsInputClass, "w-full font-mono text-[12px]")} />
            </div>
            <SettingsRow label="Scope" description="Use the workspace default, or override it for one project.">
              <RowSelect
                label="Scope"
                value={projectId}
                onChange={setProjectId}
                options={[{ value: "", label: "Workspace default", icon: <Globe className="h-3.5 w-3.5 text-ink-muted" /> }, ...projects.map((project) => ({ value: project.id, label: project.name, icon: <Box className="h-3.5 w-3.5 text-ink-muted" /> }))]}
              />
            </SettingsRow>
            {EVENTS.map(([key, label, description]) => (
              <SettingsRow key={key} label={label} description={description}>
                <SettingsSwitch label={label} checked={events.includes(key)} onCheckedChange={(on) => setEvents((current) => (on ? [...current, key] : current.filter((item) => item !== key)))} />
              </SettingsRow>
            ))}
            <div className="flex justify-end px-4 py-3">
              <button type="submit" className={settingsPrimaryButtonClass} disabled={pending || !url.trim() || events.length === 0}>
                Save webhook
              </button>
            </div>
          </SettingsSection>
        </form>
      )}

      <SettingsSection title="Configured webhooks" description="Failures are logged and never block the update itself.">
        {hooks.length === 0 ? (
          <p className="px-4 py-4 text-[13px] text-muted-foreground">No Discord webhooks yet.</p>
        ) : (
          hooks.map((hook) => (
            <div key={hook.id} className="flex min-h-[56px] items-center justify-between gap-4 px-4 py-2.5">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-[13px] font-medium text-foreground">
                  {hook.projectId ? <Box className="h-3.5 w-3.5 text-ink-muted" /> : <Globe className="h-3.5 w-3.5 text-ink-muted" />}
                  {scopeName(hook.projectId)}
                  <span className={cn("inline-flex h-[20px] items-center rounded-full border px-1.5 text-[11px] font-normal", hook.hasUrl ? "border-line-strong text-ink-muted" : "border-red-500/30 text-red-300")}>{hook.hasUrl ? "URL saved" : "No URL"}</span>
                </div>
                <p className="mt-0.5 truncate text-[12px] text-muted-foreground">{hook.events.map((event) => EVENTS.find(([key]) => key === event)?.[1] ?? event).join(" · ")}</p>
              </div>
              <div className="flex shrink-0 items-center gap-3">
                {isAdmin ? (
                  <>
                    <button type="button" className={cn(settingsButtonClass, "h-7 px-2.5")} disabled={pending || !hook.hasUrl} onClick={() => void run(() => testDiscordWebhookAction(hook.id), "Test sent")}>
                      <Send /> Test
                    </button>
                    <SettingsSwitch label={hook.enabled ? "Disable webhook" : "Enable webhook"} checked={hook.enabled} disabled={pending} onCheckedChange={(on) => void run(() => setDiscordWebhookEnabledAction(hook.id, on), on ? "Webhook enabled" : "Webhook disabled")} />
                  </>
                ) : (
                  <span className="text-[12px] text-muted-foreground">{hook.enabled ? "Enabled" : "Disabled"}</span>
                )}
              </div>
            </div>
          ))
        )}
      </SettingsSection>
      <Link href="/projects" className="w-fit text-[13px] text-muted-foreground hover:text-foreground">
        Go to projects →
      </Link>
    </SettingsShell>
  );
}
