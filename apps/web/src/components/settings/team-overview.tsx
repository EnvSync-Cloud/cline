"use client";

import { leaveTeamAction, retireTeamAction } from "@/lib/actions/team-settings";
import { AlertDialog, toast } from "@cline/ui";
import { CircleDot, Gauge, LayoutTemplate, Network, Repeat, Settings2, Tag, Users, Zap, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { SettingsRow, SettingsSection, settingsButtonClass, settingsDangerButtonClass } from "./settings-card";
import { TeamNavRow, teamBase, type TeamLite } from "./team-settings-ui";

export type TeamOverviewData = {
  subtitle: string;
  memberCount: number;
  hierarchy: string;
  labelCount: number;
  statusCount: number;
  estimates: string;
  rulesOn: number;
  templateCount: number;
  cyclesOn: boolean;
  isMember: boolean;
  isAdmin: boolean;
};

export function TeamOverview({ team, data }: { team: TeamLite; data: TeamOverviewData }) {
  const router = useRouter();
  const base = teamBase(team.key);
  const [confirm, setConfirm] = useState<"leave" | "archive" | null>(null);
  const [pending, setPending] = useState(false);

  async function run(kind: "leave" | "archive") {
    setPending(true);
    try {
      if (kind === "leave") {
        await leaveTeamAction(team.id);
        toast("You left the team");
        setConfirm(null);
        router.refresh();
      } else {
        await retireTeamAction(team.id);
        toast("Team archived");
        router.push("/settings/administration/teams");
        router.refresh();
      }
    } catch (error) {
      toast("Could not complete that", error instanceof Error ? error.message : "Something went wrong.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-[680px] px-8 py-10">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="truncate text-[22px] font-semibold tracking-tight text-foreground">{team.name}</h1>
          <p className="mt-1 text-[13px] text-muted-foreground">{data.subtitle}</p>
        </div>
        <Link href={`/teams/${team.key}/home`} className="mt-1 inline-flex shrink-0 items-center gap-0.5 rounded-md px-2 py-1 text-[13px] text-muted-foreground transition-colors hover:bg-white/[0.05] hover:text-foreground">
          Team overview
          <ChevronRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      <div className="mt-8 flex flex-col gap-8">
        <SettingsSection>
          <TeamNavRow href={`${base}/general`} icon={<Settings2 />} title="General" description="Name, identifier, description, and visibility" value={team.key} />
          <TeamNavRow href={`${base}/members`} icon={<Users />} title="Members" description="Manage team members" value={`${data.memberCount} ${data.memberCount === 1 ? "member" : "members"}`} />
          <TeamNavRow href={`${base}/hierarchy`} icon={<Network />} title="Team hierarchy" description="Reflect your team structure and share workflows & settings" value={data.hierarchy} />
        </SettingsSection>

        <SettingsSection title="Issues">
          <TeamNavRow href={`${base}/labels`} icon={<Tag />} title="Labels" description="Labels available to this team's issues" value={data.labelCount === 0 ? "None" : String(data.labelCount)} />
          <TeamNavRow href={`${base}/statuses`} icon={<CircleDot />} title="Statuses" description="Customize the statuses issues go through" value={`${data.statusCount} ${data.statusCount === 1 ? "status" : "statuses"}`} />
          <TeamNavRow href={`${base}/estimates`} icon={<Gauge />} title="Estimates" description="Estimate issue complexity and plan team capacity" value={data.estimates} />
          <TeamNavRow href={`${base}/rules`} icon={<Zap />} title="Rules" description="Automate branch linking and repo-to-board sync" value={data.rulesOn === 0 ? "Off" : `${data.rulesOn} on`} />
        </SettingsSection>

        <SettingsSection title="Workflows">
          <TeamNavRow href={`${base}/templates`} icon={<LayoutTemplate />} title="Templates" description="Pre-filled templates for issues" value={data.templateCount === 0 ? "None" : String(data.templateCount)} />
          <TeamNavRow href={`${base}/cycles`} icon={<Repeat />} title="Cycles" description="Focus your team over short, time-boxed windows" value={data.cyclesOn ? "On" : "Off"} />
        </SettingsSection>

        <SettingsSection title="Danger zone" tone="danger">
          <SettingsRow label="Leave team" description="Remove yourself as a member of this team">
            <button type="button" className={settingsButtonClass} disabled={!data.isMember} title={data.isMember ? undefined : "You are not a member of this team"} onClick={() => setConfirm("leave")}>
              Leave team
            </button>
          </SettingsRow>
          {data.isAdmin ? (
            <SettingsRow label="Archive team" description="Remove this team from the sidebar while keeping every issue attached to it">
              <button type="button" className={settingsDangerButtonClass} onClick={() => setConfirm("archive")}>
                Archive...
              </button>
            </SettingsRow>
          ) : null}
        </SettingsSection>
      </div>

      <AlertDialog
        open={confirm === "leave"}
        onOpenChange={(open) => !open && setConfirm(null)}
        title={`Leave ${team.name}?`}
        description="You will stop receiving this team's updates and lose access if it is private. A lead or admin can add you back."
        confirmLabel="Leave team"
        destructive
        pending={pending}
        onConfirm={() => void run("leave")}
      />
      <AlertDialog
        open={confirm === "archive"}
        onOpenChange={(open) => !open && setConfirm(null)}
        title={`Archive ${team.name}?`}
        description="Archived teams leave the sidebar. Issues stay attached to the team."
        confirmLabel="Archive team"
        destructive
        pending={pending}
        onConfirm={() => void run("archive")}
      />
    </div>
  );
}
