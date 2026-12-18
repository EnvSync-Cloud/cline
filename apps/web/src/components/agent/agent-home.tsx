"use client";

import GradientASCII from "@/components/backgrounds/gradient-ascii";
import { Markdown } from "@/components/kanban/markdown";
import { IconButton, PillTab, SubHeader, TopBar, ghostButtonClass } from "@/components/linear/chrome";
import { ProviderDialog } from "@/components/agent/provider-dialog";
import { EMPTY_AGENT_PROVIDER, type AgentProviderPublic } from "@/lib/agent/presets";
import type { CommentSendKey } from "@cline/config";
import { cn } from "@cline/ui";
import { ArrowUp, Check, ChevronDown, Copy, PanelLeft, Plus, Settings, Square } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";

type ToolBadge = { label: string };
type UiMessage = { id: string; role: "user" | "assistant"; content: string; tools: ToolBadge[]; error?: string; pending?: boolean };
type Thread = { id: string; title: string; updatedAt: number; messages: UiMessage[] };

const PROMPTS = ["Summarize active cycle", "Show overdue issues", "Draft a project update", "Search docs"];

function storageKey(userId: string) {
  return `cline.agent.threads.${userId}`;
}

function readLocalThreads(userId: string): Thread[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(storageKey(userId)) || "[]") as unknown;
    if (!Array.isArray(parsed)) return [];
    const threads: Thread[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== "object") continue;
      const row = item as Partial<Thread>;
      if (typeof row.id !== "string" || !Array.isArray(row.messages)) continue;
      threads.push({
        id: row.id,
        title: typeof row.title === "string" ? row.title : "New chat",
        updatedAt: typeof row.updatedAt === "number" ? row.updatedAt : 0,
        messages: row.messages
          .filter((message) => message && (message.role === "user" || message.role === "assistant") && typeof message.content === "string")
          .map((message) => ({ id: message.id || crypto.randomUUID(), role: message.role, content: message.content, tools: Array.isArray(message.tools) ? message.tools.filter((tool) => tool && typeof tool.label === "string") : [] })),
      });
    }
    return threads.slice(0, 40);
  } catch {
    return [];
  }
}

function sendsOnEnter(sendKey: CommentSendKey, event: KeyboardEvent<HTMLTextAreaElement>) {
  if (event.key !== "Enter" || event.nativeEvent.isComposing) return false;
  if (sendKey === "enter") return !event.shiftKey;
  if (sendKey === "shift_enter") return event.shiftKey;
  return event.metaKey || event.ctrlKey;
}

function sendHint(sendKey: CommentSendKey) {
  if (sendKey === "shift_enter") return "Shift Enter to send";
  if (sendKey === "cmd_enter") return "⌘/Ctrl Enter to send";
  return "Enter to send";
}

export function AgentHome({ userId, firstName, sendKey }: { userId: string; firstName: string; sendKey: CommentSendKey }) {
  const [threads, setThreads] = useState<Thread[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(true);
  const [draft, setDraft] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [provider, setProvider] = useState<AgentProviderPublic | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const box = useRef<HTMLTextAreaElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const threadsRef = useRef(threads);
  threadsRef.current = threads;

  useEffect(() => {
    let cancel = false;
    const asThread = (thread: Thread & { updatedAt?: string | number }): Thread => ({
      ...thread,
      updatedAt: typeof thread.updatedAt === "number" ? thread.updatedAt : Date.parse(String(thread.updatedAt ?? "")) || Date.now(),
      messages: (thread.messages ?? []).map((message) => ({ ...message, tools: Array.isArray(message.tools) ? message.tools : [] })),
    });
    void (async () => {
      const response = await fetch("/api/agent/threads", { cache: "no-store" }).catch(() => null);
      const body = response?.ok ? ((await response.json()) as { threads?: Thread[] }) : null;
      let next = Array.isArray(body?.threads) ? body.threads.map((thread) => asThread(thread)) : [];
      if (next.length === 0) {
        const local = readLocalThreads(userId);
        for (const thread of local) {
          const saved = await fetch("/api/agent/threads", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ title: thread.title, messages: thread.messages.map((message) => ({ role: message.role, content: message.content, tools: message.tools })) }),
          }).catch(() => null);
          const created = saved?.ok ? ((await saved.json()) as { thread?: Thread }) : null;
          if (created?.thread) next = [asThread(created.thread), ...next];
        }
      }
      try {
        localStorage.removeItem(storageKey(userId));
      } catch {
        // The server copy is the record.
      }
      if (!cancel) {
        setThreads(next);
        setHistoryOpen(window.innerWidth >= 768);
      }
    })();
    return () => {
      cancel = true;
    };
  }, [userId]);

  useEffect(() => {
    void fetch("/api/agent/provider", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((body: AgentProviderPublic | null) => {
        if (body && typeof body === "object") setProvider(body);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    const node = scroller.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [threads, activeId, streaming]);

  useEffect(() => {
    const node = box.current;
    if (!node) return;
    node.style.height = "0px";
    node.style.height = `${Math.min(node.scrollHeight, 160)}px`;
  }, [draft]);

  const active = threads.find((thread) => thread.id === activeId) ?? null;
  const messages = active?.messages ?? [];
  const landing = messages.length === 0;
  const modelChoices = [...new Set([provider?.model, ...(provider?.suggestions ?? [])].filter((item): item is string => Boolean(item)))];

  function patchMessage(threadId: string, messageId: string, patch: (message: UiMessage) => UiMessage) {
    setThreads((current) =>
      current.map((thread) =>
        thread.id === threadId ? { ...thread, updatedAt: Date.now(), messages: thread.messages.map((message) => (message.id === messageId ? patch(message) : message)) } : thread,
      ),
    );
  }

  async function copyMessage(id: string, content: string) {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((current) => (current === id ? null : current)), 1200);
    } catch {
      setNotice("Could not copy that message.");
    }
  }

  async function pickModel(model: string) {
    setMenuOpen(false);
    if (!provider?.preset || !provider.baseUrl) {
      setSettingsOpen(true);
      return;
    }
    const response = await fetch("/api/agent/provider", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ preset: provider.preset, baseUrl: provider.baseUrl, model, toolMode: provider.toolMode }),
    });
    const body = (await response.json().catch(() => null)) as AgentProviderPublic | { message?: string } | null;
    if (!response.ok || !body || !("model" in body)) {
      setNotice(body && "message" in body && body.message ? body.message : "Could not change the model.");
      return;
    }
    setProvider(body);
  }

  async function send(text: string) {
    const content = text.trim();
    if (!content || streaming) return;
    if (provider && !provider.configured) {
      setNotice("Add a model provider to start chatting.");
      setSettingsOpen(true);
      return;
    }
    let threadId = activeId;
    if (!threadId) {
      const created = await fetch("/api/agent/threads", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title: content.replace(/\s+/g, " ").slice(0, 64) }),
      });
      const body = (await created.json().catch(() => null)) as { thread?: { id: string } } | null;
      if (!created.ok || !body?.thread?.id) {
        setNotice("Could not start the conversation.");
        return;
      }
      threadId = body.thread.id;
    }
    const previous = threadsRef.current.find((thread) => thread.id === threadId)?.messages ?? [];
    const userMessage: UiMessage = { id: crypto.randomUUID(), role: "user", content, tools: [] };
    const assistantId = crypto.randomUUID();
    const assistant: UiMessage = { id: assistantId, role: "assistant", content: "", tools: [], pending: true };
    const titleSource = previous.find((message) => message.role === "user")?.content ?? content;
    const nextThread: Thread = {
      id: threadId,
      title: titleSource.replace(/\s+/g, " ").slice(0, 64),
      updatedAt: Date.now(),
      messages: [...previous, userMessage, assistant],
    };
    setThreads((current) => [nextThread, ...current.filter((thread) => thread.id !== threadId)].slice(0, 40));
    setActiveId(threadId);
    setDraft("");
    setNotice("");
    setStreaming(true);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const response = await fetch("/api/agent/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          threadId,
          messages: nextThread.messages.filter((message) => message.id !== assistantId && message.content.trim()).map((message) => ({ role: message.role, content: message.content })),
        }),
        signal: controller.signal,
      });
      const type = response.headers.get("content-type") || "";
      if (!type.includes("text/event-stream")) {
        const body = (await response.json().catch(() => ({}))) as { error?: string; message?: string };
        if (body.error === "no_provider" || body.error === "bad_key" || body.error === "forbidden_url") setSettingsOpen(true);
        patchMessage(threadId, assistantId, (message) => ({ ...message, pending: false, error: body.message || "The agent could not reply." }));
        return;
      }
      await readSse(response, (event, data) => {
        const payload = data as { text?: string; label?: string; message?: string };
        if (event === "delta" && payload.text) {
          patchMessage(threadId, assistantId, (message) => ({ ...message, content: message.content + payload.text, pending: true }));
        } else if (event === "tool" && payload.label) {
          patchMessage(threadId, assistantId, (message) => ({ ...message, tools: [...message.tools, { label: payload.label as string }] }));
        } else if (event === "error") {
          patchMessage(threadId, assistantId, (message) => ({ ...message, error: payload.message || "The provider returned an error." }));
          if (payload.message && /api key|provider/i.test(payload.message)) setSettingsOpen(true);
        }
      });
      patchMessage(threadId, assistantId, (message) => ({ ...message, pending: false }));
    } catch {
      if (!controller.signal.aborted) patchMessage(threadId, assistantId, (message) => ({ ...message, pending: false, error: "Could not reach the agent." }));
    } finally {
      setStreaming(false);
      abortRef.current = null;
      patchMessage(threadId, assistantId, (message) => ({ ...message, pending: false }));
    }
  }

  function stop() {
    abortRef.current?.abort();
    setStreaming(false);
  }

  const composer = (
    <div className="rounded-2xl border border-white/[0.06] bg-surface-panel p-2.5">
      <textarea
        ref={box}
        rows={1}
        value={draft}
        placeholder="Ask about this workspace"
        aria-label="Message"
        className="max-h-40 min-h-[44px] w-full resize-none bg-transparent px-1.5 py-1 text-[13px] leading-relaxed text-foreground outline-none placeholder:text-muted-foreground"
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (!sendsOnEnter(sendKey, event)) return;
          event.preventDefault();
          void send(draft);
        }}
      />
      <div className="mt-1 flex items-center justify-between gap-2">
        <div className="relative flex items-center gap-1">
          <button
            type="button"
            className="inline-flex h-7 max-w-[220px] items-center gap-1 rounded-full border border-white/[0.06] bg-surface-base px-2.5 text-[12px] text-foreground"
            onClick={() => (provider?.configured ? setMenuOpen((open) => !open) : setSettingsOpen(true))}
          >
            <span className="truncate">{provider?.model || "Add model"}</span>
            <ChevronDown className="h-3 w-3 shrink-0 text-muted-foreground" />
          </button>
          {menuOpen ? (
            <div className="absolute bottom-9 left-0 z-30 w-56 rounded-lg border border-white/[0.06] bg-surface-panel p-1 shadow-lg">
              {modelChoices.map((model) => (
                <button key={model} type="button" className="block w-full truncate rounded-md px-2 py-1.5 text-left text-[13px] hover:bg-white/[0.04]" onClick={() => void pickModel(model)}>
                  {model}
                </button>
              ))}
              <button
                type="button"
                className="block w-full rounded-md px-2 py-1.5 text-left text-[13px] text-muted-foreground hover:bg-white/[0.04]"
                onClick={() => {
                  setMenuOpen(false);
                  setSettingsOpen(true);
                }}
              >
                Provider settings
              </button>
            </div>
          ) : null}
          <span className="hidden text-[12px] text-muted-foreground sm:inline">{sendHint(sendKey)}</span>
        </div>
        {streaming ? (
          <button type="button" aria-label="Stop" className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-foreground text-background" onClick={stop}>
            <Square className="h-3 w-3" />
          </button>
        ) : (
          <button type="button" aria-label="Send" disabled={!draft.trim()} className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-foreground text-background disabled:opacity-30" onClick={() => void send(draft)}>
            <ArrowUp className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="relative isolate flex h-[calc(100dvh-1rem)] min-h-0 flex-col overflow-hidden bg-surface-base text-[13px]">
      <div className="pointer-events-none absolute inset-0 -z-10 overflow-hidden" aria-hidden>
        <GradientASCII className="h-full w-full" />
      </div>
      <div className="relative z-10 bg-surface-base">
        <TopBar
          actions={
            <>
              <button type="button" className={ghostButtonClass} onClick={() => { abortRef.current?.abort(); setActiveId(null); setDraft(""); setNotice(""); }}>
                <Plus />
                New chat
              </button>
              <IconButton label="Provider settings" onClick={() => setSettingsOpen(true)}>
                <Settings />
              </IconButton>
            </>
          }
        >
          <IconButton label="Conversations" onClick={() => setHistoryOpen((open) => !open)}>
            <PanelLeft />
          </IconButton>
          <span className="px-1 font-medium">Agent</span>
        </TopBar>
        <SubHeader>
          <PillTab href="/agent" active>
            Chat
          </PillTab>
          <PillTab href="/agent/delegated">Delegated</PillTab>
        </SubHeader>
      </div>
      <div className="relative flex min-h-0 flex-1">
        {historyOpen ? (
          <>
            <button type="button" aria-label="Close conversations" className="absolute inset-0 z-10 bg-black/40 md:hidden" onClick={() => setHistoryOpen(false)} />
            <aside className="absolute inset-y-0 left-0 z-20 flex w-60 flex-col border-r border-white/[0.06] bg-surface-panel md:static">
              <div className="flex h-10 items-center px-3 text-[12px] text-muted-foreground">Conversations</div>
              <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
                {threads.length === 0 ? <p className="px-2 py-1 text-[12px] text-muted-foreground">No conversations</p> : null}
                {[...threads].sort((a, b) => b.updatedAt - a.updatedAt).map((thread) => (
                  <div key={thread.id} className={cn("group flex items-center rounded-md", thread.id === activeId && "bg-white/[0.06]")}>
                    <button type="button" className="min-w-0 flex-1 truncate px-2 py-1.5 text-left hover:text-foreground" onClick={() => { setActiveId(thread.id); if (window.innerWidth < 768) setHistoryOpen(false); }}>
                      {thread.title || "New chat"}
                    </button>
                    <button
                      type="button"
                      aria-label="Remove conversation"
                      className="mr-1 hidden h-6 w-6 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-white/[0.04] group-hover:flex"
                      onClick={() => {
                        setThreads((current) => current.filter((item) => item.id !== thread.id));
                        if (activeId === thread.id) setActiveId(null);
                        void fetch(`/api/agent/threads/${thread.id}`, { method: "DELETE" });
                      }}
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            </aside>
          </>
        ) : null}
        <div className="flex min-w-0 flex-1 flex-col">
          {landing ? (
            <div className="flex flex-1 flex-col items-center justify-center px-4 pb-16">
              <h1 className="text-center text-[22px] font-semibold tracking-tight">What can I help with, {firstName}?</h1>
              <div className="mt-6 w-full max-w-[680px]">{composer}</div>
              {notice ? <p className="mt-3 text-[12px] text-[#f2c94c]">{notice}</p> : null}
              <div className="mt-4 flex max-w-[680px] flex-wrap justify-center gap-2">
                {PROMPTS.map((prompt) => (
                  <button key={prompt} type="button" className="rounded-full border border-white/[0.06] bg-surface-panel px-3 py-1 text-[12px] text-muted-foreground hover:text-foreground" onClick={() => void send(prompt)}>
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto">
                <div className="mx-auto flex w-full max-w-[760px] flex-col gap-5 px-4 py-6">
                  {messages.map((message) =>
                    message.role === "user" ? (
                      <div key={message.id} className="ml-auto max-w-[85%] whitespace-pre-wrap rounded-2xl bg-white/[0.08] px-3 py-2 leading-relaxed">
                        {message.content}
                      </div>
                    ) : (
                      <div key={message.id} className="group relative max-w-full pr-8">
                        {message.content ? (
                          <div className="text-[13px] [&_.text-sm]:text-[13px]">
                            <Markdown>{message.content}</Markdown>
                          </div>
                        ) : null}
                        {message.pending && !message.content ? (
                          <span className="inline-flex gap-1 py-2" aria-label="Thinking">
                            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-muted-foreground" />
                            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-muted-foreground [animation-delay:150ms]" />
                            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-muted-foreground [animation-delay:300ms]" />
                          </span>
                        ) : null}
                        {message.tools.length > 0 ? (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {message.tools.map((tool, index) => (
                              <span key={`${tool.label}-${index}`} className="inline-flex items-center rounded-full border border-white/[0.06] bg-white/[0.03] px-2 py-0.5 text-[12px] text-muted-foreground">
                                {tool.label}
                              </span>
                            ))}
                          </div>
                        ) : null}
                        {message.error ? <p className="mt-2 text-[12px] text-[#f2c94c]">{message.error}</p> : null}
                        {message.content ? (
                          <button type="button" aria-label="Copy message" className="absolute right-0 top-0 hidden h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-white/[0.04] group-hover:flex" onClick={() => void copyMessage(message.id, message.content)}>
                            {copiedId === message.id ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                          </button>
                        ) : null}
                      </div>
                    ),
                  )}
                </div>
              </div>
              <div className="mx-auto w-full max-w-[760px] px-4 pb-4">
                {notice ? <p className="mb-2 text-[12px] text-[#f2c94c]">{notice}</p> : null}
                {composer}
              </div>
            </>
          )}
        </div>
      </div>
      <ProviderDialog open={settingsOpen} provider={provider ?? EMPTY_AGENT_PROVIDER} onClose={() => setSettingsOpen(false)} onSaved={(next) => { setProvider(next); setNotice(""); }} />
    </div>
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
