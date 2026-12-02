import { clearOtelSettings, readOtelSettings, writeOtelSettings } from "@cline/db";
import { assertSafeMcpUrl } from "./mcp-client.js";

export type OtelSpanRow = {
  traceId: string;
  spanId: string;
  service: string;
  operation: string;
  startMs: number;
  durationMs: number;
};

export type OtelFlavor = "jaeger" | "tempo" | "signoz";

export type OtelOverview = {
  configured: boolean;
  baseUrl: string;
  flavor: OtelFlavor | null;
  services: string[];
  spans: OtelSpanRow[];
  error: string | null;
};

export type OtelPublicStatus = { configured: boolean; baseUrl: string; hasAuth: boolean };

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

const EMPTY: OtelOverview = { configured: false, baseUrl: "", flavor: null, services: [], spans: [], error: null };

function stringsOf(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) return null;
  return value.map((item) => item.trim()).filter(Boolean);
}

export function serviceNames(body: unknown, flavor: OtelFlavor): string[] | null {
  if (!body || typeof body !== "object") return null;
  const record = body as Record<string, unknown>;
  if (flavor === "tempo") return stringsOf(record.tagValues) ?? stringsOf(record.values);
  if (flavor === "signoz" && Array.isArray(record.data) && record.data.every((item) => item && typeof item === "object" && "serviceName" in (item as object))) {
    return record.data.map((item) => String((item as { serviceName?: unknown }).serviceName ?? "").trim()).filter(Boolean);
  }
  return stringsOf(record.data);
}

/** Returns null when the body is not a known service list. */
export function servicesFromBody(body: unknown): { flavor: OtelFlavor; services: string[] } | null {
  if (!body || typeof body !== "object") return null;
  const record = body as Record<string, unknown>;
  const data = stringsOf(record.data);
  if (data && "total" in record) return { flavor: "jaeger", services: data };
  if (data && !("tagValues" in record)) return { flavor: "jaeger", services: data };
  const tags = stringsOf(record.tagValues) ?? stringsOf(record.values);
  if (tags) return { flavor: "tempo", services: tags };
  if (Array.isArray(record.data) && record.data.every((item) => item && typeof item === "object" && "serviceName" in (item as object))) {
    return { flavor: "signoz", services: record.data.map((item) => String((item as { serviceName?: unknown }).serviceName ?? "")).filter(Boolean) };
  }
  if (data) return { flavor: "signoz", services: data };
  return null;
}

function numberOf(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function microsToMs(value: unknown): number {
  return Math.round(numberOf(value) / 1000);
}

export function spansFromBody(body: unknown, flavor: OtelFlavor): OtelSpanRow[] {
  if (!body || typeof body !== "object") return [];
  const record = body as Record<string, unknown>;
  if (flavor === "tempo" && Array.isArray(record.traces)) {
    return record.traces.flatMap((item, index) => {
      if (!item || typeof item !== "object") return [];
      const trace = item as Record<string, unknown>;
      const traceId = String(trace.traceID ?? trace.traceId ?? "");
      if (!traceId) return [];
      return [{
        traceId,
        spanId: String(trace.spanID ?? trace.rootSpanID ?? index),
        service: String(trace.rootServiceName ?? trace.serviceName ?? ""),
        operation: String(trace.rootTraceName ?? trace.operationName ?? "span"),
        startMs: Math.round(numberOf(trace.startTimeUnixNano) / 1_000_000),
        durationMs: numberOf(trace.durationMs),
      }];
    });
  }
  const traces = Array.isArray(record.data) ? record.data : Array.isArray(body) ? (body as unknown[]) : [];
  const rows: OtelSpanRow[] = [];
  for (const item of traces) {
    if (!item || typeof item !== "object") continue;
    const trace = item as Record<string, unknown>;
    const traceId = String(trace.traceID ?? trace.traceId ?? "");
    if (trace.serviceName || trace.operationName) {
      rows.push({
        traceId: traceId || String(rows.length),
        spanId: String(trace.spanID ?? trace.spanId ?? rows.length),
        service: String(trace.serviceName ?? ""),
        operation: String(trace.operationName ?? trace.name ?? "span"),
        startMs: numberOf(trace.startTime ?? trace.timestamp),
        durationMs: numberOf(trace.durationMs ?? trace.duration),
      });
      continue;
    }
    const processes = trace.processes && typeof trace.processes === "object" ? (trace.processes as Record<string, { serviceName?: string }>) : {};
    const spans = Array.isArray(trace.spans) ? trace.spans : [];
    for (const span of spans) {
      if (!span || typeof span !== "object") continue;
      const row = span as Record<string, unknown>;
      const processId = String(row.processID ?? "");
      const nested = row.process && typeof row.process === "object" ? (row.process as { serviceName?: string }).serviceName : "";
      rows.push({
        traceId: traceId || String(row.traceID ?? ""),
        spanId: String(row.spanID ?? row.spanId ?? ""),
        service: nested || processes[processId]?.serviceName || "",
        operation: String(row.operationName ?? "span"),
        startMs: microsToMs(row.startTime),
        durationMs: microsToMs(row.duration),
      });
    }
  }
  return rows.filter((row) => row.traceId);
}

export function otelRequestHeaders(raw: string | null | undefined): Record<string, string> {
  const headers: Record<string, string> = { accept: "application/json" };
  const value = raw?.trim() ?? "";
  if (!value) return headers;
  const named = /^([A-Za-z0-9-]{1,40})\s*:\s*(\S.*)$/.exec(value);
  if (named?.[1] && named[2]) {
    headers[named[1]] = named[2].trim();
    return headers;
  }
  headers.authorization = /^bearer\s+/i.test(value) ? value : `Bearer ${value}`;
  return headers;
}

function safeError(error: unknown): string {
  const message = error instanceof Error ? error.message : "Trace query failed";
  return message.replace(/Bearer\s+\S+/gi, "Bearer [redacted]").replace(/authorization[^\n]*/gi, "authorization [redacted]").slice(0, 300);
}

function joinUrl(base: string, path: string, query?: Record<string, string>): string {
  const root = new URL(base);
  const url = new URL(path.replace(/^\//, ""), `${root.origin}${root.pathname.replace(/\/$/, "")}/`);
  if (url.origin !== root.origin) throw new Error("Query path left the configured host.");
  if (query) {
    for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
  }
  return url.toString();
}

async function readJson(fetchImpl: FetchLike, url: string, headers: Record<string, string>): Promise<{ status: number; body: unknown }> {
  const response = await fetchImpl(url, { method: "GET", headers, signal: AbortSignal.timeout(8000) });
  const text = await response.text();
  if (!text.trim()) return { status: response.status, body: null };
  try {
    return { status: response.status, body: JSON.parse(text) as unknown };
  } catch {
    return { status: response.status, body: null };
  }
}

const SERVICE_PATHS: { path: string; flavor: OtelFlavor }[] = [
  { path: "/api/services", flavor: "jaeger" },
  { path: "/api/search/tag/service.name/values", flavor: "tempo" },
  { path: "/api/v1/services", flavor: "signoz" },
];

export async function probeOtel(input: {
  baseUrl: string;
  authorization?: string | null;
  service?: string;
  limit?: number;
  fetchImpl?: FetchLike;
}): Promise<OtelOverview> {
  const fetchImpl = input.fetchImpl ?? fetch;
  const headers = otelRequestHeaders(input.authorization);
  const limit = String(Math.min(Math.max(input.limit ?? 20, 1), 50));
  const service = input.service?.trim() ?? "";
  let flavor: OtelFlavor | null = null;
  let services: string[] = [];
  let lastStatus = 0;
  let lastError = "";
  for (const candidate of SERVICE_PATHS) {
    try {
      const result = await readJson(fetchImpl, joinUrl(input.baseUrl, candidate.path), headers);
      lastStatus = result.status;
      if (result.status === 401 || result.status === 403) {
        return { configured: true, baseUrl: input.baseUrl, flavor: candidate.flavor, services: [], spans: [], error: "The trace backend rejected the auth header." };
      }
      const names = serviceNames(result.body, candidate.flavor);
      if (result.status >= 200 && result.status < 300 && names) {
        flavor = candidate.flavor;
        services = names;
        break;
      }
    } catch (error) {
      lastError = safeError(error);
    }
  }
  if (!flavor) {
    const error = lastError || (lastStatus === 0 ? "The trace backend did not respond." : `No service list at this base URL (last status ${lastStatus}).`);
    return { configured: true, baseUrl: input.baseUrl, flavor: null, services: [], spans: [], error };
  }
  const traceQuery: Record<string, string> = { limit };
  if (service) traceQuery.service = service;
  const tracePath =
    flavor === "tempo"
      ? { path: "/api/search", query: service ? { limit, tags: `service.name=${service}` } : { limit } }
      : flavor === "signoz"
        ? { path: "/api/v1/traces", query: traceQuery }
        : { path: "/api/traces", query: { ...traceQuery, lookback: "24h" } };
  try {
    const result = await readJson(fetchImpl, joinUrl(input.baseUrl, tracePath.path, tracePath.query), headers);
    if (result.status === 401 || result.status === 403) {
      return { configured: true, baseUrl: input.baseUrl, flavor, services, spans: [], error: "The trace backend rejected the auth header." };
    }
    if (result.status < 200 || result.status >= 300) {
      return { configured: true, baseUrl: input.baseUrl, flavor, services, spans: [], error: `Trace search returned ${result.status}.` };
    }
    let spans = spansFromBody(result.body, flavor);
    if (service) spans = spans.filter((span) => !span.service || span.service === service);
    return { configured: true, baseUrl: input.baseUrl, flavor, services, spans: spans.slice(0, Number(limit)), error: null };
  } catch (error) {
    return { configured: true, baseUrl: input.baseUrl, flavor, services, spans: [], error: safeError(error) };
  }
}

export async function otelStatus(): Promise<OtelPublicStatus> {
  const row = await readOtelSettings();
  return { configured: Boolean(row?.baseUrl), baseUrl: row?.baseUrl ?? "", hasAuth: Boolean(row?.authorization) };
}

export async function saveOtelQueryConfig(input: { baseUrl: string; authHeader?: string | null; clearAuth?: boolean }): Promise<OtelPublicStatus> {
  const baseUrl = input.baseUrl.trim();
  if (!baseUrl) {
    await clearOtelSettings();
    return { configured: false, baseUrl: "", hasAuth: false };
  }
  if (baseUrl.length > 500) throw new Error("Base URL is too long.");
  let checked: URL;
  try {
    checked = await assertSafeMcpUrl(baseUrl);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Base URL is not valid.";
    throw new Error(message.replaceAll("MCP connector", "Trace backend").replaceAll("MCP host", "trace host").replaceAll("Connector URL", "Base URL"));
  }
  const stored = checked.toString().replace(/\/$/, "");
  const header = input.authHeader?.trim() ?? "";
  if (header.length > 500) throw new Error("Auth header is too long.");
  if (input.clearAuth) await writeOtelSettings({ baseUrl: stored, authorization: null, keepAuthorization: false });
  else if (header) await writeOtelSettings({ baseUrl: stored, authorization: header, keepAuthorization: false });
  else await writeOtelSettings({ baseUrl: stored, keepAuthorization: true });
  return otelStatus();
}

export async function queryOtel(input: { service?: string; limit?: number; fetchImpl?: FetchLike } = {}): Promise<OtelOverview> {
  const row = await readOtelSettings();
  if (!row?.baseUrl) return EMPTY;
  const overview = await probeOtel({ baseUrl: row.baseUrl, authorization: row.authorization, service: input.service, limit: input.limit, fetchImpl: input.fetchImpl });
  return { ...overview, baseUrl: row.baseUrl };
}
