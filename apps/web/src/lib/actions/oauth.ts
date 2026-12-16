"use server";

import { audit, actor, requireAdmin } from "@/lib/action-context";
import {
  OAuthFlowError,
  createAuthorizationCode,
  createOAuthApp,
  listAuthorizationsForUser,
  listOAuthApps,
  listWebhookDeliveries,
  oauthErrorRedirect,
  previewAuthorizationRequest,
  revokeAuthorization,
  rotateOAuthClientSecret,
  rotateWebhookSecret,
  setOAuthAppEnabled,
  updateOAuthApp,
} from "@cline/db";
import { cimdEnabled, dcrRegistrationEnabled } from "@cline/config";
import { ensureCimdClient } from "@/lib/cimd";
import { redirect } from "next/navigation";
import { captureServerEvent } from "../analytics/server";

function field(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
}

function requestFromForm(form: FormData) {
  return {
    clientId: field(form, "client_id"),
    redirectUri: field(form, "redirect_uri"),
    scope: field(form, "scope"),
    state: field(form, "state"),
    codeChallenge: field(form, "code_challenge"),
    codeChallengeMethod: field(form, "code_challenge_method"),
    responseType: field(form, "response_type"),
  };
}

function backToConsent(form: FormData, message: string): never {
  const params = new URLSearchParams();
  for (const key of ["client_id", "redirect_uri", "scope", "state", "code_challenge", "code_challenge_method", "response_type"]) {
    const value = field(form, key);
    if (value) params.set(key, value);
  }
  params.set("oauth_error", message.slice(0, 180));
  redirect(`/oauth/authorize?${params.toString()}`);
}

export async function listOAuthAppsAction() {
  await requireAdmin();
  return listOAuthApps();
}

export async function getOAuthFeatureFlagsAction(): Promise<{ dcrRegistration: boolean; cimd: boolean }> {
  await requireAdmin();
  return { dcrRegistration: dcrRegistrationEnabled(), cimd: cimdEnabled() };
}

export async function listWebhookDeliveriesAction(appId?: string) {
  await requireAdmin();
  return listWebhookDeliveries({ appId, limit: 30 });
}

function friendlyAppError(error: unknown): never {
  const code = (error as { code?: string; cause?: { code?: string } }).code ?? (error as { cause?: { code?: string } }).cause?.code;
  if (code === "23503") throw new Error("That connector or logo was not found.");
  throw error;
}

export async function createOAuthAppAction(input: {
  name: string;
  description?: string;
  developer?: string;
  developerUrl?: string;
  redirectUris: string[];
  scopes: string[];
  webhookUrl?: string | null;
  isAgent?: boolean;
  agentMcpConnectorId?: string | null;
  logoMediaId?: string | null;
}) {
  const admin = await requireAdmin();
  try {
    const created = await createOAuthApp({ ...input, createdBy: admin.id });
    await audit("oauth_app.created", "oauth_app", created.app.id, { name: created.app.name, isAgent: created.app.isAgent });
    captureServerEvent(admin.id, "oauth_app_created", { appId: created.app.id, name: created.app.name, isAgent: created.app.isAgent });
    return created;
  } catch (error) {
    friendlyAppError(error);
  }
}

export async function updateOAuthAppAction(input: {
  id: string;
  name?: string;
  description?: string;
  developer?: string;
  developerUrl?: string;
  redirectUris?: string[];
  scopes?: string[];
  webhookUrl?: string | null;
  isAgent?: boolean;
  agentMcpConnectorId?: string | null;
  logoMediaId?: string | null;
}) {
  await requireAdmin();
  try {
    const updated = await updateOAuthApp(input);
    await audit("oauth_app.updated", "oauth_app", updated.app.id, { name: updated.app.name });
    return updated;
  } catch (error) {
    friendlyAppError(error);
  }
}

export async function rotateOAuthClientSecretAction(id: string) {
  await requireAdmin();
  const rotated = await rotateOAuthClientSecret(id);
  await audit("oauth_app.updated", "oauth_app", id, { rotated: "client_secret" });
  return rotated;
}

export async function rotateWebhookSecretAction(id: string) {
  await requireAdmin();
  const rotated = await rotateWebhookSecret(id);
  await audit("oauth_app.updated", "oauth_app", id, { rotated: "webhook_secret" });
  return rotated;
}

export async function setOAuthAppEnabledAction(id: string, enabled: boolean) {
  await requireAdmin();
  const app = await setOAuthAppEnabled(id, enabled);
  await audit(enabled ? "oauth_app.updated" : "oauth_app.disabled", "oauth_app", id, { enabled });
  return app;
}

export async function listMyAuthorizationsAction() {
  const user = await actor();
  return listAuthorizationsForUser(user.id);
}

export async function revokeMyAuthorizationAction(id: string) {
  const user = await actor();
  const result = await revokeAuthorization(id, { id: user.id, role: user.role });
  await audit("oauth.authorization_revoked", "oauth_authorization", id, { appId: result.appId, userId: result.userId });
  await audit("oauth.revoked", "oauth_authorization", id, { appId: result.appId });
}

export async function approveOAuthAction(form: FormData) {
  const user = await actor();
  const input = requestFromForm(form);
  const chosen = form.getAll("scope_choice").filter((value): value is string => typeof value === "string");
  try {
    await ensureCimdClient(input.clientId, user.id);
    const preview = await previewAuthorizationRequest(input);
    const allowed = new Set(preview.scopes);
    const scopes = chosen.filter((scope) => allowed.has(scope));
    if (scopes.length === 0) throw new OAuthFlowError("invalid_scope", "Choose at least one scope.", true, 400);
    const issued = await createAuthorizationCode({ ...input, scope: scopes.join(" "), userId: user.id });
    await audit("oauth.authorized", "oauth_app", issued.appId, { scopes: issued.scopes });
    redirect(issued.redirectTo);
  } catch (error) {
    if (error instanceof OAuthFlowError) {
      if (error.redirectable && input.redirectUri) redirect(oauthErrorRedirect(input.redirectUri, error.oauthError, input.state, error.message));
      backToConsent(form, error.message);
    }
    throw error;
  }
}

export async function denyOAuthAction(form: FormData) {
  const input = requestFromForm(form);
  const user = await actor();
  try {
    await ensureCimdClient(input.clientId, user.id);
    await previewAuthorizationRequest(input);
  } catch (error) {
    if (error instanceof OAuthFlowError && error.redirectable && input.redirectUri) {
      redirect(oauthErrorRedirect(input.redirectUri, error.oauthError, input.state, error.message));
    }
    if (error instanceof OAuthFlowError) backToConsent(form, error.message);
    throw error;
  }
  redirect(oauthErrorRedirect(input.redirectUri, "access_denied", input.state, "The request was denied."));
}
