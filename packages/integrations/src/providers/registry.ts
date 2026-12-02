import type { IntegrationProvider } from "@cline/config";
import { githubProvider } from "./github.js";
import type { ProviderDefinition } from "./types.js";

const PROVIDERS: ProviderDefinition[] = [githubProvider];

const bySlug = new Map(PROVIDERS.map((provider) => [provider.slug, provider]));
const byId = new Map(PROVIDERS.map((provider) => [provider.id, provider]));

export function listProviders(): ProviderDefinition[] {
  return [...PROVIDERS];
}

export function getProvider(slug: string): ProviderDefinition | null {
  return bySlug.get(slug) ?? byId.get(slug as IntegrationProvider) ?? null;
}
