import { analyticsStatus, runHogQLQuery } from "../posthog.js";
import type { ProviderDefinition } from "./types.js";

export const posthogProvider: ProviderDefinition = {
  id: "posthog",
  slug: "posthog",
  label: "PostHog",
  category: "Analytics",
  description: "Product analytics via environment variables (POSTHOG_PROJECT_ID and POSTHOG_PERSONAL_API_KEY or NEXT_PUBLIC_POSTHOG_KEY). Credentials stay in env; this card does not store a second copy.",
  authType: "api_key",
  docsUrl: "https://posthog.com/docs/api",
  fields: [],
  capabilities: ["read"],
  dedicatedPage: "/settings/integrations/posthog",
  async test() {
    const status = analyticsStatus();
    if (!status.queryConfigured) return { ok: false, message: `PostHog query API is not configured. Missing: ${status.missing.join(", ") || "project id or personal API key"}.` };
    const result = await runHogQLQuery("SELECT 1", 1);
    if (!result.configured) return { ok: false, message: "PostHog query API is not configured." };
    return { ok: true, message: "HogQL SELECT 1 succeeded.", details: { columns: result.columns } };
  },
};
