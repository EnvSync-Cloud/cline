import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { isPrivateAddress } from "@cline/integrations";
import type { AgentPreset } from "./presets";

function blockedHostname(host: string): boolean {
  return host === "localhost" || host === "0.0.0.0" || host === "metadata.google.internal" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal");
}

/** Ollama may call a loopback or LAN host. Everyone else follows the MCP private-host rule. */
export function agentAllowsPrivateHost(preset: AgentPreset): boolean {
  if (preset === "ollama") return true;
  if (process.env.ALLOW_PRIVATE_MCP_HOSTS === "1") return true;
  return process.env.NODE_ENV !== "production";
}

export async function assertAgentBaseUrl(raw: string, preset: AgentPreset): Promise<string> {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new Error("Provider URL is not valid.");
  }
  if (url.username || url.password) throw new Error("Provider URL cannot include credentials.");
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("Provider URL must be http or https.");
  const allowPrivate = agentAllowsPrivateHost(preset);
  if (!allowPrivate && url.protocol !== "https:") throw new Error("Provider URL must use https.");
  const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (!host) throw new Error("Provider URL is not valid.");
  if (!allowPrivate && (blockedHostname(host) || (isIP(host) !== 0 && isPrivateAddress(host)))) {
    throw new Error("That provider host is not allowed.");
  }
  if (!allowPrivate && isIP(host) === 0) {
    let records: { address: string }[] = [];
    try {
      records = await lookup(host, { all: true, verbatim: true });
    } catch {
      throw new Error("Could not resolve the provider host.");
    }
    if (records.length === 0 || records.some((record) => isPrivateAddress(record.address))) {
      throw new Error("That provider host is not allowed.");
    }
  }
  const path = url.pathname.replace(/\/+$/, "");
  return `${url.origin}${path}`;
}

export function joinProviderUrl(baseUrl: string, path: string): string {
  const base = baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
  return new URL(path.replace(/^\//, ""), base).toString();
}
