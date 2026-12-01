"use client";

import { Button } from "@cline/ui";
import { useState } from "react";

export function InviteForm() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  return (
    <form
      className="mt-6 flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        setPending(true);
        setMessage(null);
        void fetch("/api/auth/invites", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ email }),
        })
          .then(async (response) => {
            const body = (await response.json()) as { error?: string; emailed?: boolean; inviteUrl?: string };
            if (!response.ok) {
              setMessage(body.error ?? "Could not send the invite");
              return;
            }
            setEmail("");
            setMessage(body.emailed ? "Invite email sent." : `SMTP is not configured. Share this one-time link: ${body.inviteUrl ?? ""}`);
          })
          .catch(() => setMessage("Could not send the invite"))
          .finally(() => setPending(false));
      }}
    >
      <label className="text-xs text-muted-foreground">
        Email
        <input
          type="email"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          className="mt-1 h-9 w-full rounded-md border border-border bg-card px-3 text-sm text-foreground"
        />
      </label>
      <Button type="submit" disabled={pending} className="self-start">
        Send invite
      </Button>
      {message ? <p className="text-sm text-muted-foreground">{message}</p> : null}
    </form>
  );
}
