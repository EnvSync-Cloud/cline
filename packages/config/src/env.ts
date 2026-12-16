import { z } from "zod";

const emptyToUndefined = (value: unknown) => (value === "" || value === undefined || value === null ? undefined : value);

const optionalString = z.preprocess(emptyToUndefined, z.string().optional()).transform((value) => value ?? "");

const requiredString = (fallback: string) =>
  z.preprocess(
    (value) => (value === "" || value === undefined || value === null ? fallback : value),
    z.string().min(1),
  );

const intWithDefault = (fallback: number) =>
  z.preprocess(
    (value) => (value === "" || value === undefined || value === null ? fallback : value),
    z.coerce.number().int().positive(),
  );

const envSchema = z.object({
  NODE_ENV: z.preprocess(
    (value) => (value === "" || value === undefined || value === null ? "development" : value),
    z.enum(["development", "test", "production"]),
  ),
  DATABASE_URL: requiredString("postgres://cline:cline@localhost:5432/cline"),
  DATABASE_URL_UNPOOLED: optionalString,
  POSTGRES_USER: optionalString,
  POSTGRES_PASSWORD: optionalString,
  POSTGRES_DB: optionalString,
  POSTGRES_PORT: optionalString,
  UPSTASH_REDIS_REST_URL: optionalString,
  UPSTASH_REDIS_REST_TOKEN: optionalString,
  REDIS_URL: optionalString,
  /** Optional AMQP broker. Empty disables RabbitMQ; webhooks stay inline + cron. */
  AMQP_URL: optionalString,
  AMQP_PREFETCH: intWithDefault(10),
  R2_ACCOUNT_ID: optionalString,
  R2_ACCESS_KEY_ID: optionalString,
  R2_SECRET_ACCESS_KEY: optionalString,
  R2_BUCKET_NAME: requiredString("cline-media"),
  R2_ENDPOINT: optionalString,
  R2_PUBLIC_BASE_URL: optionalString,
  OIDC_ISSUER_URL: optionalString,
  OIDC_CLIENT_ID: optionalString,
  OIDC_CLIENT_SECRET: optionalString,
  OIDC_REDIRECT_URI: requiredString("http://localhost:3000/api/auth/callback"),
  AUTH_SECRET: optionalString,
  SMTP_HOST: optionalString,
  SMTP_PORT: intWithDefault(587),
  SMTP_USER: optionalString,
  SMTP_PASSWORD: optionalString,
  SMTP_FROM: requiredString("cline@example.com"),
  GITHUB_WEBHOOK_SECRET: optionalString,
  BETTERSTACK_WEBHOOK_SECRET: optionalString,
  DISCORD_WEBHOOK_URL: optionalString,
  AUDIT_EMAIL_TO: optionalString,
  MCP_API_KEY: optionalString,
  MCP_ACTOR_EMAIL: optionalString,
  MCP_ALLOWED_IPS: optionalString,
  CRON_SECRET: optionalString,
  ALLOW_PRIVATE_MCP_HOSTS: optionalString,
  GOOGLE_CALENDAR_CLIENT_ID: optionalString,
  GOOGLE_CALENDAR_CLIENT_SECRET: optionalString,
  NOTION_CLIENT_ID: optionalString,
  NOTION_CLIENT_SECRET: optionalString,
  FIGMA_CLIENT_ID: optionalString,
  FIGMA_CLIENT_SECRET: optionalString,
  GOOGLE_SHEETS_CLIENT_ID: optionalString,
  GOOGLE_SHEETS_CLIENT_SECRET: optionalString,
  MCP_PORT: intWithDefault(3001),
  SYNC_PORT: intWithDefault(1234),
  APP_ORIGIN: requiredString("http://localhost:3000"),
  NEXT_PUBLIC_APP_URL: requiredString("http://localhost:3000"),
  NEXT_PUBLIC_SYNC_URL: requiredString("ws://localhost:1234/ws"),
  BOOTSTRAP_ADMIN_EMAIL: optionalString,
  /** "DCR registration" feature flag. Off unless set to 1/true/on/yes. */
  FEATURE_DCR_REGISTRATION: optionalString,
  /** OAuth Client ID Metadata Documents. Off unless set to 1/true/on/yes. */
  FEATURE_CIMD: optionalString,
  NEXT_PUBLIC_POSTHOG_KEY: optionalString,
  NEXT_PUBLIC_POSTHOG_HOST: requiredString("https://us.i.posthog.com"),
  POSTHOG_PROJECT_ID: optionalString,
  POSTHOG_PERSONAL_API_KEY: optionalString,
  POSTHOG_API_HOST: requiredString("https://us.posthog.com"),
});

export type Env = z.infer<typeof envSchema>;

let cached: Env | null = null;

export function getEnv(): Env {
  if (!cached) cached = envSchema.parse(process.env);
  return cached;
}

export function resetEnvCache(): void {
  cached = null;
}

export function devAuthEnabled(env: Env = getEnv()): boolean {
  return env.NODE_ENV !== "production" && env.OIDC_ISSUER_URL.length === 0;
}

export function authSecret(env: Env = getEnv()): string {
  if (env.AUTH_SECRET) return env.AUTH_SECRET;
  if (env.NODE_ENV !== "production") return "cline-dev-auth-secret-change-me";
  throw new Error("AUTH_SECRET is required when NODE_ENV is production");
}

export function databaseUrl(env: Env = getEnv()): string {
  return env.DATABASE_URL;
}

export function databaseUrlUnpooled(env: Env = getEnv()): string {
  return env.DATABASE_URL_UNPOOLED || env.DATABASE_URL;
}

const TRUTHY = new Set(["1", "true", "on", "yes"]);

/** Parses a boolean feature flag value. Empty or unknown values are off. */
export function flagEnabled(value: string | null | undefined): boolean {
  return TRUTHY.has((value ?? "").trim().toLowerCase());
}

/**
 * "DCR registration" (RFC 7591 dynamic client registration for MCP clients).
 * Read from `process.env` on every call so a `.env` reload in `next dev` takes effect without a restart.
 */
export function dcrRegistrationEnabled(): boolean {
  return flagEnabled(process.env.FEATURE_DCR_REGISTRATION);
}

/**
 * OAuth Client ID Metadata Documents (CIMD). The client_id is an HTTPS URL.
 * Read from `process.env` on every call so a `.env` reload in `next dev` takes effect without a restart.
 */
export function cimdEnabled(): boolean {
  return flagEnabled(process.env.FEATURE_CIMD);
}

export const DEFAULT_POSTHOG_HOST = "https://us.i.posthog.com";
export const DEFAULT_POSTHOG_API_HOST = "https://us.posthog.com";

export type PostHogEnv = {
  key: string;
  host: string;
  projectId: string;
  personalApiKey: string;
  apiHost: string;
  clientConfigured: boolean;
  queryConfigured: boolean;
  missing: string[];
};

/** Public capture key and private HogQL credentials. Empty values leave analytics disabled. */
export function posthogEnv(env: Env = getEnv()): PostHogEnv {
  const key = env.NEXT_PUBLIC_POSTHOG_KEY.trim();
  const host = (env.NEXT_PUBLIC_POSTHOG_HOST || DEFAULT_POSTHOG_HOST).replace(/\/$/, "");
  const projectId = env.POSTHOG_PROJECT_ID.trim();
  const personalApiKey = env.POSTHOG_PERSONAL_API_KEY.trim();
  const apiHost = (env.POSTHOG_API_HOST || DEFAULT_POSTHOG_API_HOST).replace(/\/$/, "");
  const missing: string[] = [];
  if (!key) missing.push("NEXT_PUBLIC_POSTHOG_KEY");
  if (!projectId) missing.push("POSTHOG_PROJECT_ID");
  if (!personalApiKey) missing.push("POSTHOG_PERSONAL_API_KEY");
  return {
    key,
    host,
    projectId,
    personalApiKey,
    apiHost,
    clientConfigured: key.length > 0,
    queryConfigured: projectId.length > 0 && personalApiKey.length > 0,
    missing,
  };
}
