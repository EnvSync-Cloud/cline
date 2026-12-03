import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3000";
const ci = Boolean(process.env.CI);

export default defineConfig({
  testDir: "tests/e2e/specs",
  outputDir: "test-results",
  globalSetup: "./tests/e2e/global-setup.ts",
  globalTeardown: "./tests/e2e/global-teardown.ts",
  timeout: 90_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: Number(process.env.E2E_WORKERS ?? (ci ? 2 : 3)),
  retries: ci ? 1 : 0,
  forbidOnly: ci,
  reporter: ci ? [["list"], ["html", { open: "never" }], ["github"]] : [["list"]],
  use: {
    baseURL,
    storageState: "tests/e2e/.auth/state.json",
    colorScheme: "dark",
    viewport: { width: 1440, height: 900 },
    trace: ci ? "retain-on-failure" : "off",
    screenshot: "only-on-failure",
    navigationTimeout: 75_000,
    actionTimeout: 20_000,
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 }, colorScheme: "dark" } }],
  webServer: process.env.E2E_START_SERVER
    ? {
        command: process.env.E2E_SERVER_COMMAND ?? "pnpm --filter web start",
        url: `${baseURL}/login`,
        timeout: 180_000,
        reuseExistingServer: true,
        stdout: "pipe",
      }
    : undefined,
});
