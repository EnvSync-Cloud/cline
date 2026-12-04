import assert from "node:assert/strict";
import test from "node:test";
import type { AuditEvent } from "@cline/helpers";
import { DISCORD_FETCH_TIMEOUT_MS } from "./discord.js";
import { dispatchAuditFanout } from "./fanout.js";
import { SMTP_TIMEOUTS } from "./smtp.js";

const event: AuditEvent = {
  actorId: "user-1",
  action: "auth.login",
  entityType: "user",
  entityId: "user-1",
  metadata: {},
};

test("discord and smtp fan-out calls are time-bounded", () => {
  assert.equal(DISCORD_FETCH_TIMEOUT_MS, 5_000);
  assert.deepEqual(SMTP_TIMEOUTS, {
    connectionTimeout: 5_000,
    greetingTimeout: 5_000,
    socketTimeout: 10_000,
  });
});

test("background fan-out returns while a sender is still pending", async () => {
  let started = 0;
  const startedAt = Date.now();
  await dispatchAuditFanout(event, {
    background: true,
    senders: [
      () => {
        started += 1;
        return new Promise(() => undefined);
      },
    ],
  });
  assert.ok(Date.now() - startedAt < 200, "background dispatch waited on the sender");
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(started, 1);
});

test("a hanging sender does not delay another sender's error log", async () => {
  const logged: string[] = [];
  const original = console.error;
  console.error = (message?: unknown, detail?: unknown) => {
    logged.push(`${message ?? ""} ${detail ?? ""}`);
  };
  try {
    const startedAt = Date.now();
    await dispatchAuditFanout(event, {
      background: true,
      senders: [
        () => new Promise(() => undefined),
        async () => {
          throw new Error("discord down");
        },
      ],
    });
    await new Promise((resolve) => setImmediate(resolve));
    assert.ok(Date.now() - startedAt < 200);
    assert.ok(logged.some((line) => line.includes("[audit] fan-out failed") && line.includes("discord down")));
  } finally {
    console.error = original;
  }
});

test("the default fan-out waits for senders to settle", async () => {
  const startedAt = Date.now();
  await dispatchAuditFanout(event, {
    senders: [() => new Promise((resolve) => setTimeout(resolve, 40))],
  });
  assert.ok(Date.now() - startedAt >= 30);
});
