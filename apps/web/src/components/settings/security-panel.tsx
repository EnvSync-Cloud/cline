"use client";

import {
  createApiKeyAction,
  loadSecurityAction,
  removePasskeyAction,
  renamePasskeyAction,
  revokeApiKeyAction,
  revokeOtherSessionsAction,
  revokeSessionAction,
} from "@/lib/actions";
import { API_KEY_SCOPES, type ApiKeyScope } from "@cline/config";
import { startRegistration } from "@simplewebauthn/browser";
import { cn, toast } from "@cline/ui";
import { Copy, Fingerprint, KeyRound, Laptop, Pencil, Plus, ShieldCheck, Trash2 } from "lucide-react";
import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { AuthorizedApps } from "./authorized-apps";
import { SettingsPage, settingsButtonClass, settingsInputClass, settingsPrimaryButtonClass } from "./settings-card";
import { PropertyPill, RowMenu, SettingsList, relativeDate, settingsGhostButtonClass } from "./settings-kit";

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

function Row({ icon, title, subtitle, children }: { icon: ReactNode; title: ReactNode; subtitle?: ReactNode; children?: ReactNode }) {
  return (
    <div className="group flex min-h-[56px] items-center gap-3 border-t border-[#1f2127] px-4 py-2.5 first:border-t-0">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-[#2b2c31] bg-[#1f2024] text-[#8a8b91] [&_svg]:h-4 [&_svg]:w-4">{icon}</span>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[13px] font-medium text-[#e6e6e8]">{title}</div>
        {subtitle ? <div className="mt-0.5 truncate text-[12px] text-[#8a8b91]">{subtitle}</div> : null}
      </div>
      {children ? <div className="flex shrink-0 items-center gap-2">{children}</div> : null}
    </div>
  );
}

function ago(value: string | null): string {
  return value ? relativeDate(value).toLowerCase() : "never";
}

function Empty({ text }: { text: string }) {
  return <p className="px-4 py-[18px] text-center text-[13px] text-[#6b6c72]">{text}</p>;
}

function browserOf(agent: string | null): string {
  if (!agent) return "Unknown browser";
  const browser = /Edg\//.test(agent) ? "Edge" : /Chrome\//.test(agent) ? "Chrome" : /Firefox\//.test(agent) ? "Firefox" : /Safari\//.test(agent) ? "Safari" : "Browser";
  const os = /Mac OS X/.test(agent) ? "macOS" : /Windows/.test(agent) ? "Windows" : /Android/.test(agent) ? "Android" : /iPhone|iPad/.test(agent) ? "iOS" : /Linux/.test(agent) ? "Linux" : "";
  return os ? `${browser} on ${os}` : browser;
}

type SecurityState = Awaited<ReturnType<typeof loadSecurityAction>>;

export function SecurityPanel() {
  const [data, setData] = useState<SecurityState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [name, setName] = useState<string | null>(null);
  const [creatingKey, setCreatingKey] = useState(false);
  const [keyName, setKeyName] = useState("");
  const [scopes, setScopes] = useState<ApiKeyScope[]>(["read"]);
  const [expiry, setExpiry] = useState("");

  async function reload() {
    setData(await loadSecurityAction());
  }

  useEffect(() => {
    void reload().catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not load security"));
  }, []);

  async function addPasskey() {
    setError(null);
    const optionsRes = await fetch("/api/auth/passkeys/register/options", { method: "POST" });
    const options = (await optionsRes.json()) as { error?: string };
    if (!optionsRes.ok) throw new Error(options.error || "Could not start passkey registration");
    const response = await startRegistration({ optionsJSON: options as never });
    const verify = await fetch("/api/auth/passkeys/register/verify", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ response, deviceName: name || "Passkey" }),
    });
    const body = (await verify.json()) as { error?: string };
    if (!verify.ok) throw new Error(body.error || "Passkey registration failed");
    setName(null);
    toast("Passkey added");
    await reload();
  }

  async function createKey() {
    setError(null);
    const created = await createApiKeyAction({ name: keyName, scopes, expiresAt: expiry ? new Date(expiry).toISOString() : null });
    setToken(created.token);
    setKeyName("");
    setCreatingKey(false);
    await reload();
  }

  function run(work: () => Promise<unknown>) {
    setError(null);
    void work()
      .then(() => reload())
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not save"));
  }

  const devices = data?.devices ?? [];
  const current = devices.find((device) => device.id === data?.currentSessionId) ?? null;
  const others = devices.filter((device) => device.id !== data?.currentSessionId);
  const keys = (data?.keys ?? []).filter((key) => !key.revokedAt);
  const passkeyError = (cause: unknown) => setError(cause instanceof Error ? cause.message : "Passkey registration failed");

  return (
    <SettingsPage title="Security & access" description="Manage sessions, passkeys and personal API keys for your account.">
      {error ? <p className="rounded-md border border-red-500/20 bg-red-500/[0.05] px-3 py-2 text-[13px] text-red-300">{error}</p> : null}

      <Section title="Sessions" description="Devices logged into your account.">
        {current ? (
          <Row
            icon={<Laptop />}
            title={current.deviceLabel || browserOf(current.userAgent)}
            subtitle={
              <span className="inline-flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-[#4cb782]" /> Current session{current.ip ? ` · ${current.ip}` : ""}
              </span>
            }
          />
        ) : (
          <Empty text={data ? "No active session found" : "Loading…"} />
        )}
      </Section>
      {others.length ? (
        <SettingsList className="-mt-6">
          <div className="flex h-[48px] items-center justify-between px-4">
            <span className="text-[13px] text-[#e6e6e8]">
              {others.length} other {others.length === 1 ? "session" : "sessions"}
            </span>
            <button type="button" className={cn(settingsButtonClass, "h-7 px-2.5")} onClick={() => window.confirm("Sign out every other device?") && run(() => revokeOtherSessionsAction())}>
              Revoke all
            </button>
          </div>
          {others.map((device) => (
            <Row key={device.id} icon={<Laptop />} title={device.deviceLabel || browserOf(device.userAgent)} subtitle={`${device.ip || "Unknown location"} · Last active ${ago(device.lastActiveAt)}`}>
              <RowMenu label="Session actions" actions={[{ label: "Revoke session", icon: <Trash2 />, danger: true, onSelect: () => run(() => revokeSessionAction(device.id)) }]} />
            </Row>
          ))}
        </SettingsList>
      ) : null}

      <Section
        title="Passkeys"
        description="Sign in securely with your device's biometrics or a security key."
        action={
          name === null ? (
            <button type="button" className={cn(settingsButtonClass, "h-7 px-2.5")} onClick={() => setName("")}>
              <Plus /> New passkey
            </button>
          ) : null
        }
      >
        {name !== null ? (
          <form
            className="flex items-center gap-2 border-b border-[#1f2127] bg-[#1a1b1e] px-3 py-2"
            onSubmit={(event) => {
              event.preventDefault();
              void addPasskey().catch(passkeyError);
            }}
          >
            <input autoFocus value={name} onChange={(event) => setName(event.target.value)} placeholder="Passkey name, e.g. MacBook Touch ID" aria-label="Passkey name" className={cn(settingsInputClass, "min-w-0 flex-1")} />
            <button type="button" className={settingsGhostButtonClass} onClick={() => setName(null)}>
              Cancel
            </button>
            <button type="submit" className={cn(settingsPrimaryButtonClass, "h-7")}>
              Continue
            </button>
          </form>
        ) : null}
        {(data?.passkeys ?? []).length === 0 && name === null ? <Empty text="No passkeys registered" /> : null}
        {(data?.passkeys ?? []).map((passkey) => (
          <Row key={passkey.id} icon={<Fingerprint />} title={passkey.deviceName} subtitle={`Last used ${ago(passkey.lastUsedAt)}`}>
            <RowMenu
              label={`${passkey.deviceName} actions`}
              actions={[
                { label: "Rename", icon: <Pencil />, onSelect: () => { const next = window.prompt("Passkey name", passkey.deviceName); if (next && next !== passkey.deviceName) run(() => renamePasskeyAction(passkey.id, next)); } },
                { label: "Remove", icon: <Trash2 />, danger: true, separator: true, onSelect: () => window.confirm(`Remove “${passkey.deviceName}”?`) && run(() => removePasskeyAction(passkey.id)) },
              ]}
            />
          </Row>
        ))}
      </Section>

      <Section
        title="Personal API keys"
        description="Keys act as you through the API. The secret is shown once and only a hash is stored."
        action={
          !creatingKey ? (
            <button type="button" className={cn(settingsButtonClass, "h-7 px-2.5")} onClick={() => { setCreatingKey(true); setToken(null); }}>
              <Plus /> New API key
            </button>
          ) : null
        }
      >
        {token ? (
          <div className="border-b border-[#1f2127] bg-[#4cb782]/[0.05] px-4 py-3">
            <p className="text-[12px] text-[#7fd1a6]">Copy this key now. It won't be shown again.</p>
            <div className="mt-2 flex items-center gap-2">
              <code className="min-w-0 flex-1 select-all truncate rounded-md border border-[#24252a] bg-[#121315] px-2.5 py-1.5 font-mono text-[12px] text-[#e6e6e8]">{token}</code>
              <button type="button" className={cn(settingsButtonClass, "h-7 px-2.5")} onClick={() => void navigator.clipboard.writeText(token).then(() => toast("Copied"))}>
                <Copy /> Copy
              </button>
              <button type="button" className={settingsGhostButtonClass} onClick={() => setToken(null)}>
                Done
              </button>
            </div>
          </div>
        ) : null}
        {creatingKey ? (
          <form
            className="flex flex-wrap items-center gap-2 border-b border-[#1f2127] bg-[#1a1b1e] px-3 py-2"
            onSubmit={(event) => {
              event.preventDefault();
              void createKey().catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not create the key"));
            }}
          >
            <input autoFocus required value={keyName} placeholder="Key name" aria-label="Key name" onChange={(event) => setKeyName(event.target.value)} className={cn(settingsInputClass, "min-w-0 flex-1")} />
            <PropertyPill
              icon={<ShieldCheck />}
              placeholder="Scopes"
              multiple
              values={scopes}
              options={API_KEY_SCOPES.map((scope) => ({ value: scope, label: scope }))}
              onValuesChange={(next) => setScopes(next as ApiKeyScope[])}
            />
            <input type="date" value={expiry} onChange={(event) => setExpiry(event.target.value)} aria-label="Expires" title="Expires (optional)" className={cn(settingsInputClass, "h-7 w-[140px] text-[12px] [color-scheme:dark]")} />
            <button type="button" className={settingsGhostButtonClass} onClick={() => setCreatingKey(false)}>
              Cancel
            </button>
            <button type="submit" className={cn(settingsPrimaryButtonClass, "h-7")} disabled={!keyName.trim() || scopes.length === 0}>
              Create key
            </button>
          </form>
        ) : null}
        {keys.length === 0 && !creatingKey ? <Empty text="No API keys created" /> : null}
        {keys.map((key) => (
          <Row key={key.id} icon={<KeyRound />} title={<span>{key.name} <span className="font-mono text-[12px] font-normal text-[#6b6c72]">cln_pat_{key.prefix}_…</span></span>} subtitle={`${key.scopes.join(", ") || "No scopes"} · Last used ${ago(key.lastUsedAt)}`}>
            <RowMenu label={`${key.name} actions`} actions={[{ label: "Revoke key", icon: <Trash2 />, danger: true, onSelect: () => window.confirm(`Revoke “${key.name}”? Anything using it stops working.`) && run(() => revokeApiKeyAction(key.id)) }]} />
          </Row>
        ))}
      </Section>

      <Section title="Authorized applications" description="Third-party apps you have granted access to your account.">
        <AuthorizedApps />
      </Section>
    </SettingsPage>
  );
}
