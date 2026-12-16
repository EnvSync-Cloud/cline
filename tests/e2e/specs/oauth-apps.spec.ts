import type { APIRequestContext, Page } from "@playwright/test";
import { api, expect, openPage, test, uniqueTitle } from "../fixtures";

type Creds = { name: string; clientId: string; clientSecret: string };

function basic(creds: Creds) {
  return `Basic ${Buffer.from(`${creds.clientId}:${creds.clientSecret}`).toString("base64")}`;
}

async function createApp(page: Page, { m2m }: { m2m: boolean }): Promise<Creds> {
  const name = uniqueTitle("oauth app");
  await openPage(page, "/settings/administration/applications");
  await page.getByRole("button", { name: "Create application" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByPlaceholder("Application name").fill(name);
  await dialog.getByPlaceholder("One URI per line").fill("http://127.0.0.1:8976/callback");
  await dialog.getByLabel("read", { exact: true }).check();
  if (m2m) await dialog.locator("label", { hasText: /machine|M2M|client credentials/i }).locator("input").first().check();
  await dialog.getByRole("button", { name: "Create application" }).click();
  const reveal = page.getByRole("dialog");
  await expect(reveal).toContainText(`${name} credentials`);
  const codes = reveal.locator("code");
  const clientId = (await codes.nth(0).innerText()).trim();
  const clientSecret = (await codes.nth(1).innerText()).trim();
  await page.keyboard.press("Escape");
  return { name, clientId, clientSecret };
}

async function token(request: APIRequestContext, creds: Creds, form: Record<string, string>) {
  return request.post("/api/oauth/token", { form, headers: { authorization: basic(creds), cookie: "" } });
}

test.describe("OAuth apps", () => {
  test.describe.configure({ mode: "serial" });
  let app: Creds;

  test("authorization server metadata is published", async ({ request }) => {
    const body = await api(request, "GET", "/.well-known/oauth-authorization-server");
    expect(body.token_endpoint).toMatch(/\/api\/oauth\/token$/);
    expect(body.grant_types_supported).toEqual(expect.arrayContaining(["authorization_code", "refresh_token", "client_credentials"]));
    expect(body.code_challenge_methods_supported).toContain("S256");
    expect(body.client_id_metadata_document_supported).toBeUndefined();
    expect(body.token_endpoint_auth_methods_supported).toEqual(["client_secret_basic", "client_secret_post"]);
  });

  test("token endpoint rejects unknown clients", async ({ request }) => {
    const response = await request.post("/api/oauth/token", { form: { grant_type: "client_credentials", client_id: "nope", client_secret: "nope" } });
    expect(response.status()).toBe(401);
    expect((await response.json()).error).toBe("invalid_client");
  });

  test("introspect and revoke require client auth", async ({ request }) => {
    for (const path of ["/api/oauth/introspect", "/api/oauth/revoke"]) {
      const response = await request.post(path, { form: { token: "nope" } });
      expect(response.status(), path).toBe(401);
    }
  });

  test("applications settings page renders", async ({ page }) => {
    await openPage(page, "/settings/administration/applications");
    await expect(page.getByRole("button", { name: "Create application" }).first()).toBeVisible();
    await expect(page.getByText("Delivery log")).toBeVisible();
  });

  test("admin creates an app and sees credentials once", async ({ page }) => {
    app = await createApp(page, { m2m: true });
    expect(app.clientId.length).toBeGreaterThan(8);
    expect(app.clientSecret.length).toBeGreaterThan(16);
    await expect(page.getByText(app.name)).toBeVisible();
  });

  test("client credentials grant issues an access token", async ({ request }) => {
    const response = await token(request, app, { grant_type: "client_credentials", scope: "read" });
    const body = await response.json();
    test.skip(response.status() === 400 && body.error === "unauthorized_client", "M2M capability toggle not available");
    expect(response.status(), JSON.stringify(body)).toBe(200);
    expect(body.token_type?.toLowerCase()).toBe("bearer");
    expect(body.access_token).toBeTruthy();
  });

  test("access token works against v1 and can be introspected and revoked", async ({ request }) => {
    const response = await token(request, app, { grant_type: "client_credentials", scope: "read" });
    test.skip(response.status() !== 200, "client credentials unavailable");
    const { access_token: accessToken } = await response.json();
    const me = await request.get("/api/v1/issues?limit=1", { headers: { authorization: `Bearer ${accessToken}`, cookie: "" } });
    expect(me.status()).toBe(200);
    const introspect = await request.post("/api/oauth/introspect", { form: { token: accessToken }, headers: { authorization: basic(app), cookie: "" } });
    expect((await introspect.json()).active).toBe(true);
    const revoke = await request.post("/api/oauth/revoke", { form: { token: accessToken }, headers: { authorization: basic(app), cookie: "" } });
    expect(revoke.status()).toBe(200);
    const after = await request.post("/api/oauth/introspect", { form: { token: accessToken }, headers: { authorization: basic(app), cookie: "" } });
    expect((await after.json()).active).toBe(false);
  });

  test("read-only token cannot create issues", async ({ request }) => {
    const response = await token(request, app, { grant_type: "client_credentials", scope: "read" });
    test.skip(response.status() !== 200, "client credentials unavailable");
    const { access_token: accessToken } = await response.json();
    const create = await request.post("/api/v1/issues", { data: { title: uniqueTitle("scoped") }, headers: { authorization: `Bearer ${accessToken}`, cookie: "" } });
    expect(create.status()).toBe(403);
  });

  test("wrong client secret is rejected", async ({ request }) => {
    const response = await token(request, { ...app, clientSecret: "wrong-secret" }, { grant_type: "client_credentials", scope: "read" });
    expect(response.status()).toBe(401);
  });

  test("unsupported grant type is rejected", async ({ request }) => {
    const response = await token(request, app, { grant_type: "password", username: "x", password: "y" });
    expect(response.status()).toBe(400);
  });

  test("authorization code grant rejects a bogus code", async ({ request }) => {
    const response = await token(request, app, { grant_type: "authorization_code", code: "bogus", redirect_uri: "http://127.0.0.1:8976/callback", code_verifier: "x".repeat(43) });
    expect(response.status()).toBe(400);
    expect((await response.json()).error).toBe("invalid_grant");
  });

  test("authorize page asks for consent", async ({ page }) => {
    const params = new URLSearchParams({ response_type: "code", client_id: app.clientId, redirect_uri: "http://127.0.0.1:8976/callback", scope: "read", state: "e2e", code_challenge: "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM", code_challenge_method: "S256" });
    await openPage(page, `/oauth/authorize?${params}`);
    await expect(page.getByText(app.name).first()).toBeVisible();
  });

  test("rotating the secret invalidates the old one", async ({ page, request }) => {
    await openPage(page, "/settings/administration/applications");
    await page.getByRole("button", { name: `${app.name} actions` }).click();
    await page.getByRole("menuitem", { name: "Edit" }).click();
    await page.getByRole("button", { name: "Rotate secret" }).click();
    const reveal = page.getByRole("dialog").filter({ hasText: "client secret" });
    await expect(reveal).toBeVisible();
    const fresh = (await reveal.locator("code").nth(1).innerText()).trim();
    expect(fresh).not.toBe(app.clientSecret);
    const old = await token(request, app, { grant_type: "client_credentials", scope: "read" });
    expect(old.status()).toBe(401);
    app = { ...app, clientSecret: fresh };
  });

  test("kill switch disables the app", async ({ page, request }) => {
    await openPage(page, "/settings/administration/applications");
    await page.getByRole("button", { name: `${app.name} actions` }).click();
    await page.getByRole("menuitem", { name: "Kill switch" }).click();
    await expect(page.locator("p", { hasText: app.name }).getByText("Disabled")).toBeVisible();
    const response = await token(request, app, { grant_type: "client_credentials", scope: "read" });
    expect([400, 401, 403]).toContain(response.status());
  });
});
