import type { Config } from "drizzle-kit";

// TODO: point drizzle-kit at the real schema and unpooled connection once
// TeachX implements `src/schema/*` and the Postgres/Neon clients.
// Schema: src/schema/index.ts
// URL: DATABASE_URL_UNPOOLED || DATABASE_URL
// Dialect: postgresql
// Left for local Grok CLI TeachX. Do not add migrations or push schema here.

const config = {
  schema: "./src/schema/index.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL || "",
  },
} satisfies Config;

export default config;
