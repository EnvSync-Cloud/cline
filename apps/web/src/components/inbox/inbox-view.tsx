"use client";

import { decideAgentApprovalAction, markInboxDoneAction, markInboxReadAction, snoozeInboxAction } from "@/lib/actions";
import type { InboxItem } from "@cline/db";
import { PillTab, TopBar } from "@/components/linear/chrome";
import { Button, cn, toast } from "@cline/ui";
import { ChevronLeft, Inbox as InboxIcon, MailOpen } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

function payloadText(payload: Record<string, unknown>, key: string): string {
  const value = payload[key];
  return typeof value === "string" ? value : "";
}

function ApprovalCard({ title, body, approvalId, onDone }: { title: string; body: string; approvalId: string; onDone: () => void }) {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  async function decide(decision: "approved" | "rejected") {
    setPending(true);
    setMessage("");
    try {
      await decideAgentApprovalAction(approvalId, decision);
      onDone();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not update the confirmation.");
      setPending(false);
    }
  }
  return (
    <article className="max-w-2xl px-6 py-6">
      <h2 className="text-base font-medium">{title}</h2>
      <p className="mt-3 whitespace-pre-wrap text-sm text-muted-foreground">{body || "The agent is waiting for a confirmation."}</p>
      <div className="mt-4 flex gap-2">
        <Button size="sm" disabled={pending} onClick={() => void decide("approved")}>
          Confirm
        </Button>
        <Button size="sm" variant="outline" disabled={pending} onClick={() => void decide("rejected")}>
          Reject
        </Button>
      </div>
      {message ? <p className="mt-3 text-[13px] text-[#f2c94c]">{message}</p> : null}
    </article>
  );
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
    <div className="flex h-full min-h-0 flex-1 flex-col md:flex-row">
      <section className={cn("flex min-h-0 w-full flex-1 flex-col border-border/70 md:w-[22rem] md:flex-none md:border-r", selectedId && "max-md:hidden")}>
        <TopBar>
          <h1 className="font-medium text-foreground">Inbox</h1>
        </TopBar>
        <div className="flex h-10 shrink-0 items-center gap-1 border-b border-border/70 px-3">
          <PillTab href="/inbox?tab=priority" active={tab === "priority"}>
            Priority
          </PillTab>
          <PillTab href="/inbox?tab=other" active={tab === "other"}>
            Other
          </PillTab>
        </div>
        <ul className="min-h-0 flex-1 overflow-y-auto">
          {items.length === 0 ? (
            <li className="flex flex-col items-center gap-2 px-6 py-16 text-center text-[13px] text-muted-foreground">
              <InboxIcon className="h-5 w-5 opacity-60" aria-hidden />
              <span>{tab === "priority" ? "No priority notifications" : "Nothing else in your inbox"}</span>
            </li>
          ) : null}
          {items.map((item) => {
            const title = item.issueKey ? `${item.issueKey} ${item.issueTitle ?? ""}` : payloadText(item.payload, "title") || item.type.replaceAll("_", " ");
            return (
              <li key={item.id}>
                <Link href={`/inbox?tab=${tab}&id=${item.id}`} className={cn("flex gap-2.5 border-b border-border/50 px-3 py-2.5 text-left text-[12px] transition-colors hover:bg-accent/60", item.id === selectedId && "bg-accent")}>
                  <span className={cn("mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full", item.readAt ? "bg-transparent" : "bg-primary")} />
                  <span className="min-w-0 flex-1">
                    <span className={cn("block truncate text-[13px]", item.readAt ? "text-muted-foreground" : "font-medium text-foreground")}>{title}</span>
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
      <section className={cn("flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto", !selectedId && "max-md:hidden")}>
        {selected ? (
          <div className="flex min-h-11 flex-wrap items-center gap-1 border-b border-border/70 px-3 py-1 md:h-11 md:flex-nowrap md:py-0">
            <Link href={`/inbox?tab=${tab}`} className="inline-flex h-7 items-center gap-0.5 rounded-md px-1.5 text-[13px] text-muted-foreground hover:bg-accent hover:text-foreground md:hidden">
              <ChevronLeft className="h-3.5 w-3.5" />
              Inbox
            </Link>
            <Button size="sm" variant="ghost" onClick={() => void run(() => markInboxDoneAction(selected.id))}>
              Done
            </Button>
            <Button size="sm" variant="ghost" onClick={() => void run(() => snoozeInboxAction(selected.id, tomorrowMorning()))}>
              Snooze
            </Button>
            <Button size="sm" variant="ghost" onClick={() => void run(() => markInboxReadAction(selected.id, Boolean(selected.readAt)))}>
              {selected.readAt ? "Mark unread" : "Mark read"}
            </Button>
            <span className="ml-auto hidden text-[11px] text-muted-foreground md:inline">j/k move · e done · u unread</span>
          </div>
        ) : null}
        {selected && payloadText(selected.payload, "approvalId") ? (
          <ApprovalCard
            title={payloadText(selected.payload, "title") || "Confirm an agent action"}
            body={payloadText(selected.payload, "body")}
            approvalId={payloadText(selected.payload, "approvalId")}
            onDone={() => void run(() => markInboxDoneAction(selected.id))}
          />
        ) : children ? (
          children
        ) : selected ? (
          <article className="max-w-2xl px-6 py-6">
            <h2 className="text-base font-medium">{payloadText(selected.payload, "title") || selected.type.replaceAll("_", " ")}</h2>
            <p className="mt-3 whitespace-pre-wrap text-sm text-muted-foreground">{payloadText(selected.payload, "body") || "No extra detail."}</p>
            {payloadText(selected.payload, "href").startsWith("/releases/") ? (
              <Link href={payloadText(selected.payload, "href")} className="mt-4 inline-block text-sm underline">
                Open release
              </Link>
            ) : null}
          </article>
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-[13px] text-muted-foreground">
            <MailOpen className="h-6 w-6 opacity-50" aria-hidden />
            <span>{items.length === 0 ? "You're all caught up" : "Select a notification to read it"}</span>
          </div>
        )}
      </section>
    </div>
  );
}
