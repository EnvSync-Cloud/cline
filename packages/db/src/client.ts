import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema/index.js";

export type Database = PostgresJsDatabase<typeof schema>;

const globalForDb = globalThis as unknown as {
  clinePooled?: ReturnType<typeof postgres>;
  clineUnpooled?: ReturnType<typeof postgres>;
};

function connectionString(kind: "pooled" | "unpooled"): string {
  const pooled = process.env.DATABASE_URL;
  const direct = process.env.DATABASE_URL_UNPOOLED || pooled;
  const url = kind === "pooled" ? pooled : direct;
  if (!url) throw new Error("DATABASE_URL is not set");
  return url;
}

export function getDb(): Database {
  if (!globalForDb.clinePooled) {
    globalForDb.clinePooled = postgres(connectionString("pooled"), { max: 10, prepare: false });
  }
  return drizzle(globalForDb.clinePooled, { schema });
}

/** Direct connection for migrations and long-lived Hocuspocus writes (Neon unpooled URL). */
export function getDbUnpooled(): Database {
  if (!globalForDb.clineUnpooled) {
    globalForDb.clineUnpooled = postgres(connectionString("unpooled"), { max: 2, prepare: false });
  }
  return drizzle(globalForDb.clineUnpooled, { schema });
}

/** Drizzle + postgres.js usually returns an array. Some wrappers use `{ rows }`. */
export function asRows<T>(value: unknown): T[] {
  if (Array.isArray(value)) return value as T[];
  if (value && typeof value === "object" && "rows" in value && Array.isArray((value as { rows?: unknown }).rows)) {
    return (value as { rows: T[] }).rows;
  }
  return [];
}

export async function closeDb(): Promise<void> {
  await globalForDb.clinePooled?.end({ timeout: 5 });
  await globalForDb.clineUnpooled?.end({ timeout: 5 });
  globalForDb.clinePooled = undefined;
  globalForDb.clineUnpooled = undefined;
}
