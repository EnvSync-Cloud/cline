import { OAUTH_TOKEN_SCOPES, cimdEnabled, dcrRegistrationEnabled, getEnv } from "@cline/config";

/** Public origin used as the OAuth issuer. */
export function oauthIssuer(): string {
  return getEnv().APP_ORIGIN.replace(/\/+$/, "");
}

/** RFC 8414 authorization server metadata. `registration_endpoint` appears only while DCR registration is on. CIMD is advertised only while `FEATURE_CIMD` is on. */
export function authorizationServerMetadata(): Record<string, unknown> {
  const issuer = oauthIssuer();
  const dcr = dcrRegistrationEnabled();
  const cimd = cimdEnabled();
  const confidential = ["client_secret_basic", "client_secret_post"];
  return {
    issuer,
    authorization_endpoint: `${issuer}/oauth/authorize`,
    token_endpoint: `${issuer}/api/oauth/token`,
    revocation_endpoint: `${issuer}/api/oauth/revoke`,
    introspection_endpoint: `${issuer}/api/oauth/introspect`,
    ...(dcr ? { registration_endpoint: `${issuer}/api/oauth/register` } : {}),
    ...(cimd ? { client_id_metadata_document_supported: true } : {}),
    scopes_supported: [...OAUTH_TOKEN_SCOPES],
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token", "client_credentials"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: cimd ? [...confidential, "none"] : confidential,
    revocation_endpoint_auth_methods_supported: confidential,
    introspection_endpoint_auth_methods_supported: confidential,
  };
}
