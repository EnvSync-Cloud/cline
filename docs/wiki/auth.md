# Auth

## Purpose

People sign in with OIDC, a dev login, or a passkey. Membership starts from an invite. OAuth apps and personal API keys call the HTTP API and MCP. Public Client ID Metadata Documents stay off until `FEATURE_CIMD` is enabled.

## Owns

- `packages/integrations/src/oidc.ts` — OIDC client
- `packages/integrations/src/webauthn.ts` — passkey registration and login
- `apps/web/src/app/login/page.tsx` — login screen
- `apps/web/src/app/join/[token]/route.ts` — single-use invite link
- `apps/web/src/app/api/oauth/token/route.ts` — token endpoint
- `apps/web/src/app/api/oauth/register/route.ts` — dynamic client registration
- `apps/web/src/lib/oauth-metadata.ts` — RFC 8414 metadata; CIMD is advertised only while the flag is on
- `packages/config/src/env.ts` — `FEATURE_CIMD` reader
- `packages/db/src/sql/0023_cimd_public_clients.ts` — public-client storage
- `packages/db/src/queries/oauth.ts` — app and token queries
- `apps/web/src/middleware.ts` — session gate for app routes

## Contracts

- There is no public self-serve signup. An invite, a domain allowlist, or an invite link still creates a user only after the workspace policy allows it.
- Browser sessions use the `cline_session` cookie. The default lifetime is 30 days. The workspace setting can move that between 5 minutes and 400 days.
- Unauthenticated app routes redirect. `/changelog` and `/p/` stay public. See `docs/wiki/releases.md` and `docs/wiki/documents.md`.
- `FEATURE_CIMD` is off when unset. When on, an HTTPS URL can be a public OAuth client id. The document is fetched after login, stored with `token_endpoint_auth_method=none`, and cannot use client credentials or a client secret.
- Dynamic client registration (`FEATURE_DCR_REGISTRATION`) still creates a real app row. Those client ids look like `cln_app_…`. CIMD clients are not that path.
- Authorization-code lifetime is 60 seconds.
- OAuth access tokens (the MCP bearer `cln_oat_…`) default to 30 days. They were 1 hour. Override with `OAUTH_ACCESS_TTL_SECONDS`.
- Refresh tokens default to 90 days and are renewed on refresh. They were 30 days. Override with `OAUTH_REFRESH_TTL_SECONDS`.
- Machine-to-machine (`client_credentials`) access tokens default to 30 days because that grant has no usable refresh token. They were 15 minutes. Override with `OAUTH_M2M_TTL_SECONDS`.
- Each override is an integer number of seconds from 60 through 400 days. A missing or out-of-range value keeps the default. Personal API keys still have no expiry unless one was set on the key. Browser sessions stay on the 30-day default (`SESSION_TTL_SECONDS`) unless the workspace security setting changes them.
- DCR client secrets do not expire. CIMD clients have no secret. Consent grants stay until revoked.

## Change recipes

Change who may sign up:

1. Keep the invite check on the login and join paths (`apps/web/src/app/join/[token]/route.ts` and the OIDC callback).
2. Do not add a public registration form.

Change OAuth metadata:

1. Edit `apps/web/src/lib/oauth-metadata.ts`.
2. Advertise a new endpoint only while its feature flag is on. `apps/web/src/lib/oauth-metadata.test.ts` covers the CIMD case.

## Verify

`pnpm test:unit` includes `apps/web/src/lib/oauth-metadata.test.ts`.

`GET /login` returns 200. A signed-out `GET /` redirects.

## Do not

- Turn `FEATURE_CIMD` on by default.
- Treat a CIMD client as a confidential client with a secret.
- Share the authenticated React tree with a public `/p/` or `/changelog` response.
