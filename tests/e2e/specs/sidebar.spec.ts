import { expect, openPage, test, waitForHydration } from "../fixtures";

test.describe("sidebar", () => {
  test.afterEach(async ({ page }) => {
    await page.evaluate(() => window.localStorage.removeItem("cline:sidebar-width")).catch(() => undefined);
  });

  test("defaults to a 244px Linear-style width", async ({ page }) => {
    await openPage(page, "/my-issues");
    await page.evaluate(() => window.localStorage.removeItem("cline:sidebar-width"));
    await page.reload();
    await waitForHydration(page);
    const box = await page.getByTestId("app-sidebar").boundingBox();
    expect(Math.round(box?.width ?? 0)).toBe(244);
  });

  test("personal rows keep the same 28px height as team rows", async ({ page }) => {
    await openPage(page, "/my-issues");
    const nav = page.getByRole("navigation", { name: "Primary" });
    const top = await nav.getByRole("link", { name: "My issues" }).boundingBox();
    const team = await nav.getByRole("link", { name: "Issues", exact: true }).first().boundingBox();
    expect(Math.round(top?.height ?? 0)).toBe(28);
    expect(Math.round(team?.height ?? 0)).toBe(28);
  });

  test("workspace block has room above the first row", async ({ page }) => {
    await openPage(page, "/my-issues");
    const block = await page.getByTestId("workspace-block").boundingBox();
    expect(Math.round(block?.height ?? 0)).toBeGreaterThanOrEqual(48);
  });

  test("drag handle resizes and persists the width", async ({ page }) => {
    await openPage(page, "/my-issues");
    const handle = page.getByRole("separator", { name: "Resize sidebar" });
    const box = (await handle.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + 200);
    await page.mouse.down();
    await page.mouse.move(box.x + 60, box.y + 200, { steps: 6 });
    await page.mouse.up();
    const width = (await page.getByTestId("app-sidebar").boundingBox())!.width;
    expect(width).toBeGreaterThan(280);
    await page.reload();
    await waitForHydration(page);
    await expect.poll(async () => Math.round((await page.getByTestId("app-sidebar").boundingBox())!.width)).toBe(Math.round(width));
  });

  test("width is clamped and double-click resets it", async ({ page }) => {
    await openPage(page, "/my-issues");
    const handle = page.getByRole("separator", { name: "Resize sidebar" });
    const box = (await handle.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + 200);
    await page.mouse.down();
    await page.mouse.move(box.x + 600, box.y + 200, { steps: 6 });
    await page.mouse.up();
    expect(Math.round((await page.getByTestId("app-sidebar").boundingBox())!.width)).toBe(360);
    await handle.dblclick();
    expect(Math.round((await page.getByTestId("app-sidebar").boundingBox())!.width)).toBe(244);
  });

  test("section toggles collapse and expand the workspace group", async ({ page }) => {
    await openPage(page, "/my-issues");
    const nav = page.getByRole("navigation", { name: "Primary" });
    const section = nav.getByRole("button", { name: "Workspace" });
    await expect(section).toHaveAttribute("aria-expanded", "true");
    await section.click();
    await expect(section).toHaveAttribute("aria-expanded", "false");
    await expect(nav.getByRole("button", { name: "More" })).toHaveCount(0);
    await section.click();
    await expect(section).toHaveAttribute("aria-expanded", "true");
    await expect(nav.getByRole("button", { name: "More" })).toBeVisible();
  });

  test("active route is highlighted", async ({ page }) => {
    await openPage(page, "/inbox");
    await expect(page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: /^Inbox/ })).toHaveClass(/font-medium/);
  });
});
