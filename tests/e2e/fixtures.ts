import { expect, test as base, type APIRequestContext, type Page } from "@playwright/test";

export const PREFIX = "[e2e]";

export type Team = { id: string; key: string; name: string; color: string };
export type Issue = { id: string; key: string; title: string; state: string; priority: string | null; teamId: string | null; cycleId: string | null; dueDate: string | null; trashedAt?: string | null };

export function uniqueTitle(label: string): string {
  return `${PREFIX} ${label} ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

const API_TRANSIENT_RETRIES = 3;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function errorText(error: unknown): string {
  const parts: string[] = [];
  let current: unknown = error;
  for (let depth = 0; current != null && depth < 4; depth += 1) {
    if (typeof current === "string") {
      parts.push(current);
      break;
    }
    if (current instanceof Error) {
      parts.push(current.message);
      const code = (current as { code?: unknown }).code;
      if (typeof code === "string") parts.push(code);
      current = current.cause;
      continue;
    }
    parts.push(String(current));
    break;
  }
  return parts.join(" ");
}

/** Socket hang up and connection reset only. Other transport failures stay fatal. */
function transientNetworkError(error: unknown): boolean {
  return /socket hang up|ECONNRESET|EPIPE|connection reset/i.test(errorText(error));
}

/** Retry-After may be delta-seconds or an HTTP date. Missing or invalid headers use a short backoff. */
function retryAfterMs(header: string | undefined, attempt: number): number {
  const trimmed = header?.trim() ?? "";
  if (/^\d+(\.\d+)?$/.test(trimmed)) return Math.min(Number(trimmed) * 1000, 60_000);
  const when = Date.parse(trimmed);
  if (trimmed && Number.isFinite(when)) return Math.min(Math.max(when - Date.now(), 0), 60_000);
  return Math.min(200 * 2 ** attempt, 2_000);
}

export async function api<T = any>(request: APIRequestContext, method: "GET" | "POST" | "PATCH" | "DELETE", path: string, data?: unknown, expected = [200, 201]): Promise<T> {
  for (let attempt = 0; ; attempt += 1) {
    let response;
    try {
      response = await request.fetch(path, { method, data, headers: data === undefined ? undefined : { "content-type": "application/json" } });
    } catch (error) {
      if (attempt < API_TRANSIENT_RETRIES && transientNetworkError(error)) {
        await delay(retryAfterMs(undefined, attempt));
        continue;
      }
      throw error;
    }
    // 429 is transient. A test that expects 429, and every other 4xx/5xx, is returned as-is.
    if (response.status() === 429 && !expected.includes(429) && attempt < API_TRANSIENT_RETRIES) {
      const retryAfter = response.headers()["retry-after"];
      await response.text().catch(() => undefined);
      await delay(retryAfterMs(retryAfter, attempt));
      continue;
    }
    const text = await response.text();
    expect(expected, `${method} ${path} -> ${response.status()} ${text.slice(0, 300)}`).toContain(response.status());
    return (text ? JSON.parse(text) : null) as T;
  }
}

let teamCache: Team[] | null = null;
export async function listTeams(request: APIRequestContext): Promise<Team[]> {
  if (!teamCache) {
    const body = await api<{ data: Team[] }>(request, "GET", "/api/v1/teams");
    teamCache = [...body.data].sort((a, b) => a.key.localeCompare(b.key));
  }
  return teamCache;
}

/** Deterministic team choice so parallel spec files do not share a board view preference. */
export async function teamFor(request: APIRequestContext, slot: "board" | "gantt" | "cycles" | "issues"): Promise<Team> {
  const teams = await listTeams(request);
  expect(teams.length, "the workspace needs at least one team").toBeGreaterThan(0);
  const index = { board: 0, gantt: 1, cycles: 0, issues: 2 }[slot] % teams.length;
  return teams[index]!;
}

export async function createIssue(request: APIRequestContext, input: Record<string, unknown> & { title: string }): Promise<Issue> {
  return api<Issue>(request, "POST", "/api/v1/issues", input, [201]);
}

export async function trashIssue(request: APIRequestContext, id: string): Promise<void> {
  await api(request, "DELETE", `/api/v1/issues/${id}`, undefined, [200, 404]);
}

const ERROR_TEXT = /Application error|Unhandled Runtime Error|Internal Server Error|This page could not be found/;

/**
 * Resolves once React has hydrated the page: hydrated DOM nodes carry `__reactProps$…` keys.
 * Clicking before this point (common with `next dev`) silently drops the event.
 */
export async function waitForHydration(page: Page): Promise<void> {
  await page.waitForLoadState("load");
  await page.waitForFunction(() => {
    const nodes = document.querySelectorAll("button, a, [role]");
    for (const node of Array.from(nodes).slice(0, 50)) {
      if (Object.keys(node).some((key) => key.startsWith("__reactProps$"))) return true;
    }
    return false;
  }, undefined, { timeout: 60_000 });
}

/** Navigates and asserts the page rendered (no redirect to login, no Next error screen). */
export async function openPage(page: Page, path: string): Promise<void> {
  const response = await page.goto(path, { waitUntil: "domcontentloaded" });
  expect(response?.status() ?? 0, `${path} status`).toBeLessThan(400);
  await expect(page).not.toHaveURL(/\/login(\?|$)/);
  await waitForHydration(page);
  await expect(page.locator("body")).not.toContainText(ERROR_TEXT);
}

export async function expectNoErrorScreen(page: Page): Promise<void> {
  await expect(page.locator("body")).not.toContainText(ERROR_TEXT);
}

export const test = base;
export { expect };
