import { displayIssueKey, getEnv } from "@cline/config";
import { listIssues, listProjects, upsertProviderConnection } from "@cline/db";
import { recordAudit } from "../fanout.js";
import { loadCredentials, safeFetch } from "./shared.js";
import type { ProviderDefinition } from "./types.js";

const SHEETS = "https://sheets.googleapis.com/v4/spreadsheets";

function accessOf(secrets: Record<string, string>): string {
  return (secrets.accessToken || "").trim();
}

function refreshOf(secrets: Record<string, string>): string {
  return (secrets.refreshEnc || secrets.refreshToken || "").trim();
}

async function persistTokens(accessToken: string, refreshEnc: string, meta: Record<string, unknown>, extra: Record<string, string> = {}): Promise<void> {
  await upsertProviderConnection({
    provider: "google_sheets",
    scope: "workspace",
    secrets: { accessToken, refreshEnc, ...(refreshEnc ? { refreshToken: refreshEnc } : {}), ...extra },
    meta,
  });
}

export async function refreshSheetsAccessToken(refreshEnc: string): Promise<string> {
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: refreshEnc,
    client_id: getEnv().GOOGLE_SHEETS_CLIENT_ID || getEnv().GOOGLE_CALENDAR_CLIENT_ID,
    client_secret: getEnv().GOOGLE_SHEETS_CLIENT_SECRET || getEnv().GOOGLE_CALENDAR_CLIENT_SECRET,
  });
  const response = await safeFetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body,
  });
  if (!response.ok) throw new Error(`Google token refresh failed (${response.status}).`);
  const json = (await response.json()) as { access_token?: string };
  if (!json.access_token) throw new Error("Google token refresh failed.");
  return json.access_token;
}

async function sheetsFetch(token: string, url: string, init: RequestInit = {}): Promise<Response> {
  return safeFetch(url, { ...init, headers: { Authorization: `Bearer ${token}`, ...(init.headers ?? {}) } });
}

export async function createClineSpreadsheet(token: string): Promise<string> {
  const response = await sheetsFetch(token, SHEETS, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      properties: { title: "Cline Issues" },
      sheets: [{ properties: { title: "Issues" } }, { properties: { title: "Projects" } }],
    }),
  });
  if (!response.ok) throw new Error(`Could not create the spreadsheet (${response.status}).`);
  const body = (await response.json()) as { spreadsheetId?: string };
  if (!body.spreadsheetId) throw new Error("Google did not return a spreadsheet id.");
  return body.spreadsheetId;
}

async function authorizedToken(): Promise<{ token: string; meta: Record<string, unknown>; secrets: Record<string, string> }> {
  const creds = await loadCredentials("google_sheets");
  if (!creds) throw new Error("Google Sheets is not connected.");
  let token = accessOf(creds.secrets);
  const refresh = refreshOf(creds.secrets);
  if (!token && refresh) {
    token = await refreshSheetsAccessToken(refresh);
    await persistTokens(token, refresh, creds.meta);
  }
  if (!token) throw new Error("Google Sheets is not connected.");
  return { token, meta: creds.meta, secrets: { ...creds.secrets, accessToken: token, refreshEnc: refresh } };
}

function spreadsheetIdOf(meta: Record<string, unknown>, secrets: Record<string, string>): string {
  return String(meta.spreadsheetId || secrets.spreadsheetId || "").trim();
}

export async function syncIssuesToSheet(spreadsheetId?: string, attempt = 0): Promise<{ spreadsheetId: string; issues: number; projects: number }> {
  const auth = await authorizedToken();
  const id = (spreadsheetId || spreadsheetIdOf(auth.meta, auth.secrets)).trim();
  if (!id) throw new Error("Set a spreadsheet id or create a new sheet first.");
  const issues = await listIssues();
  const projects = await listProjects();
  const issueRows = [
    ["Key", "Title", "State", "Priority", "Project", "Assignee"],
    ...issues.map((issue) => [
      displayIssueKey(issue),
      issue.title,
      issue.state,
      issue.priority,
      issue.projectName ?? "",
      issue.assigneeName ?? "",
    ]),
  ];
  const projectRows = [
    ["Name", "Id", "State"],
    ...projects.map((project) => [project.name, project.id, project.statusName || project.status]),
  ];
  const token = auth.token;
  const clear = await sheetsFetch(token, `${SHEETS}/${encodeURIComponent(id)}/values:batchClear`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ranges: ["Issues!A:F", "Projects!A:C"] }),
  });
  if (clear.status === 401 && refreshOf(auth.secrets) && attempt < 1) {
    const next = await refreshSheetsAccessToken(refreshOf(auth.secrets));
    await persistTokens(next, refreshOf(auth.secrets), { ...auth.meta, spreadsheetId: id });
    return syncIssuesToSheet(id, attempt + 1);
  }
  if (!clear.ok && clear.status !== 400) throw new Error(`Sheet clear failed (${clear.status}).`);
  const update = await sheetsFetch(token, `${SHEETS}/${encodeURIComponent(id)}/values:batchUpdate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      valueInputOption: "RAW",
      data: [
        { range: "Issues!A1", values: issueRows },
        { range: "Projects!A1", values: projectRows },
      ],
    }),
  });
  if (!update.ok) throw new Error(`Sheet update failed (${update.status}).`);
  await upsertProviderConnection({
    provider: "google_sheets",
    scope: "workspace",
    secrets: auth.secrets,
    meta: { ...auth.meta, spreadsheetId: id },
  });
  await recordAudit({ action: "google_sheets.sync", entityType: "integration", entityId: "google_sheets", metadata: { spreadsheetId: id, issues: issues.length, projects: projects.length } });
  return { spreadsheetId: id, issues: issues.length, projects: projects.length };
}

export const googleSheetsProvider: ProviderDefinition = {
  id: "google_sheets",
  slug: "google_sheets",
  label: "Google Sheets",
  category: "Collaboration",
  description: "OAuth into Google Sheets and sync issues and projects onto a spreadsheet.",
  authType: "oauth2",
  docsUrl: "https://developers.google.com/sheets/api",
  fields: [
    { key: "spreadsheetId", label: "Spreadsheet id", secret: false, required: false, placeholder: "1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms", help: "Leave empty and use Create new to make a “Cline Issues” spreadsheet." },
  ],
  capabilities: ["read", "write", "sync", "oauth"],
  oauth: {
    authorizeUrl: "https://accounts.google.com/o/oauth2/v2/auth",
    tokenUrl: "https://oauth2.googleapis.com/token",
    scopes: ["https://www.googleapis.com/auth/spreadsheets", "https://www.googleapis.com/auth/drive.file"],
    clientIdEnv: "GOOGLE_SHEETS_CLIENT_ID",
    clientSecretEnv: "GOOGLE_SHEETS_CLIENT_SECRET",
  },
  async test(ctx) {
    const token = accessOf(ctx.secrets);
    const refresh = refreshOf(ctx.secrets);
    const bearer = token || (refresh ? await refreshSheetsAccessToken(refresh).catch(() => "") : "");
    if (!bearer) return { ok: false, message: "Finish Google OAuth first." };
    const id = spreadsheetIdOf(ctx.meta, ctx.secrets);
    const url = id ? `${SHEETS}/${encodeURIComponent(id)}?fields=spreadsheetId,properties.title` : "https://www.googleapis.com/oauth2/v2/userinfo";
    const response = await sheetsFetch(bearer, url);
    if (!response.ok) return { ok: false, message: `Google rejected the token (${response.status}).` };
    return { ok: true, message: id ? "Spreadsheet is reachable." : "Google account token works." };
  },
};
