"use client";

import { updateWorkspaceAction } from "@/lib/actions";
import { HEALTH_VALUES, INITIATIVE_STATUSES, RELEASE_STATUSES } from "@cline/config/constants";
import { Button, toast } from "@cline/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";

const field = "h-8 rounded-md border border-border bg-card px-2 text-xs";

export function InitiativeDefaultsForm({ defaults }: { defaults: { status: string; health: string } }) {
  const router = useRouter();
  const [status, setStatus] = useState(defaults.status);
  const [health, setHealth] = useState(defaults.health);
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        void updateWorkspaceAction({ initiativeDefaults: { status, health } })
          .then(() => {
            toast("Defaults saved");
            router.refresh();
          })
          .catch((error: unknown) => toast("Could not save", error instanceof Error ? error.message : "Could not save."));
      }}
    >
      <label className="flex flex-col gap-1 text-xs text-muted-foreground">
        Status
        <select className={field} value={status} onChange={(event) => setStatus(event.target.value)}>
          {INITIATIVE_STATUSES.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-xs text-muted-foreground">
        Health
        <select className={field} value={health} onChange={(event) => setHealth(event.target.value)}>
          {HEALTH_VALUES.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
      </label>
      <Button type="submit">Save</Button>
    </form>
  );
}

export function ReleaseDefaultsForm({ defaults }: { defaults: { status: string } }) {
  const router = useRouter();
  const [status, setStatus] = useState(defaults.status);
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        void updateWorkspaceAction({ releaseDefaults: { status } })
          .then(() => {
            toast("Defaults saved");
            router.refresh();
          })
          .catch((error: unknown) => toast("Could not save", error instanceof Error ? error.message : "Could not save."));
      }}
    >
      <label className="flex flex-col gap-1 text-xs text-muted-foreground">
        Status
        <select className={field} value={status} onChange={(event) => setStatus(event.target.value)}>
          {RELEASE_STATUSES.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
      </label>
      <Button type="submit">Save</Button>
    </form>
  );
}
