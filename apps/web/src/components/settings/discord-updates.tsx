"use client";

import { saveDiscordWebhookAction, setDiscordWebhookEnabledAction, testDiscordWebhookAction } from "@/lib/actions";
import type { ProjectWebhookRecord } from "@cline/db";
import { Button, Input, toast } from "@cline/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";

const EVENTS = ["project.status_changed", "project.update_created"] as const;

export function DiscordUpdates({ hooks, projects, isAdmin }: { hooks: ProjectWebhookRecord[]; projects: { id: string; name: string }[]; isAdmin: boolean }) {
  const router = useRouter();
  const [url, setUrl] = useState("");
  const [projectId, setProjectId] = useState("");
  const [events, setEvents] = useState<string[]>([...EVENTS]);
  const [pending, setPending] = useState(false);

  async function run(work: () => Promise<unknown>, ok: string) {
    setPending(true);
    try {
      await work();
      toast(ok);
      setUrl("");
      router.refresh();
    } catch (error) {
      toast("Discord", error instanceof Error ? error.message : "Could not save.");
    } finally {
      setPending(false);
    }
  }

  if (!isAdmin) return <p className="text-sm text-muted-foreground">An admin saves the Discord webhook.</p>;

  return (
    <div className="flex max-w-xl flex-col gap-4">
      <form
        className="flex flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void run(() => saveDiscordWebhookAction({ projectId: projectId || null, url, events, enabled: true }), "Webhook saved");
        }}
      >
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Discord webhook URL
          <Input value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://discord.com/api/webhooks/..." autoComplete="off" />
        </label>
        <select className="h-8 rounded-md border border-border bg-card px-2 text-xs" value={projectId} onChange={(event) => setProjectId(event.target.value)} aria-label="Project">
          <option value="">Workspace default</option>
          {projects.map((project) => (
            <option key={project.id} value={project.id}>
              {project.name}
            </option>
          ))}
        </select>
        {EVENTS.map((eventName) => (
          <label key={eventName} className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={events.includes(eventName)}
              onChange={(event) => setEvents((current) => (event.target.checked ? [...current, eventName] : current.filter((item) => item !== eventName)))}
            />
            {eventName}
          </label>
        ))}
        <Button type="submit" disabled={pending || !url.trim()}>
          Save webhook
        </Button>
      </form>
      <ul className="flex flex-col gap-2">
        {hooks.map((hook) => (
          <li key={hook.id} className="rounded-md border border-border px-3 py-2 text-sm">
            <p>{hook.projectId ? projects.find((project) => project.id === hook.projectId)?.name || "Project" : "Workspace default"}</p>
            <p className="text-xs text-muted-foreground">
              {hook.hasUrl ? "URL saved" : "No URL"} · {hook.enabled ? "enabled" : "disabled"} · {hook.events.join(", ")}
            </p>
            <div className="mt-2 flex gap-2">
              <Button size="sm" variant="ghost" disabled={pending} onClick={() => void run(() => setDiscordWebhookEnabledAction(hook.id, !hook.enabled), "Updated")}>
                {hook.enabled ? "Disable" : "Enable"}
              </Button>
              <Button size="sm" variant="ghost" disabled={pending || !hook.hasUrl} onClick={() => void run(() => testDiscordWebhookAction(hook.id), "Test sent")}>
                Test
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
