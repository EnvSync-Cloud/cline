"use client";

import { loadAdminSecurityAction, revokeAllSessionsAction, saveAdminSecurityAction } from "@/lib/actions";
import { useEffect, useState } from "react";
import { SettingsPage, SettingsRow, SettingsSection, settingsDangerButtonClass, settingsInputClass, settingsPrimaryButtonClass } from "./settings-card";

type AdminSecurity = Awaited<ReturnType<typeof loadAdminSecurityAction>>;

export function AdminSecurityPanel() {
  const [data, setData] = useState<AdminSecurity | null>(null);
  const [ttl, setTtl] = useState("");
  const [allow, setAllow] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void loadAdminSecurityAction()
      .then((loaded) => {
        setData(loaded);
        setTtl(loaded.sessionTtlSeconds == null ? "" : String(loaded.sessionTtlSeconds));
        setAllow(loaded.allowMemberApiKeys);
      })
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not load security"));
  }, []);

  return (
    <SettingsPage title="Security" description="Session lifetime applies to new sign-ins. Revoking sessions signs everyone out, including you.">
      {error ? <p className="text-[13px] text-red-300">{error}</p> : null}
      <SettingsSection title="Session policy" description={data ? `Effective lifetime is ${data.effectiveTtl} seconds. Leave blank for the default.` : "Loading"}>
        <SettingsRow label="Session lifetime (seconds)" description="Between 5 minutes and 400 days.">
          <input className={settingsInputClass} inputMode="numeric" value={ttl} onChange={(event) => setTtl(event.target.value)} aria-label="Session lifetime" />
        </SettingsRow>
        <SettingsRow label="Members can create API keys" description="Admins can always create keys.">
          <input type="checkbox" checked={allow} onChange={(event) => setAllow(event.target.checked)} aria-label="Allow member API keys" />
        </SettingsRow>
        <div className="px-4 py-3">
          <button
            type="button"
            className={settingsPrimaryButtonClass}
            onClick={() => {
              const sessionTtlSeconds = ttl.trim() ? Number(ttl) : null;
              void saveAdminSecurityAction({ sessionTtlSeconds, allowMemberApiKeys: allow })
                .then((saved) => setData((current) => (current ? { ...current, ...saved } : current)))
                .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not save"));
            }}
          >
            Save policy
          </button>
        </div>
      </SettingsSection>
      <SettingsSection title="Passkeys" description="How many active people have registered a passkey.">
        <SettingsRow label="Adoption" description={data ? `${data.adoption.withPasskey} of ${data.adoption.activeUsers} active people` : "Loading"} />
      </SettingsSection>
      <SettingsSection title="Sessions" tone="danger">
        <div className="px-4 py-3">
          <button
            type="button"
            className={settingsDangerButtonClass}
            onClick={() => {
              if (!window.confirm("Revoke every session in the workspace?")) return;
              void revokeAllSessionsAction().catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not revoke sessions"));
            }}
          >
            Revoke all sessions
          </button>
        </div>
      </SettingsSection>
    </SettingsPage>
  );
}
