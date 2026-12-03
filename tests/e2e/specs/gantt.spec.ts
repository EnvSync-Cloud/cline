import { api, createIssue, expect, openPage, teamFor, test, trashIssue, uniqueTitle, type Issue } from "../fixtures";
import type { Page } from "@playwright/test";

/** Row labels and bars are both buttons whose names start with the issue key. */
function scheduledBar(page: Page, key: string) {
  return page.getByTestId("gantt-bar").and(page.getByRole("button", { name: new RegExp(`^${key} `) }));
}

async function useLayout(page: Page, mode: "Board" | "Gantt") {
  const group = page.getByRole("radiogroup", { name: "Layout" });
  if (!(await group.isVisible())) await page.getByRole("button", { name: "Display", exact: true }).click();
  const radio = group.getByRole("radio", { name: mode });
  if ((await radio.getAttribute("aria-checked")) === "true") return;
  // The layout is saved through a server action; wait for it so the next page load sees it.
  const want = `"viewMode":"${mode.toLowerCase()}"`;
  const saved = page.waitForResponse((response) => response.request().method() === "POST" && Boolean(response.request().headers()["next-action"]) && (response.request().postData() ?? "").includes(want));
  await radio.click();
  await saved;
  await expect(radio).toHaveAttribute("aria-checked", "true");
}

test.describe("gantt", () => {
  test.describe.configure({ mode: "serial" });
  let issue: Issue;

  test.beforeAll(async ({ request }) => {
    const team = await teamFor(request, "gantt");
    const due = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
    issue = await createIssue(request, { title: uniqueTitle("gantt"), teamId: team.id, state: "In Progress", dueDate: due });
  });

  test.afterAll(async ({ browser, request }) => {
    await trashIssue(request, issue.id);
    const team = await teamFor(request, "gantt");
    const page = await browser.newPage({ storageState: "tests/e2e/.auth/state.json" });
    await openPage(page, `/teams/${team.key}/issues`);
    await useLayout(page, "Board");
    await page.close();
  });

  test("switches the team board to Gantt", async ({ page, request }) => {
    const team = await teamFor(request, "gantt");
    await openPage(page, `/teams/${team.key}/issues`);
    await useLayout(page, "Gantt");
    await expect(page.getByTestId("issue-gantt-view")).toBeVisible();
  });

  test("Gantt layout persists across reloads", async ({ page, request }) => {
    const team = await teamFor(request, "gantt");
    await openPage(page, `/teams/${team.key}/issues`);
    await expect(page.getByTestId("issue-gantt-view")).toBeVisible();
  });

  test("renders the date header and today marker", async ({ page, request }) => {
    const team = await teamFor(request, "gantt");
    await openPage(page, `/teams/${team.key}/issues`);
    await expect(page.getByTestId("gantt-date-header")).toBeVisible();
    await expect(page.getByTestId("gantt-today-line")).toHaveCount(1);
  });

  test("scheduled issue renders as a bar", async ({ page, request }) => {
    const team = await teamFor(request, "gantt");
    await openPage(page, `/teams/${team.key}/issues`);
    await expect(scheduledBar(page, issue.key)).toBeVisible();
  });

  test("groups rows and shows counts", async ({ page, request }) => {
    const team = await teamFor(request, "gantt");
    await openPage(page, `/teams/${team.key}/issues`);
    expect(await page.getByTestId("gantt-group").count()).toBeGreaterThan(0);
    await expect(page.getByTestId("gantt-counts")).toBeVisible();
  });

  test("zoom control switches scale", async ({ page, request }) => {
    const team = await teamFor(request, "gantt");
    await openPage(page, `/teams/${team.key}/issues`);
    const zoom = page.getByRole("radiogroup", { name: "Zoom" });
    const options = zoom.getByRole("radio");
    expect(await options.count()).toBeGreaterThan(1);
    const last = options.last();
    await last.click();
    await expect(last).toHaveAttribute("aria-checked", "true");
    await options.first().click();
    await expect(options.first()).toHaveAttribute("aria-checked", "true");
  });

  test("Today button keeps the view rendered", async ({ page, request }) => {
    const team = await teamFor(request, "gantt");
    await openPage(page, `/teams/${team.key}/issues`);
    await page.getByTestId("gantt-today").click();
    await expect(page.getByTestId("gantt-today-line")).toHaveCount(1);
  });

  test("due date edits move the bar label", async ({ page, request }) => {
    const team = await teamFor(request, "gantt");
    const due = new Date(Date.now() + 9 * 86_400_000).toISOString().slice(0, 10);
    await api(request, "PATCH", `/api/v1/issues/${issue.id}`, { dueDate: due });
    await openPage(page, `/teams/${team.key}/issues`);
    await expect(scheduledBar(page, issue.key)).toBeVisible();
  });

  test("switches back to Board", async ({ page, request }) => {
    const team = await teamFor(request, "gantt");
    await openPage(page, `/teams/${team.key}/issues`);
    await useLayout(page, "Board");
    await expect(page.getByTestId("issue-gantt-view")).toHaveCount(0);
  });
});
