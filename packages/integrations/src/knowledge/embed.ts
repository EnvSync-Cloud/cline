import { readUserUiState } from "@cline/db";
import { decryptSecret } from "@cline/helpers";

export type EmbedTarget = {
  baseUrl: string;
  apiKey: string | null;
  model: string;
};

type EmbeddingRow = { index?: number; embedding?: unknown };

export function embeddingsFrom(body: unknown): number[][] {
  const data = body && typeof body === "object" && "data" in body ? (body as { data?: unknown }).data : null;
  if (!Array.isArray(data) || data.length === 0) throw new Error("The embedding provider returned no vectors.");
  const rows = data.map((row, index) => {
    const record = row && typeof row === "object" ? (row as EmbeddingRow) : {};
    const embedding = Array.isArray(record.embedding) ? record.embedding.map((value) => Number(value)) : null;
    if (!embedding || embedding.length === 0 || embedding.some((value) => !Number.isFinite(value))) throw new Error("The embedding provider returned a vector that is not numeric.");
    return { index: typeof record.index === "number" ? record.index : index, embedding };
  });
  rows.sort((left, right) => left.index - right.index);
  return rows.map((row) => row.embedding);
}

export async function embedTexts(target: EmbedTarget, texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return [];
  const vectors: number[][] = [];
  for (let offset = 0; offset < texts.length; offset += 16) {
    const batch = texts.slice(offset, offset + 16);
    const response = await fetch(`${target.baseUrl.replace(/\/$/, "")}/embeddings`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json",
        ...(target.apiKey ? { authorization: `Bearer ${target.apiKey}` } : {}),
      },
      body: JSON.stringify({ model: target.model, input: batch }),
      redirect: "manual",
    });
    if (response.status >= 300 && response.status < 400) throw new Error("The embedding provider redirected. Redirects are blocked.");
    const text = await response.text();
    if (!response.ok) throw new Error(`The embedding provider returned ${response.status}. ${text.replace(/\s+/g, " ").slice(0, 180)}`);
    const parsed = embeddingsFrom(text ? (JSON.parse(text) as unknown) : null);
    if (parsed.length !== batch.length) throw new Error("The embedding provider returned a different number of vectors than texts.");
    vectors.push(...parsed);
  }
  return vectors;
}

/** Cloud indexing uses the OpenAI-compatible host already saved for /agent. */
export async function embedTargetForUser(userId: string, model: string): Promise<EmbedTarget> {
  const trimmed = model.trim();
  if (!trimmed) throw new Error("Set an embedding model. The chat model is not an embedding model.");
  const state = await readUserUiState(userId);
  const agent = state.agentProvider;
  const row = agent && typeof agent === "object" && !Array.isArray(agent) ? (agent as Record<string, unknown>) : null;
  const preset = typeof row?.preset === "string" ? row.preset : "";
  const baseUrl = typeof row?.baseUrl === "string" ? row.baseUrl.trim() : "";
  if (!baseUrl) throw new Error("That admin has no agent provider. Open Agent and connect an OpenAI-compatible host.");
  if (preset === "anthropic" || baseUrl.includes("api.anthropic.com")) {
    throw new Error("The agent provider is Anthropic, which has no embeddings API. Use an OpenAI-compatible host, or run pnpm index:local.");
  }
  const encoded = typeof row?.apiKeyEnc === "string" ? row.apiKeyEnc : "";
  const apiKey = encoded ? decryptSecret(encoded) : null;
  if (preset !== "ollama" && !apiKey) throw new Error("The agent provider has no API key.");
  return { baseUrl: baseUrl.replace(/\/$/, ""), apiKey, model: trimmed };
}
