import assert from "node:assert/strict";
import test from "node:test";
import { otelRequestHeaders, probeOtel, servicesFromBody, spansFromBody } from "./otel.js";

test("service lists identify Jaeger, Tempo, SigNoz, and ClickStack", () => {
  assert.equal(servicesFromBody({ data: ["web"], total: 1 })?.flavor, "jaeger");
  assert.deepEqual(servicesFromBody({ tagValues: ["api"] }), { flavor: "tempo", services: ["api"] });
  assert.deepEqual(servicesFromBody({ data: [{ serviceName: "payments" }] }), { flavor: "signoz", services: ["payments"] });
  assert.equal(servicesFromBody({ data: [{ id: "trace-1", name: "Traces", kind: "trace" }] })?.flavor, "clickstack");
  assert.equal(servicesFromBody({ unexpected: true }), null);
});

test("ClickStack search rows become span rows", () => {
  const spans = spansFromBody(
    {
      data: [
        {
          Timestamp: "2026-05-10T00:01:23.000Z",
          TraceId: "abc",
          SpanId: "s1",
          SpanName: "GET /",
          ServiceName: "envsync-api",
          Duration: 2_500_000,
        },
      ],
    },
    "clickstack",
  );
  assert.equal(spans[0]?.service, "envsync-api");
  assert.equal(spans[0]?.operation, "GET /");
  assert.equal(spans[0]?.durationMs, 3);
  assert.equal(spans[0]?.startMs, Date.parse("2026-05-10T00:01:23.000Z"));
});

test("Jaeger spans use microseconds and process service names", () => {
  const spans = spansFromBody(
    {
      data: [
        {
          traceID: "abc",
          processes: { p1: { serviceName: "web" } },
          spans: [{ traceID: "abc", spanID: "s1", operationName: "GET /", startTime: 1_700_000_000_000_000, duration: 2500, processID: "p1" }],
        },
      ],
    },
    "jaeger",
  );
  assert.equal(spans[0]?.service, "web");
  assert.equal(spans[0]?.operation, "GET /");
  assert.equal(spans[0]?.durationMs, 3);
});

test("auth header is sent as Authorization or a named header and is not echoed in errors", async () => {
  assert.equal(otelRequestHeaders("secret-token").authorization, "Bearer secret-token");
  assert.equal(otelRequestHeaders("X-Scope-OrgID: demo")["X-Scope-OrgID"], "demo");
  const seen: string[] = [];
  const overview = await probeOtel({
    baseUrl: "https://traces.example",
    authorization: "Bearer super-secret",
    fetchImpl: async (url, init) => {
      seen.push(url);
      const headers = new Headers(init?.headers);
      assert.equal(headers.get("authorization"), "Bearer super-secret");
      if (url.includes("/api/services")) return new Response(JSON.stringify({ data: ["web"], total: 1 }), { status: 200 });
      return new Response("nope", { status: 500 });
    },
  });
  assert.equal(overview.flavor, "jaeger");
  assert.deepEqual(overview.services, ["web"]);
  assert.match(overview.error ?? "", /500/);
  assert.equal(overview.error?.includes("super-secret"), false);
  assert.equal(seen.some((url) => url.startsWith("https://traces.example/api/services")), true);
});

test("ClickStack sources and search are queried with the bearer key", async () => {
  const seen: { url: string; method?: string; body?: string }[] = [];
  const overview = await probeOtel({
    baseUrl: "https://obs.example",
    authorization: "phc_personal",
    service: "envsync-api",
    fetchImpl: async (url, init) => {
      seen.push({ url, method: init?.method, body: typeof init?.body === "string" ? init.body : undefined });
      const headers = new Headers(init?.headers);
      assert.equal(headers.get("authorization"), "Bearer phc_personal");
      if (url.endsWith("/api/v2/sources")) {
        return new Response(JSON.stringify({ data: [{ id: "trace-1", name: "Traces", kind: "trace", from: { tableName: "otel_traces" } }, { id: "log-1", name: "Logs", kind: "log" }] }), { status: 200 });
      }
      if (url.endsWith("/api/v2/search")) {
        return new Response(JSON.stringify({ data: [{ Timestamp: "2026-05-10T00:01:23.000Z", TraceId: "abc", SpanId: "s1", SpanName: "GET /", ServiceName: "envsync-api", Duration: 1_000_000 }] }), { status: 200 });
      }
      return new Response("nope", { status: 404 });
    },
  });
  assert.equal(overview.flavor, "clickstack");
  assert.deepEqual(overview.services, ["envsync-api"]);
  assert.equal(overview.spans[0]?.operation, "GET /");
  const search = seen.find((call) => call.url.endsWith("/api/v2/search"));
  assert.equal(search?.method, "POST");
  assert.match(search?.body ?? "", /trace-1/);
  assert.match(search?.body ?? "", /ServiceName:\\"envsync-api\\"/);
  assert.equal(seen.some((call) => call.url.includes("/api/services")), false);
});
