// TODO: Postgres/Neon pooled + unpooled Drizzle client.
// - Pooled `DATABASE_URL` for request/query traffic.
// - Unpooled `DATABASE_URL_UNPOOLED` for migrations and Hocuspocus / long-lived sync writes.
// - Single-org only: zero `tenant_id` isolation.
// Left for local Grok CLI TeachX. Do not wire Drizzle or Neon here.

export type DatabaseClientStub = null;

export function getDb(): DatabaseClientStub {
  // TODO: return a Drizzle client on the pooled Neon/Postgres connection.
  return null;
}

export function getDbUnpooled(): DatabaseClientStub {
  // TODO: return a Drizzle client on the unpooled/direct connection.
  return null;
}
