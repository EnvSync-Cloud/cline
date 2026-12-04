import assert from "node:assert/strict";
import test from "node:test";
import { drizzle } from "drizzle-orm/postgres-js";
import {
  POOL_DEFAULTS,
  ReserveTimeoutError,
  buildPostgresOptions,
  prepareReservedClient,
  resolvePoolOptions,
  tryAdvisoryLockWith,
  type Database,
  type ReservableSql,
  type ReservedSql,
} from "./client.js";

type Call = { text: string; values: unknown[] };
type Hold = ReservedSql & { released: number; calls: Call[] };

async function silence<T>(run: () => Promise<T>): Promise<T> {
  const original = console.error;
  console.error = () => undefined;
  try {
    return await run();
  } finally {
    console.error = original;
  }
}

function createHold(answer: (text: string, values: unknown[]) => unknown): Hold {
  const calls: Call[] = [];
  const hold = (async (strings: TemplateStringsArray, ...values: unknown[]) => {
    const text = strings.join("?");
    calls.push({ text, values });
    return answer(text, values);
  }) as Hold;
  hold.calls = calls;
  hold.released = 0;
  hold.unsafe = async (query: string) => {
    calls.push({ text: query, values: [] });
    return answer(query, []);
  };
  hold.release = () => {
    hold.released += 1;
  };
  return hold;
}

function scripted(locked: boolean, extras?: { unlockError?: boolean; rollbackError?: boolean }) {
  return (text: string) => {
    if (text === "rollback" && extras?.rollbackError) throw new Error("rollback failed");
    if (text.includes("pg_advisory_unlock")) {
      if (extras?.unlockError) throw new Error("unlock failed");
      return [];
    }
    if (text.includes("pg_try_advisory_lock")) return [{ locked }];
    if (text.includes("current_setting")) return [{ statement_timeout: "30s" }];
    return [];
  };
}

function createSql(hold: ReservedSql, reserve?: () => Promise<ReservedSql>): ReservableSql {
  return {
    options: { parsers: {}, serializers: {} },
    reserve: reserve ?? (async () => hold),
  };
}

test("resolvePoolOptions uses defaults for empty and invalid values", () => {
  assert.deepEqual(resolvePoolOptions({}), {
    poolMax: POOL_DEFAULTS.poolMax,
    poolMaxUnpooled: POOL_DEFAULTS.poolMaxUnpooled,
    idleTimeoutSeconds: 20,
    connectTimeoutSeconds: 10,
    maxLifetimeSeconds: 1800,
    statementTimeoutMs: 30_000,
    idleInTxTimeoutMs: 60_000,
    reserveTimeoutMs: 10_000,
  });
  const parsed = resolvePoolOptions({
    DB_POOL_MAX: "0",
    DB_POOL_MAX_UNPOOLED: "nope",
    DB_IDLE_TIMEOUT_SECONDS: "",
    DB_CONNECT_TIMEOUT_SECONDS: "  ",
    DB_MAX_LIFETIME_SECONDS: "-5",
    DB_STATEMENT_TIMEOUT_MS: "30.5",
    DB_IDLE_IN_TX_TIMEOUT_MS: "0",
    DB_RESERVE_TIMEOUT_MS: " 15000 ",
  });
  assert.equal(parsed.poolMax, 20);
  assert.equal(parsed.poolMaxUnpooled, 2);
  assert.equal(parsed.idleTimeoutSeconds, 20);
  assert.equal(parsed.connectTimeoutSeconds, 10);
  assert.equal(parsed.maxLifetimeSeconds, 1800);
  assert.equal(parsed.statementTimeoutMs, 30_000);
  assert.equal(parsed.idleInTxTimeoutMs, 60_000);
  assert.equal(parsed.reserveTimeoutMs, 15_000);
  assert.equal(resolvePoolOptions({ DB_POOL_MAX: "4", DB_POOL_MAX_UNPOOLED: "1" }).poolMax, 4);
});

test("buildPostgresOptions sets statement_timeout only on the pooled client", () => {
  const pool = resolvePoolOptions({
    DB_STATEMENT_TIMEOUT_MS: "45000",
    DB_IDLE_IN_TX_TIMEOUT_MS: "70000",
    DB_MAX_LIFETIME_SECONDS: "1200",
    DB_CONNECT_TIMEOUT_SECONDS: "8",
    DB_IDLE_TIMEOUT_SECONDS: "15",
  });
  const pooled = buildPostgresOptions(pool.poolMax, "pooled", pool);
  const direct = buildPostgresOptions(2, "unpooled", pool);
  assert.equal(pooled.max, 20);
  assert.equal(pooled.prepare, false);
  assert.equal(pooled.idle_timeout, 15);
  assert.equal(pooled.connect_timeout, 8);
  assert.equal(pooled.max_lifetime, 1200);
  assert.equal(pooled.connection.application_name, "cline");
  assert.equal(pooled.connection.statement_timeout, 45_000);
  assert.equal(pooled.connection.idle_in_transaction_session_timeout, 70_000);
  assert.equal(direct.max, 2);
  assert.equal(direct.connection.application_name, "cline-unpooled");
  assert.equal(direct.connection.idle_in_transaction_session_timeout, 70_000);
  assert.equal("statement_timeout" in direct.connection, false);
  assert.equal(direct.max_lifetime, 1200);
});

test("drizzle throws reading parsers on a reserved handle until options are attached", () => {
  const bare = Object.assign(async () => [], { unsafe: async () => [], release() {} });
  assert.throws(() => drizzle(bare as never), /parsers/);
  const hold = createHold(() => []);
  const sql = createSql(hold);
  prepareReservedClient(sql, hold);
  assert.equal(hold.options, sql.options);
  assert.doesNotThrow(() => drizzle(hold as never));
  assert.equal(typeof hold.begin, "function");
  assert.equal(typeof hold.savepoint, "function");
});

test("tryAdvisoryLock releases on every path and runs work on the reserved drizzle handle", async () => {
  const hold = createHold(scripted(true));
  let seen: Database | undefined;
  const result = await tryAdvisoryLockWith(createSql(hold), 42, async (db) => {
    seen = db;
    return db.transaction(async (tx) => {
      await tx.transaction(async () => "inner");
      return "ran";
    });
  }, { timeoutMs: 200 });
  assert.deepEqual(result, { acquired: true, value: "ran" });
  assert.equal(typeof seen?.transaction, "function");
  assert.equal(hold.released, 1);
  const beginAt = hold.calls.findIndex((call) => call.text === "begin");
  const saveAt = hold.calls.findIndex((call) => /^savepoint sp\d+$/.test(call.text));
  const commitAt = hold.calls.findIndex((call) => call.text === "commit");
  const zeroAt = hold.calls.findIndex((call) => call.text.includes("set_config") && call.text.includes("'0'"));
  const restoreAt = hold.calls.findIndex((call) => call.values.includes("30s"));
  const unlockAt = hold.calls.findIndex((call) => call.text.includes("pg_advisory_unlock"));
  assert.ok(zeroAt >= 0 && zeroAt < beginAt && beginAt < saveAt && saveAt < commitAt);
  assert.ok(commitAt < restoreAt && restoreAt < unlockAt);
  assert.equal(hold.calls.filter((call) => call.text === "begin").length, 1);
  assert.equal(hold.calls.filter((call) => call.text === "rollback").length, 0);
});

test("a missed lock releases the connection and does not unlock or run the callback", async () => {
  const hold = createHold(scripted(false));
  let called = false;
  const result = await tryAdvisoryLockWith(createSql(hold), 7, async () => {
    called = true;
    return 1;
  }, { timeoutMs: 200 });
  assert.deepEqual(result, { acquired: false });
  assert.equal(called, false);
  assert.equal(hold.released, 1);
  assert.equal(hold.calls.some((call) => call.text.includes("pg_advisory_unlock")), false);
  assert.equal(hold.calls.some((call) => call.text.includes("set_config")), false);
});

test("callback and unlock failures still release the reserved connection", async () => {
  const failingJob = createHold(scripted(true));
  await assert.rejects(
    silence(() => tryAdvisoryLockWith(createSql(failingJob), 1, async () => {
      throw new Error("job failed");
    }, { timeoutMs: 200 })),
    /job failed/,
  );
  assert.equal(failingJob.released, 1);
  assert.ok(failingJob.calls.some((call) => call.text.includes("pg_advisory_unlock")));

  const failingUnlock = createHold(scripted(true, { unlockError: true }));
  const logged: string[] = [];
  const original = console.error;
  console.error = (message?: unknown, detail?: unknown) => {
    logged.push(`${message ?? ""} ${detail ?? ""}`);
  };
  try {
    const result = await tryAdvisoryLockWith(createSql(failingUnlock), 1, async () => "kept", { timeoutMs: 200 });
    assert.deepEqual(result, { acquired: true, value: "kept" });
  } finally {
    console.error = original;
  }
  assert.equal(failingUnlock.released, 1);
  assert.ok(logged.some((line) => line.includes("[db] advisory unlock failed") && line.includes("unlock failed")));

  const failingRelease = createHold(scripted(true));
  failingRelease.release = () => {
    failingRelease.released += 1;
    throw new Error("release exploded");
  };
  const released = await silence(() => tryAdvisoryLockWith(createSql(failingRelease), 1, async () => "ok", { timeoutMs: 200 }));
  assert.deepEqual(released, { acquired: true, value: "ok" });
  assert.equal(failingRelease.released, 1);
});

test("drizzle setup errors and unexpected lock results still release", async () => {
  const setup = createHold(scripted(true));
  await assert.rejects(
    silence(() => tryAdvisoryLockWith(createSql(setup), 1, async () => "nope", {
      timeoutMs: 200,
      openDatabase: () => {
        throw new TypeError("Cannot read properties of undefined (reading 'parsers')");
      },
    })),
    /parsers/,
  );
  assert.equal(setup.released, 1);
  assert.ok(setup.calls.some((call) => call.text.includes("pg_advisory_unlock")));

  const weird = createHold(() => ({ rows: [] }));
  await assert.rejects(
    silence(() => tryAdvisoryLockWith(createSql(weird), 1, async () => 1, { timeoutMs: 200 })),
    /unexpected result/,
  );
  assert.equal(weird.released, 1);
  assert.equal(weird.calls.some((call) => call.text.includes("pg_advisory_unlock")), false);
});

test("a transaction error rolls back on the reserved connection and still releases it", async () => {
  const hold = createHold(scripted(true));
  await assert.rejects(
    silence(() => tryAdvisoryLockWith(createSql(hold), 3, (db) => db.transaction(async () => {
      throw new Error("job failed");
    }), { timeoutMs: 200 })),
    /job failed/,
  );
  assert.equal(hold.released, 1);
  assert.ok(hold.calls.some((call) => call.text === "begin"));
  assert.ok(hold.calls.some((call) => call.text === "rollback"));
  assert.equal(hold.calls.some((call) => call.text === "commit"), false);
  assert.ok(hold.calls.some((call) => call.text.includes("pg_advisory_unlock")));
});

test("reserve timeout rejects and a late connection is released", { timeout: 2000 }, async () => {
  let resolveReserve: (hold: ReservedSql) => void = () => undefined;
  const late = createHold(scripted(true));
  const sql = createSql(late, () => new Promise((resolve) => {
    resolveReserve = resolve;
  }));
  const pending = tryAdvisoryLockWith(sql, 9, async () => "late", { timeoutMs: 20 });
  await assert.rejects(pending, (error: unknown) => {
    assert.ok(error instanceof ReserveTimeoutError);
    assert.equal(error.timeoutMs, 20);
    assert.match(error.message, /timed out reserving a postgres connection after 20ms/);
    return true;
  });
  assert.equal(late.released, 0);
  resolveReserve(late);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(late.released, 1);
});

test("reserve failures propagate and do not look like a timeout", async () => {
  const sql: ReservableSql = {
    options: { parsers: {}, serializers: {} },
    reserve: async () => {
      throw new Error("connect refused");
    },
  };
  await assert.rejects(tryAdvisoryLockWith(sql, 1, async () => 1, { timeoutMs: 500 }), /connect refused/);
});
