"use client";

import { startAuthentication } from "@simplewebauthn/browser";
import { useState } from "react";

export function PasskeyLogin() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function signIn() {
    setError(null);
    setPending(true);
    try {
      const optionsRes = await fetch("/api/auth/passkeys/login/options", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(email.trim() ? { email: email.trim() } : {}),
      });
      const options = (await optionsRes.json()) as { error?: string };
      if (!optionsRes.ok) throw new Error(options.error || "Passkey sign-in is not available.");
      const response = await startAuthentication({ optionsJSON: options as never });
      const verify = await fetch("/api/auth/passkeys/login/verify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ response }),
      });
      const body = (await verify.json()) as { error?: string };
      if (!verify.ok) throw new Error(body.error || "Passkey sign-in failed.");
      window.location.href = "/";
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Passkey sign-in failed.");
      setPending(false);
    }
  }

  return (
    <div className="mt-4">
      <label className="text-sm text-muted-foreground" htmlFor="passkey-email">
        Email for this passkey
      </label>
      <input
        id="passkey-email"
        type="email"
        autoComplete="username webauthn"
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        className="mt-1 h-9 w-full rounded-md border border-white/10 bg-transparent px-3 text-sm"
        placeholder="optional"
      />
      <button type="button" disabled={pending} onClick={() => void signIn()} className="mt-3 inline-flex h-9 w-full items-center justify-center rounded-md border border-white/10 px-4 text-sm hover:bg-white/[0.04] disabled:opacity-50">
        {pending ? "Waiting for passkey…" : "Sign in with passkey"}
      </button>
      {error ? <p className="mt-2 text-sm text-red-300">{error}</p> : null}
    </div>
  );
}
