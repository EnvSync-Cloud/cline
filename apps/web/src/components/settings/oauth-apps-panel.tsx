"use client";

import {
  createOAuthAppAction,
  getOAuthFeatureFlagsAction,
  listOAuthAppsAction,
  listWebhookDeliveriesAction,
  rotateOAuthClientSecretAction,
  rotateWebhookSecretAction,
  setOAuthAppEnabledAction,
  updateOAuthAppAction,
} from "@/lib/actions/oauth";
import { OAUTH_APP_CAPABILITY_LABELS, OAUTH_DCR_SCOPE, OAUTH_M2M_SCOPE, OAUTH_SCOPES } from "@cline/config";
import type { OAuthAppView, WebhookDeliveryView } from "@cline/db";
import { type ReactNode, useEffect, useState } from "react";
import { SettingsPage, settingsButtonClass, settingsInputClass, settingsPrimaryButtonClass } from "./settings-card";

type Reveal = { title: string; clientId?: string; clientSecret?: string | null; webhookSecret?: string | null };

function lines(value: string): string[] {
  return value.split(/\s+/).map((item) => item.trim()).filter(Boolean);
}

const ACCESS_SCOPES = [OAUTH_M2M_SCOPE, OAUTH_DCR_SCOPE] as const;
const GENERAL_SCOPES = OAUTH_SCOPES.filter((scope) => scope !== OAUTH_M2M_SCOPE && scope !== OAUTH_DCR_SCOPE);
const DCR_CHILD_PREFIX = "Dynamically registered via ";

function Pill({ children, tone = "accent" }: { children: ReactNode; tone?: "accent" | "green" | "muted" | "red" }) {
  const tones = {
    accent: "border-[#5e6ad2]/40 bg-[#5e6ad2]/10 text-[#a5b4fc]",
    green: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
    muted: "border-white/[0.08] bg-white/[0.03] text-muted-foreground",
    red: "border-red-500/30 bg-red-500/10 text-red-300",
  } as const;
  return <span className={`inline-flex h-[18px] items-center rounded-full border px-1.5 text-[11px] font-medium leading-none ${tones[tone]}`}>{children}</span>;
}

function AccessToggles(props: { dcrFlag: boolean | null; checked?: (scope: string) => boolean; onToggle?: (scope: string) => void; defaultChecked?: (scope: string) => boolean }) {
  return (
    <div className="flex flex-col divide-y divide-white/[0.06] rounded-md border border-white/[0.06]">
      {ACCESS_SCOPES.map((scope) => {
        const meta = OAUTH_APP_CAPABILITY_LABELS[scope];
        return (
          <label key={scope} className="flex cursor-pointer items-start gap-2.5 px-3 py-2 hover:bg-white/[0.02]">
            {props.onToggle ? (
              <input type="checkbox" className="mt-[3px] accent-[#5e6ad2]" checked={props.checked?.(scope) ?? false} onChange={() => props.onToggle?.(scope)} />
            ) : (
              <input type="checkbox" name="scopes" value={scope} className="mt-[3px] accent-[#5e6ad2]" defaultChecked={props.defaultChecked?.(scope) ?? false} />
            )}
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="flex items-center gap-2 text-[13px] text-foreground">
                {meta.label}
                <code className="font-mono text-[11px] text-muted-foreground">{scope}</code>
                {scope === OAUTH_DCR_SCOPE && props.dcrFlag !== null ? (
                  <Pill tone={props.dcrFlag ? "green" : "muted"}>DCR registration {props.dcrFlag ? "on" : "off"}</Pill>
                ) : null}
              </span>
              <span className="text-[12px] text-muted-foreground">
                {scope === OAUTH_DCR_SCOPE && props.dcrFlag === false ? `${meta.hint} Set FEATURE_DCR_REGISTRATION=1 to enable.` : meta.hint}
              </span>
            </span>
          </label>
        );
      })}
    </div>
  );
}

export function OAuthAppsPanel() {
  const [apps, setApps] = useState<OAuthAppView[]>([]);
  const [deliveries, setDeliveries] = useState<WebhookDeliveryView[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [reveal, setReveal] = useState<Reveal | null>(null);
  const [name, setName] = useState("");
  const [redirects, setRedirects] = useState("http://127.0.0.1:8787/callback");
  const [scopes, setScopes] = useState<string[]>(["read"]);
  const [webhookUrl, setWebhookUrl] = useState("");
  const [isAgent, setIsAgent] = useState(false);
  const [connectorId, setConnectorId] = useState("");
  const [dcrFlag, setDcrFlag] = useState<boolean | null>(null);

  function load() {
    void Promise.all([listOAuthAppsAction(), listWebhookDeliveriesAction()])
      .then(([nextApps, nextDeliveries]) => {
        setApps(nextApps);
        setDeliveries(nextDeliveries);
      })
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not load applications"));
  }

  useEffect(() => {
    load();
    void getOAuthFeatureFlagsAction()
      .then((flags) => setDcrFlag(flags.dcrRegistration))
      .catch(() => setDcrFlag(null));
  }, []);

  function toggleScope(scope: string) {
    setScopes((current) => (current.includes(scope) ? current.filter((item) => item !== scope) : [...current, scope]));
  }

  return (
    <SettingsPage title="Applications" description="OAuth apps and agents. Client secrets and webhook secrets are shown once.">
      {error ? <p className="text-[13px] text-red-300">{error}</p> : null}
      {reveal ? (
        <div className="rounded-md border border-[#5e6ad2]/40 bg-[#5e6ad2]/10 px-3 py-3 text-[13px]">
          <p className="font-medium">{reveal.title}</p>
          {reveal.clientId ? <p className="mt-1 break-all font-mono text-[12px]">Client ID {reveal.clientId}</p> : null}
          {reveal.clientSecret ? <p className="mt-1 break-all font-mono text-[12px]">Client secret {reveal.clientSecret}</p> : null}
          {reveal.webhookSecret ? <p className="mt-1 break-all font-mono text-[12px]">Webhook secret {reveal.webhookSecret}</p> : null}
          <button type="button" className={settingsButtonClass} onClick={() => setReveal(null)}>
            Dismiss
          </button>
        </div>
      ) : null}
      <form
        className="flex flex-col gap-3 rounded-md border border-white/[0.06] p-3"
        onSubmit={(event) => {
          event.preventDefault();
          void createOAuthAppAction({
            name,
            redirectUris: lines(redirects),
            scopes,
            webhookUrl: webhookUrl.trim() || null,
            isAgent,
            agentMcpConnectorId: connectorId.trim() || null,
          })
            .then((created) => {
              setReveal({ title: `${created.app.name} credentials`, clientId: created.app.clientId, clientSecret: created.clientSecret, webhookSecret: created.webhookSecret });
              setName("");
              load();
            })
            .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not create the application"));
        }}
      >
        <h2 className="text-[13px] font-medium">Register an application</h2>
        <input required value={name} onChange={(event) => setName(event.target.value)} placeholder="Application name" className={settingsInputClass} />
        <textarea required value={redirects} onChange={(event) => setRedirects(event.target.value)} placeholder="Redirect URIs, one per line" className={`${settingsInputClass} min-h-16 py-2`} />
        <div className="flex flex-wrap gap-2">
          {GENERAL_SCOPES.map((scope) => (
            <label key={scope} className="flex items-center gap-1.5 text-[12px] text-muted-foreground">
              <input type="checkbox" checked={scopes.includes(scope)} onChange={() => toggleScope(scope)} />
              {scope}
            </label>
          ))}
        </div>
        <AccessToggles dcrFlag={dcrFlag} checked={(scope) => scopes.includes(scope)} onToggle={toggleScope} />
        <input value={webhookUrl} onChange={(event) => setWebhookUrl(event.target.value)} placeholder="Webhook URL (optional)" className={settingsInputClass} />
        <label className="flex items-center gap-2 text-[13px]">
          <input type="checkbox" checked={isAgent} onChange={(event) => setIsAgent(event.target.checked)} />
          This application is an agent
        </label>
        <input value={connectorId} onChange={(event) => setConnectorId(event.target.value)} placeholder="Agent MCP connector id (optional)" className={settingsInputClass} />
        <button type="submit" className={settingsPrimaryButtonClass}>
          Create application
        </button>
      </form>
      <section className="flex flex-col gap-3">
        {apps.map((app) => (
          <article key={app.id} className="rounded-md border border-white/[0.06] px-3 py-3 text-[13px]">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="flex flex-wrap items-center gap-1.5 font-medium">
                  {app.name}
                  {app.isAgent ? <Pill>Agent</Pill> : null}
                  {app.scopes.includes(OAUTH_M2M_SCOPE) ? <Pill>M2M</Pill> : null}
                  {app.scopes.includes(OAUTH_DCR_SCOPE) ? <Pill tone={dcrFlag === false ? "muted" : "green"}>{dcrFlag === false ? "DCR · flag off" : "DCR"}</Pill> : null}
                  {app.description.startsWith(DCR_CHILD_PREFIX) ? <Pill tone="muted">DCR client</Pill> : null}
                  {app.enabled ? null : <Pill tone="red">Disabled</Pill>}
                </p>
                <p className="mt-0.5 break-all font-mono text-[12px] text-muted-foreground">{app.clientId}</p>
                {app.description.startsWith(DCR_CHILD_PREFIX) ? <p className="mt-0.5 text-[12px] text-muted-foreground">{app.description}</p> : null}
                <p className="mt-1 text-[12px] text-muted-foreground">{app.scopes.filter((scope) => scope !== OAUTH_M2M_SCOPE && scope !== OAUTH_DCR_SCOPE).join(", ")}</p>
              </div>
              <button type="button" className={settingsButtonClass} onClick={() => void setOAuthAppEnabledAction(app.id, !app.enabled).then(load).catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not update the application"))}>
                {app.enabled ? "Kill switch" : "Enable"}
              </button>
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                className={settingsButtonClass}
                onClick={() =>
                  void rotateOAuthClientSecretAction(app.id)
                    .then((rotated) => setReveal({ title: `${app.name} client secret`, clientId: app.clientId, clientSecret: rotated.clientSecret }))
                    .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not rotate the secret"))
                }
              >
                Rotate secret
              </button>
              <button
                type="button"
                className={settingsButtonClass}
                onClick={() =>
                  void rotateWebhookSecretAction(app.id)
                    .then((rotated) => setReveal({ title: `${app.name} webhook secret`, webhookSecret: rotated.webhookSecret }))
                    .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not rotate the webhook secret"))
                }
              >
                Rotate webhook secret
              </button>
            </div>
            <form
              className="mt-3 flex flex-col gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                const data = new FormData(event.currentTarget);
                void updateOAuthAppAction({
                  id: app.id,
                  name: String(data.get("name") ?? app.name),
                  redirectUris: lines(String(data.get("redirects") ?? "")),
                  scopes: OAUTH_SCOPES.filter((scope) => data.getAll("scopes").includes(scope)),
                  webhookUrl: String(data.get("webhook") ?? "").trim() || null,
                  isAgent: data.get("agent") === "on",
                  agentMcpConnectorId: String(data.get("connector") ?? "").trim() || null,
                  logoMediaId: String(data.get("logo") ?? "").trim() || null,
                })
                  .then((updated) => {
                    if (updated.webhookSecret) setReveal({ title: `${app.name} webhook secret`, webhookSecret: updated.webhookSecret });
                    load();
                  })
                  .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not update the application"));
              }}
            >
              <input name="name" defaultValue={app.name} className={settingsInputClass} />
              <textarea name="redirects" defaultValue={app.redirectUris.join("\n")} className={`${settingsInputClass} min-h-14 py-2`} />
              <div className="flex flex-wrap gap-2">
                {GENERAL_SCOPES.map((scope) => (
                  <label key={scope} className="flex items-center gap-1.5 text-[12px] text-muted-foreground">
                    <input type="checkbox" name="scopes" value={scope} defaultChecked={app.scopes.includes(scope)} />
                    {scope}
                  </label>
                ))}
              </div>
              <AccessToggles dcrFlag={dcrFlag} defaultChecked={(scope) => app.scopes.includes(scope)} />
              <input name="webhook" defaultValue={app.webhookUrl ?? ""} placeholder="Webhook URL" className={settingsInputClass} />
              <input name="connector" defaultValue={app.agentMcpConnectorId ?? ""} placeholder="Agent MCP connector id" className={settingsInputClass} />
              <input name="logo" defaultValue={app.logoMediaId ?? ""} placeholder="Logo media id" className={settingsInputClass} />
              <label className="flex items-center gap-2 text-[12px]">
                <input type="checkbox" name="agent" defaultChecked={app.isAgent} />
                Agent
              </label>
              <button type="submit" className={settingsButtonClass}>
                Save
              </button>
            </form>
          </article>
        ))}
      </section>
      <section>
        <h2 className="mb-2 text-[13px] font-medium">Delivery log</h2>
        {deliveries.length === 0 ? <p className="text-[13px] text-muted-foreground">No deliveries yet.</p> : null}
        <ul className="flex flex-col">
          {deliveries.map((delivery) => (
            <li key={delivery.id} className="flex items-center justify-between gap-3 border-t border-white/[0.06] py-2 text-[12px]">
              <span>
                {delivery.appName} · {delivery.event}
              </span>
              <span className="text-muted-foreground">
                {delivery.status}
                {delivery.lastError ? ` · ${delivery.lastError}` : ""} · {delivery.attempts} attempts
              </span>
            </li>
          ))}
        </ul>
      </section>
    </SettingsPage>
  );
}
