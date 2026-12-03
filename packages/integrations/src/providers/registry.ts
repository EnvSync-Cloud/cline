import type { IntegrationProvider } from "@cline/config";
import { betterStackProvider } from "./betterstack.js";
import { cursorMcpProvider } from "./cursor-mcp.js";
import { jamProvider } from "./jam.js";
import { loomProvider } from "./loom.js";
import { posthogProvider } from "./posthog.js";
import { dash0Provider } from "./dash0.js";
import { datadogProvider } from "./datadog.js";
import { discordProvider } from "./discord.js";
import { figmaProvider } from "./figma.js";
import { githubProvider } from "./github.js";
import { gitlabProvider } from "./gitlab.js";
import { googleSheetsProvider } from "./google-sheets.js";
import { incidentIoProvider } from "./incident-io.js";
import { notionProvider } from "./notion.js";
import { sentryProvider } from "./sentry.js";
import { sumoLogicProvider } from "./sumo-logic.js";
import { triggerdevProvider } from "./triggerdev.js";
import { warpProvider } from "./warp.js";
import { zendeskProvider } from "./zendesk.js";
import { airtableProvider } from "./airtable.js";
import { vantaProvider } from "./vanta.js";
import { drataProvider } from "./drata.js";
import { coderabbitProvider } from "./coderabbit.js";
import type { ProviderDefinition } from "./types.js";

const PROVIDERS: ProviderDefinition[] = [githubProvider, notionProvider, figmaProvider, gitlabProvider, googleSheetsProvider, sentryProvider, dash0Provider, warpProvider, cursorMcpProvider, datadogProvider, incidentIoProvider, sumoLogicProvider, betterStackProvider, posthogProvider, jamProvider, loomProvider, zendeskProvider, triggerdevProvider, discordProvider, airtableProvider, vantaProvider, drataProvider, coderabbitProvider];

const bySlug = new Map(PROVIDERS.map((provider) => [provider.slug, provider]));
const byId = new Map(PROVIDERS.map((provider) => [provider.id, provider]));

export function listProviders(): ProviderDefinition[] {
  return [...PROVIDERS];
}

export function getProvider(slug: string): ProviderDefinition | null {
  return bySlug.get(slug) ?? byId.get(slug as IntegrationProvider) ?? null;
}
