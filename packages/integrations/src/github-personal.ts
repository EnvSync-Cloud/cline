import { getIntegration, saveIntegration, setGithubLogin } from "@cline/db";
import { encryptSecret } from "@cline/helpers";

export type GithubOAuthLinkInput = {
  githubUserId: number;
  name?: string | null;
  avatarUrl?: string | null;
  email?: string | null;
  refreshToken?: string | null;
  tokenExpiresAt?: string | null;
  scopes?: string[];
};

export type GithubMemberLink = {
  linked: boolean;
  githubLogin: string | null;
  githubUserId: number | null;
  name: string | null;
  avatarUrl: string | null;
  email: string | null;
  scopes: string[];
  linkedAt: string | null;
  via: "oauth" | "manual" | null;
};

/**
 * Stores a personal GitHub login on the user's `integration_connections` row (scope "user").
 * Manual linking (login + optional token) keeps working; the OAuth callback passes `oauth`
 * with the verified profile so the member link carries GitHub's id, avatar and scopes.
 */
export async function linkGithubAccount(userId: string, login: string, token?: string | null, oauth?: GithubOAuthLinkInput) {
  const name = login.trim().replace(/^@/, "");
  await setGithubLogin(userId, name);
  const meta = oauth
    ? {
        via: "oauth",
        githubUserId: oauth.githubUserId,
        name: oauth.name ?? null,
        avatarUrl: oauth.avatarUrl ?? null,
        email: oauth.email ?? null,
        tokenExpiresAt: oauth.tokenExpiresAt ?? null,
        scopes: oauth.scopes ?? [],
        linkedAt: new Date().toISOString(),
      }
    : { via: "manual", linkedAt: new Date().toISOString() };
  await saveIntegration({
    provider: "github",
    scope: "user",
    userId,
    externalLogin: name,
    externalAccountId: oauth ? String(oauth.githubUserId) : undefined,
    accessEnc: token?.trim() ? encryptSecret(token.trim()) : undefined,
    refreshEnc: oauth?.refreshToken ? encryptSecret(oauth.refreshToken) : undefined,
    status: "connected",
    meta,
  });
  return { login: name, hasToken: Boolean(token?.trim()) };
}

export async function unlinkGithubAccount(userId: string): Promise<void> {
  await setGithubLogin(userId, null);
  await saveIntegration({ provider: "github", scope: "user", userId, accessEnc: null, refreshEnc: null, status: "disconnected", meta: {} });
}

export async function getGithubMemberLink(userId: string): Promise<GithubMemberLink> {
  const row = await getIntegration("github", "user", userId);
  const meta = (row?.meta && typeof row.meta === "object" ? row.meta : {}) as Record<string, unknown>;
  const linked = Boolean(row && row.status === "connected" && row.externalLogin);
  const str = (value: unknown) => (typeof value === "string" ? value : null);
  return {
    linked,
    githubLogin: linked ? (row?.externalLogin ?? null) : null,
    githubUserId: linked && typeof meta.githubUserId === "number" ? meta.githubUserId : null,
    name: linked ? str(meta.name) : null,
    avatarUrl: linked ? str(meta.avatarUrl) : null,
    email: linked ? str(meta.email) : null,
    scopes: linked && Array.isArray(meta.scopes) ? meta.scopes.filter((item): item is string => typeof item === "string") : [],
    linkedAt: linked ? str(meta.linkedAt) ?? row?.createdAt.toISOString() ?? null : null,
    via: linked ? (meta.via === "oauth" ? "oauth" : "manual") : null,
  };
}
