"use client";

import { setAutomationAction } from "@/lib/actions";
import { toast } from "@cline/ui";
import { GitBranch, RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { SettingsRow, SettingsSection, SettingsSwitch } from "./settings-card";
import { TeamSubpage, type TeamLite } from "./team-settings-ui";

export function TeamRules({ team, branchAutoLink, repoSyncEnabled, isAdmin }: { team: TeamLite; branchAutoLink: boolean; repoSyncEnabled: boolean; isAdmin: boolean }) {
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
    <TeamSubpage team={team} title="Rules" description="Automate how branches and repositories connect to issues. These rules apply to every team in the workspace.">
      <SettingsSection title="Pull requests" description="With the GitHub integration, branches and pull requests named with an issue key are linked to that issue automatically.">
        <SettingsRow label="Branch auto-link" description="Link a branch or pull request to the issue named in its title or branch name">
          <span className="text-muted-foreground [&>svg]:h-3.5 [&>svg]:w-3.5">
            <GitBranch />
          </span>
          <SettingsSwitch checked={branchAutoLink} label="Branch auto-link" disabled={!isAdmin || pending} onCheckedChange={(checked) => void toggle({ branchAutoLink: checked })} />
        </SettingsRow>
        <SettingsRow label="Repo to board sync" description="Update the board when a linked GitHub issue changes">
          <span className="text-muted-foreground [&>svg]:h-3.5 [&>svg]:w-3.5">
            <RefreshCw />
          </span>
          <SettingsSwitch checked={repoSyncEnabled} label="Repo to board sync" disabled={!isAdmin || pending} onCheckedChange={(checked) => void toggle({ repoSyncEnabled: checked })} />
        </SettingsRow>
      </SettingsSection>
    </TeamSubpage>
  );
}
