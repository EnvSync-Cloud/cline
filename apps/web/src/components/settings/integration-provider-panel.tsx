"use client";

import { useState } from "react";
import { settingsInputClass } from "./settings-card";

type Field = {
  key: string;
  label: string;
  secret: boolean;
  required: boolean;
  placeholder?: string;
  help?: string;
  kind?: "text" | "password" | "url" | "select";
  options?: { value: string; label: string }[];
};

type Webhook = {
  header: string;
  signature: string;
  events: string[];
  instructions: string;
  url: string;
  userProvidedSecret?: boolean;
} | null;

export type ProviderPanelProps = {
  slug: string;
  label: string;
  description: string;
  docsUrl: string;
  fields: Field[];
  capabilities: string[];
  webhook: Webhook;
  initial: {
    connected: boolean;
    status: string;
    externalLogin: string | null;
    masked: Record<string, string>;
    lastTestMessage: string | null;
    lastTestOk: boolean | null;
  };
  extraSection?: "trigger-rules" | "discord" | null;
  triggerRules?: { event: string; taskId: string; filter?: string }[];
  discordHooks?: { id: string; projectId: string | null; enabled: boolean; events: string[] }[];
};

export function IntegrationProviderPanel({ slug, label, description, docsUrl, fields, capabilities, webhook, initial, extraSection, triggerRules, discordHooks }: ProviderPanelProps) {
  const [connected, setConnected] = useState(initial.connected);
  const [masked, setMasked] = useState(initial.masked);
  const [values, setValues] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(initial.lastTestMessage);
  const [ok, setOk] = useState<boolean | null>(initial.lastTestOk);
  const [busy, setBusy] = useState<string | null>(null);
  const [rulesText, setRulesText] = useState(() => JSON.stringify(triggerRules ?? [], null, 2));
  const [revealedSecret, setRevealedSecret] = useState<string | null>(null);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);

  async function call(path: string, body?: unknown) {
    const response = await fetch(path, {
      method: "POST",
      headers: body ? { "content-type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    const payload = (await response.json().catch(() => ({}))) as { error?: string; webhookSecret?: string | null; connected?: boolean; ok?: boolean; message?: string; status?: { masked?: Record<string, string>; connected?: boolean } };
    if (!response.ok) throw new Error(payload.error || "Request failed.");
    return payload;
  }

  async function onSave() {
    setBusy("save");
    setMessage(null);
    try {
      const result = await call(`/api/integrations/${slug}/connect`, { fields: values });
      setConnected(true);
      setValues({});
      if (result.status?.masked) setMasked(result.status.masked);
      if (result.webhookSecret) setRevealedSecret(result.webhookSecret);
      setOk(true);
      setMessage("Saved. Credentials are stored encrypted.");
    } catch (error) {
      setOk(false);
      setMessage(error instanceof Error ? error.message : "Save failed.");
    } finally {
      setBusy(null);
    }
  }

  async function onTest() {
    setBusy("test");
    try {
      const result = await call(`/api/integrations/${slug}/test`);
      setOk(Boolean(result.ok));
      setMessage(result.message ?? (result.ok ? "Connection looks good." : "Test failed."));
    } catch (error) {
      setOk(false);
      setMessage(error instanceof Error ? error.message : "Test failed.");
    } finally {
      setBusy(null);
    }
  }

  async function onRotate() {
    setBusy("rotate");
    try {
      const result = await call(`/api/integrations/${slug}/rotate-webhook-secret`);
      setRevealedSecret(result.webhookSecret ?? null);
      setOk(true);
      setMessage("New signing secret generated. Copy it now — it will not be shown again.");
    } catch (error) {
      setOk(false);
      setMessage(error instanceof Error ? error.message : "Rotate failed.");
    } finally {
      setBusy(null);
    }
  }

  async function onDisconnect() {
    setBusy("disconnect");
    try {
      await call(`/api/integrations/${slug}/disconnect`);
      setConnected(false);
      setMasked({});
      setRevealedSecret(null);
      setConfirmDisconnect(false);
      setOk(true);
      setMessage("Disconnected.");
    } catch (error) {
      setOk(false);
      setMessage(error instanceof Error ? error.message : "Disconnect failed.");
    } finally {
      setBusy(null);
    }
  }

  async function copy(text: string) {
    await navigator.clipboard.writeText(text);
    setOk(true);
    setMessage("Copied.");
  }

  return (
    <div className="flex flex-col gap-6">
      <p className="text-[13px] text-[#8a8b91]">
        {description}{" "}
        <a href={docsUrl} target="_blank" rel="noreferrer" className="text-[#a5b4fc] hover:underline">
          Docs
        </a>
      </p>
      <div className="flex flex-wrap gap-1">
        {capabilities.map((cap) => (
          <span key={cap} className="rounded-[4px] border border-[#2b2c31] px-1.5 py-px text-[10px] uppercase tracking-wide text-[#8a8b91]">
            {cap}
          </span>
        ))}
        <span className={connected ? "rounded-full border border-[#4cb782]/30 bg-[#4cb782]/[0.08] px-2 text-[11px] text-[#7fd1a6]" : "rounded-full border border-[#2b2c31] px-2 text-[11px] text-[#8a8b91]"}>
          {connected ? "Connected" : "Not connected"}
        </span>
        {initial.externalLogin ? <span className="text-[12px] text-[#8a8b91]">{initial.externalLogin}</span> : null}
      </div>

      {fields.length > 0 ? (
        <section className="rounded-[8px] border border-[#24252a] bg-[#17181b] p-4">
          <h2 className="mb-3 text-[13px] font-medium text-[#e6e6e8]">Credentials</h2>
          <div className="flex flex-col gap-3">
            {fields.map((field) => (
              <label key={field.key} className="flex flex-col gap-1">
                <span className="text-[12px] text-[#c4c4c8]">
                  {field.label}
                  {field.required ? " *" : ""}
                  {masked[field.key] ? <span className="ml-2 text-[#6b6c72]">saved {masked[field.key]}</span> : null}
                </span>
                {field.kind === "select" && field.options ? (
                  <select className={settingsInputClass} value={values[field.key] ?? ""} onChange={(event) => setValues((current) => ({ ...current, [field.key]: event.target.value }))}>
                    <option value="">Select</option>
                    {field.options.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type={field.secret || field.kind === "password" ? "password" : field.kind === "url" ? "url" : "text"}
                    autoComplete="off"
                    placeholder={field.placeholder || (field.secret ? "Enter a new value — saved secrets are not prefilled" : "")}
                    value={values[field.key] ?? ""}
                    onChange={(event) => setValues((current) => ({ ...current, [field.key]: event.target.value }))}
                    className={settingsInputClass}
                  />
                )}
                {field.help ? <span className="text-[11px] text-[#6b6c72]">{field.help}</span> : null}
              </label>
            ))}
          </div>
          <div className="mt-4 flex gap-2">
            <button type="button" disabled={busy !== null} onClick={() => void onSave()} className="h-8 rounded-md bg-[#5e6ad2] px-3 text-[13px] text-white disabled:opacity-50">
              {connected ? "Save" : "Connect"}
            </button>
            <button type="button" disabled={busy !== null || !connected} onClick={() => void onTest()} className="h-8 rounded-md border border-[#2b2c31] px-3 text-[13px] text-[#e6e6e8] disabled:opacity-50">
              Test connection
            </button>
          </div>
        </section>
      ) : (
        <p className="text-[13px] text-[#8a8b91]">This integration is configured on its dedicated page.</p>
      )}

      {extraSection === "trigger-rules" ? (
        <section className="rounded-[8px] border border-[#24252a] bg-[#17181b] p-4">
          <h2 className="mb-2 text-[13px] font-medium text-[#e6e6e8]">Event rules</h2>
          <p className="mb-2 text-[12px] text-[#8a8b91]">JSON list of {"{ event, taskId, filter? }"}. event is issue.created, issue.completed, or issue.assigned. filter is matched against the issue title.</p>
          <textarea value={rulesText} onChange={(event) => setRulesText(event.target.value)} rows={8} className={`${settingsInputClass} w-full font-mono text-[12px]`} />
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => {
              setBusy("rules");
              void (async () => {
                try {
                  const rules = JSON.parse(rulesText) as unknown;
                  await call("/api/integrations/triggerdev/rules", { rules });
                  setOk(true);
                  setMessage("Event rules saved.");
                } catch (error) {
                  setOk(false);
                  setMessage(error instanceof Error ? error.message : "Could not save rules.");
                } finally {
                  setBusy(null);
                }
              })();
            }}
            className="mt-3 h-8 rounded-md bg-[#5e6ad2] px-3 text-[13px] text-white disabled:opacity-50"
          >
            Save rules
          </button>
        </section>
      ) : null}

      {extraSection === "discord" ? (
        <section className="rounded-[8px] border border-[#24252a] bg-[#17181b] p-4">
          <h2 className="mb-2 text-[13px] font-medium text-[#e6e6e8]">Project webhooks</h2>
          <p className="mb-2 text-[12px] text-[#8a8b91]">
            Existing project update webhooks stay on{" "}
            <a href="/settings/projects/updates" className="text-[#a5b4fc] hover:underline">
              Settings → Projects → Updates
            </a>
            . URLs are not shown here. Inbound Discord interactions are not supported.
          </p>
          <ul className="mb-3 flex flex-col gap-1">
            {(discordHooks ?? []).length === 0 ? <li className="text-[12px] text-[#6b6c72]">No project webhooks yet.</li> : null}
            {(discordHooks ?? []).map((hook) => (
              <li key={hook.id} className="text-[12px] text-[#c4c4c8]">
                <a href="/settings/projects/updates" className="text-[#a5b4fc] hover:underline">
                  {hook.projectId ?? "workspace"} · {hook.enabled ? "enabled" : "disabled"}
                </a>
                <span className="text-[#6b6c72]"> · {hook.events.join(", ")}</span>
              </li>
            ))}
          </ul>
          <button
            type="button"
            disabled={busy !== null || !connected}
            onClick={() => {
              setBusy("discord-test");
              void (async () => {
                try {
                  const result = await call("/api/integrations/discord/test-message");
                  setOk(Boolean(result.ok));
                  setMessage(result.message ?? "Sent.");
                } catch (error) {
                  setOk(false);
                  setMessage(error instanceof Error ? error.message : "Test message failed.");
                } finally {
                  setBusy(null);
                }
              })();
            }}
            className="h-8 rounded-md border border-[#2b2c31] px-3 text-[13px] text-[#e6e6e8] disabled:opacity-50"
          >
            Send test message
          </button>
        </section>
      ) : null}

      {webhook ? (
        <section className="rounded-[8px] border border-[#24252a] bg-[#17181b] p-4">
          <h2 className="mb-2 text-[13px] font-medium text-[#e6e6e8]">Webhook</h2>
          <p className="mb-2 text-[12px] text-[#8a8b91]">{webhook.instructions}</p>
          <div className="flex items-center gap-2">
            <code className="min-w-0 flex-1 truncate rounded-md border border-[#2b2c31] bg-[#1a1b1e] px-2 py-1.5 text-[12px] text-[#e6e6e8]">{webhook.url}</code>
            <button type="button" onClick={() => void copy(webhook.url)} className="h-8 rounded-md border border-[#2b2c31] px-2 text-[12px] text-[#e6e6e8]">
              Copy
            </button>
          </div>
          <p className="mt-2 text-[11px] text-[#6b6c72]">
            Signature: {webhook.signature} via {webhook.header}
          </p>
          {webhook.userProvidedSecret ? (
            <p className="mt-2 text-[12px] text-[#8a8b91]">The signing secret is the value you paste in the form above. It is stored encrypted and is not generated by Cline.</p>
          ) : revealedSecret ? (
            <div className="mt-3 rounded-md border border-[#5e6ad2]/40 bg-[#5e6ad2]/10 p-2">
              <p className="text-[11px] text-[#a5b4fc]">Signing secret (shown once)</p>
              <div className="mt-1 flex items-center gap-2">
                <code className="min-w-0 flex-1 truncate text-[12px] text-[#e6e6e8]">{revealedSecret}</code>
                <button type="button" onClick={() => void copy(revealedSecret)} className="text-[12px] text-[#a5b4fc]">
                  Copy
                </button>
              </div>
            </div>
          ) : (
            <p className="mt-2 text-[12px] text-[#8a8b91]">The signing secret is hidden after it is created. Rotate it to reveal a new one.</p>
          )}
          {webhook.userProvidedSecret ? null : (
            <button type="button" disabled={busy !== null || !connected} onClick={() => void onRotate()} className="mt-3 h-8 rounded-md border border-[#2b2c31] px-3 text-[13px] text-[#e6e6e8] disabled:opacity-50">
              Rotate signing secret
            </button>
          )}
          {webhook.events.length > 0 ? (
            <ul className="mt-3 flex flex-col gap-1">
              {webhook.events.map((event) => (
                <li key={event} className="text-[12px] text-[#c4c4c8]">
                  {event}
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      ) : null}

      {message ? <p className={ok ? "text-[13px] text-[#7fd1a6]" : "text-[13px] text-red-400"}>{message}</p> : null}

      {connected ? (
        <section>
          {confirmDisconnect ? (
            <div className="flex items-center gap-2">
              <span className="text-[13px] text-[#e6e6e8]">Disconnect {label}?</span>
              <button type="button" disabled={busy !== null} onClick={() => void onDisconnect()} className="h-8 rounded-md bg-red-500/80 px-3 text-[13px] text-white">
                Confirm
              </button>
              <button type="button" onClick={() => setConfirmDisconnect(false)} className="h-8 px-2 text-[13px] text-[#8a8b91]">
                Cancel
              </button>
            </div>
          ) : (
            <button type="button" onClick={() => setConfirmDisconnect(true)} className="h-8 rounded-md border border-red-500/30 px-3 text-[13px] text-red-400">
              Disconnect
            </button>
          )}
        </section>
      ) : null}
    </div>
  );
}
