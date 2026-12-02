import type { IntegrationProvider } from "@cline/config";

export type ProviderCategory =
  | "Engineering"
  | "Bug Reporting"
  | "Observability"
  | "Analytics"
  | "Automations"
  | "Customer Experience"
  | "Security & Compliance"
  | "Collaboration"
  | "Media & Design"
  | "AI & Agents";

export type ProviderAuthType = "oauth2" | "api_key" | "token" | "github_app" | "webhook" | "mcp" | "client_credentials";

export type ProviderField = {
  key: string;
  label: string;
  secret: boolean;
  required: boolean;
  placeholder?: string;
  help?: string;
  kind?: "text" | "password" | "url" | "select";
  options?: { value: string; label: string }[];
};

export type ProviderCapability = "read" | "write" | "webhook" | "embed" | "sync" | "oauth" | "mcp";

export type ProviderTestContext = {
  secrets: Record<string, string>;
  meta: Record<string, unknown>;
};

export type ProviderWebhookContext = {
  event: string;
  payload: unknown;
  rawBody: string;
  headers: Record<string, string>;
  secrets: Record<string, string>;
  meta: Record<string, unknown>;
  webhookSecret?: string | null;
};

export type ProviderIssueEventContext = {
  issueId: string;
  event: "issue.completed";
  secrets: Record<string, string>;
  meta: Record<string, unknown>;
};

export type ProviderDefinition = {
  id: IntegrationProvider;
  slug: string;
  label: string;
  category: ProviderCategory;
  description: string;
  authType: ProviderAuthType;
  docsUrl: string;
  fields: ProviderField[];
  capabilities: ProviderCapability[];
  webhook?: {
    signature: "hmac-sha256" | "hmac-sha1" | "token" | "none";
    header: string;
    events: string[];
    instructions: string;
    /** When true, the admin pastes the vendor signing secret (stored encrypted) instead of Cline generating one. */
    userProvidedSecret?: boolean;
  };
  oauth?: {
    authorizeUrl: string;
    tokenUrl: string;
    scopes: string[];
    clientIdEnv: string;
    clientSecretEnv: string;
  };
  dedicatedPage?: string;
  test: (ctx: ProviderTestContext) => Promise<{ ok: boolean; message: string; details?: Record<string, unknown> }>;
  handleWebhook?: (ctx: ProviderWebhookContext) => Promise<{ handled: boolean; issueIds?: string[]; message?: string }>;
  onIssueEvent?: (ctx: ProviderIssueEventContext) => Promise<void>;
};
