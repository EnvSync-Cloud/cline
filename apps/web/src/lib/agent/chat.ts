import { agentContextText, buildAgentWorkspaceSnapshot, isForbiddenAgentTool, playbookContext, proposeAgentAction, runAgentTool, type AgentViewer } from "@cline/db";
import { searchKnowledge } from "@cline/integrations";
import { completeChat, type TranscriptItem } from "./complete";
import type { ResolvedAgentProvider } from "./provider";

const SYSTEM = [
  "You are Cline's workspace agent. Help the signed-in user with issues, projects, cycles, teams, documents, releases, and the roadmap.",
  "When tools are available, call them before answering questions about workspace data. Do not invent issue keys, counts, or dates.",
  "Cite keys and titles from tool results. Write concise markdown.",
  "If a tool returns nothing, say so.",
  "You cannot complete, cancel, or reassign an issue. A person does that.",
  "To link a pull request, add an issue to a release, post a GitHub reply, or publish release notes, call the matching propose tool. That asks the person to confirm in the inbox. Do not claim the change is done before they confirm.",
].join(" ");

type ChatTurn = { role: "user" | "assistant"; content: string };

async function contextBlock(viewer: AgentViewer) {
  try {
    const snapshot = await buildAgentWorkspaceSnapshot(viewer);
    return `Tool calling is unavailable. Answer from this workspace snapshot. If it is not enough, say what is missing.\n\n${snapshot.text}`;
  } catch {
    return "Tool calling is unavailable and the workspace snapshot could not be loaded.";
  }
}

function argText(args: unknown): string {
  if (!args || typeof args !== "object" || Array.isArray(args)) return "";
  const row = args as { query?: unknown; text?: unknown };
  return String(row.query ?? row.text ?? "").trim();
}

export async function streamAgentChat(options: {
  user: AgentViewer;
  provider: ResolvedAgentProvider;
  messages: ChatTurn[];
  signal: AbortSignal;
  emit: (event: "delta" | "tool" | "error" | "done", data: unknown) => void;
  context?: { kind: string; id: string } | null;
  threadId?: string | null;
  readOnly?: boolean;
}) {
  const history: TranscriptItem[] = options.messages
    .filter((message) => (message.role === "user" || message.role === "assistant") && message.content.trim())
    .slice(-20)
    .map((message) => ({ role: message.role, content: message.content.slice(0, 8000) }));
  while (history[0]?.role === "assistant") history.shift();
  const last = history[history.length - 1];
  if (!last || last.role !== "user") {
    options.emit("error", { code: "bad_request", message: "Send a message to start." });
    return;
  }
  let useTools = options.provider.toolMode !== "context";
  let extra = useTools ? "" : await contextBlock(options.user);
  const playbookBodies = history.some((message) => message.role === "user" && /Triage this issue|Draft the release notes|Find related docs/.test(message.content));
  const context = [
    options.context?.id ? await agentContextText(options.user, options.context).catch(() => "") : "",
    await playbookContext(options.user, playbookBodies || Boolean(options.context?.id)).catch(() => ""),
  ].filter(Boolean).join("\n\n");
  const transcript = history;
  for (let iteration = 0; iteration < 6; iteration += 1) {
    if (options.signal.aborted) return;
    const forceText = iteration === 5;
    const system = [SYSTEM, context, extra].filter(Boolean).join("\n\n");
    const result = await completeChat({
      provider: options.provider,
      system,
      messages: transcript,
      tools: useTools && !forceText,
      writes: !options.readOnly,
      signal: options.signal,
      onText: (text) => options.emit("delta", { text }),
    });
    if (result.kind === "aborted") return;
    if (result.kind === "tools_rejected" && useTools) {
      useTools = false;
      extra = await contextBlock(options.user);
      continue;
    }
    if (result.kind === "error") {
      options.emit("error", { code: result.code, message: result.message });
      return;
    }
    if (result.kind !== "ok") return;
    if (!useTools || forceText || result.toolCalls.length === 0) {
      options.emit("done", {});
      return;
    }
    transcript.push({ role: "assistant_tools", content: result.text, calls: result.toolCalls });
    for (const call of result.toolCalls) {
      if (options.signal.aborted) return;
      let args: unknown = {};
      try {
        args = JSON.parse(call.arguments || "{}");
      } catch {
        args = {};
      }
      let tool: { name: string; label: string; data: unknown };
      try {
        if (isForbiddenAgentTool(call.name) || (options.readOnly && call.name.startsWith("propose_"))) {
          tool = { name: call.name, label: "Refused", data: { error: "An agent cannot complete, cancel, or reassign an issue." } };
        } else if (call.name === "search_knowledge") {
          try {
            const hits = await searchKnowledge(argText(args), options.user.id);
            tool = { name: call.name, label: `Searched knowledge · ${hits.length}`, data: { hits } };
          } catch (error) {
            tool = { name: call.name, label: "Knowledge search unavailable", data: { error: error instanceof Error ? error.message : "Knowledge search is unavailable.", hits: [] } };
          }
        } else if (call.name.startsWith("propose_")) {
          const proposed = await proposeAgentAction({ userId: options.user.id, threadId: options.threadId, name: call.name, args: args as Record<string, unknown> });
          tool = { name: call.name, ...proposed };
        } else {
          tool = await runAgentTool(options.user, call.name, args);
        }
      } catch {
        tool = { name: call.name, label: "Tool failed", data: { error: "The tool failed." } };
      }
      options.emit("tool", { name: tool.name, label: tool.label });
      transcript.push({ role: "tool", id: call.id, name: call.name, content: JSON.stringify(tool.data).slice(0, 12_000) });
    }
  }
  options.emit("done", {});
}
