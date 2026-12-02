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
import { useEffect, useState } from "react";
import { SettingsPage, SettingsRow, SettingsSection, settingsButtonClass, settingsDangerButtonClass, settingsInputClass, settingsPrimaryButtonClass } from "./settings-card";

type SecurityState = Awaited<ReturnType<typeof loadSecurityAction>>;

function when(value: string | null) {
  if (!value) return "Never";
  return new Date(value).toLocaleString();
}

export function SecurityPanel() {
  const [data, setData] = useState<SecurityState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [name, setName] = useState("Laptop");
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
      body: JSON.stringify({ response, deviceName: name }),
    });
    const body = (await verify.json()) as { error?: string };
    if (!verify.ok) throw new Error(body.error || "Passkey registration failed");
    await reload();
  }

  async function createKey() {
    setError(null);
    const created = await createApiKeyAction({ name: keyName, scopes, expiresAt: expiry ? new Date(expiry).toISOString() : null });
    setToken(created.token);
    setKeyName("");
    await reload();
  }

  function run(work: () => Promise<unknown>) {
    setError(null);
    void work()
      .then(() => reload())
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not save"));
  }

  return (
    <SettingsPage title="Security & access" description="Passkeys, personal API keys, and the devices signed in to your account.">
      {error ? <p className="text-[13px] text-red-300">{error}</p> : null}
      <SettingsSection title="Passkeys" description="Add a passkey on this device. Removing the last one leaves SSO sign-in intact.">
        <div className="flex flex-wrap items-center gap-2 px-4 py-3">
          <input className={settingsInputClass} value={name} onChange={(event) => setName(event.target.value)} aria-label="Passkey name" />
          <button type="button" className={settingsPrimaryButtonClass} onClick={() => void addPasskey().catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Passkey registration failed"))}>
            Add passkey
          </button>
        </div>
        {(data?.passkeys ?? []).map((passkey) => (
          <SettingsRow key={passkey.id} label={passkey.deviceName} description={`Last used ${when(passkey.lastUsedAt)}`}>
            <button type="button" className={settingsButtonClass} onClick={() => run(() => renamePasskeyAction(passkey.id, window.prompt("Passkey name", passkey.deviceName) || passkey.deviceName))}>
              Rename
            </button>
            <button type="button" className={settingsDangerButtonClass} onClick={() => run(() => removePasskeyAction(passkey.id))}>
              Remove
            </button>
          </SettingsRow>
        ))}
      </SettingsSection>
      <SettingsSection title="Personal API keys" description="The secret is shown once. Only a hash is stored.">
        <div className="flex flex-col gap-2 px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <input className={settingsInputClass} value={keyName} placeholder="Key name" onChange={(event) => setKeyName(event.target.value)} />
            <input className={settingsInputClass} type="datetime-local" value={expiry} onChange={(event) => setExpiry(event.target.value)} aria-label="Expiry" />
            <button type="button" className={settingsPrimaryButtonClass} onClick={() => void createKey().catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not create the key"))}>
              Create key
            </button>
          </div>
          <div className="flex flex-wrap gap-3 text-[12px] text-muted-foreground">
            {API_KEY_SCOPES.map((scope) => (
              <label key={scope} className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={scopes.includes(scope)}
                  onChange={(event) => setScopes((current) => (event.target.checked ? [...current, scope] : current.filter((item) => item !== scope)))}
                />
                {scope}
              </label>
            ))}
          </div>
          {token ? (
            <p className="break-all rounded-md border border-white/[0.08] bg-black/30 p-2 font-mono text-[12px] text-foreground">
              Copy this key now. It will not be shown again.
              <span className="mt-1 block select-all">{token}</span>
            </p>
          ) : null}
        </div>
        {(data?.keys ?? []).filter((key) => !key.revokedAt).map((key) => (
          <SettingsRow key={key.id} label={`${key.name} · cln_pat_${key.prefix}_…`} description={`${key.scopes.join(", ") || "no scopes"} · last used ${when(key.lastUsedAt)}`}>
            <button type="button" className={settingsDangerButtonClass} onClick={() => run(() => revokeApiKeyAction(key.id))}>
              Revoke
            </button>
          </SettingsRow>
        ))}
      </SettingsSection>
      <SettingsSection title="Devices" description="Revoking a session signs that device out.">
        <div className="px-4 py-3">
          <button type="button" className={settingsButtonClass} onClick={() => run(() => revokeOtherSessionsAction())}>
            Revoke other sessions
          </button>
        </div>
        {(data?.devices ?? []).map((device) => (
          <SettingsRow key={device.id} label={device.deviceLabel || "Unknown device"} description={`${device.ip || "No IP"} · active ${when(device.lastActiveAt)}${device.id === data?.currentSessionId ? " · this device" : ""}`}>
            {device.id === data?.currentSessionId ? null : (
              <button type="button" className={settingsDangerButtonClass} onClick={() => run(() => revokeSessionAction(device.id))}>
                Revoke
              </button>
            )}
          </SettingsRow>
        ))}
      </SettingsSection>
      <SettingsSection title="Authorized applications" description="External OAuth apps you approve will be listed here in a later release.">
        <SettingsRow label="None yet" description="This workspace does not issue OAuth tokens yet." />
      </SettingsSection>
    </SettingsPage>
  );
}
