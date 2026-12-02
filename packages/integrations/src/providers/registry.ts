import type { IntegrationProvider } from "@cline/config";
import { figmaProvider } from "./figma.js";
import { githubProvider } from "./github.js";
import { gitlabProvider } from "./gitlab.js";
import { notionProvider } from "./notion.js";
import type { ProviderDefinition } from "./types.js";

const PROVIDERS: ProviderDefinition[] = [githubProvider, notionProvider, figmaProvider, gitlabProvider];

const bySlug = new Map(PROVIDERS.map((provider) => [provider.slug, provider]));
const byId = new Map(PROVIDERS.map((provider) => [provider.id, provider]));

export function listProviders(): ProviderDefinition[] {
  return [...PROVIDERS];
}

export function getProvider(slug: string): ProviderDefinition | null {
  return bySlug.get(slug) ?? byId.get(slug as IntegrationProvider) ?? null;
}
