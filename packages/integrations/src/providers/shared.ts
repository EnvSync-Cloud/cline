import { BlockList, isIP } from "node:net";
import { createHmac, timingSafeEqual } from "node:crypto";
import { getEnv, INBOX_SOURCES, type ExternalLinkKind, type InboxSource, type IntegrationProvider } from "@cline/config";
import { createIssue, ensureLabel, findIssueByExternalKey, getIssueById, getProviderConnection, listExternalLinks, recordInboxEvent, setIssueLabels, upsertExternalLink, listRepos, saveRepo } from "@cline/db";
import { getProvider } from "./registry.js";

const blockers = new BlockList();
blockers.addSubnet("10.0.0.0", 8, "ipv4");
blockers.addSubnet("172.16.0.0", 12, "ipv4");
blockers.addSubnet("192.168.0.0", 16, "ipv4");
blockers.addSubnet("127.0.0.0", 8, "ipv4");
blockers.addSubnet("169.254.0.0", 16, "ipv4");
blockers.addSubnet("0.0.0.0", 8, "ipv4");
blockers.addAddress("::1", "ipv6");
blockers.addSubnet("fc00::", 7, "ipv6");
blockers.addSubnet("fe80::", 10, "ipv6");

function privateHostsAllowed(): boolean {
  const flag = getEnv().ALLOW_PRIVATE_MCP_HOSTS.trim().toLowerCase();
  return flag === "1" || flag === "true" || flag === "yes" || flag === "on";
}

export function assertPublicHttps(url: URL): void {
  if (url.protocol !== "https:") throw new Error("Only https URLs are allowed.");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local")) throw new Error("That host is not allowed.");
  if (isIP(host) && blockers.check(host)) throw new Error("That host is not allowed.");
  if (!privateHostsAllowed() && (host === "metadata.google.internal" || host === "169.254.169.254")) throw new Error("That host is not allowed.");
}

export async function safeFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const parsed = new URL(url);
  if (!privateHostsAllowed()) assertPublicHttps(parsed);
  else if (parsed.protocol !== "https:" && parsed.protocol !== "http:") throw new Error("Only http(s) URLs are allowed.");
  return fetch(parsed, { ...init, signal: init.signal ?? AbortSignal.timeout(15_000) });
}

export function verifyHmac(raw: string, header: string | null | undefined, secret: string, algo: "sha256" | "sha1", prefix?: string): boolean {
  if (!header || !secret) return false;
  const expectedHex = createHmac(algo, secret).update(raw).digest("hex");
  const expected = prefix ? `${prefix}${expectedHex}` : expectedHex;
  const left = Buffer.from(expected);
  const right = Buffer.from(header.trim());
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

export async function loadCredentials(provider: IntegrationProvider): Promise<{ secrets: Record<string, string>; meta: Record<string, unknown>; webhookSecret: string | null } | null> {
  const row = await getProviderConnection(provider);
  if (!row || row.status === "disconnected") return null;
  const meta = { ...row.meta };
  delete meta.webhookSecretEnc;
  return { secrets: row.secrets, meta, webhookSecret: row.webhookSecret };
}

async function externalRepoId(provider: string): Promise<string> {
  const fullName = `ext/${provider}`;
  const existing = (await listRepos()).find((repo) => repo.fullName === fullName);
  if (existing) return existing.id;
  const saved = await saveRepo({ fullName, defaultBranch: "main", syncEnabled: false });
  return saved.id;
}

export async function linkExternal(issueId: string, input: { provider: string; externalId: string; url?: string | null; title?: string; kind?: ExternalLinkKind }): Promise<void> {
  const repoId = await externalRepoId(input.provider);
  await upsertExternalLink({
    issueId,
    repoId,
    kind: input.kind ?? "issue",
    externalId: input.externalId,
    url: input.url ?? null,
    title: input.title ?? input.externalId,
  });
}

export async function createIssueFromExternal(input: {
  provider: IntegrationProvider;
  externalId: string;
  externalUrl?: string | null;
  title: string;
  description?: string;
  priority?: string;
  teamId?: string | null;
  labels?: string[];
  kind?: ExternalLinkKind;
}): Promise<{ id: string; created: boolean }> {
  const externalKey = `${input.provider}:${input.externalId}`;
  const source = INBOX_SOURCES.includes(input.provider as InboxSource) ? (input.provider as InboxSource) : "system";
  const existing = await findIssueByExternalKey(externalKey);
  if (existing) {
    await recordInboxEvent({
      source,
      eventType: "webhook",
      deliveryId: externalKey,
      issueId: existing.id,
      payload: { title: input.title, url: input.externalUrl ?? null },
    });
    return { id: existing.id, created: false };
  }
  const labelIds: string[] = [];
  for (const name of input.labels ?? []) {
    const label = await ensureLabel(name);
    labelIds.push(label.id);
  }
  const issue = await createIssue({
    title: input.title,
    description: input.description,
    state: "Todo",
    priority: input.priority,
    teamId: input.teamId ?? undefined,
    source,
    externalKey,
    labelIds,
  });
  if (labelIds.length) await setIssueLabels(issue.id, labelIds);
  await linkExternal(issue.id, { provider: input.provider, externalId: input.externalId, url: input.externalUrl, title: input.title, kind: input.kind });
  await recordInboxEvent({
    source,
    eventType: "webhook",
    deliveryId: externalKey,
    issueId: issue.id,
    payload: { title: input.title, url: input.externalUrl ?? null },
  });
  return { id: issue.id, created: true };
}

export async function resolveExternalOnIssueClose(issueId: string): Promise<void> {
  const issue = await getIssueById(issueId);
  if (!issue) return;
  const links = await listExternalLinks(issueId);
  const providers = new Set<string>();
  for (const link of links) {
    if (link.repoFullName.startsWith("ext/")) providers.add(link.repoFullName.slice(4));
  }
  for (const slug of providers) {
    const provider = getProvider(slug);
    if (!provider?.onIssueEvent) continue;
    const creds = await loadCredentials(provider.id);
    if (!creds) continue;
    await provider.onIssueEvent({ issueId, event: "issue.completed", secrets: creds.secrets, meta: creds.meta });
  }
}
