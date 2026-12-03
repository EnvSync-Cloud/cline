import { expect, listTeams, openPage, test } from "../fixtures";

const APP_ROUTES = [
  "/inbox",
  "/my-issues",
  "/pulse",
  "/reviews",
  "/agent",
  "/projects",
  "/views",
  "/initiatives",
  "/releases",
  "/announcements",
  "/media",
  "/analytics",
  "/search",
];

const SETTINGS_ROUTES = [
  "/settings/account/preferences",
  "/settings/account/appearance",
  "/settings/account/profile",
  "/settings/account/notifications",
  "/settings/account/security",
  "/settings/account/connections",
  "/settings/administration/workspace",
  "/settings/administration/members",
  "/settings/administration/teams",
  "/settings/administration/api",
  "/settings/administration/mcp",
  "/settings/administration/security",
  "/settings/administration/usage",
  "/settings/administration/import-export",
  "/settings/administration/permissions",
  "/settings/administration/workflows",
  "/settings/issues/labels",
  "/settings/issues/templates",
  "/settings/projects/labels",
  "/settings/projects/statuses",
  "/settings/features/initiatives",
  "/settings/features/roadmap",
  "/settings/integrations",
  "/settings/integrations/github",
];

const TEAM_PAGES = ["home", "issues", "projects", "views"];

test.describe("app pages", () => {
  for (const route of APP_ROUTES) {
    test(`renders ${route}`, async ({ page }) => {
      await openPage(page, route);
      await expect(page.getByTestId("app-sidebar")).toBeVisible();
    });
  }
});

test.describe("settings pages", () => {
  for (const route of SETTINGS_ROUTES) {
    test(`renders ${route}`, async ({ page }) => {
      await openPage(page, route);
      await expect(page.getByRole("link", { name: /Back to app/ })).toBeVisible();
    });
  }
});

test.describe("team pages", () => {
  for (const sub of TEAM_PAGES) {
    test(`renders team ${sub}`, async ({ page, request }) => {
      const [team] = await listTeams(request);
      await openPage(page, `/teams/${team!.key}/${sub}`);
    });
  }
});

test("unknown settings URL shows an empty state, not a crash", async ({ page }) => {
  await openPage(page, "/settings/does-not-exist");
});
