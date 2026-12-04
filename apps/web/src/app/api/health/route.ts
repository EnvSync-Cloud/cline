import { pingDb } from "@cline/db";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Cap for the pooled `select 1`. The Docker healthcheck timeout is 5s. */
export const HEALTH_DB_TIMEOUT_MS = 3_000;

export type HealthCheck = () => Promise<unknown>;

const CONNECTION_URL = /postgres(?:ql)?:\/\/\S+/gi;

function redact(message: string): string {
  return message.replace(CONNECTION_URL, "[redacted]");
}

/**
 * Race the check against a timer. A late rejection is swallowed so a timed-out
 * query does not surface as an unhandled rejection. The query itself is not cancelled.
 */
async function runWithTimeout(work: Promise<unknown>, timeoutMs: number): Promise<void> {
  const ms = Number.isInteger(timeoutMs) && timeoutMs > 0 ? timeoutMs : HEALTH_DB_TIMEOUT_MS;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let settled = false;
  const guarded = work.then(
    () => undefined,
    (error: unknown) => {
      if (settled) return undefined;
      throw error;
    },
  );
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("database check timed out")), ms);
  });
  try {
    await Promise.race([guarded, timeout]);
  } finally {
    settled = true;
    if (timer) clearTimeout(timer);
  }
}

const NO_STORE = { "cache-control": "no-store" };

/** Readiness: 200 when pooled Postgres answers, 503 otherwise. Never includes a connection string. */
export async function healthResponse(check: HealthCheck = pingDb, timeoutMs = HEALTH_DB_TIMEOUT_MS): Promise<Response> {
  try {
    await runWithTimeout(Promise.resolve().then(() => check()), timeoutMs);
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  } catch (error) {
    const message = error instanceof Error ? error.message : "database check failed";
    console.error("[health] database check failed", redact(message));
    return NextResponse.json({ ok: false, error: "db_unavailable" }, { status: 503, headers: NO_STORE });
  }
}

export function GET(): Promise<Response> {
  return healthResponse();
}
