"use client";

import { setAutomationAction } from "@/lib/actions";
import { toast } from "@cline/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";

export function AutomationToggles({ branchAutoLink, repoSyncEnabled, isAdmin }: { branchAutoLink: boolean; repoSyncEnabled: boolean; isAdmin: boolean }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  async function toggle(patch: { branchAutoLink?: boolean; repoSyncEnabled?: boolean }) {
    setPending(true);
    try {
      await setAutomationAction(patch);
      router.refresh();
    } catch (error) {
      toast("Could not save", error instanceof Error ? error.message : "Could not save.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <label className="flex items-center justify-between gap-4 rounded-md border border-border px-3 py-3 text-sm">
        <span>
          <span className="block">Branch auto-link</span>
          <span className="text-xs text-muted-foreground">Match branch and pull request names to issue keys.</span>
        </span>
        <input type="checkbox" checked={branchAutoLink} disabled={!isAdmin || pending} onChange={(event) => void toggle({ branchAutoLink: event.target.checked })} />
      </label>
      <label className="flex items-center justify-between gap-4 rounded-md border border-border px-3 py-3 text-sm">
        <span>
          <span className="block">Repo to board sync</span>
          <span className="text-xs text-muted-foreground">Pull GitHub issues onto mapped repos. Push back only when a repo is bidirectional.</span>
        </span>
        <input type="checkbox" checked={repoSyncEnabled} disabled={!isAdmin || pending} onChange={(event) => void toggle({ repoSyncEnabled: event.target.checked })} />
      </label>
    </div>
  );
}
