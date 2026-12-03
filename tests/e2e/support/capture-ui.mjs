// Captures full-viewport screenshots of the main Cline surfaces.
// Usage: node tests/e2e/support/capture-ui.mjs <outDir> [prefix]
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";
import { createE2ESession, deleteE2ESessions, storageStateFor } from "./session.mjs";

const outDir = resolve(process.argv[2] ?? "docs/reference-ui/cline-before");
const prefix = process.argv[3] ?? "";
const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3000";
const team = process.env.E2E_TEAM_KEY ?? "ENG";

export const ROUTES = [
  ["inbox", "/inbox"],
  ["my-issues", "/my-issues"],
  ["board", `/teams/${team}/issues`],
  ["gantt", `/teams/${team}/issues?view=gantt`],
  ["cycles", `/teams/${team}/cycles`],
  ["projects", "/projects"],
  ["docs", "/docs"],
  ["analytics", "/analytics"],
  ["agent", "/agent"],
  ["settings", "/settings/account/preferences"],
];

const only = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;
// The Next.js dev-mode indicator floats over the sidebar footer; hide it in captures.
const HIDE_DEV_OVERLAY = "nextjs-portal { display: none !important; }";

mkdirSync(outDir, { recursive: true });
const session = await createE2ESession({ hours: 1 });
const browser = await chromium.launch();
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: "dark", deviceScaleFactor: 2, storageState: storageStateFor(session.token, baseURL) });
  const page = await context.newPage();
  for (const [name, path] of ROUTES) {
    if (only && !only.has(name)) continue;
    await page.goto(new URL(path, baseURL).toString(), { waitUntil: "domcontentloaded", timeout: 120_000 });
    await page.addStyleTag({ content: HIDE_DEV_OVERLAY });
    await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => undefined);
    await page.waitForTimeout(800);
    const file = resolve(outDir, `${prefix}${name}.png`);
    await page.screenshot({ path: file });
    console.log(file);
  }
  const sidebar = page.locator("aside").first();
  await page.goto(new URL("/my-issues", baseURL).toString(), { waitUntil: "domcontentloaded", timeout: 120_000 });
  await page.addStyleTag({ content: HIDE_DEV_OVERLAY });
  await page.waitForTimeout(800);
  if (await sidebar.count()) {
    await sidebar.screenshot({ path: resolve(outDir, `${prefix}sidebar.png`) });
    console.log(resolve(outDir, `${prefix}sidebar.png`));
  }
} finally {
  await browser.close();
  await deleteE2ESessions();
}
