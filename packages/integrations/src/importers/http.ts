import { safeImportError } from "@cline/helpers";

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

const ATTEMPTS = 5;

export function retryAfterMs(header: string | null, attempt: number): number {
  const trimmed = header?.trim() ?? "";
  if (/^\d+$/.test(trimmed)) return Math.min(Number(trimmed) * 1000, 8_000);
  const when = Date.parse(trimmed);
  if (Number.isFinite(when)) return Math.min(Math.max(when - Date.now(), 0), 8_000);
  return Math.min(250 * 2 ** attempt, 4_000);
}

function redact(message: string, secret = ""): string {
  const hidden = secret ? message.split(secret).join("[redacted]") : message;
  return safeImportError(new Error(hidden.replace(/Basic\s+\S+/gi, "Basic [redacted]").replace(/Bearer\s+\S+/gi, "Bearer [redacted]")));
}

async function readBody(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text.trim()) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

/** GET or POST JSON. Retries 429 and 503. Never returns or throws the response body. */
export async function requestJson(input: {
  fetchImpl?: FetchLike;
  sleep?: (ms: number) => Promise<void>;
  url: string;
  method?: "GET" | "POST";
  headers: Record<string, string>;
  body?: string;
  secret?: string;
}): Promise<{ status: number; body: unknown }> {
  const fetchImpl = input.fetchImpl ?? fetch;
  const sleep = input.sleep ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)));
  let lastError = "Import request failed.";
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    let response: Response;
    try {
      response = await fetchImpl(input.url, {
        method: input.method ?? "GET",
        headers: input.headers,
        body: input.body,
        signal: AbortSignal.timeout(15_000),
      });
    } catch (error) {
      lastError = error instanceof Error ? error.message : lastError;
      if (attempt === ATTEMPTS - 1) throw new Error(redact(lastError, input.secret));
      await sleep(retryAfterMs(null, attempt));
      continue;
    }
    if (response.status === 429 || response.status === 503) {
      if (attempt === ATTEMPTS - 1) throw new Error(`Import source rate limited (${response.status}).`);
      await sleep(retryAfterMs(response.headers.get("retry-after"), attempt));
      continue;
    }
    const body = await readBody(response);
    if (response.status === 401 || response.status === 403) throw new Error("The import source rejected those credentials.");
    return { status: response.status, body };
  }
  throw new Error(redact(lastError, input.secret));
}
