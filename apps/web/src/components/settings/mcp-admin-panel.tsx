"use client";

import { loadWorkspaceConnectorsAction, removeConnectorAction, saveWorkspaceConnectorAction, setConnectorEnabledAction, testConnectorAction } from "@/lib/actions";
import { cn, toast } from "@cline/ui";
import { Plug, Plus, RefreshCw, Trash2 } from "lucide-react";
import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { SettingsPage, SettingsSwitch, settingsButtonClass, settingsInputClass, settingsPrimaryButtonClass } from "./settings-card";
import { RowMenu, RowSelect, SettingsList, relativeDate, settingsGhostButtonClass } from "./settings-kit";

type Workspace = Awaited<ReturnType<typeof loadWorkspaceConnectorsAction>>;
type Connector = Workspace["connectors"][number];

const TRANSPORTS = [
  { value: "streamable_http", label: "Streamable HTTP" },
  { value: "sse", label: "SSE" },
];
const AUTH_TYPES = [
  { value: "none", label: "No auth" },
  { value: "bearer", label: "Bearer token" },
  { value: "header", label: "Custom header" },
];

function messageOf(cause: unknown, fallback: string) {
  return cause instanceof Error ? cause.message : fallback;
}

function Section({ title, description, action, children }: { title: string; description?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section>
      <div className="mb-2 flex items-end justify-between gap-4 px-0.5">
        <div>
          <h2 className="text-[13px] font-medium text-foreground">{title}</h2>
          {description ? <p className="mt-0.5 text-[12px] text-muted-foreground">{description}</p> : null}
        </div>
        {action}
      </div>
      <SettingsList>{children}</SettingsList>
    </section>
  );
}

function FieldRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-[44px] items-center justify-between gap-4 border-t border-[#1f2127] px-4 py-2 first:border-t-0">
      <span className="text-[13px] text-[#c9c9cc]">{label}</span>
      <div className="flex items-center gap-2">{children}</div>
    </div>
  );
}

function statusDot(connector: Connector) {
  if (!connector.enabled) return { color: "#6b6c72", text: "Disabled" };
  if (connector.status === "ok") return { color: "#4cb782", text: `Connected · ${connector.tools.length} ${connector.tools.length === 1 ? "tool" : "tools"}` };
  if (connector.status === "error") return { color: "#eb5757", text: connector.lastError || "Connection failed" };
  return { color: "#f2c94c", text: "Not tested yet" };
}

export function McpAdminPanel() {
  const [data, setData] = useState<Workspace | null>(null);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [transport, setTransport] = useState("streamable_http");
  const [authType, setAuthType] = useState("none");
  const [secret, setSecret] = useState("");
  const [headerName, setHeaderName] = useState("");
  const [membersAllowed, setMembersAllowed] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function reload() {
    setData(await loadWorkspaceConnectorsAction());
  }

  useEffect(() => {
    void reload().catch((cause: unknown) => setError(messageOf(cause, "Could not load connectors")));
  }, []);

  function reset() {
    setAdding(false);
    setName("");
    setUrl("");
    setTransport("streamable_http");
    setAuthType("none");
    setSecret("");
    setHeaderName("");
    setMembersAllowed(true);
  }

  async function act(work: () => Promise<unknown>, ok?: string) {
    setError(null);
    try {
      await work();
      await reload();
      if (ok) toast(ok);
    } catch (cause) {
      setError(messageOf(cause, "Something went wrong"));
    }
  }

  async function add() {
    setBusy(true);
    await act(
      () =>
        saveWorkspaceConnectorAction({
          name: name.trim(),
          url: url.trim(),
          transport,
          authType,
          secret: authType === "bearer" ? secret : undefined,
          headerName: authType === "header" ? headerName.trim() : undefined,
          headerValue: authType === "header" ? secret : undefined,
          allowedRoles: membersAllowed ? ["admin", "member"] : ["admin"],
        }).then(() => reset()),
      "Connector added",
    );
    setBusy(false);
  }

  const connectors = data?.connectors ?? [];
  const calls = data?.calls ?? [];
  const nameOf = (id: string | null) => connectors.find((item) => item.id === id)?.name ?? "Removed connector";
  const canSave = name.trim() && url.trim() && (authType === "none" || (secret && (authType !== "header" || headerName.trim())));

  return (
    <SettingsPage title="MCP connectors" description="Connect Model Context Protocol servers so agents can use their tools across the workspace.">
      {error ? <p className="rounded-md border border-red-500/20 bg-red-500/[0.05] px-3 py-2 text-[13px] text-red-300">{error}</p> : null}

      <Section
        title="Workspace connectors"
        description="Shared with everyone allowed below. Secrets are encrypted at rest."
        action={
          connectors.length && !adding ? (
            <button type="button" className={cn(settingsButtonClass, "h-7 px-2.5")} onClick={() => setAdding(true)}>
              <Plus /> Add connector
            </button>
          ) : null
        }
      >
        {adding ? (
          <form
            className="bg-[#1a1b1e]"
            onSubmit={(event) => {
              event.preventDefault();
              if (canSave) void add();
            }}
          >
            <FieldRow label="Name">
              <input autoFocus value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Sentry" aria-label="Connector name" className={cn(settingsInputClass, "w-[280px]")} />
            </FieldRow>
            <FieldRow label="Server URL">
              <input value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://example.com/mcp" aria-label="Server URL" className={cn(settingsInputClass, "w-[280px]")} />
            </FieldRow>
            <FieldRow label="Transport">
              <RowSelect label="Transport" value={transport} options={TRANSPORTS} onChange={setTransport} />
            </FieldRow>
            <FieldRow label="Authentication">
              <RowSelect label="Authentication" value={authType} options={AUTH_TYPES} onChange={setAuthType} />
            </FieldRow>
            {authType === "header" ? (
              <FieldRow label="Header name">
                <input value={headerName} onChange={(event) => setHeaderName(event.target.value)} placeholder="X-Api-Key" aria-label="Header name" className={cn(settingsInputClass, "w-[280px]")} />
              </FieldRow>
            ) : null}
            {authType !== "none" ? (
              <FieldRow label={authType === "bearer" ? "Token" : "Header value"}>
                <input type="password" value={secret} onChange={(event) => setSecret(event.target.value)} aria-label="Secret" className={cn(settingsInputClass, "w-[280px]")} />
              </FieldRow>
            ) : null}
            <FieldRow label="Members can use this connector">
              <SettingsSwitch label="Members can use this connector" checked={membersAllowed} onCheckedChange={setMembersAllowed} />
            </FieldRow>
            <div className="flex justify-end gap-2 border-t border-[#1f2127] px-3 py-2">
              <button type="button" className={settingsGhostButtonClass} onClick={reset}>
                Cancel
              </button>
              <button type="submit" className={cn(settingsPrimaryButtonClass, "h-7")} disabled={!canSave || busy}>
                {busy ? "Adding…" : "Add connector"}
              </button>
            </div>
          </form>
        ) : null}

        {!adding && connectors.length === 0 ? (
          <div className="flex flex-col items-center px-6 py-9 text-center">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#2b2c31] bg-[#1f2024] text-[#8a8b91]">
              <Plug className="h-4 w-4" />
            </span>
            <p className="mt-3 text-[13px] font-medium text-[#e6e6e8]">{data ? "No connectors yet" : "Loading…"}</p>
            <p className="mt-1 max-w-[360px] text-[12px] text-[#8a8b91]">Add an MCP server to give agents tools like error tracking, docs search or internal APIs.</p>
            {data ? (
              <button type="button" className={cn(settingsButtonClass, "mt-4 h-7 px-2.5")} onClick={() => setAdding(true)}>
                <Plus /> Add connector
              </button>
            ) : null}
          </div>
        ) : null}

        {connectors.map((connector) => {
          const dot = statusDot(connector);
          return (
            <div key={connector.id} className="flex min-h-[56px] items-center gap-3 border-t border-[#1f2127] px-4 py-2.5 first:border-t-0">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-[#2b2c31] bg-[#1f2024] text-[12px] font-semibold uppercase text-[#c9c9cc]">{connector.name.slice(0, 1)}</span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="truncate text-[13px] font-medium text-[#e6e6e8]">{connector.name}</span>
                  {!connector.allowedRoles.includes("member") ? <span className="rounded border border-[#2b2c31] px-1 text-[10px] text-[#8a8b91]">Admins only</span> : null}
                </div>
                <div className="mt-0.5 flex items-center gap-1.5 truncate text-[12px] text-[#8a8b91]">
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: dot.color }} />
                  <span className="truncate">{dot.text}</span>
                  <span className="text-[#4a4b51]">·</span>
                  <span className="truncate font-mono text-[11px] text-[#6b6c72]">{connector.url}</span>
                </div>
              </div>
              <SettingsSwitch label={`Enable ${connector.name}`} checked={connector.enabled} onCheckedChange={(checked) => void act(() => setConnectorEnabledAction(connector.id, checked))} />
              <RowMenu
                label={`${connector.name} actions`}
                actions={[
                  { label: "Test connection", icon: <RefreshCw />, onSelect: () => void act(() => testConnectorAction(connector.id), "Connection checked") },
                  { label: "Remove connector", icon: <Trash2 />, danger: true, separator: true, onSelect: () => window.confirm(`Remove “${connector.name}”?`) && void act(() => removeConnectorAction(connector.id), "Connector removed") },
                ]}
              />
            </div>
          );
        })}
      </Section>

      {connectors.length ? (
        <Section title="Recent calls" description="Tool name and outcome only. Arguments are never logged.">
          {calls.length === 0 ? <p className="px-4 py-[18px] text-center text-[13px] text-[#6b6c72]">No calls yet</p> : null}
          {calls.map((call) => {
            const meta = (call.metadata ?? {}) as { tool?: string; name?: string; ok?: boolean; error?: string | null };
            const ok = meta.ok ?? !meta.error;
            return (
              <div key={call.id} className="flex h-[40px] items-center gap-3 border-t border-[#1f2127] px-4 first:border-t-0">
                <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: ok ? "#4cb782" : "#eb5757" }} />
                <span className="truncate font-mono text-[12px] text-[#e6e6e8]">{meta.tool ?? meta.name ?? "tool"}</span>
                <span className="truncate text-[12px] text-[#6b6c72]">{nameOf(call.connectorId)}</span>
                <span className="ml-auto shrink-0 text-[12px] text-[#6b6c72]">
                  {call.actorEmail || "Someone"} · {relativeDate(call.createdAt)}
                </span>
              </div>
            );
          })}
        </Section>
      ) : null}
    </SettingsPage>
  );
}
