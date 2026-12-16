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
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@cline/ui";
import { Check, Copy, Plus } from "lucide-react";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { settingsButtonClass, settingsDangerButtonClass, settingsInputClass, settingsPrimaryButtonClass } from "./settings-card";
import { RowMenu, SettingsEmpty, SettingsList, SettingsShell, settingsTextareaClass } from "./settings-kit";

type Reveal = { title: string; clientId?: string; clientSecret?: string | null; webhookSecret?: string | null };
type Draft = {
  id: string | null;
  name: string;
  redirects: string;
  scopes: string[];
  webhookUrl: string;
  isAgent: boolean;
  connectorId: string;
  logoMediaId: string;
};

const ACCESS_SCOPES = [OAUTH_M2M_SCOPE, OAUTH_DCR_SCOPE] as const;
const GENERAL_SCOPES = OAUTH_SCOPES.filter((scope) => scope !== OAUTH_M2M_SCOPE && scope !== OAUTH_DCR_SCOPE);
const DCR_CHILD_PREFIX = "Dynamically registered via ";
const DEFAULT_REDIRECT = "http://127.0.0.1:8787/callback";

function lines(value: string): string[] {
  return value
    .split(/\s+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function resolveIssuer(prop?: string): string {
  if (prop?.trim()) return prop.replace(/\/+$/, "");
  if (typeof window !== "undefined") return window.location.origin;
  return "";
}

function emptyDraft(): Draft {
  return { id: null, name: "", redirects: DEFAULT_REDIRECT, scopes: ["read"], webhookUrl: "", isAgent: false, connectorId: "", logoMediaId: "" };
}

function draftFromApp(app: OAuthAppView): Draft {
  return {
    id: app.id,
    name: app.name,
    redirects: app.redirectUris.join("\n"),
    scopes: [...app.scopes],
    webhookUrl: app.webhookUrl ?? "",
    isAgent: app.isAgent,
    connectorId: app.agentMcpConnectorId ?? "",
    logoMediaId: app.logoMediaId ?? "",
  };
}

function Pill({ children, tone = "accent" }: { children: ReactNode; tone?: "accent" | "green" | "muted" | "red" }) {
  const tones = {
    accent: "border-[#5e6ad2]/40 bg-[#5e6ad2]/10 text-[#a5b4fc]",
    green: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
    muted: "border-white/[0.08] bg-white/[0.03] text-muted-foreground",
    red: "border-red-500/30 bg-red-500/10 text-red-300",
  } as const;
  return <span className={`inline-flex h-[18px] items-center rounded-full border px-1.5 text-[11px] font-medium leading-none ${tones[tone]}`}>{children}</span>;
}

function AccessToggles(props: { dcrFlag: boolean | null; checked: (scope: string) => boolean; onToggle: (scope: string) => void }) {
  return (
    <div className="flex flex-col divide-y divide-white/[0.06] rounded-md border border-white/[0.06] bg-surface-base">
      {ACCESS_SCOPES.map((scope) => {
        const meta = OAUTH_APP_CAPABILITY_LABELS[scope];
        return (
          <label key={scope} className="flex cursor-pointer items-start gap-2.5 px-3 py-2 hover:bg-white/[0.02]">
            <input type="checkbox" className="mt-[3px] accent-[#5e6ad2]" checked={props.checked(scope)} onChange={() => props.onToggle(scope)} />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="flex flex-wrap items-center gap-2 text-[13px] text-foreground">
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

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[12px] font-medium text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}

function CopyField({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-col gap-1">
      <span className="text-[12px] font-medium text-muted-foreground">{label}</span>
      <div className="flex items-start gap-2 rounded-md border border-white/[0.06] bg-surface-base px-2.5 py-2">
        <code className="min-w-0 flex-1 break-all font-mono text-[12px] leading-relaxed text-ink">{value}</code>
        <button
          type="button"
          aria-label={`Copy ${label}`}
          className={settingsButtonClass}
          onClick={() => {
            void navigator.clipboard.writeText(value).then(() => {
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1600);
            });
          }}
        >
          {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
    </div>
  );
}

function urlClient(app: OAuthAppView): boolean {
  return app.tokenEndpointAuthMethod === "none";
}

function AppPills({ app, dcrFlag }: { app: OAuthAppView; dcrFlag: boolean | null }) {
  return (
    <>
      {urlClient(app) ? <Pill tone="muted">URL client</Pill> : null}
      {app.isAgent ? <Pill>Agent</Pill> : null}
      {app.scopes.includes(OAUTH_M2M_SCOPE) ? <Pill>M2M</Pill> : null}
      {app.scopes.includes(OAUTH_DCR_SCOPE) ? <Pill tone={dcrFlag === false ? "muted" : "green"}>{dcrFlag === false ? "DCR · flag off" : "DCR"}</Pill> : null}
      {app.description.startsWith(DCR_CHILD_PREFIX) ? <Pill tone="muted">DCR client</Pill> : null}
      {app.enabled ? null : <Pill tone="red">Disabled</Pill>}
    </>
  );
}

const dialogClass =
  "top-1/2 flex max-h-[min(88vh,46rem)] w-[min(36rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden border-white/[0.06] bg-surface-panel p-0 text-[13px] text-ink shadow-[0_16px_48px_rgba(0,0,0,0.55)]";

export function OAuthAppsPanel({ issuer }: { issuer?: string }) {
  const [apps, setApps] = useState<OAuthAppView[]>([]);
  const [deliveries, setDeliveries] = useState<WebhookDeliveryView[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [reveal, setReveal] = useState<Reveal | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [pending, setPending] = useState(false);
  const [dcrFlag, setDcrFlag] = useState<boolean | null>(null);
  const [cimdFlag, setCimdFlag] = useState(false);
  const resolvedIssuer = useMemo(() => resolveIssuer(issuer), [issuer]);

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
      .then((flags) => {
        setDcrFlag(flags.dcrRegistration);
        setCimdFlag(flags.cimd);
      })
      .catch(() => setDcrFlag(null));
  }, []);

  function toggleDraftScope(scope: string) {
    setDraft((current) => {
      if (!current) return current;
      return { ...current, scopes: current.scopes.includes(scope) ? current.scopes.filter((item) => item !== scope) : [...current.scopes, scope] };
    });
  }

  function fail(cause: unknown, fallback: string) {
    setError(cause instanceof Error ? cause.message : fallback);
    setPending(false);
  }

  function showReveal(next: Reveal) {
    setReveal(next);
    setError(null);
  }

  async function copyClientId(clientId: string) {
    try {
      await navigator.clipboard.writeText(clientId);
    } catch {
      setError("Could not copy the client ID");
    }
  }

  function saveDraft() {
    if (!draft) return;
    const name = draft.name.trim();
    if (!name) {
      setError("Enter an application name");
      return;
    }
    const payload = {
      name,
      redirectUris: lines(draft.redirects),
      scopes: draft.scopes,
      webhookUrl: draft.webhookUrl.trim() || null,
      isAgent: draft.isAgent,
      agentMcpConnectorId: draft.connectorId.trim() || null,
      logoMediaId: draft.logoMediaId.trim() || null,
    };
    setPending(true);
    setError(null);
    if (!draft.id) {
      void createOAuthAppAction(payload)
        .then((created) => {
          setDraft(null);
          setPending(false);
          showReveal({
            title: `${created.app.name} credentials`,
            clientId: created.app.clientId,
            clientSecret: created.clientSecret,
            webhookSecret: created.webhookSecret,
          });
          load();
        })
        .catch((cause: unknown) => fail(cause, "Could not create the application"));
      return;
    }
    void updateOAuthAppAction({ id: draft.id, ...payload })
      .then((updated) => {
        setPending(false);
        if (updated.webhookSecret) {
          showReveal({ title: `${updated.app.name} webhook secret`, clientId: updated.app.clientId, webhookSecret: updated.webhookSecret });
        }
        load();
        setDraft(null);
      })
      .catch((cause: unknown) => fail(cause, "Could not update the application"));
  }

  function rotateSecret(app: OAuthAppView) {
    setPending(true);
    setError(null);
    void rotateOAuthClientSecretAction(app.id)
      .then((rotated) => {
        setPending(false);
        showReveal({ title: `${app.name} client secret`, clientId: app.clientId, clientSecret: rotated.clientSecret });
      })
      .catch((cause: unknown) => fail(cause, "Could not rotate the secret"));
  }

  function rotateHook(app: OAuthAppView) {
    setPending(true);
    setError(null);
    void rotateWebhookSecretAction(app.id)
      .then((rotated) => {
        setPending(false);
        showReveal({ title: `${app.name} webhook secret`, clientId: app.clientId, webhookSecret: rotated.webhookSecret });
      })
      .catch((cause: unknown) => fail(cause, "Could not rotate the webhook secret"));
  }

  function toggleEnabled(app: OAuthAppView) {
    void setOAuthAppEnabledAction(app.id, !app.enabled)
      .then(load)
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not update the application"));
  }

  const editing = draft?.id ? apps.find((app) => app.id === draft.id) : undefined;

  return (
    <SettingsShell
      title="Applications"
      description={cimdFlag ? "OAuth apps, agents, and URL clients. Client secrets and webhook secrets are shown once." : "OAuth apps and agents. Client secrets and webhook secrets are shown once."}
      actions={
        <button type="button" className={settingsPrimaryButtonClass} onClick={() => { setError(null); setDraft(emptyDraft()); }}>
          <Plus />
          Create application
        </button>
      }
    >
      {error ? <p className="text-[13px] text-red-300">{error}</p> : null}

      <section>
        {apps.length === 0 ? (
          <SettingsList>
            <SettingsEmpty
              title="No applications yet"
              description="Register an OAuth app or agent to issue credentials and receive webhooks."
              action={
                <button type="button" className={settingsPrimaryButtonClass} onClick={() => setDraft(emptyDraft())}>
                  <Plus />
                  Create application
                </button>
              }
            />
          </SettingsList>
        ) : (
          <SettingsList>
            {apps.map((app) => {
              const tokenScopes = app.scopes.filter((scope) => scope !== OAUTH_M2M_SCOPE && scope !== OAUTH_DCR_SCOPE);
              return (
                <div key={app.id} className="group flex items-center gap-3 border-b border-white/[0.06] px-3 py-2.5 last:border-b-0">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-1.5 text-[13px] font-medium text-foreground">
                      {app.name}
                      <AppPills app={app} dcrFlag={dcrFlag} />
                    </p>
                    <p className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-muted-foreground">
                      <code className="truncate font-mono">{app.clientId}</code>
                      {tokenScopes.length > 0 ? <span className="truncate">{tokenScopes.join(", ")}</span> : null}
                    </p>
                    {app.description.startsWith(DCR_CHILD_PREFIX) ? <p className="mt-0.5 text-[12px] text-muted-foreground">{app.description}</p> : null}
                  </div>
                  <RowMenu
                    alwaysVisible
                    label={`${app.name} actions`}
                    actions={
                      urlClient(app)
                        ? [
                            { label: "Copy client ID", onSelect: () => void copyClientId(app.clientId) },
                            { label: app.enabled ? "Kill switch" : "Enable", danger: app.enabled, separator: true, onSelect: () => toggleEnabled(app) },
                          ]
                        : [
                            { label: "Edit", onSelect: () => { setError(null); setDraft(draftFromApp(app)); } },
                            { label: "Copy client ID", onSelect: () => void copyClientId(app.clientId) },
                            { label: app.enabled ? "Kill switch" : "Enable", danger: app.enabled, separator: true, onSelect: () => toggleEnabled(app) },
                          ]
                    }
                  />
                </div>
              );
            })}
          </SettingsList>
        )}
      </section>

      <section>
        <h2 className="mb-2 text-[13px] font-medium text-foreground">Delivery log</h2>
        <SettingsList>
          {deliveries.length === 0 ? (
            <p className="px-3 py-3 text-[13px] text-muted-foreground">No deliveries yet.</p>
          ) : (
            deliveries.map((delivery) => (
              <div key={delivery.id} className="flex items-center justify-between gap-3 border-b border-white/[0.06] px-3 py-2 text-[13px] last:border-b-0">
                <span className="min-w-0 truncate text-foreground">
                  {delivery.appName} · {delivery.event}
                </span>
                <span className="shrink-0 text-[12px] text-muted-foreground">
                  {delivery.status}
                  {delivery.lastError ? ` · ${delivery.lastError}` : ""} · {delivery.attempts} attempts
                </span>
              </div>
            ))
          )}
        </SettingsList>
      </section>

      <Dialog open={draft !== null} onOpenChange={(open) => !open && !pending && setDraft(null)}>
        <DialogContent className={dialogClass} aria-describedby={undefined}>
          {draft ? (
            <form
              className="flex min-h-0 flex-1 flex-col"
              onSubmit={(event) => {
                event.preventDefault();
                saveDraft();
              }}
            >
              <DialogHeader className="px-5 pt-5">
                <DialogTitle className="text-[15px] font-medium tracking-tight">{draft.id ? "Edit application" : "Create application"}</DialogTitle>
                <DialogDescription className="text-[13px] text-muted-foreground">
                  {draft.id ? "Update configuration, rotate credentials, or disable this application." : "Name the app, set redirect URIs, and choose scopes and capabilities."}
                </DialogDescription>
              </DialogHeader>
              <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-5 py-3">

              <Field label="Name">
                <input required autoFocus value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} placeholder="Application name" className={settingsInputClass} />
              </Field>
              <Field label="Redirect URIs">
                <textarea required value={draft.redirects} onChange={(event) => setDraft({ ...draft, redirects: event.target.value })} placeholder="One URI per line" className={`${settingsTextareaClass} min-h-16`} />
              </Field>
              <div className="flex flex-col gap-1.5">
                <span className="text-[12px] font-medium text-muted-foreground">Scopes</span>
                <div className="flex flex-wrap gap-2">
                  {GENERAL_SCOPES.map((scope) => (
                    <label key={scope} className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
                      <input type="checkbox" className="accent-[#5e6ad2]" checked={draft.scopes.includes(scope)} onChange={() => toggleDraftScope(scope)} />
                      {scope}
                    </label>
                  ))}
                </div>
              </div>
              <AccessToggles dcrFlag={dcrFlag} checked={(scope) => draft.scopes.includes(scope)} onToggle={toggleDraftScope} />
              <Field label="Webhook URL">
                <input value={draft.webhookUrl} onChange={(event) => setDraft({ ...draft, webhookUrl: event.target.value })} placeholder="https://example.com/webhooks/cline" className={settingsInputClass} />
              </Field>
              <label className="flex items-center gap-2 text-[13px] text-foreground">
                <input type="checkbox" className="accent-[#5e6ad2]" checked={draft.isAgent} onChange={(event) => setDraft({ ...draft, isAgent: event.target.checked })} />
                This application is an agent
              </label>
              <Field label="Agent MCP connector id">
                <input value={draft.connectorId} onChange={(event) => setDraft({ ...draft, connectorId: event.target.value })} placeholder="Optional connector id" className={settingsInputClass} />
              </Field>
              {draft.id ? (
                <Field label="Logo media id">
                  <input value={draft.logoMediaId} onChange={(event) => setDraft({ ...draft, logoMediaId: event.target.value })} placeholder="Optional media id" className={settingsInputClass} />
                </Field>
              ) : null}

              </div>
              <DialogFooter className="mt-0 flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] px-5 py-3">
                {editing ? (
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className={editing.enabled ? settingsDangerButtonClass : settingsButtonClass} disabled={pending} onClick={() => toggleEnabled(editing)}>
                      {editing.enabled ? "Kill switch" : "Enable"}
                    </button>
                    <button type="button" className={settingsButtonClass} disabled={pending} onClick={() => rotateSecret(editing)}>
                      Rotate secret
                    </button>
                    <button type="button" className={settingsButtonClass} disabled={pending} onClick={() => rotateHook(editing)}>
                      Rotate webhook secret
                    </button>
                  </div>
                ) : (
                  <span />
                )}
                <div className="flex gap-2">
                  <button type="button" className={settingsButtonClass} disabled={pending} onClick={() => setDraft(null)}>
                    Cancel
                  </button>
                  <button type="submit" className={settingsPrimaryButtonClass} disabled={pending || !draft.name.trim()}>
                    {pending ? "Saving…" : draft.id ? "Save" : "Create application"}
                  </button>
                </div>
              </DialogFooter>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={reveal !== null} onOpenChange={(open) => !open && setReveal(null)}>
        <DialogContent className={dialogClass}>
          {reveal ? (
            <div className="flex flex-col gap-3 px-5 py-5">
              <DialogHeader>
                <DialogTitle className="text-[15px] font-medium tracking-tight">{reveal.title}</DialogTitle>
                <DialogDescription className="text-[13px] text-amber-200/90">Shown once — copy and store these before closing</DialogDescription>
              </DialogHeader>
              {reveal.clientId ? <CopyField label="Client ID" value={reveal.clientId} /> : null}
              {reveal.clientSecret ? <CopyField label="Client secret" value={reveal.clientSecret} /> : null}
              {reveal.webhookSecret ? <CopyField label="Webhook secret" value={reveal.webhookSecret} /> : null}
              {resolvedIssuer ? <CopyField label="Issuer endpoint" value={resolvedIssuer} /> : null}
              <DialogFooter className="mt-1">
                <button type="button" className={settingsPrimaryButtonClass} onClick={() => setReveal(null)}>
                  Done
                </button>
              </DialogFooter>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </SettingsShell>
  );
}
