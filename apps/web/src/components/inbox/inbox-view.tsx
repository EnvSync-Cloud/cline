"use client";

import { markInboxDoneAction, markInboxReadAction, snoozeInboxAction } from "@/lib/actions";
import type { InboxItem } from "@cline/db";
import { Button, toast } from "@cline/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";

function payloadText(payload: Record<string, unknown>, key: string): string {
  const value = payload[key];
  return typeof value === "string" ? value : "";
}

function tomorrowMorning(): string {
  const until = new Date();
  until.setDate(until.getDate() + 1);
  until.setHours(9, 0, 0, 0);
  return until.toISOString();
}

export function InboxView({
  tab,
  items,
  selectedId,
  children,
}: {
  tab: "priority" | "other";
  items: InboxItem[];
  selectedId: string | null;
  children: ReactNode;
}) {
  const router = useRouter();
  const selected = items.find((item) => item.id === selectedId) ?? null;

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable)) return;
      const index = items.findIndex((item) => item.id === selectedId);
      if (event.key === "j" || event.key === "k") {
        event.preventDefault();
        const next = event.key === "j" ? Math.min(items.length - 1, index < 0 ? 0 : index + 1) : Math.max(0, index < 0 ? 0 : index - 1);
        const item = items[next];
        if (item) router.push(`/inbox?tab=${tab}&id=${item.id}`);
      }
      if (!selected) return;
      if (event.key === "e") {
        event.preventDefault();
        void markInboxDoneAction(selected.id).then(() => router.refresh()).catch((error: unknown) => toast("Could not update inbox", error instanceof Error ? error.message : "Could not update inbox."));
      }
      if (event.key === "u") {
        event.preventDefault();
        void markInboxReadAction(selected.id, Boolean(selected.readAt)).then(() => router.refresh()).catch((error: unknown) => toast("Could not update inbox", error instanceof Error ? error.message : "Could not update inbox."));
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [items, router, selected, selectedId, tab]);

  async function run(work: () => Promise<unknown>) {
    try {
      await work();
      router.refresh();
    } catch (error) {
      toast("Could not update inbox", error instanceof Error ? error.message : "Could not update inbox.");
    }
  }

  return (
    <div className="flex h-screen min-h-0">
      <section className="flex w-[22rem] shrink-0 flex-col border-r border-border">
        <header className="flex h-12 items-center gap-2 border-b border-border px-3">
          <h1 className="text-sm font-medium">Inbox</h1>
          <Link href="/inbox?tab=priority" className={tab === "priority" ? "text-xs underline" : "text-xs text-muted-foreground"}>
            Priority
          </Link>
          <Link href="/inbox?tab=other" className={tab === "other" ? "text-xs underline" : "text-xs text-muted-foreground"}>
            Other
          </Link>
        </header>
        <ul className="min-h-0 flex-1 overflow-y-auto">
          {items.length === 0 ? <li className="px-3 py-6 text-xs text-muted-foreground">Nothing in this tab.</li> : null}
          {items.map((item) => {
            const title = item.issueKey ? `${item.issueKey} ${item.issueTitle ?? ""}` : payloadText(item.payload, "title") || item.type.replaceAll("_", " ");
            return (
              <li key={item.id}>
                <Link href={`/inbox?tab=${tab}&id=${item.id}`} className={`flex gap-2 border-b border-border px-3 py-2 text-left text-xs hover:bg-accent ${item.id === selectedId ? "bg-accent" : ""}`}>
                  <span className={`mt-1 h-1.5 w-1.5 shrink-0 rounded-full ${item.readAt ? "bg-transparent" : "bg-primary"}`} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px]">{title}</span>
                    <span className="block truncate text-muted-foreground">
                      {item.actorName || item.actorEmail || "Cline"} · {item.type.replaceAll("_", " ")} · {new Date(item.createdAt).toLocaleString()}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>
      <section className="min-w-0 flex-1 overflow-y-auto">
        {selected ? (
          <div className="flex items-center gap-2 border-b border-border px-4 py-2">
            <Button size="sm" variant="ghost" onClick={() => void run(() => markInboxDoneAction(selected.id))}>
              Done
            </Button>
            <Button size="sm" variant="ghost" onClick={() => void run(() => snoozeInboxAction(selected.id, tomorrowMorning()))}>
              Snooze
            </Button>
            <Button size="sm" variant="ghost" onClick={() => void run(() => markInboxReadAction(selected.id, Boolean(selected.readAt)))}>
              {selected.readAt ? "Mark unread" : "Mark read"}
            </Button>
            <span className="text-[11px] text-muted-foreground">j/k move · e done · u unread</span>
          </div>
        ) : null}
        {children ? (
          children
        ) : selected ? (
          <article className="max-w-2xl px-6 py-6">
            <h2 className="text-base font-medium">{payloadText(selected.payload, "title") || selected.type.replaceAll("_", " ")}</h2>
            <p className="mt-3 whitespace-pre-wrap text-sm text-muted-foreground">{payloadText(selected.payload, "body") || "No extra detail."}</p>
          </article>
        ) : (
          <p className="px-6 py-8 text-sm text-muted-foreground">Select a notification.</p>
        )}
      </section>
    </div>
  );
}
