import type { ProviderDefinition } from "./types.js";

/** Card only. GitHub App / OAuth stay on the dedicated settings page. */
export const githubProvider: ProviderDefinition = {
  id: "github",
  slug: "github",
  label: "GitHub",
  category: "Engineering",
  description: "Link pull requests, branches, and issues. Configure the GitHub App on its own page.",
  authType: "github_app",
  docsUrl: "https://docs.github.com/en/apps",
  fields: [],
  capabilities: ["read", "write", "webhook", "sync", "oauth"],
  dedicatedPage: "/settings/integrations/github",
  async test() {
    return { ok: true, message: "GitHub uses its dedicated settings page." };
  },
};
