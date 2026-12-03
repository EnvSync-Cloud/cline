import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { api, expect, test } from "../fixtures";

const meta = () => JSON.parse(readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "../.auth/meta.json"), "utf8")) as { sessionId: string; user: { id: string; email: string; role: string } };

test.describe("auth", () => {
  test.describe("signed out", () => {
    test.use({ storageState: { cookies: [], origins: [] } });

    test("app pages redirect to /login", async ({ page }) => {
      await page.goto("/my-issues");
      await expect(page).toHaveURL(/\/login/);
    });

    test("inbox redirects to /login", async ({ request }) => {
      const response = await request.get("/inbox", { maxRedirects: 0 });
      expect([302, 303, 307, 308]).toContain(response.status());
      expect(response.headers().location).toContain("/login");
    });

    test("login page renders a sign-in action", async ({ page }) => {
      await page.goto("/login");
      await expect(page.getByRole("button").or(page.getByRole("link")).first()).toBeVisible();
      await expect(page.locator("body")).not.toContainText(/Application error/);
    });

    test("v1 API rejects anonymous requests", async ({ request }) => {
      const response = await request.get("/api/v1/users/me");
      expect(response.status()).toBe(401);
    });

    test("v1 API rejects an unknown personal key", async ({ request }) => {
      const response = await request.get("/api/v1/users/me", { headers: { authorization: "Bearer cln_pat_00000000_invalid" } });
      expect(response.status()).toBe(401);
    });

    test("v1 API rejects an unknown OAuth token", async ({ request }) => {
      const response = await request.get("/api/v1/issues", { headers: { authorization: "Bearer cln_oat_invalid" } });
      expect(response.status()).toBe(401);
    });

    test("forged session cookie is not accepted", async ({ request }) => {
      const response = await request.get("/api/v1/users/me", { headers: { cookie: "cline_session=e2e_forged_token" } });
      expect(response.status()).toBe(401);
    });

    test("realtime token requires a session", async ({ request }) => {
      const response = await request.get("/api/realtime/token");
      expect(response.status()).toBeGreaterThanOrEqual(400);
    });
  });

  test("whoami returns the signed-in session user", async ({ request }) => {
    const body = await api(request, "GET", "/api/auth/whoami");
    expect(body.id).toBe(meta().user.id);
    expect(body.via).toBe("session");
  });

  test("v1 users/me matches the session", async ({ request }) => {
    const body = await api(request, "GET", "/api/v1/users/me");
    expect(body.email).toBe(meta().user.email);
    expect(body.status).toBe("active");
  });

  test("realtime token is issued for a signed-in user", async ({ request }) => {
    const body = await api<{ token: string }>(request, "GET", "/api/realtime/token");
    expect(body.token.split(".")).toHaveLength(2);
  });

  test("signed-in user sees their name in the sidebar", async ({ page }) => {
    await page.goto("/my-issues");
    const user = meta().user as { name?: string | null; email: string };
    await expect(page.getByTestId("app-sidebar")).toContainText(user.name ?? user.email.split("@")[0]!);
  });

  test("users list includes the signed-in user", async ({ request }) => {
    const body = await api<{ data: { id: string }[] }>(request, "GET", "/api/v1/users");
    expect(body.data.map((user) => user.id)).toContain(meta().user.id);
  });
});
