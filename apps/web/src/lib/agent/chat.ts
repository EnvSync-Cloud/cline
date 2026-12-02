import { buildAgentWorkspaceSnapshot, runAgentTool, type AgentViewer } from "@cline/db";
import { completeChat, type TranscriptItem } from "./complete";
import type { ResolvedAgentProvider } from "./provider";

const SYSTEM = [
  "You are Cline's workspace agent. Help the signed-in user with issues, projects, cycles, teams, and documents.",
  "When tools are available, call them before answering questions about workspace data. Do not invent issue keys, counts, or dates.",
  "Cite keys and titles from tool results. Write concise markdown.",
  "If a tool returns nothing, say so. You cannot change issues or post updates; offer a draft the person can copy.",
].join(" ");

export type ChatTurn = { role: "user" | "assistant"; content: string };

async function contextBlock(viewer: AgentViewer) {
  try {
    const snapshot = await buildAgentWorkspaceSnapshot(viewer);
    return `Tool calling is unavailable. Answer from this workspace snapshot. If it is not enough, say what is missing.\n\n${snapshot.text}`;
  } catch {
    return "Tool calling is unavailable and the workspace snapshot could not be loaded.";
  }
}

export async function streamAgentChat(options: {
  user: AgentViewer;
  provider: ResolvedAgentProvider;
  messages: ChatTurn[];
  signal: AbortSignal;
  emit: (event: "delta" | "tool" | "error" | "done", data: unknown) => void;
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
  const transcript = history;
  for (let iteration = 0; iteration < 6; iteration += 1) {
    if (options.signal.aborted) return;
    const forceText = iteration === 5;
    const result = await completeChat({
      provider: options.provider,
      system: extra ? `${SYSTEM}\n\n${extra}` : SYSTEM,
      messages: transcript,
      tools: useTools && !forceText,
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
        tool = await runAgentTool(options.user, call.name, args);
      } catch {
        tool = { name: call.name, label: "Tool failed", data: { error: "The tool failed." } };
      }
      options.emit("tool", { name: tool.name, label: tool.label });
      transcript.push({ role: "tool", id: call.id, name: call.name, content: JSON.stringify(tool.data).slice(0, 12_000) });
    }
  }
  options.emit("done", {});
}
