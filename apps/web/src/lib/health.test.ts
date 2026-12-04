import assert from "node:assert/strict";
import test from "node:test";
import { HEALTH_DB_TIMEOUT_MS, healthResponse } from "./health";

const original = console.error;

function silence() {
  console.error = () => undefined;
}

function restore() {
  console.error = original;
}

test("default health timeout is 3 seconds", () => {
  assert.equal(HEALTH_DB_TIMEOUT_MS, 3_000);
});

test("health reports the database up", async () => {
  const response = await healthResponse(async () => 1, 50);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true });
  assert.equal(response.headers.get("cache-control"), "no-store");
});

test("health returns 503 when the database check rejects", async () => {
  const logged: string[] = [];
  console.error = (message?: unknown, detail?: unknown) => {
    logged.push(`${message ?? ""} ${detail ?? ""}`);
  };
  try {
    const response = await healthResponse(async () => {
      throw new Error("connect failed postgres://user:secret@db.internal:5432/cline");
    }, 50);
    assert.equal(response.status, 503);
    const body = await response.json();
    assert.deepEqual(body, { ok: false, error: "db_unavailable" });
    const encoded = JSON.stringify(body);
    assert.equal(encoded.includes("postgres://"), false);
    assert.equal(encoded.includes("secret"), false);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.ok(logged.some((line) => line.includes("[health] database check failed") && line.includes("[redacted]")));
    assert.equal(logged.some((line) => line.includes("secret") || line.includes("postgres://")), false);
  } finally {
    restore();
  }
});

test("health returns 503 when the database check hangs", { timeout: 1_000 }, async () => {
  silence();
  const started = Date.now();
  try {
    const response = await healthResponse(() => new Promise(() => undefined), 30);
    const elapsed = Date.now() - started;
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { ok: false, error: "db_unavailable" });
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.ok(elapsed < 500, `elapsed ${elapsed}ms`);
  } finally {
    restore();
  }
});
