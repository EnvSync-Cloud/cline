import { findUserById, getWorkspaceSettings, isForbiddenAgentTool, readUserUiState, runAgentTool } from "@cline/db";
import { decryptSecret } from "@cline/helpers";
import { searchKnowledge } from "./knowledge/run.js";

type AskTarget = { fullName: string; number: number; kind: string; title: string };

export const GITHUB_ASK_OFF = "GitHub /ask is off. An admin can enable it when agent replies are turned on.";
export const GITHUB_ASK_UNCONFIGURED = "GitHub /ask is on, but no model provider is configured.";

const READ_TOOLS = [
  ["search_issues", "Search issues the user can see."],
  ["get_issue", "Read one issue by id or key."],
  ["search_docs", "Search documents."],
  ["get_doc", "Read one document by id or title."],
  ["list_projects", "List projects."],
  ["get_project", "Read one project."],
  ["list_cycles", "List cycles."],
  ["get_active_cycle", "Read the active cycle."],
  ["list_teams", "List teams."],
  ["my_issues", "List the signed-in user's open issues."],
  ["search_knowledge", "Search the knowledge index, then drop anything this person cannot open."],
] as const;

type StoredProvider = { preset: string; baseUrl: string; model: string; apiKey: string | null; anthropic: boolean };

/** Null when the question should be sent to the model. */
export function githubAskMessage(input: { enabled: boolean; prompt: string; configured: boolean }): string | null {
  if (!input.enabled) return GITHUB_ASK_OFF;
  if (!input.prompt.trim()) return "Add a question after /ask.";
  if (!input.configured) return GITHUB_ASK_UNCONFIGURED;
  return null;
}

function storedProvider(value: unknown): StoredProvider | null {
  const row = value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  const preset = typeof row?.preset === "string" ? row.preset : "";
  const baseUrl = typeof row?.baseUrl === "string" ? row.baseUrl.trim().replace(/\/$/, "") : "";
  const model = typeof row?.model === "string" ? row.model.trim() : "";
  if (!preset || !baseUrl || !model) return null;
  const encoded = typeof row?.apiKeyEnc === "string" ? row.apiKeyEnc : "";
  let apiKey: string | null = null;
  if (encoded) {
    try {
      apiKey = decryptSecret(encoded);
    } catch {
      return null;
    }
  }
  if (preset !== "ollama" && !apiKey) return null;
  return { preset, baseUrl, model, apiKey, anthropic: preset === "anthropic" || baseUrl.includes("api.anthropic.com") };
}

async function providerFor(userId: string): Promise<{ provider: StoredProvider; role: "admin" | "member" } | null> {
  const user = await findUserById(userId);
  if (!user || user.status !== "active") return null;
  const state = await readUserUiState(userId);
  const provider = storedProvider(state.agentProvider);
  if (!provider) return null;
  return { provider, role: user.role === "admin" ? "admin" : "member" };
}

function headers(provider: StoredProvider): Record<string, string> {
  const result: Record<string, string> = { "content-type": "application/json", accept: "application/json" };
  if (provider.anthropic) {
    result["anthropic-version"] = "2023-06-01";
    if (provider.apiKey) result["x-api-key"] = provider.apiKey;
    return result;
  }
  if (provider.apiKey) result.authorization = `Bearer ${provider.apiKey}`;
  return result;
}

function toolSpecs(anthropic: boolean) {
  return READ_TOOLS.map(([name, description]) => {
    const parameters = { type: "object", properties: { text: { type: "string" }, id: { type: "string" }, key: { type: "string" }, query: { type: "string" }, title: { type: "string" }, name: { type: "string" } } };
    return anthropic ? { name, description, input_schema: parameters } : { type: "function", function: { name, description, parameters } };
  });
}

async function runTool(userId: string, role: "admin" | "member", name: string, args: unknown): Promise<string> {
  if (isForbiddenAgentTool(name) || name.startsWith("propose_")) {
    return JSON.stringify({ error: "This reply is read-only. An agent cannot complete, cancel, or reassign an issue." });
  }
  if (name === "search_knowledge") {
    const query = args && typeof args === "object" && !Array.isArray(args) ? String((args as { query?: unknown; text?: unknown }).query ?? (args as { text?: unknown }).text ?? "") : "";
    try {
      const hits = await searchKnowledge(query, userId);
      return JSON.stringify({ hits: hits.slice(0, 8) }).slice(0, 8000);
    } catch (error) {
      return JSON.stringify({ error: error instanceof Error ? error.message : "Knowledge search is unavailable.", hits: [] });
    }
  }
  const result = await runAgentTool({ id: userId, role }, name, args);
  return JSON.stringify(result.data).slice(0, 8000);
}

type Turn = { role: string; content: unknown; toolCalls?: { id: string; name: string; arguments: string }[]; tool_call_id?: string };

async function complete(provider: StoredProvider, system: string, turns: Turn[]): Promise<{ text: string; calls: { id: string; name: string; arguments: string }[] }> {
  const url = `${provider.baseUrl}/${provider.anthropic ? "messages" : "chat/completions"}`;
  const body = provider.anthropic
    ? { model: provider.model, system, max_tokens: 800, tools: toolSpecs(true), messages: turns.map((turn) => ({ role: turn.role === "assistant" ? "assistant" : "user", content: turn.content })) }
    : {
        model: provider.model,
        max_tokens: 800,
        tools: toolSpecs(false),
        tool_choice: "auto",
        messages: [{ role: "system", content: system }, ...turns.map((turn) => (turn.toolCalls ? { role: "assistant", content: turn.content || null, tool_calls: turn.toolCalls.map((call) => ({ id: call.id, type: "function", function: { name: call.name, arguments: call.arguments } })) } : turn))],
      };
  const response = await fetch(url, { method: "POST", headers: headers(provider), body: JSON.stringify(body), redirect: "manual", signal: AbortSignal.timeout(20_000) });
  const raw = await response.text();
  if (response.status >= 300 && response.status < 400) throw new Error("The agent provider redirected. Redirects are blocked.");
  if (!response.ok) throw new Error(`The agent provider returned ${response.status}.`);
  const parsed = JSON.parse(raw) as {
    content?: { type?: string; text?: string; id?: string; name?: string; input?: unknown }[];
    choices?: { message?: { content?: string | null; tool_calls?: { id: string; function?: { name?: string; arguments?: string } }[] } }[];
  };
  if (provider.anthropic) {
    const text = (parsed.content ?? []).filter((block) => block.type === "text").map((block) => block.text ?? "").join("");
    const calls = (parsed.content ?? []).flatMap((block) => (block.type === "tool_use" && block.id && block.name ? [{ id: block.id, name: block.name, arguments: JSON.stringify(block.input ?? {}) }] : []));
    return { text, calls };
  }
  const message = parsed.choices?.[0]?.message;
  const calls = (message?.tool_calls ?? []).flatMap((call) => (call.function?.name ? [{ id: call.id, name: call.function.name, arguments: call.function.arguments || "{}" }] : []));
  return { text: message?.content ?? "", calls };
}

/** Read-only reply through the saved agent provider. Throws when the provider call fails. */
export async function replyGithubAsk(userId: string, prompt: string, target: AskTarget): Promise<string> {
  const ready = await providerFor(userId);
  if (!ready) throw new Error(GITHUB_ASK_UNCONFIGURED);
  const system = [
    "You are Cline answering a GitHub /ask comment. This reply is read-only.",
    "You cannot complete, cancel, or reassign an issue, link a pull request, change a release, publish notes, or post any comment except this reply.",
    "Use tools before stating workspace facts. Do not invent issue keys.",
    `The comment is on ${target.kind} ${target.fullName}#${target.number}: ${target.title}.`,
  ].join(" ");
  const turns: Turn[] = [{ role: "user", content: prompt.trim().slice(0, 4000) }];
  for (let iteration = 0; iteration < 4; iteration += 1) {
    const result = await complete(ready.provider, system, turns);
    if (result.calls.length === 0 || iteration === 3) return result.text.replace(/\s+\n/g, "\n").trim().slice(0, 3500);
    if (ready.provider.anthropic) {
      turns.push({
        role: "assistant",
        content: [
          ...(result.text ? [{ type: "text", text: result.text }] : []),
          ...result.calls.map((call) => ({ type: "tool_use", id: call.id, name: call.name, input: JSON.parse(call.arguments || "{}") })),
        ],
      });
      const blocks = [];
      for (const call of result.calls) {
        let args: unknown = {};
        try {
          args = JSON.parse(call.arguments || "{}");
        } catch {
          args = {};
        }
        blocks.push({ type: "tool_result", tool_use_id: call.id, content: await runTool(userId, ready.role, call.name, args) });
      }
      turns.push({ role: "user", content: blocks });
    } else {
      turns.push({ role: "assistant", content: result.text, toolCalls: result.calls });
      for (const call of result.calls) {
        let args: unknown = {};
        try {
          args = JSON.parse(call.arguments || "{}");
        } catch {
          args = {};
        }
        turns.push({ role: "tool", content: await runTool(userId, ready.role, call.name, args), tool_call_id: call.id });
      }
    }
  }
  return "";
}

export async function answerGithubAsk(prompt: string, target: AskTarget): Promise<string> {
  const settings = await getWorkspaceSettings();
  const ready = settings.githubAskEnabled && settings.githubAskUserId ? await providerFor(settings.githubAskUserId) : null;
  const gate = githubAskMessage({ enabled: settings.githubAskEnabled, prompt, configured: Boolean(ready) });
  if (gate) return gate;
  try {
    const reply = await replyGithubAsk(settings.githubAskUserId!, prompt, target);
    return reply || "The agent had no reply.";
  } catch (error) {
    return error instanceof Error ? error.message : "The agent could not reply.";
  }
}
