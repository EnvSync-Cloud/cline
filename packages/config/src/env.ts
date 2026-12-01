// TODO: typed env validation schema covering:
// - Postgres/Neon: DATABASE_URL, DATABASE_URL_UNPOOLED, POSTGRES_*
// - Upstash Redis: UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN, REDIS_URL
// - Cloudflare R2: R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY,
//   R2_BUCKET_NAME, R2_ENDPOINT, R2_PUBLIC_BASE_URL
// - OIDC: OIDC_ISSUER_URL, OIDC_CLIENT_ID, OIDC_CLIENT_SECRET, OIDC_REDIRECT_URI, AUTH_SECRET
// - SMTP: SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, SMTP_FROM
// - Webhooks: GITHUB_WEBHOOK_SECRET, BETTERSTACK_WEBHOOK_SECRET, DISCORD_WEBHOOK_URL, AUDIT_EMAIL_TO
// - MCP: MCP_API_KEY, MCP_ALLOWED_IPS, MCP_PORT
// - Sync: SYNC_PORT, APP_ORIGIN
// Left for local Grok CLI TeachX. Do not implement runtime env parsing here.

export type EnvStub = null;

export function getEnv(): EnvStub {
  // TODO: validate process.env and return a typed config object.
  return null;
}
