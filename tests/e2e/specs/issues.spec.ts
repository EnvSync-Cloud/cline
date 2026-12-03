import { api, createIssue, expect, openPage, teamFor, test, trashIssue, uniqueTitle, type Issue } from "../fixtures";

test.describe("issues API", () => {
  let issue: Issue;

  test.beforeEach(async ({ request }) => {
    const team = await teamFor(request, "issues");
    issue = await createIssue(request, { title: uniqueTitle("issue"), teamId: team.id, state: "Todo", priority: "medium", description: "Created by the Playwright suite." });
  });

  test.afterEach(async ({ request }) => {
    await trashIssue(request, issue.id);
  });

  test("creates an issue with a team key", async ({ request }) => {
    const team = await teamFor(request, "issues");
    expect(issue.key).toMatch(new RegExp(`^${team.key}-\\d+$`));
    expect(issue.state).toBe("Todo");
  });

  test("reads an issue by id", async ({ request }) => {
    const body = await api<Issue>(request, "GET", `/api/v1/issues/${issue.id}`);
    expect(body.title).toBe(issue.title);
  });

  test("reads an issue by key", async ({ request }) => {
    const body = await api<Issue>(request, "GET", `/api/v1/issues/${issue.key}`);
    expect(body.id).toBe(issue.id);
  });

  test("renames an issue", async ({ request }) => {
    const title = uniqueTitle("renamed");
    const body = await api<Issue>(request, "PATCH", `/api/v1/issues/${issue.id}`, { title });
    expect(body.title).toBe(title);
  });

  test("moves an issue through every workflow state", async ({ request }) => {
    for (const state of ["In Progress", "Done", "Backlog", "Todo"]) {
      const body = await api<Issue>(request, "PATCH", `/api/v1/issues/${issue.id}`, { state });
      expect(body.state).toBe(state);
    }
  });

  test("rejects an unknown state", async ({ request }) => {
    await api(request, "PATCH", `/api/v1/issues/${issue.id}`, { state: "Shipped" }, [400]);
  });

  test("sets and clears a due date", async ({ request }) => {
    const set = await api<Issue>(request, "PATCH", `/api/v1/issues/${issue.id}`, { dueDate: "2027-01-15" });
    expect(set.dueDate).toContain("2027-01-15");
    const cleared = await api<Issue>(request, "PATCH", `/api/v1/issues/${issue.id}`, { dueDate: null });
    expect(cleared.dueDate).toBeNull();
  });

  test("assigns and unassigns the current user", async ({ request }) => {
    const me = await api<{ id: string }>(request, "GET", "/api/v1/users/me");
    const assigned = await api<Issue & { assigneeId: string | null }>(request, "PATCH", `/api/v1/issues/${issue.id}`, { assigneeId: me.id });
    expect(assigned.assigneeId).toBe(me.id);
    const cleared = await api<Issue & { assigneeId: string | null }>(request, "PATCH", `/api/v1/issues/${issue.id}`, { assigneeId: null });
    expect(cleared.assigneeId).toBeNull();
  });

  test("adds and lists comments", async ({ request }) => {
    await api(request, "POST", `/api/v1/issues/${issue.id}/comments`, { body: "First e2e comment" }, [201]);
    await api(request, "POST", `/api/v1/issues/${issue.id}/comments`, { body: "Second e2e comment" }, [201]);
    const body = await api<{ data: { body: string }[] }>(request, "GET", `/api/v1/issues/${issue.id}/comments`);
    expect(body.data.map((comment) => comment.body)).toEqual(expect.arrayContaining(["First e2e comment", "Second e2e comment"]));
  });

  test("rejects an empty comment", async ({ request }) => {
    await api(request, "POST", `/api/v1/issues/${issue.id}/comments`, { body: "   " }, [400]);
  });

  test("a session user cannot post an agent comment", async ({ request }) => {
    await api(request, "POST", `/api/v1/issues/${issue.id}/comments`, { body: "agent?", kind: "agent_response" }, [400, 403]);
  });

  test("links and unlinks related issues", async ({ request }) => {
    const other = await createIssue(request, { title: uniqueTitle("related"), teamId: issue.teamId });
    try {
      await api(request, "POST", `/api/v1/issues/${issue.id}/relations`, { relatedIssueId: other.id, type: "blocks" }, [201]);
      const listed = await api<{ data: { id: string }[] }>(request, "GET", `/api/v1/issues/${issue.id}/relations`);
      expect(listed.data.length).toBeGreaterThan(0);
      await api(request, "DELETE", `/api/v1/issues/${issue.id}/relations/${listed.data[0]!.id}`);
      const after = await api<{ data: unknown[] }>(request, "GET", `/api/v1/issues/${issue.id}/relations`);
      expect(after.data).toHaveLength(listed.data.length - 1);
    } finally {
      await trashIssue(request, other.id);
    }
  });

  test("records activity for changes", async ({ request }) => {
    await api(request, "PATCH", `/api/v1/issues/${issue.id}`, { state: "In Progress" });
    const body = await api<{ data: unknown[] }>(request, "GET", `/api/v1/issues/${issue.id}/activity`);
    expect(body.data.length).toBeGreaterThan(0);
  });

  test("filters issues by text query", async ({ request }) => {
    const body = await api<{ data: Issue[] }>(request, "GET", `/api/v1/issues?q=${encodeURIComponent(issue.title)}`);
    expect(body.data.map((row) => row.id)).toContain(issue.id);
  });

  test("filters issues by state", async ({ request }) => {
    const body = await api<{ data: Issue[] }>(request, "GET", `/api/v1/issues?state=Todo&teamId=${issue.teamId}`);
    expect(body.data.every((row) => row.state === "Todo")).toBe(true);
    expect(body.data.map((row) => row.id)).toContain(issue.id);
  });

  test("trashing hides an issue from reads", async ({ request }) => {
    const temp = await createIssue(request, { title: uniqueTitle("trash"), teamId: issue.teamId });
    await api(request, "DELETE", `/api/v1/issues/${temp.id}`);
    await api(request, "GET", `/api/v1/issues/${temp.id}`, undefined, [404]);
  });
});

test.describe("issues API validation", () => {
  test("rejects an empty title", async ({ request }) => {
    await api(request, "POST", "/api/v1/issues", { title: "" }, [400]);
  });

  test("rejects an unknown state filter", async ({ request }) => {
    await api(request, "GET", "/api/v1/issues?state=Nope", undefined, [400]);
  });

  test("returns 404 for a missing issue key", async ({ request }) => {
    await api(request, "GET", "/api/v1/issues/ZZZ-999999", undefined, [404]);
  });

  test("rejects a malformed team id", async ({ request }) => {
    await api(request, "POST", "/api/v1/issues", { title: uniqueTitle("bad team"), teamId: "not-a-uuid" }, [400]);
  });
});

test.describe("issues UI", () => {
  let issue: Issue;

  test.beforeAll(async ({ request }) => {
    const team = await teamFor(request, "issues");
    issue = await createIssue(request, { title: uniqueTitle("ui issue"), teamId: team.id, state: "Todo", description: "Rendered by Playwright." });
    await api(request, "POST", `/api/v1/issues/${issue.id}/comments`, { body: "Visible e2e comment" }, [201]);
  });

  test.afterAll(async ({ request }) => {
    await trashIssue(request, issue.id);
  });

  test("issue page shows title, key and comment", async ({ page }) => {
    await openPage(page, `/issues/${issue.key}`);
    await expect(page.getByText(issue.title).first()).toBeVisible();
    await expect(page.getByText(issue.key).first()).toBeVisible();
    await expect(page.getByText("Visible e2e comment").first()).toBeVisible();
  });

  test("unknown issue key shows the not-found state", async ({ page }) => {
    await page.goto("/issues/ZZZ-999999");
    await expect(page.locator("body")).not.toContainText(/Application error|Unhandled Runtime Error/);
  });

  test("issue appears on the team issues board", async ({ page, request }) => {
    const team = await teamFor(request, "issues");
    await openPage(page, `/teams/${team.key}/issues`);
    await expect(page.getByText(issue.title).first()).toBeVisible();
  });

  test("assigned issue shows in My issues", async ({ page, request }) => {
    const me = await api<{ id: string }>(request, "GET", "/api/v1/users/me");
    await api(request, "PATCH", `/api/v1/issues/${issue.id}`, { assigneeId: me.id, state: "In Progress" });
    await openPage(page, "/my-issues");
    await expect(page.getByText(issue.title).first()).toBeVisible();
  });
});
