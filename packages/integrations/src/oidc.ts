// TODO: OIDC SSO provider config & invite allowlist check.
// - Configure the IdP the user names (Google, GitHub, or custom); ask if unspecified.
// - A user cannot sign in unless they have a valid invite. No self-serve signup.
// Left for local Grok CLI TeachX. Do not implement OIDC or the allowlist here.

export type OidcConfigStub = null;

export function getOidcConfig(): OidcConfigStub {
  // TODO: return typed OIDC issuer/client configuration.
  return null;
}

export async function assertInviteAllowlist(_profile: unknown): Promise<void> {
  throw new Error("Not implemented: OIDC invite allowlist check");
}
