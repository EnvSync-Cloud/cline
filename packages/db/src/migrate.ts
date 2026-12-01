import postgres from "postgres";
import { migration0001 } from "./sql/0001_init.js";

const MIGRATIONS = [{ id: "0001_init", sql: migration0001 }];

export async function migrate(): Promise<void> {
  const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const sql = postgres(url, { max: 1, prepare: false });
  try {
    await sql`create table if not exists schema_migrations (
      id text primary key,
      applied_at timestamptz not null default now()
    )`;
    for (const migration of MIGRATIONS) {
      const existing = await sql`select id from schema_migrations where id = ${migration.id}`;
      if (existing.length > 0) continue;
      await sql.begin(async (tx) => {
        await tx.unsafe(migration.sql);
        await tx`insert into schema_migrations (id) values (${migration.id})`;
      });
    }
  } finally {
    await sql.end({ timeout: 5 });
  }
}
