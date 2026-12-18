export type PineconeVector = {
  id: string;
  values: number[];
  metadata: Record<string, string | number | boolean>;
};

export type PineconeMatch = {
  id: string;
  score: number;
  metadata: Record<string, unknown>;
};

export function normalizePineconeHost(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "";
  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let url: URL;
  try {
    url = new URL(withProtocol);
  } catch {
    throw new Error("Pinecone host is not a URL.");
  }
  const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  const loopback = host === "localhost" || host === "127.0.0.1" || host === "::1";
  if (url.protocol !== "https:" && !loopback) throw new Error("Pinecone host must use https.");
  return url.origin;
}

function snippet(text: string): string {
  return text.replace(/\s+/g, " ").slice(0, 180);
}

export function pineconeClient(host: string, apiKey: string) {
  const origin = normalizePineconeHost(host);
  if (!origin || !apiKey) throw new Error("Pinecone host and API key are required.");

  async function post(path: string, body: unknown): Promise<unknown> {
    const response = await fetch(`${origin}${path}`, {
      method: "POST",
      headers: { "api-key": apiKey, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify(body),
      redirect: "manual",
    });
    if (response.status >= 300 && response.status < 400) throw new Error("Pinecone redirected. Redirects are blocked.");
    const text = await response.text();
    if (!response.ok) throw new Error(`Pinecone returned ${response.status}. ${snippet(text)}`);
    if (!text) return {};
    return JSON.parse(text) as unknown;
  }

  return {
    async upsert(namespace: string, vectors: PineconeVector[]): Promise<void> {
      for (let offset = 0; offset < vectors.length; offset += 100) {
        await post("/vectors/upsert", { namespace, vectors: vectors.slice(offset, offset + 100) });
      }
    },
    async query(namespace: string, vector: number[], topK: number): Promise<PineconeMatch[]> {
      const body = (await post("/query", { namespace, vector, topK, includeMetadata: true })) as { matches?: unknown };
      const matches = Array.isArray(body.matches) ? body.matches : [];
      return matches.flatMap((match) => {
        if (!match || typeof match !== "object") return [];
        const row = match as { id?: unknown; score?: unknown; metadata?: unknown };
        if (typeof row.id !== "string") return [];
        return [{ id: row.id, score: Number(row.score) || 0, metadata: row.metadata && typeof row.metadata === "object" ? (row.metadata as Record<string, unknown>) : {} }];
      });
    },
    async deleteIds(namespace: string, ids: string[]): Promise<void> {
      for (let offset = 0; offset < ids.length; offset += 100) {
        await post("/vectors/delete", { namespace, ids: ids.slice(offset, offset + 100) });
      }
    },
    async deleteSource(namespace: string, sourceType: string, sourceId: string): Promise<void> {
      await post("/vectors/delete", {
        namespace,
        filter: { sourceType: { $eq: sourceType }, sourceId: { $eq: sourceId } },
      });
    },
  };
}

export type PineconeClient = ReturnType<typeof pineconeClient>;
