import assert from "node:assert/strict";
import test from "node:test";
import { otelRequestHeaders, probeOtel, servicesFromBody, spansFromBody } from "./otel.js";

test("service lists identify Jaeger, Tempo, and SigNoz", () => {
  assert.equal(servicesFromBody({ data: ["web"], total: 1 })?.flavor, "jaeger");
  assert.deepEqual(servicesFromBody({ tagValues: ["api"] }), { flavor: "tempo", services: ["api"] });
  assert.deepEqual(servicesFromBody({ data: [{ serviceName: "payments" }] }), { flavor: "signoz", services: ["payments"] });
  assert.equal(servicesFromBody({ unexpected: true }), null);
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
