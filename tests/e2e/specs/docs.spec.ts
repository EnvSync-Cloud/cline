import { api, expect, listTeams, openPage, test } from "../fixtures";

type Doc = { id: string; title: string; visibility: string; updatedAt: string; createdAt: string };

test.describe("docs", () => {
  test("v1 lists documents", async ({ request }) => {
    const body = await api<{ data: Doc[] }>(request, "GET", "/api/v1/documents");
    expect(Array.isArray(body.data)).toBe(true);
  });

  test("v1 document list honours limit", async ({ request }) => {
    const body = await api<{ data: Doc[] }>(request, "GET", "/api/v1/documents?limit=1");
    expect(body.data.length).toBeLessThanOrEqual(1);
  });

  test("v1 reads a single document", async ({ request }) => {
    const list = await api<{ data: Doc[] }>(request, "GET", "/api/v1/documents?limit=1");
    test.skip(list.data.length === 0, "no documents");
    const doc = await api<Doc>(request, "GET", `/api/v1/documents/${list.data[0]!.id}`);
    expect(doc.id).toBe(list.data[0]!.id);
    expect(doc.title).toBe(list.data[0]!.title);
  });

  test("v1 returns 404 for a missing document", async ({ request }) => {
    await api(request, "GET", "/api/v1/documents/00000000-0000-4000-8000-000000000000", undefined, [404]);
  });

  test("documents index renders", async ({ page }) => {
    await openPage(page, "/docs");
    await expect(page.getByText(/Documents/).first()).toBeVisible();
  });

  test("documents index lists an existing document", async ({ page, request }) => {
    const list = await api<{ data: Doc[] }>(request, "GET", "/api/v1/documents?limit=5");
    test.skip(list.data.length === 0, "no documents");
    await openPage(page, "/docs");
    const titles = list.data.map((doc) => doc.title).filter(Boolean);
    await expect(page.getByText(titles[0]!, { exact: false }).first()).toBeVisible();
  });

  test("document page renders its title", async ({ page, request }) => {
    const list = await api<{ data: Doc[] }>(request, "GET", "/api/v1/documents?limit=1");
    test.skip(list.data.length === 0, "no documents");
    const doc = list.data[0]!;
    await openPage(page, `/docs/${doc.id}`);
    await expect(page.getByText(doc.title).first()).toBeVisible();
  });

  test("document page uses the compact rail sidebar", async ({ page, request }) => {
    const list = await api<{ data: Doc[] }>(request, "GET", "/api/v1/documents?limit=1");
    test.skip(list.data.length === 0, "no documents");
    await openPage(page, `/docs/${list.data[0]!.id}`);
    const box = await page.getByTestId("app-sidebar").boundingBox();
    expect(box?.width ?? 0).toBeLessThanOrEqual(56);
  });

  test("team documents page renders", async ({ page, request }) => {
    const [team] = await listTeams(request);
    await openPage(page, `/teams/${team!.key}/docs`);
  });

  test("documents feature settings render", async ({ page }) => {
    await openPage(page, "/settings/features/documents");
  });
});
