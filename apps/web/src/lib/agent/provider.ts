import { readUserUiState, updatePreferences } from "@cline/db";
import { decryptSecret, encryptSecret } from "@cline/helpers";
import {
  AGENT_PRESETS,
  AGENT_PRESET_INFO,
  EMPTY_AGENT_PROVIDER,
  presetSuggestions,
  usesAnthropicApi,
  type AgentPreset,
  type AgentProviderPublic,
  type AgentToolMode,
} from "./presets";
import { assertAgentBaseUrl, joinProviderUrl } from "./url-guard";

export class AgentConfigError extends Error {
  constructor(
    public code: "no_provider" | "bad_key" | "forbidden_url" | "invalid",
    message: string,
  ) {
    super(message);
  }
}

type StoredAgentProvider = {
  preset: AgentPreset;
  baseUrl: string;
  model: string;
  apiKeyEnc: string | null;
  apiKeyLast4: string | null;
  toolMode: AgentToolMode;
  updatedAt: string | null;
};

export type ResolvedAgentProvider = {
  preset: AgentPreset;
  baseUrl: string;
  model: string;
  apiKey: string | null;
  toolMode: AgentToolMode;
};

const saveFields = {
  preset: AGENT_PRESETS,
};

function isPreset(value: unknown): value is AgentPreset {
  return typeof value === "string" && (saveFields.preset as readonly string[]).includes(value);
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

export function keyLast4(apiKey: string): string | null {
  const trimmed = apiKey.trim();
  if (trimmed.length < 8) return null;
  return trimmed.slice(-4);
}

function parseStored(value: unknown): StoredAgentProvider | null {
  const row = asRecord(value);
  if (!row || !isPreset(row.preset)) return null;
  const baseUrl = typeof row.baseUrl === "string" ? row.baseUrl.trim() : "";
  const model = typeof row.model === "string" ? row.model.trim() : "";
  if (!baseUrl || !model) return null;
  return {
    preset: row.preset,
    baseUrl,
    model,
    apiKeyEnc: typeof row.apiKeyEnc === "string" && row.apiKeyEnc ? row.apiKeyEnc : null,
    apiKeyLast4: typeof row.apiKeyLast4 === "string" && row.apiKeyLast4 ? row.apiKeyLast4 : null,
    toolMode: row.toolMode === "context" ? "context" : "tools",
    updatedAt: typeof row.updatedAt === "string" ? row.updatedAt : null,
  };
}

function toPublic(stored: StoredAgentProvider | null): AgentProviderPublic {
  if (!stored) return EMPTY_AGENT_PROVIDER;
  const hasKey = Boolean(stored.apiKeyEnc);
  const configured = Boolean(stored.baseUrl && stored.model && (stored.preset === "ollama" || hasKey));
  return {
    preset: stored.preset,
    baseUrl: stored.baseUrl,
    model: stored.model,
    hasKey,
    apiKeyLast4: hasKey ? stored.apiKeyLast4 : null,
    toolMode: stored.toolMode,
    configured,
    suggestions: presetSuggestions(stored.preset, [stored.model]),
    updatedAt: stored.updatedAt,
  };
}

async function readStored(userId: string): Promise<StoredAgentProvider | null> {
  const uiState = await readUserUiState(userId);
  return parseStored(uiState.agentProvider);
}

export async function getPublicAgentProvider(userId: string): Promise<AgentProviderPublic> {
  return toPublic(await readStored(userId));
}

export async function resolveAgentProvider(userId: string): Promise<ResolvedAgentProvider | null> {
  const stored = await readStored(userId);
  const pub = toPublic(stored);
  if (!stored || !pub.configured) return null;
  let apiKey: string | null = null;
  if (stored.apiKeyEnc) {
    try {
      apiKey = decryptSecret(stored.apiKeyEnc);
    } catch {
      throw new AgentConfigError("bad_key", "The saved API key could not be read. Replace it.");
    }
  }
  let baseUrl = stored.baseUrl;
  try {
    baseUrl = await assertAgentBaseUrl(stored.baseUrl, stored.preset);
  } catch (error) {
    throw new AgentConfigError("forbidden_url", error instanceof Error ? error.message : "That provider host is not allowed.");
  }
  return { preset: stored.preset, baseUrl, model: stored.model, apiKey, toolMode: stored.toolMode };
}

async function writeStored(userId: string, stored: StoredAgentProvider | null): Promise<AgentProviderPublic> {
  await updatePreferences(userId, { uiState: { agentProvider: stored } });
  return toPublic(stored);
}

export async function saveAgentProvider(
  userId: string,
  input: { preset: AgentPreset; baseUrl: string; model: string; apiKey?: string; toolMode?: AgentToolMode },
): Promise<{ publicConfig: AgentProviderPublic; keyAction: "set" | "kept" | "absent" }> {
  const current = await readStored(userId);
  let baseUrl: string;
  try {
    baseUrl = await assertAgentBaseUrl(input.baseUrl, input.preset);
  } catch (error) {
    throw new AgentConfigError("forbidden_url", error instanceof Error ? error.message : "That provider host is not allowed.");
  }
  const model = input.model.trim();
  if (!model) throw new AgentConfigError("invalid", "Choose a model.");
  const postedKey = input.apiKey?.trim() ?? "";
  let apiKeyEnc = current?.apiKeyEnc ?? null;
  let apiKeyLast4 = current?.apiKeyLast4 ?? null;
  let keyAction: "set" | "kept" | "absent" = apiKeyEnc ? "kept" : "absent";
  if (postedKey) {
    apiKeyEnc = encryptSecret(postedKey);
    apiKeyLast4 = keyLast4(postedKey);
    keyAction = "set";
  }
  if (input.preset !== "ollama" && !apiKeyEnc) throw new AgentConfigError("invalid", "An API key is required.");
  const stored: StoredAgentProvider = {
    preset: input.preset,
    baseUrl,
    model,
    apiKeyEnc,
    apiKeyLast4: apiKeyEnc ? apiKeyLast4 : null,
    toolMode: input.toolMode ?? current?.toolMode ?? "tools",
    updatedAt: new Date().toISOString(),
  };
  return { publicConfig: await writeStored(userId, stored), keyAction };
}

export async function clearAgentProviderKey(userId: string): Promise<AgentProviderPublic> {
  const current = await readStored(userId);
  if (!current) return EMPTY_AGENT_PROVIDER;
  return writeStored(userId, { ...current, apiKeyEnc: null, apiKeyLast4: null, updatedAt: new Date().toISOString() });
}

export type ProviderRequest = {
  preset: AgentPreset;
  baseUrl: string;
  model?: string;
  apiKey?: string;
};

/** Form values win. An omitted key reuses the saved ciphertext and is decrypted here. */
export async function resolveProviderRequest(userId: string, input: ProviderRequest): Promise<ResolvedAgentProvider> {
  const current = await readStored(userId);
  let baseUrl: string;
  try {
    baseUrl = await assertAgentBaseUrl(input.baseUrl, input.preset);
  } catch (error) {
    throw new AgentConfigError("forbidden_url", error instanceof Error ? error.message : "That provider host is not allowed.");
  }
  let apiKey = input.apiKey?.trim() || null;
  if (!apiKey && current?.apiKeyEnc) {
    try {
      apiKey = decryptSecret(current.apiKeyEnc);
    } catch {
      throw new AgentConfigError("bad_key", "The saved API key could not be read. Replace it.");
    }
  }
  if (input.preset !== "ollama" && !apiKey) throw new AgentConfigError("invalid", "An API key is required.");
  const fallback = AGENT_PRESET_INFO[input.preset].models[0] ?? "";
  return {
    preset: input.preset,
    baseUrl,
    model: input.model?.trim() || current?.model || fallback || "default",
    apiKey,
    toolMode: current?.toolMode ?? "tools",
  };
}

export function providerHeaders(provider: Pick<ResolvedAgentProvider, "preset" | "baseUrl" | "apiKey">): Record<string, string> {
  const headers: Record<string, string> = { "content-type": "application/json", accept: "application/json" };
  if (usesAnthropicApi(provider.preset, provider.baseUrl)) {
    headers["anthropic-version"] = "2023-06-01";
    if (provider.apiKey) headers["x-api-key"] = provider.apiKey;
    return headers;
  }
  if (provider.apiKey) headers.authorization = `Bearer ${provider.apiKey}`;
  return headers;
}

export function safeProviderMessage(body: string): string {
  let text = body;
  try {
    const parsed = JSON.parse(body) as { error?: { message?: string } | string; message?: string };
    if (typeof parsed.error === "string") text = parsed.error;
    else if (parsed.error && typeof parsed.error === "object" && typeof parsed.error.message === "string") text = parsed.error.message;
    else if (typeof parsed.message === "string") text = parsed.message;
  } catch {
    // Keep the raw body when it is not JSON.
  }
  return text
    .replace(/sk-[A-Za-z0-9_-]{8,}/g, "sk-…")
    .replace(/Bearer\s+\S+/gi, "Bearer …")
    .replace(/x-api-key["']?\s*[:=]\s*["']?\S+/gi, "x-api-key …")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 240);
}

export function extractModelIds(payload: unknown): string[] {
  const record = asRecord(payload);
  const ids: string[] = [];
  const data = record?.data;
  const models = record?.models;
  if (Array.isArray(data)) {
    for (const item of data) {
      const row = asRecord(item);
      if (typeof row?.id === "string") ids.push(row.id);
    }
  }
  if (Array.isArray(models)) {
    for (const item of models) {
      const row = asRecord(item);
      const id = typeof row?.id === "string" ? row.id : typeof row?.name === "string" ? row.name : "";
      if (id) ids.push(id);
    }
  }
  return [...new Set(ids.map((id) => id.trim()).filter(Boolean))].slice(0, 200);
}

async function providerFetch(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, { ...init, redirect: "manual", cache: "no-store" });
  } catch {
    throw new AgentConfigError("invalid", "Could not reach the provider.");
  }
}

function rejectedResponse(response: Response, body: string): Error {
  if (response.status >= 300 && response.status < 400) return new AgentConfigError("forbidden_url", "The provider URL redirected. Redirects are blocked.");
  if (response.status === 401 || response.status === 403) return new AgentConfigError("bad_key", "The API key was rejected.");
  return new AgentConfigError("invalid", safeProviderMessage(body) || `The provider returned ${response.status}.`);
}

export async function listProviderModels(provider: ResolvedAgentProvider): Promise<string[]> {
  const response = await providerFetch(joinProviderUrl(provider.baseUrl, "models"), {
    headers: providerHeaders(provider),
    signal: AbortSignal.timeout(12_000),
  });
  const body = await response.text();
  if (!response.ok || (response.status >= 300 && response.status < 400)) throw rejectedResponse(response, body);
  try {
    return extractModelIds(JSON.parse(body));
  } catch {
    throw new AgentConfigError("invalid", "The provider did not return a model list.");
  }
}

export async function testAgentProvider(provider: ResolvedAgentProvider): Promise<{ ok: true; message: string } | { ok: false; message: string }> {
  try {
    const models = await listProviderModels(provider);
    return { ok: true, message: models.length ? `Connected. ${models.length} models available.` : "Connected." };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not reach the provider.";
    if (!/not found|404|model list/i.test(message)) return { ok: false, message };
  }
  try {
    const anthropic = usesAnthropicApi(provider.preset, provider.baseUrl);
    const response = await providerFetch(joinProviderUrl(provider.baseUrl, anthropic ? "messages" : "chat/completions"), {
      method: "POST",
      headers: providerHeaders(provider),
      body: JSON.stringify(
        anthropic
          ? { model: provider.model, max_tokens: 1, messages: [{ role: "user", content: "ping" }] }
          : { model: provider.model, max_tokens: 1, messages: [{ role: "user", content: "ping" }] },
      ),
      signal: AbortSignal.timeout(12_000),
    });
    const body = await response.text();
    if (!response.ok || (response.status >= 300 && response.status < 400)) throw rejectedResponse(response, body);
    return { ok: true, message: "Connected." };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : "Could not reach the provider." };
  }
}
