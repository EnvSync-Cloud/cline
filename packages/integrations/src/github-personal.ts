import { saveIntegration, setGithubLogin } from "@cline/db";
import { encryptSecret } from "@cline/helpers";

/** Stores a personal GitHub login and optional token. Does not call GitHub. */
export async function linkGithubAccount(userId: string, login: string, token?: string | null) {
  const name = login.trim().replace(/^@/, "");
  await setGithubLogin(userId, name);
  await saveIntegration({
    provider: "github",
    scope: "user",
    userId,
    externalLogin: name,
    accessEnc: token?.trim() ? encryptSecret(token.trim()) : undefined,
    status: "connected",
  });
  return { login: name, hasToken: Boolean(token?.trim()) };
}
