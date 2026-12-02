"use client";

import { loadWorkspaceConnectorsAction, removeConnectorAction, saveWorkspaceConnectorAction, setConnectorEnabledAction, testConnectorAction } from "@/lib/actions";
import { useEffect, useState } from "react";
import { SettingsPage, SettingsRow, SettingsSection, settingsButtonClass, settingsDangerButtonClass, settingsInputClass, settingsPrimaryButtonClass } from "./settings-card";

type Workspace = Awaited<ReturnType<typeof loadWorkspaceConnectorsAction>>;

export function McpAdminPanel() {
  const [data, setData] = useState<Workspace | null>(null);
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [transport, setTransport] = useState("streamable_http");
  const [authType, setAuthType] = useState("none");
  const [secret, setSecret] = useState("");
  const [roles, setRoles] = useState<Array<"admin" | "member">>(["admin", "member"]);
  const [error, setError] = useState<string | null>(null);

  async function reload() {
    setData(await loadWorkspaceConnectorsAction());
  }

  useEffect(() => {
    void reload().catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not load connectors"));
  }, []);

  return (
    <SettingsPage title="MCP connectors" description="Workspace connectors are shared. Secrets stay encrypted. The call log records the tool name and whether it succeeded.">
      {error ? <p className="text-[13px] text-red-300">{error}</p> : null}
      <SettingsSection title="Add a workspace connector">
        <div className="grid gap-2 px-4 py-3 sm:grid-cols-2">
          <input className={settingsInputClass} placeholder="Name" value={name} onChange={(event) => setName(event.target.value)} />
          <input className={settingsInputClass} placeholder="https://example.com/mcp" value={url} onChange={(event) => setUrl(event.target.value)} />
          <select className={settingsInputClass} value={transport} onChange={(event) => setTransport(event.target.value)}>
            <option value="streamable_http">Streamable HTTP</option>
            <option value="sse">SSE</option>
          </select>
          <select className={settingsInputClass} value={authType} onChange={(event) => setAuthType(event.target.value)}>
            <option value="none">No auth</option>
            <option value="bearer">Bearer token</option>
            <option value="header">Custom header</option>
          </select>
          {authType === "bearer" ? <input className={settingsInputClass} type="password" placeholder="Bearer token" value={secret} onChange={(event) => setSecret(event.target.value)} /> : null}
          <label className="flex items-center gap-2 text-[12px] text-muted-foreground">
            <input type="checkbox" checked={roles.includes("member")} onChange={(event) => setRoles(event.target.checked ? ["admin", "member"] : ["admin"])} />
            Members can use this connector
          </label>
          <button
            type="button"
            className={settingsPrimaryButtonClass}
            onClick={() => {
              setError(null);
              void saveWorkspaceConnectorAction({ name, url, transport, authType, secret, allowedRoles: roles })
                .then(() => {
                  setName("");
                  setUrl("");
                  setSecret("");
                  return reload();
                })
                .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not save"));
            }}
          >
            Add connector
          </button>
        </div>
        {(data?.connectors ?? []).map((connector) => (
          <SettingsRow key={connector.id} label={connector.name} description={`${connector.url} · roles ${connector.allowedRoles.join(", ")} · ${connector.status}`}>
            <button type="button" className={settingsButtonClass} onClick={() => void testConnectorAction(connector.id).then(() => reload()).catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Connection failed"))}>
              Test
            </button>
            <button type="button" className={settingsButtonClass} onClick={() => void setConnectorEnabledAction(connector.id, !connector.enabled).then(() => reload())}>
              {connector.enabled ? "Disable" : "Enable"}
            </button>
            <button type="button" className={settingsDangerButtonClass} onClick={() => void removeConnectorAction(connector.id).then(() => reload())}>
              Remove
            </button>
          </SettingsRow>
        ))}
      </SettingsSection>
      <SettingsSection title="Recent calls">
        {(data?.calls ?? []).length === 0 ? <SettingsRow label="No calls yet" /> : null}
        {(data?.calls ?? []).map((call) => (
          <SettingsRow key={call.id} label={call.actorEmail || "Someone"} description={`${new Date(call.createdAt).toLocaleString()} · ${JSON.stringify(call.metadata)}`} />
        ))}
      </SettingsSection>
    </SettingsPage>
  );
}
