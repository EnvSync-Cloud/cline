"use client";

import { useDisplayName } from "@/components/providers/preferences-provider";
import { addTeamMemberAction, removeTeamMemberAction, setTeamMemberRoleAction } from "@/lib/actions";
import type { MemberRecord, TeamMemberRecord } from "@cline/db";
import { toast } from "@cline/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { SettingsRow, SettingsSection, SettingsSelect, settingsButtonClass, settingsPrimaryButtonClass } from "./settings-card";
import { TeamSubpage, type TeamLite } from "./team-settings-ui";

type Person = Pick<MemberRecord, "id" | "email" | "name" | "status">;

export function TeamMembers({ team, members, people, isAdmin }: { team: TeamLite; members: TeamMemberRecord[]; people: Person[]; isAdmin: boolean }) {
  const router = useRouter();
  const nameOf = useDisplayName();
  const [userId, setUserId] = useState("");
  const [pending, setPending] = useState(false);
  const memberIds = new Set(members.map((member) => member.userId));
  const candidates = people.filter((person) => person.status === "active" && !memberIds.has(person.id));

  async function run(task: () => Promise<unknown>, ok: string) {
    setPending(true);
    try {
      await task();
      toast(ok);
      router.refresh();
    } catch (error) {
      toast("Could not save", error instanceof Error ? error.message : "Could not save.");
    } finally {
      setPending(false);
    }
  }

  return (
    <TeamSubpage team={team} title="Members" description={`${members.length} ${members.length === 1 ? "person" : "people"} on this team.`}>
      {isAdmin ? (
        <SettingsSection>
          <SettingsRow label="Add a member" description="Active workspace members who are not on this team yet">
            <SettingsSelect value={userId} onChange={(event) => setUserId(event.target.value)} aria-label="Add a member" className="w-52">
              <option value="">Select a person</option>
              {candidates.map((person) => (
                <option key={person.id} value={person.id}>
                  {nameOf(person)}
                </option>
              ))}
            </SettingsSelect>
            <button
              type="button"
              className={settingsPrimaryButtonClass}
              disabled={!userId || pending}
              onClick={() =>
                void run(async () => {
                  await addTeamMemberAction(team.id, userId, "member");
                  setUserId("");
                }, "Member added")
              }
            >
              Add
            </button>
          </SettingsRow>
        </SettingsSection>
      ) : null}
      <SettingsSection>
        {members.length === 0 ? <div className="px-4 py-6 text-center text-[13px] text-muted-foreground">No members yet.</div> : null}
        {members.map((member) => (
          <SettingsRow key={member.userId} label={nameOf(member)} description={member.email}>
            <SettingsSelect
              value={member.role}
              disabled={!isAdmin || pending}
              aria-label={`Role for ${member.email}`}
              onChange={(event) => {
                const role = event.target.value === "lead" ? "lead" : "member";
                void run(() => setTeamMemberRoleAction(team.id, member.userId, role), "Role updated");
              }}
            >
              <option value="member">Member</option>
              <option value="lead">Lead</option>
            </SettingsSelect>
            {isAdmin ? (
              <button type="button" className={settingsButtonClass} disabled={pending} onClick={() => void run(() => removeTeamMemberAction(team.id, member.userId), "Member removed")}>
                Remove
              </button>
            ) : null}
          </SettingsRow>
        ))}
      </SettingsSection>
    </TeamSubpage>
  );
}
