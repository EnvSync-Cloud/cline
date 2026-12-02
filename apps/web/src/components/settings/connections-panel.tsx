"use client";

import {
  disconnectCalendarAction,
  disconnectGithubAccountAction,
  linkCalendarToIssueAction,
  listCalendarEventsAction,
  loadAccountConnectionsAction,
  removeConnectorAction,
  saveCalendarCredentialsAction,
  saveUserConnectorAction,
  setConnectorEnabledAction,
  setSlackWebhookAction,
  testConnectorAction,
} from "@/lib/actions";
import { cn } from "@cline/ui";
import { useEffect, useState } from "react";
import { SettingsPage, SettingsRow, SettingsSection, settingsButtonClass, settingsDangerButtonClass, settingsInputClass, settingsPrimaryButtonClass } from "./settings-card";

type Connections = Awaited<ReturnType<typeof loadAccountConnectionsAction>>;
type Connector = Connections["connectors"][number];

const GITHUB_RESULTS: Record<string, string> = {
  oauth_linked: "GitHub account linked.",
  oauth_state_invalid: "The GitHub link request expired. Try again.",
  oauth_denied: "GitHub authorization was cancelled.",
  oauth_missing_code: "GitHub did not return an authorization code.",
  oauth_failed: "Could not link your GitHub account.",
};
const CALENDAR_RESULTS: Record<string, string> = { connected: "Google Calendar connected." };
const CALENDAR_ERRORS: Record<string, string> = {
  not_configured: "Save your Google OAuth client ID and secret first.",
  state_invalid: "The Google Calendar request expired. Try again.",
  denied: "Google authorization was cancelled.",
  missing_code: "Google did not return an authorization code.",
  failed: "Google rejected the connection. Check the client ID, secret and redirect URI.",
};

const empty = { name: "", url: "", transport: "streamable_http", authType: "none", secret: "", headerName: "", headerValue: "" };

export function ConnectionsPanel() {
  const [data, setData] = useState<Connections | null>(null);
  const [draft, setDraft] = useState(empty);
  const [calendarClientId, setCalendarClientId] = useState("");
  const [calendarSecret, setCalendarSecret] = useState("");
  const [notice, setNotice] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [slack, setSlack] = useState("");
  const [issueKey, setIssueKey] = useState("");
  const [due, setDue] = useState("");
  const [events, setEvents] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function reload() {
    const next = await loadAccountConnectionsAction();
    setData(next);
    setCalendarClientId(next.calendarClientId ?? "");
  }

  useEffect(() => {
    // Result of an OAuth round trip: ?github=oauth_linked|oauth_*, ?calendar=connected, ?calendar_error=*
    const params = new URLSearchParams(window.location.search);
    const github = params.get("github");
    const calendar = params.get("calendar");
    const calendarError = params.get("calendar_error");
    const text = (github && GITHUB_RESULTS[github]) || (calendar === "connected" ? CALENDAR_RESULTS.connected : null) || (calendarError ? (CALENDAR_ERRORS[calendarError] ?? "Could not connect Google Calendar.") : null);
    if (text) {
      setNotice({ tone: github === "oauth_linked" || calendar === "connected" ? "ok" : "error", text });
      for (const key of ["github", "calendar", "calendar_error"]) params.delete(key);
      const query = params.toString();
      window.history.replaceState(null, "", `${window.location.pathname}${query ? `?${query}` : ""}`);
    }
    void reload().catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not load connections"));
  }, []);

  function run(work: () => Promise<unknown>) {
    setError(null);
    void work()
      .then(() => reload())
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not save"));
  }

  return (
    <SettingsPage title="Connected accounts" description="Personal MCP connectors, GitHub, Calendar, and a Slack notification webhook.">
      {error ? <p className="text-[13px] text-red-300">{error}</p> : null}
      {notice ? (
        <p role="status" className={cn("rounded-[6px] border px-3 py-2 text-[13px]", notice.tone === "ok" ? "border-emerald-500/20 bg-emerald-500/[0.06] text-emerald-300" : "border-red-500/20 bg-red-500/[0.06] text-red-300")}>
          {notice.text}
        </p>
      ) : null}
      <SettingsSection title="MCP connectors" description="Add a server by URL. Test lists its tools. Secrets are encrypted and never shown again.">
        <div className="grid gap-2 px-4 py-3 sm:grid-cols-2">
          <input className={settingsInputClass} placeholder="Name" value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
          <input className={settingsInputClass} placeholder="https://example.com/mcp" value={draft.url} onChange={(event) => setDraft({ ...draft, url: event.target.value })} />
          <select className={settingsInputClass} value={draft.transport} onChange={(event) => setDraft({ ...draft, transport: event.target.value })}>
            <option value="streamable_http">Streamable HTTP</option>
            <option value="sse">SSE</option>
          </select>
          <select className={settingsInputClass} value={draft.authType} onChange={(event) => setDraft({ ...draft, authType: event.target.value })}>
            <option value="none">No auth</option>
            <option value="bearer">Bearer token</option>
            <option value="header">Custom header</option>
          </select>
          {draft.authType === "bearer" ? <input className={settingsInputClass} placeholder="Bearer token" type="password" value={draft.secret} onChange={(event) => setDraft({ ...draft, secret: event.target.value })} /> : null}
          {draft.authType === "header" ? (
            <>
              <input className={settingsInputClass} placeholder="Header name" value={draft.headerName} onChange={(event) => setDraft({ ...draft, headerName: event.target.value })} />
              <input className={settingsInputClass} placeholder="Header value" type="password" value={draft.headerValue} onChange={(event) => setDraft({ ...draft, headerValue: event.target.value })} />
            </>
          ) : null}
          <button
            type="button"
            className={settingsPrimaryButtonClass}
            onClick={() =>
              run(async () => {
                await saveUserConnectorAction(draft);
                setDraft(empty);
              })
            }
          >
            Add connector
          </button>
        </div>
        {(data?.connectors ?? []).map((connector) => (
          <ConnectorRow key={connector.id} connector={connector} onChange={() => void reload()} onError={setError} />
        ))}
      </SettingsSection>
      <SettingsSection title="GitHub" description="Link your GitHub account with OAuth. Your login drives the Reviews page; tokens are stored encrypted.">
        {data?.githubConnected ? (
          <SettingsRow label={data.githubName ? `${data.githubName} (@${data.githubLogin})` : `@${data.githubLogin}`} description="Linked with GitHub OAuth">
            <StatusPill>Connected</StatusPill>
            {data.githubOAuthConfigured ? (
              <a className={settingsButtonClass} href={GITHUB_START}>
                Re-link
              </a>
            ) : null}
            <button type="button" className={settingsDangerButtonClass} onClick={() => run(() => disconnectGithubAccountAction())}>
              Disconnect
            </button>
          </SettingsRow>
        ) : (
          <SettingsRow label="Not connected" description="You will be sent to GitHub to authorize read access to your profile and email.">
            {data?.githubOAuthConfigured ? (
              <a className={settingsPrimaryButtonClass} href={GITHUB_START}>
                Link GitHub
              </a>
            ) : (
              <button type="button" className={settingsPrimaryButtonClass} disabled>
                Link GitHub
              </button>
            )}
          </SettingsRow>
        )}
        {data && !data.githubOAuthConfigured ? (
          <p className="px-4 py-3 text-[12px] leading-relaxed text-muted-foreground">
            GitHub OAuth is not configured. Set <Mono>GITHUB_OAUTH_CLIENT_ID</Mono> and <Mono>GITHUB_OAUTH_CLIENT_SECRET</Mono> in <Mono>.env</Mono>, then restart. Use <Mono>{data.githubRedirectUri}</Mono> as the callback URL.
          </p>
        ) : null}
      </SettingsSection>
      <SettingsSection title="Google Calendar" description="Use your own Google OAuth client, then authorize read access to your calendar and link an event date onto an issue.">
        <div className="flex flex-col gap-2 px-4 py-3">
          <div className="grid gap-2 sm:grid-cols-2">
            <input className={cn(settingsInputClass, "w-full")} placeholder="Client ID" aria-label="Google client ID" value={calendarClientId} onChange={(event) => setCalendarClientId(event.target.value)} />
            <input
              className={cn(settingsInputClass, "w-full")}
              placeholder={data?.calendarCredentialSource === "account" ? "Secret saved" : "Client secret"}
              aria-label="Google client secret"
              type="password"
              autoComplete="off"
              value={calendarSecret}
              onChange={(event) => setCalendarSecret(event.target.value)}
            />
          </div>
          <div className="flex items-center justify-between gap-3">
            <p className="min-w-0 text-[12px] text-muted-foreground">
              {data?.calendarCredentialSource === "env" ? "Using the server's GOOGLE_CALENDAR_CLIENT_ID and secret. Save your own to override." : "The secret is stored encrypted and not shown again."}
            </p>
            <button
              type="button"
              className={settingsButtonClass}
              disabled={!calendarClientId.trim() || (!calendarSecret.trim() && data?.calendarCredentialSource !== "account")}
              onClick={() =>
                run(async () => {
                  await saveCalendarCredentialsAction({ clientId: calendarClientId, clientSecret: calendarSecret || undefined });
                  setCalendarSecret("");
                  setNotice({ tone: "ok", text: "Google OAuth client saved." });
                })
              }
            >
              Save client
            </button>
          </div>
        </div>
        <SettingsRow
          label={data?.calendarConnected ? (data.calendarEmail ?? "Google account connected") : "Not connected"}
          description={data?.calendarConnected ? "Read-only calendar access" : data?.calendarConfigured ? "Authorize with Google to connect your calendar." : "Save a client ID and secret to enable the connection."}
        >
          {data?.calendarConnected ? <StatusPill>Connected</StatusPill> : null}
          {data?.calendarConfigured && !dirtyCalendar(data, calendarClientId, calendarSecret) ? (
            <a className={data.calendarConnected ? settingsButtonClass : settingsPrimaryButtonClass} href="/api/integrations/google-calendar/oauth/start">
              {data.calendarConnected ? "Reconnect" : "Connect Google Calendar"}
            </a>
          ) : (
            <button type="button" className={settingsPrimaryButtonClass} disabled title={data?.calendarConfigured ? "Save your changes first" : "Save a client ID and secret first"}>
              Connect Google Calendar
            </button>
          )}
          {data?.calendarConnected ? (
            <>
              <button
                type="button"
                className={settingsButtonClass}
                onClick={() => {
                  setError(null);
                  void listCalendarEventsAction()
                    .then((rows) => setEvents(rows.map((row) => `${row.start ?? "unscheduled"} · ${row.title}`)))
                    .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not read Calendar"));
                }}
              >
                List upcoming
              </button>
              <button type="button" className={settingsDangerButtonClass} onClick={() => run(() => disconnectCalendarAction())}>
                Disconnect
              </button>
            </>
          ) : null}
        </SettingsRow>
        {data ? (
          <p className="px-4 py-2.5 text-[12px] leading-relaxed text-[#6b6c72]">
            Authorized redirect URI to register in Google Cloud Console: <Mono>{data.calendarRedirectUri}</Mono>
          </p>
        ) : null}
        {events ? <p className="whitespace-pre-wrap px-4 py-3 text-[12px] text-muted-foreground">{events.join("\n") || "No upcoming events."}</p> : null}
        <div className="flex flex-wrap items-center gap-2 px-4 py-3">
          <input className={settingsInputClass} placeholder="Issue key" value={issueKey} onChange={(event) => setIssueKey(event.target.value)} />
          <input className={settingsInputClass} type="date" value={due} onChange={(event) => setDue(event.target.value)} />
          <button type="button" className={settingsButtonClass} onClick={() => run(() => linkCalendarToIssueAction({ issueKey, dueDate: due }))}>
            Set issue due date
          </button>
        </div>
      </SettingsSection>
      <SettingsSection title="Slack" description="Notification webhook. The URL is stored encrypted and is not shown after you save it.">
        <div className="flex flex-wrap items-center gap-2 px-4 py-3">
          <input className={settingsInputClass} placeholder={data?.slackConfigured ? "Webhook saved" : "https://hooks.slack.com/…"} type="password" value={slack} onChange={(event) => setSlack(event.target.value)} />
          <button
            type="button"
            className={settingsPrimaryButtonClass}
            onClick={() =>
              run(async () => {
                await setSlackWebhookAction(slack);
                setSlack("");
              })
            }
          >
            Save webhook
          </button>
          {data?.slackConfigured ? (
            <button type="button" className={settingsDangerButtonClass} onClick={() => run(() => setSlackWebhookAction(""))}>
              Clear
            </button>
          ) : null}
        </div>
      </SettingsSection>
    </SettingsPage>
  );
}

const GITHUB_START = `/api/integrations/github/oauth/start?returnTo=${encodeURIComponent("/settings/account/connections")}`;

function dirtyCalendar(data: Connections, clientId: string, secret: string) {
  return Boolean(secret.trim()) || (data.calendarCredentialSource === "account" && clientId.trim() !== (data.calendarClientId ?? ""));
}

function StatusPill({ children }: { children: string }) {
  return <span className="inline-flex h-[22px] items-center rounded-full bg-emerald-500/10 px-2 text-[12px] font-medium text-emerald-300">{children}</span>;
}

function Mono({ children }: { children: string }) {
  return <span className="break-all font-mono text-[12px] text-[#c8c9ce]">{children}</span>;
}

function ConnectorRow({ connector, onChange, onError }: { connector: Connector; onChange: () => void; onError: (message: string) => void }) {
  return (
    <SettingsRow label={connector.name} description={`${connector.url} · ${connector.transport} · ${connector.status}${connector.hasSecret ? " · secret stored" : ""}`}>
      <button
        type="button"
        className={settingsButtonClass}
        onClick={() => {
          void testConnectorAction(connector.id)
            .then(() => onChange())
            .catch((cause: unknown) => onError(cause instanceof Error ? cause.message : "Connection failed"));
        }}
      >
        Test
      </button>
      <button type="button" className={settingsButtonClass} onClick={() => void setConnectorEnabledAction(connector.id, !connector.enabled).then(onChange).catch((cause: unknown) => onError(cause instanceof Error ? cause.message : "Could not update"))}>
        {connector.enabled ? "Disable" : "Enable"}
      </button>
      <button type="button" className={settingsDangerButtonClass} onClick={() => void removeConnectorAction(connector.id).then(onChange).catch((cause: unknown) => onError(cause instanceof Error ? cause.message : "Could not remove"))}>
        Remove
      </button>
    </SettingsRow>
  );
}
