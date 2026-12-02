import { getIntegration } from "@cline/db";
import { decryptSecret } from "@cline/helpers";

export async function workspaceGithubToken(): Promise<string | null> {
  const row = await getIntegration("github", "workspace");
  if (!row?.accessEnc || row.status === "disconnected") return null;
  try {
    return decryptSecret(row.accessEnc);
  } catch {
    return null;
  }
}
