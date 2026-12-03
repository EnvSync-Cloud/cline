import { api, createIssue, expect, openPage, teamFor, test, trashIssue, uniqueTitle, type Issue } from "../fixtures";

type Cycle = { id: string; name: string; teamId: string; number: number; status: string; startsAt: string; endsAt: string };

async function cyclesOf(request: Parameters<typeof api>[0], teamId?: string): Promise<Cycle[]> {
  const body = await api<{ data: Cycle[] }>(request, "GET", "/api/v1/cycles");
  return teamId ? body.data.filter((cycle) => cycle.teamId === teamId) : body.data;
}

test.describe("cycles", () => {
  test("v1 lists cycles with dates and status", async ({ request }) => {
    const cycles = await cyclesOf(request);
    for (const cycle of cycles) {
      expect(new Date(cycle.endsAt).getTime()).toBeGreaterThan(new Date(cycle.startsAt).getTime());
      expect(typeof cycle.status).toBe("string");
    }
  });

  test("cycle numbers are unique per team", async ({ request }) => {
    const cycles = await cyclesOf(request);
    const seen = new Set<string>();
    for (const cycle of cycles) {
      const key = `${cycle.teamId}:${cycle.number}`;
      expect(seen.has(key), key).toBe(false);
      seen.add(key);
    }
  });

  test("workspace cycles page renders", async ({ page }) => {
    await openPage(page, "/cycles");
    await expect(page.getByText("Cycles").first()).toBeVisible();
  });

  test("team cycles page renders", async ({ page, request }) => {
    const team = await teamFor(request, "cycles");
    await openPage(page, `/teams/${team.key}/cycles`);
    await expect(page.getByRole("navigation", { name: "Breadcrumb" }).or(page.getByText("Cycles").first()).first()).toBeVisible();
  });

  test("team cycles page links to each cycle", async ({ page, request }) => {
    const team = await teamFor(request, "cycles");
    const cycles = await cyclesOf(request, team.id);
    test.skip(cycles.length === 0, "team has no cycles");
    await openPage(page, `/teams/${team.key}/cycles`);
    expect(await page.locator('a[href^="/cycles/"]').count()).toBeGreaterThan(0);
  });

  test("cycle detail page renders the burn-up chart", async ({ page, request }) => {
    const cycles = await cyclesOf(request);
    test.skip(cycles.length === 0, "no cycles");
    await openPage(page, `/cycles/${cycles[0]!.id}`);
    await expect(page.getByRole("img", { name: "Cycle scope, started and completed chart" }).or(page.getByText("No velocity yet")).or(page.getByText("No dates")).first()).toBeVisible();
  });

  test("cycle detail exposes filter and display controls", async ({ page, request }) => {
    const cycles = await cyclesOf(request);
    test.skip(cycles.length === 0, "no cycles");
    await openPage(page, `/cycles/${cycles[0]!.id}`);
    await expect(page.getByRole("button", { name: "Filter" }).or(page.getByRole("button", { name: "Display" })).first()).toBeVisible();
  });

  test("unknown cycle id does not crash", async ({ page }) => {
    await page.goto("/cycles/00000000-0000-4000-8000-000000000000");
    await expect(page.locator("body")).not.toContainText(/Application error|Unhandled Runtime Error/);
  });

  test("an issue can be added to a cycle and filtered by cycleId", async ({ request }) => {
    const team = await teamFor(request, "cycles");
    const cycles = await cyclesOf(request, team.id);
    test.skip(cycles.length === 0, "team has no cycles");
    const cycle = cycles[0]!;
    const issue = await createIssue(request, { title: uniqueTitle("cycle"), teamId: team.id, cycleId: cycle.id });
    try {
      expect(issue.cycleId).toBe(cycle.id);
      const body = await api<{ data: Issue[] }>(request, "GET", `/api/v1/issues?cycleId=${cycle.id}`);
      expect(body.data.map((row) => row.id)).toContain(issue.id);
      expect(body.data.every((row) => row.cycleId === cycle.id)).toBe(true);
    } finally {
      await trashIssue(request, issue.id);
    }
  });

  test("an issue can move between cycles and out of a cycle", async ({ request }) => {
    const team = await teamFor(request, "cycles");
    const cycles = await cyclesOf(request, team.id);
    test.skip(cycles.length < 2, "team needs two cycles");
    const issue = await createIssue(request, { title: uniqueTitle("cycle move"), teamId: team.id, cycleId: cycles[0]!.id });
    try {
      const moved = await api<Issue>(request, "PATCH", `/api/v1/issues/${issue.id}`, { cycleId: cycles[1]!.id });
      expect(moved.cycleId).toBe(cycles[1]!.id);
      const removed = await api<Issue>(request, "PATCH", `/api/v1/issues/${issue.id}`, { cycleId: null });
      expect(removed.cycleId).toBeNull();
    } finally {
      await trashIssue(request, issue.id);
    }
  });

  test("cycle issue shows on the cycle page", async ({ page, request }) => {
    const team = await teamFor(request, "cycles");
    const cycles = await cyclesOf(request, team.id);
    test.skip(cycles.length === 0, "team has no cycles");
    const issue = await createIssue(request, { title: uniqueTitle("cycle page"), teamId: team.id, cycleId: cycles[0]!.id, state: "Todo" });
    try {
      await openPage(page, `/cycles/${cycles[0]!.id}`);
      await expect(page.getByText(issue.title).first()).toBeVisible();
    } finally {
      await trashIssue(request, issue.id);
    }
  });

  test("team cycle settings page renders", async ({ page, request }) => {
    const team = await teamFor(request, "cycles");
    await openPage(page, `/settings/administration/teams/${team.key}/cycles`);
  });
});
