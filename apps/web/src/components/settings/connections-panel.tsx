"use client";

import {
  connectGithubAccountAction,
  disconnectCalendarAction,
  disconnectGithubAccountAction,
  linkCalendarToIssueAction,
  listCalendarEventsAction,
  loadAccountConnectionsAction,
  removeConnectorAction,
  saveUserConnectorAction,
  setConnectorEnabledAction,
  setSlackWebhookAction,
  testConnectorAction,
} from "@/lib/actions";
import { useEffect, useState } from "react";
import { SettingsPage, SettingsRow, SettingsSection, settingsButtonClass, settingsDangerButtonClass, settingsInputClass, settingsPrimaryButtonClass } from "./settings-card";

type Connections = Awaited<ReturnType<typeof loadAccountConnectionsAction>>;
type Connector = Connections["connectors"][number];

const empty = { name: "", url: "", transport: "streamable_http", authType: "none", secret: "", headerName: "", headerValue: "" };

export function ConnectionsPanel() {
  const [data, setData] = useState<Connections | null>(null);
  const [draft, setDraft] = useState(empty);
  const [login, setLogin] = useState("");
  const [githubToken, setGithubToken] = useState("");
  const [slack, setSlack] = useState("");
  const [issueKey, setIssueKey] = useState("");
  const [due, setDue] = useState("");
  const [events, setEvents] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function reload() {
    const next = await loadAccountConnectionsAction();
    setData(next);
    setLogin(next.githubLogin ?? "");
  }

  useEffect(() => {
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
      <SettingsSection title="GitHub" description="Your login drives the Reviews page. A token is optional and stored encrypted. This does not call GitHub.">
        <div className="flex flex-wrap items-center gap-2 px-4 py-3">
          <input className={settingsInputClass} placeholder="github login" value={login} onChange={(event) => setLogin(event.target.value)} />
          <input className={settingsInputClass} placeholder="token, optional" type="password" value={githubToken} onChange={(event) => setGithubToken(event.target.value)} />
          <button
            type="button"
            className={settingsPrimaryButtonClass}
            onClick={() =>
              run(async () => {
                await connectGithubAccountAction({ login, token: githubToken || undefined });
                setGithubToken("");
              })
            }
          >
            Link GitHub
          </button>
          {data?.githubConnected ? (
            <button type="button" className={settingsDangerButtonClass} onClick={() => run(() => disconnectGithubAccountAction())}>
              Disconnect
            </button>
          ) : null}
        </div>
      </SettingsSection>
      <SettingsSection title="Calendar" description={data?.calendarConfigured ? "Connect Google Calendar, then link an event date onto an issue." : "Set GOOGLE_CALENDAR_CLIENT_ID and GOOGLE_CALENDAR_CLIENT_SECRET to enable Google Calendar."}>
        <SettingsRow label={data?.calendarConnected ? "Connected" : "Not connected"}>
          {data?.calendarConfigured && !data.calendarConnected ? (
            <a className={settingsPrimaryButtonClass} href="/api/auth/calendar/start">
              Connect Google Calendar
            </a>
          ) : null}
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
