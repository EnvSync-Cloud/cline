import { expect, openPage, test, waitForHydration } from "../fixtures";

const CATEGORIES = ["Featured", "Engineering", "Triage", "Reporting", "Security", "Support"];

test.describe("automations", () => {
  test("home renders the builder prompt", async ({ page }) => {
    await openPage(page, "/automations");
    await expect(page.getByRole("heading", { name: "Create a new automation" })).toBeVisible();
  });

  test("send is disabled until a prompt is typed", async ({ page }) => {
    await openPage(page, "/automations");
    const send = page.getByRole("button", { name: "Send", exact: true });
    await expect(send).toBeDisabled();
    await page.locator("form textarea").first().fill("When a bug is labeled urgent, notify the on-call channel");
    await expect(send).toBeEnabled();
  });

  test("template categories filter the gallery", async ({ page }) => {
    await openPage(page, "/automations");
    for (const category of CATEGORIES) {
      await page.getByText(category, { exact: true }).first().click();
      expect(await page.locator("div.grid button").count(), category).toBeGreaterThan(0);
    }
  });

  test("featured templates include triage and release automations", async ({ page }) => {
    await openPage(page, "/automations");
    await expect(page.getByText("Auto-assign new bugs")).toBeVisible();
  });

  test("security category shows the restrict template", async ({ page }) => {
    await openPage(page, "/automations");
    await page.getByText("Security", { exact: true }).first().click();
    await expect(page.getByText("Restrict security issues")).toBeVisible();
  });

  test("All tab lists workspace automations", async ({ page }) => {
    await openPage(page, "/automations?tab=all");
    await expect(page.getByRole("heading", { name: "Workspace automations" })).toBeVisible();
    await expect(page.getByText("Branch auto-link")).toBeVisible();
    await expect(page.getByText("Repo to board sync")).toBeVisible();
    await expect(page.getByText("Discord project hooks")).toBeVisible();
  });

  test("tabs switch between mine and all", async ({ page }) => {
    await openPage(page, "/automations");
    await page.getByRole("link", { name: "All" }).click();
    await expect(page).toHaveURL(/tab=all/);
    await page.getByRole("link", { name: "My automations" }).click();
    await expect(page).not.toHaveURL(/tab=all/);
  });

  test("admin can toggle branch auto-link and restore it", async ({ page }) => {
    await openPage(page, "/automations?tab=all");
    const toggle = page.getByRole("switch", { name: "Branch auto-link" });
    test.skip(await toggle.isDisabled(), "requires an admin session");
    const before = await toggle.getAttribute("aria-checked");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-checked", before === "true" ? "false" : "true");
    await page.reload();
    await waitForHydration(page);
    const after = page.getByRole("switch", { name: "Branch auto-link" });
    await expect(after).toHaveAttribute("aria-checked", before === "true" ? "false" : "true");
    await after.click();
    await expect(after).toHaveAttribute("aria-checked", before ?? "false");
    await page.reload();
    await waitForHydration(page);
    await expect(page.getByRole("switch", { name: "Branch auto-link" })).toHaveAttribute("aria-checked", before ?? "false");
  });
});
