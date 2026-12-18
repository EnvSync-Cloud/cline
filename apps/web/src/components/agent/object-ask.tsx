"use client";

import { cn } from "@cline/ui";
import { useEffect, useState } from "react";

type ToolBadge = { label: string };
type UiMessage = { id: string; role: "user" | "assistant"; content: string; tools: ToolBadge[]; error?: string };
type Thread = { id: string; title: string; messages: UiMessage[] };

const PLAYBOOKS = {
  triage: "Triage this issue",
  notes: "Draft the release notes",
  docs: "Find related docs",
} as const;

export function ObjectAsk({
  kind,
  contextId,
  playbooks,
}: {
  kind: "issue" | "doc" | "release" | "roadmap";
  contextId: string;
  playbooks: (keyof typeof PLAYBOOKS)[];
}) {
  const [open, setOpen] = useState(false);
  const [thread, setThread] = useState<Thread | null>(null);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    let cancel = false;
    void fetch(`/api/agent/threads?contextKind=${kind}&contextId=${encodeURIComponent(contextId)}`, { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { thread?: Thread | null } | null) => {
        if (!cancel) setThread(body?.thread ?? null);
      })
      .catch(() => undefined);
    return () => {
      cancel = true;
    };
  }, [open, kind, contextId]);

  async function send(text: string) {
    const content = text.trim();
    if (!content || pending) return;
    setPending(true);
    setError("");
    setDraft("");
    const previous = thread?.messages ?? [];
    const optimistic: UiMessage = { id: crypto.randomUUID(), role: "user", content, tools: [] };
    setThread((current) => ({ id: current?.id ?? "", title: current?.title ?? content.slice(0, 64), messages: [...previous, optimistic] }));
    try {
      const response = await fetch("/api/agent/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          threadId: thread?.id || undefined,
          contextKind: kind,
          contextId,
          messages: [...previous, optimistic].filter((message) => message.content.trim()).map((message) => ({ role: message.role, content: message.content })),
        }),
      });
      const type = response.headers.get("content-type") || "";
      if (!type.includes("text/event-stream")) {
        const body = (await response.json().catch(() => ({}))) as { message?: string; threadId?: string };
        if (body.threadId) setThread((current) => (current ? { ...current, id: body.threadId || current.id } : current));
        setError(body.message || "The agent could not reply.");
        return;
      }
      let assistant = "";
      const tools: ToolBadge[] = [];
      let threadId = thread?.id ?? "";
      await readSse(response, (event, data) => {
        const payload = data as { text?: string; label?: string; message?: string; id?: string };
        if (event === "thread" && payload.id) threadId = payload.id;
        if (event === "delta" && payload.text) assistant += payload.text;
        if (event === "tool" && payload.label) tools.push({ label: payload.label });
        if (event === "error" && payload.message) setError(payload.message);
      });
      setThread((current) => ({
        id: threadId || current?.id || "",
        title: current?.title ?? content.slice(0, 64),
        messages: [...(current?.messages ?? []), ...(assistant ? [{ id: crypto.randomUUID(), role: "assistant" as const, content: assistant, tools }] : [])],
      }));
    } catch {
      setError("Could not reach the agent.");
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <button type="button" className="inline-flex h-7 items-center rounded-md px-2 text-[12px] text-muted-foreground hover:bg-white/[0.06] hover:text-foreground" onClick={() => setOpen(true)}>
        Ask
      </button>
      {open ? (
        <div className="fixed inset-0 z-40 flex justify-end bg-black/40">
          <button type="button" aria-label="Close ask" className="absolute inset-0" onClick={() => setOpen(false)} />
          <aside className="relative z-10 flex h-full w-full max-w-[380px] flex-col border-l border-border bg-background">
            <div className="flex h-11 items-center justify-between border-b border-border/70 px-3">
              <span className="text-[13px] font-medium">Ask</span>
              <button type="button" className="text-[12px] text-muted-foreground hover:text-foreground" onClick={() => setOpen(false)}>
                Close
              </button>
            </div>
            <div className="flex flex-wrap gap-1 border-b border-border/70 px-3 py-2">
              {playbooks.map((id) => (
                <button key={id} type="button" className="rounded-full border border-border px-2 py-0.5 text-[12px] text-muted-foreground hover:text-foreground" onClick={() => void send(PLAYBOOKS[id])}>
                  {PLAYBOOKS[id]}
                </button>
              ))}
            </div>
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 py-3">
              {(thread?.messages ?? []).length === 0 ? <p className="text-[13px] text-muted-foreground">Ask about this {kind}. The conversation stays with your account.</p> : null}
              {(thread?.messages ?? []).map((message) => (
                <div key={message.id} className={cn("whitespace-pre-wrap text-[13px]", message.role === "user" ? "ml-6 rounded-md bg-white/[0.06] px-2 py-1.5" : "")}>
                  {message.content}
                  {message.error ? <p className="mt-1 text-[12px] text-[#f2c94c]">{message.error}</p> : null}
                </div>
              ))}
              {error ? <p className="text-[12px] text-[#f2c94c]">{error}</p> : null}
            </div>
            <form
              className="border-t border-border/70 p-3"
              onSubmit={(event) => {
                event.preventDefault();
                void send(draft);
              }}
            >
              <textarea
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                aria-label="Ask about this"
                placeholder="Ask about this"
                rows={3}
                className="w-full resize-none rounded-md border border-border bg-transparent px-2 py-1.5 text-[13px] outline-none"
              />
              <button type="submit" disabled={pending || !draft.trim()} className="mt-2 h-7 rounded-md bg-foreground px-3 text-[12px] text-background disabled:opacity-40">
                {pending ? "Sending" : "Send"}
              </button>
            </form>
          </aside>
        </div>
      ) : null}
    </>
  );
}

async function readSse(response: Response, onEvent: (event: string, data: unknown) => void) {
  const reader = response.body?.getReader();
  if (!reader) throw new Error("No stream");
  const decoder = new TextDecoder();
  let buffer = "";
  let event = "message";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      if (!line) {
        event = "message";
        continue;
      }
      if (line.startsWith("event:")) event = line.slice(6).trim();
      else if (line.startsWith("data:")) {
        const raw = line.slice(5).trim();
        try {
          onEvent(event, JSON.parse(raw) as unknown);
        } catch {
          onEvent(event, { message: raw });
        }
      }
    }
  }
}
