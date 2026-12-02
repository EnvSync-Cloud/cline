import { getIntegration } from "@cline/db";
import { decryptSecret } from "@cline/helpers";
import { installationToken } from "./github-app.js";

// Re-exported here so the package barrel (index.ts) does not need to change.
export * from "./github-app.js";
export * from "./github-oauth.js";

/** Prefers the org GitHub App installation token, then falls back to a stored workspace token. */
export async function workspaceGithubToken(): Promise<string | null> {
  const appToken = await installationToken();
  if (appToken) return appToken;
  const row = await getIntegration("github", "workspace");
  if (!row?.accessEnc || row.status === "disconnected") return null;
  try {
    return decryptSecret(row.accessEnc);
  } catch {
    return null;
  }
}
