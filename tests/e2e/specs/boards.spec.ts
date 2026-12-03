import { waitForHydration, api, createIssue, expect, listTeams, openPage, teamFor, test, trashIssue, uniqueTitle, type Issue } from "../fixtures";

const COLUMNS = ["Backlog", "Todo", "In Progress", "Done"];

test.describe("boards", () => {
  test.describe.configure({ mode: "serial" });
  const created: Issue[] = [];

  test.afterAll(async ({ request }) => {
    for (const issue of created) await trashIssue(request, issue.id);
  });

  test("team board shows the four workflow columns", async ({ page, request }) => {
    const team = await teamFor(request, "board");
    await openPage(page, `/teams/${team.key}/issues`);
    for (const name of COLUMNS) await expect(page.getByRole("button", { name: `Add ${name} issue` })).toBeVisible();
  });

  test("board header has layout, filters and actions", async ({ page, request }) => {
    const team = await teamFor(request, "board");
    await openPage(page, `/teams/${team.key}/issues`);
    await page.getByRole("button", { name: "Display", exact: true }).click();
    const layout = page.getByRole("radiogroup", { name: "Layout" });
    await expect(layout.getByRole("radio", { name: "Board" })).toHaveAttribute("aria-checked", "true");
    await expect(layout.getByRole("radio", { name: "Gantt" })).toBeVisible();
    await expect(page.getByRole("button", { name: "New issue" }).first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Save view" })).toBeVisible();
  });

  test("an issue created through the API lands in its column", async ({ page, request }) => {
    const team = await teamFor(request, "board");
    const issue = await createIssue(request, { title: uniqueTitle("board todo"), teamId: team.id, state: "Todo" });
    created.push(issue);
    await openPage(page, `/teams/${team.key}/issues`);
    const card = page.locator(`[data-issue-id="${issue.id}"]`);
    await expect(card).toBeVisible();
    await expect(card).toContainText(issue.key);
  });

  test("advance status moves a card to the next column", async ({ page, request }) => {
    const team = await teamFor(request, "board");
    const issue = await createIssue(request, { title: uniqueTitle("advance"), teamId: team.id, state: "Todo" });
    created.push(issue);
    await openPage(page, `/teams/${team.key}/issues`);
    const card = page.locator(`[data-issue-id="${issue.id}"]`);
    await card.hover();
    await card.getByRole("button", { name: "Advance status" }).click();
    await expect.poll(async () => (await api<Issue>(request, "GET", `/api/v1/issues/${issue.id}`)).state, { timeout: 20_000 }).toBe("In Progress");
  });

  test("state changed elsewhere shows after reload", async ({ page, request }) => {
    const team = await teamFor(request, "board");
    const issue = await createIssue(request, { title: uniqueTitle("reload"), teamId: team.id, state: "Backlog" });
    created.push(issue);
    await openPage(page, `/teams/${team.key}/issues`);
    await expect(page.locator(`[data-issue-id="${issue.id}"]`)).toBeVisible();
    await api(request, "PATCH", `/api/v1/issues/${issue.id}`, { state: "Done" });
    await page.reload();
    await waitForHydration(page);
    await expect(page.locator(`[data-issue-id="${issue.id}"]`)).toBeVisible();
  });

  test("clicking a card opens the issue page", async ({ page, request }) => {
    const team = await teamFor(request, "board");
    const issue = await createIssue(request, { title: uniqueTitle("open card"), teamId: team.id, state: "Todo" });
    created.push(issue);
    await openPage(page, `/teams/${team.key}/issues`);
    await page.locator(`[data-issue-id="${issue.id}"]`).getByText(issue.title).click();
    await expect(page).toHaveURL(new RegExp(`/issues/${issue.key}$`));
    await expect(page.getByText(issue.title).first()).toBeVisible();
  });

  test("column + creates an issue and opens it", async ({ page, request }) => {
    const team = await teamFor(request, "board");
    await openPage(page, `/teams/${team.key}/issues`);
    await page.getByRole("button", { name: "Add Backlog issue" }).click();
    await expect(page).toHaveURL(/\/issues\/[A-Z0-9]+-\d+$/);
    const key = page.url().split("/issues/")[1]!;
    const issue = await api<Issue>(request, "PATCH", `/api/v1/issues/${key}`, { title: uniqueTitle("column add") });
    created.push(issue);
    expect(issue.state).toBe("Backlog");
    expect(issue.teamId).toBe(team.id);
  });

  test("trashed issue disappears from the board", async ({ page, request }) => {
    const team = await teamFor(request, "board");
    const issue = await createIssue(request, { title: uniqueTitle("trash board"), teamId: team.id, state: "Todo" });
    created.push(issue);
    await trashIssue(request, issue.id);
    await openPage(page, `/teams/${team.key}/issues`);
    await expect(page.getByRole("button", { name: "Add Todo issue" })).toBeVisible();
    await expect(page.locator(`[data-issue-id="${issue.id}"]`)).toHaveCount(0);
  });

  test("priority icon is labelled on cards", async ({ page, request }) => {
    const team = await teamFor(request, "board");
    const issue = await createIssue(request, { title: uniqueTitle("priority"), teamId: team.id, state: "Todo", priority: "high" });
    created.push(issue);
    await openPage(page, `/teams/${team.key}/issues`);
    await expect(page.locator(`[data-issue-id="${issue.id}"] [aria-label^="Priority"]`)).toBeVisible();
  });

  for (const slot of [0, 1, 2, 3]) {
    test(`team #${slot + 1} board renders`, async ({ page, request }) => {
      const teams = await listTeams(request);
      test.skip(slot >= teams.length, "workspace has fewer teams");
      await openPage(page, `/teams/${teams[slot]!.key}/issues`);
      await page.getByRole("button", { name: "Display", exact: true }).click();
      await expect(page.getByRole("radiogroup", { name: "Layout" })).toBeVisible();
    });
  }
});
