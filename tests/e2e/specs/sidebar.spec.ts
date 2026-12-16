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

  test("phone keeps the sidebar in a drawer", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openPage(page, "/my-issues");
    const sidebar = page.getByTestId("app-sidebar");
    await expect(page.getByRole("button", { name: "Open menu" })).toBeVisible();
    await expect.poll(async () => edge(await sidebar.boundingBox())).toBeLessThanOrEqual(1);

    await page.getByRole("button", { name: "Open menu" }).click();
    await expect.poll(async () => (await sidebar.boundingBox())?.x ?? -1).toBeGreaterThanOrEqual(0);
    await expect(page.getByRole("navigation", { name: "Primary" })).toBeVisible();

    await page.getByRole("button", { name: "Close menu" }).click({ position: { x: 370, y: 120 } });
    await expect.poll(async () => edge(await sidebar.boundingBox())).toBeLessThanOrEqual(1);

    await page.getByRole("button", { name: "Open menu" }).click();
    await page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Inbox" }).click();
    await expect(page).toHaveURL(/\/inbox/);
    await expect.poll(async () => edge(await sidebar.boundingBox())).toBeLessThanOrEqual(1);
  });

  test("phone settings nav opens from a menu", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openPage(page, "/settings/account/preferences");
    const back = page.locator("#settings-nav a", { hasText: "Back to app" });
    await expect(page.getByRole("button", { name: "Open settings menu" })).toBeVisible();
    await expect.poll(async () => edge(await back.boundingBox())).toBeLessThanOrEqual(1);
    await page.getByRole("button", { name: "Open settings menu" }).click();
    await expect.poll(async () => (await back.boundingBox())?.x ?? -1).toBeGreaterThanOrEqual(0);
    await page.getByRole("button", { name: "Close settings menu" }).click({ position: { x: 370, y: 120 } });
    await expect.poll(async () => edge(await back.boundingBox())).toBeLessThanOrEqual(1);
  });
});

function edge(box: { x: number; width: number } | null): number {
  return (box?.x ?? 0) + (box?.width ?? 0);
}
