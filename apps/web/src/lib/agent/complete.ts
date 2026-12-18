import { usesAnthropicApi } from "./presets";
import { providerHeaders, safeProviderMessage, type ResolvedAgentProvider } from "./provider";
import { joinProviderUrl } from "./url-guard";

type AgentToolSpec = {
  name: string;
  description: string;
  parameters: {
    type: "object";
    properties: Record<string, { type: string; description: string }>;
  };
};

const AGENT_TOOLS: AgentToolSpec[] = [
  {
    name: "search_issues",
    description: "Search issues the user can see. Filters combine with AND.",
    parameters: {
      type: "object",
      properties: {
        text: { type: "string", description: "Words from the title or an issue key" },
        state: { type: "string", description: "Backlog, Todo, In Progress, Done, or open" },
        assignee: { type: "string", description: "Name, email, id, or me" },
        team: { type: "string", description: "Team key or name" },
        overdue: { type: "boolean", description: "Only issues whose due date has passed" },
      },
    },
  },
  {
    name: "get_issue",
    description: "Read one issue, including its description and recent comments.",
    parameters: { type: "object", properties: { id: { type: "string", description: "Issue id or key" }, key: { type: "string", description: "Issue key such as ENG-12" } } },
  },
  {
    name: "list_projects",
    description: "List projects the user can see, with health and progress.",
    parameters: { type: "object", properties: {} },
  },
  {
    name: "get_project",
    description: "Read one project, including milestones and the latest updates.",
    parameters: { type: "object", properties: { id: { type: "string", description: "Project id" }, name: { type: "string", description: "Project name" } } },
  },
  {
    name: "list_cycles",
    description: "List cycles, including status and progress.",
    parameters: { type: "object", properties: {} },
  },
  {
    name: "get_active_cycle",
    description: "Read the active cycle and its done, started, and total counts.",
    parameters: { type: "object", properties: { team: { type: "string", description: "Optional team key or name" } } },
  },
  {
    name: "search_docs",
    description: "Search documents the user can read.",
    parameters: { type: "object", properties: { text: { type: "string", description: "Search text" } } },
  },
  {
    name: "get_doc",
    description: "Read one document as plain text.",
    parameters: { type: "object", properties: { id: { type: "string", description: "Document id" }, title: { type: "string", description: "Document title" } } },
  },
  {
    name: "list_teams",
    description: "List teams the user can see.",
    parameters: { type: "object", properties: {} },
  },
  {
    name: "my_issues",
    description: "List open issues assigned to the signed-in user.",
    parameters: { type: "object", properties: {} },
  },
  {
    name: "search_knowledge",
    description: "Search the knowledge index for meaning, then drop anything this person cannot open. An empty result is empty. If the index is not configured, the tool says so.",
    parameters: { type: "object", properties: { query: { type: "string", description: "What to look up" } } },
  },
  {
    name: "propose_link_pr",
    description: "Ask the person to confirm linking a GitHub pull request to a Cline issue. This does not link it.",
    parameters: { type: "object", properties: { issue: { type: "string", description: "Issue key such as CLN-123" }, repo: { type: "string", description: "owner/name" }, number: { type: "string", description: "Pull request number" } } },
  },
  {
    name: "propose_add_to_release",
    description: "Ask the person to confirm adding an issue to a release. This does not add it.",
    parameters: { type: "object", properties: { issue: { type: "string", description: "Issue key" }, release: { type: "string", description: "Release version or name" } } },
  },
  {
    name: "propose_github_reply",
    description: "Ask the person to confirm posting a GitHub comment. This does not post it.",
    parameters: { type: "object", properties: { repo: { type: "string", description: "owner/name" }, number: { type: "string", description: "Issue or pull request number" }, body: { type: "string", description: "Comment body" } } },
  },
  {
    name: "propose_publish_notes",
    description: "Ask the person to confirm publishing release notes. This does not publish them.",
    parameters: { type: "object", properties: { release: { type: "string", description: "Release version or name" } } },
  },
];

export type ToolCall = { id: string; name: string; arguments: string };

export type TranscriptItem =
  | { role: "user" | "assistant"; content: string }
  | { role: "assistant_tools"; content: string; calls: ToolCall[] }
  | { role: "tool"; id: string; name: string; content: string };

type CompleteResult =
  | { kind: "ok"; text: string; toolCalls: ToolCall[] }
  | { kind: "error"; code: "unauthorized" | "network" | "provider"; message: string }
  | { kind: "tools_rejected" }
  | { kind: "aborted" };

const TEXT_CAP = 20_000;

function toolsRejected(body: string): boolean {
  return /tool_choice|"tools"|function[_\s-]?call|does not support tools|tools? (is|are) not supported|unknown parameter:? ['"]?tools/i.test(body);
}

function selectedTools(writes: boolean) {
  return AGENT_TOOLS.filter((tool) => writes || !tool.name.startsWith("propose_"));
}

function openAiTools(writes: boolean) {
  return selectedTools(writes).map((tool) => ({ type: "function" as const, function: { name: tool.name, description: tool.description, parameters: tool.parameters } }));
}

function anthropicTools(writes: boolean) {
  return selectedTools(writes).map((tool) => ({ name: tool.name, description: tool.description, input_schema: tool.parameters }));
}

function toOpenAI(system: string, items: TranscriptItem[]) {
  const messages: Record<string, unknown>[] = [{ role: "system", content: system }];
  for (const item of items) {
    if (item.role === "user" || item.role === "assistant") messages.push({ role: item.role, content: item.content });
    else if (item.role === "assistant_tools") {
      messages.push({
        role: "assistant",
        content: item.content || null,
        tool_calls: item.calls.map((call) => ({ id: call.id, type: "function", function: { name: call.name, arguments: call.arguments || "{}" } })),
      });
    } else if (item.role === "tool") messages.push({ role: "tool", tool_call_id: item.id, content: item.content });
  }
  return messages;
}

function toAnthropic(items: TranscriptItem[]) {
  const messages: { role: string; content: unknown }[] = [];
  for (const item of items) {
    if (item.role === "user") messages.push({ role: "user", content: item.content });
    else if (item.role === "assistant") messages.push({ role: "assistant", content: item.content || " " });
    else if (item.role === "assistant_tools") {
      const content: Record<string, unknown>[] = [];
      if (item.content) content.push({ type: "text", text: item.content });
      for (const call of item.calls) {
        let input: unknown = {};
        try {
          input = JSON.parse(call.arguments || "{}");
        } catch {
          input = {};
        }
        content.push({ type: "tool_use", id: call.id, name: call.name, input });
      }
      messages.push({ role: "assistant", content });
    } else if (item.role === "tool") {
      const block = { type: "tool_result", tool_use_id: item.id, content: item.content };
      const last = messages[messages.length - 1];
      if (last?.role === "user" && Array.isArray(last.content)) last.content.push(block);
      else messages.push({ role: "user", content: [block] });
    }
  }
  return messages;
}

function linkSignals(left: AbortSignal, right: AbortSignal) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (left.aborted || right.aborted) controller.abort();
  left.addEventListener("abort", abort, { once: true });
  right.addEventListener("abort", abort, { once: true });
  return controller.signal;
}

async function readSse(response: Response, signal: AbortSignal, onEvent: (event: string, data: string) => void) {
  const reader = response.body?.getReader();
  if (!reader) throw new Error("Empty provider response");
  const decoder = new TextDecoder();
  let buffer = "";
  let event = "message";
  let bytes = 0;
  while (!signal.aborted) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > 1_500_000) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      if (!line) {
        event = "message";
        continue;
      }
      if (line.startsWith(":")) continue;
      if (line.startsWith("event:")) event = line.slice(6).trim();
      else if (line.startsWith("data:")) onEvent(event, line.slice(5).trim());
    }
  }
  if (signal.aborted) await reader.cancel().catch(() => undefined);
}

function pushCall(calls: ToolCall[], index: number, patch: Partial<ToolCall>) {
  while (calls.length <= index) calls.push({ id: "", name: "", arguments: "" });
  const current = calls[index];
  if (!current) return;
  if (patch.id) current.id = patch.id;
  if (patch.name) current.name += patch.name;
  if (patch.arguments) current.arguments += patch.arguments;
}

function finishCalls(calls: ToolCall[]): ToolCall[] {
  return calls
    .filter((call) => call.name)
    .map((call, index) => ({ id: call.id || `call_${index}_${call.name}`, name: call.name, arguments: (call.arguments || "{}").slice(0, 8000) }));
}

async function parseStream(response: Response, anthropic: boolean, signal: AbortSignal, onText: (text: string) => void) {
  let text = "";
  const calls: ToolCall[] = [];
  const blocks: ({ type: "text"; text: string } | { type: "tool"; id: string; name: string; arguments: string })[] = [];
  let streamError = "";
  const emit = (chunk: string) => {
    if (!chunk || text.length >= TEXT_CAP) return;
    const next = chunk.slice(0, TEXT_CAP - text.length);
    text += next;
    onText(next);
  };
  await readSse(response, signal, (_event, data) => {
    if (!data || data === "[DONE]") return;
    let json: Record<string, unknown>;
    try {
      json = JSON.parse(data) as Record<string, unknown>;
    } catch {
      return;
    }
    if (anthropic) {
      if (json.type === "content_block_start") {
        const block = json.content_block as { type?: string; id?: string; name?: string } | undefined;
        if (block?.type === "tool_use") blocks.push({ type: "tool", id: block.id || "", name: block.name || "", arguments: "" });
        else blocks.push({ type: "text", text: "" });
      }
      if (json.type === "content_block_delta") {
        const delta = json.delta as { type?: string; text?: string; partial_json?: string } | undefined;
        const last = blocks[blocks.length - 1];
        if (delta?.type === "text_delta" && last?.type === "text") {
          last.text += delta.text || "";
          emit(delta.text || "");
        }
        if (delta?.type === "input_json_delta" && last?.type === "tool") last.arguments += delta.partial_json || "";
      }
      if (json.type === "error") {
        const error = json.error as { message?: string } | undefined;
        streamError = error?.message || "The provider returned an error.";
      }
      return;
    }
    const error = json.error as { message?: string } | string | undefined;
    if (error) streamError = typeof error === "string" ? error : error.message || "The provider returned an error.";
    const choice = (json.choices as { delta?: { content?: string; tool_calls?: { index?: number; id?: string; function?: { name?: string; arguments?: string } }[] }; message?: { content?: string; tool_calls?: { id?: string; function?: { name?: string; arguments?: string } }[] } }[] | undefined)?.[0];
    const delta = choice?.delta;
    if (typeof delta?.content === "string") emit(delta.content);
    for (const call of delta?.tool_calls ?? []) pushCall(calls, call.index ?? 0, { id: call.id, name: call.function?.name, arguments: call.function?.arguments });
    if (choice?.message) {
      if (typeof choice.message.content === "string") emit(choice.message.content);
      choice.message.tool_calls?.forEach((call, index) => pushCall(calls, index, { id: call.id, name: call.function?.name, arguments: call.function?.arguments }));
    }
  });
  if (anthropic) {
    for (const block of blocks) {
      if (block.type === "tool") calls.push({ id: block.id, name: block.name, arguments: block.arguments });
    }
  }
  return { text, toolCalls: finishCalls(calls), streamError: safeProviderMessage(streamError) };
}

function httpError(status: number, body: string, tools: boolean): CompleteResult {
  if (tools && status >= 400 && status < 500 && toolsRejected(body)) return { kind: "tools_rejected" };
  if (status === 401 || status === 403) return { kind: "error", code: "unauthorized", message: "The API key was rejected." };
  if (status === 404) return { kind: "error", code: "provider", message: "The provider URL or model was not found." };
  return { kind: "error", code: "provider", message: safeProviderMessage(body) || `The provider returned ${status}.` };
}

export async function completeChat(input: {
  provider: ResolvedAgentProvider;
  system: string;
  messages: TranscriptItem[];
  tools: boolean;
  /** Proposal tools stay off for a read-only reply such as GitHub /ask. */
  writes?: boolean;
  signal: AbortSignal;
  onText: (text: string) => void;
}): Promise<CompleteResult> {
  const anthropic = usesAnthropicApi(input.provider.preset, input.provider.baseUrl);
  const url = joinProviderUrl(input.provider.baseUrl, anthropic ? "messages" : "chat/completions");
  let tokenField: "max_tokens" | "max_completion_tokens" = "max_tokens";
  for (let attempt = 0; attempt < 2; attempt += 1) {
    if (input.signal.aborted) return { kind: "aborted" };
    const timeout = AbortSignal.timeout(55_000);
    const signal = linkSignals(input.signal, timeout);
    const body: Record<string, unknown> = anthropic
      ? { model: input.provider.model, system: input.system, messages: toAnthropic(input.messages), stream: true, max_tokens: 2048 }
      : { model: input.provider.model, messages: toOpenAI(input.system, input.messages), stream: true, [tokenField]: 2048 };
    if (input.tools) {
      const writes = input.writes !== false;
      if (anthropic) body.tools = anthropicTools(writes);
      else {
        body.tools = openAiTools(writes);
        body.tool_choice = "auto";
      }
    }
    let response: Response;
    try {
      response = await fetch(url, { method: "POST", headers: providerHeaders(input.provider), body: JSON.stringify(body), redirect: "manual", cache: "no-store", signal });
    } catch {
      if (input.signal.aborted) return { kind: "aborted" };
      return { kind: "error", code: "network", message: timeout.aborted ? "The provider timed out." : "Could not reach the provider." };
    }
    if (response.status >= 300 && response.status < 400) return { kind: "error", code: "provider", message: "The provider URL redirected. Redirects are blocked." };
    if (!response.ok) {
      const text = (await response.text()).slice(0, 2000);
      if (attempt === 0 && !anthropic && /max_tokens/i.test(text) && /max_completion_tokens|unsupported|not supported/i.test(text)) {
        tokenField = "max_completion_tokens";
        continue;
      }
      return httpError(response.status, text, input.tools);
    }
    const type = response.headers.get("content-type") || "";
    if (type.includes("application/json")) {
      const text = await response.text();
      let parsed: Record<string, unknown> = {};
      try {
        parsed = JSON.parse(text) as Record<string, unknown>;
      } catch {
        return { kind: "error", code: "provider", message: "The provider returned an unreadable response." };
      }
      if (parsed.error) {
        const message = safeProviderMessage(text);
        if (input.tools && toolsRejected(message)) return { kind: "tools_rejected" };
        return { kind: "error", code: "provider", message: message || "The provider returned an error." };
      }
      const fake = new Response(`data: ${JSON.stringify(parsed)}\n\n`, { headers: { "content-type": "text/event-stream" } });
      const parsedStream = await parseStream(fake, anthropic, input.signal, input.onText);
      if (parsedStream.streamError && !parsedStream.text && parsedStream.toolCalls.length === 0) {
        if (input.tools && toolsRejected(parsedStream.streamError)) return { kind: "tools_rejected" };
        return { kind: "error", code: "provider", message: parsedStream.streamError };
      }
      return { kind: "ok", text: parsedStream.text, toolCalls: input.tools ? parsedStream.toolCalls : [] };
    }
    try {
      const parsedStream = await parseStream(response, anthropic, signal, input.onText);
      if (input.signal.aborted) return { kind: "aborted" };
      if (parsedStream.streamError && !parsedStream.text && parsedStream.toolCalls.length === 0) {
        if (input.tools && toolsRejected(parsedStream.streamError)) return { kind: "tools_rejected" };
        return { kind: "error", code: "provider", message: parsedStream.streamError };
      }
      return { kind: "ok", text: parsedStream.text, toolCalls: input.tools ? parsedStream.toolCalls : [] };
    } catch {
      if (input.signal.aborted) return { kind: "aborted" };
      return { kind: "error", code: "network", message: "The provider connection dropped." };
    }
  }
  return { kind: "error", code: "provider", message: "The provider rejected the request." };
}
