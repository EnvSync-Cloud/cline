import { getIntegration } from "@cline/db";
import { decryptSecret } from "@cline/helpers";
import { installationToken } from "./github-app.js";

// Re-exported here so the package barrel (index.ts) does not need to change.
export * from "./github-app.js";
export * from "./github-oauth.js";

function readToken(row: { accessEnc: string | null; status: string } | null | undefined): string | null {
  if (!row?.accessEnc || row.status === "disconnected") return null;
  try {
    return decryptSecret(row.accessEnc);
  } catch {
    return null;
  }
}

/** Personal OAuth or manual token for this member, when one is stored. */
export async function userGithubToken(userId: string): Promise<string | null> {
  return readToken(await getIntegration("github", "user", userId));
}

/** Prefers the org GitHub App installation token, then falls back to a stored workspace token. */
export async function workspaceGithubToken(): Promise<string | null> {
  const appToken = await installationToken();
  if (appToken) return appToken;
  return readToken(await getIntegration("github", "workspace"));
}
