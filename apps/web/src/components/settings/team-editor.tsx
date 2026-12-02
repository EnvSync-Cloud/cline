"use client";

import { useDisplayName } from "@/components/providers/preferences-provider";
import { CycleSettingsForm } from "@/components/cycles/cycle-settings";
import { addTeamMemberAction, archiveTeamAction, moveTeamAction, removeTeamMemberAction, setTeamMemberRoleAction, updateTeamAction } from "@/lib/actions";
import type { MemberRecord, TeamCycleSettingsRecord, TeamMemberRecord, TeamRecord } from "@cline/db";
import { AlertDialog, Button, Emoji, Input, Switch, Tabs, TabsContent, TabsList, TabsTrigger, Textarea, toast } from "@cline/ui";
import Link from "next/link";
import { useState } from "react";

type Option = { id: string; name: string; key: string; depth: number };

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : "Could not save.";
}

export function TeamEditor({
  team,
  members,
  people,
  teams,
  children,
  cycleSettings,
}: {
  team: TeamRecord;
  members: TeamMemberRecord[];
  people: Pick<MemberRecord, "id" | "email" | "name" | "status">[];
  teams: Option[];
  children: Option[];
  cycleSettings: TeamCycleSettingsRecord;
}) {
  const [name, setName] = useState(team.name);
  const [key, setKey] = useState(team.key);
  const [description, setDescription] = useState(team.description);
  const [icon, setIcon] = useState(team.icon ?? "");
  const [color, setColor] = useState(team.color);
  const [visibility, setVisibility] = useState(team.visibility);
  const [estimateScale, setEstimateScale] = useState(team.estimateScale);
  const [parent, setParent] = useState(team.parentTeamId ?? "");
  const [userId, setUserId] = useState("");
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [pending, setPending] = useState(false);
  const nameOf = useDisplayName();
  const memberIds = new Set(members.map((member) => member.userId));
  const candidates = people.filter((person) => person.status === "active" && !memberIds.has(person.id));

  async function save(task: () => Promise<void>, ok: string) {
    setPending(true);
    try {
      await task();
      toast(ok);
    } catch (error) {
      toast("Could not save", messageOf(error));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-3xl px-8 py-8">
      <Link href="/settings/administration/teams" className="text-xs text-muted-foreground hover:text-foreground">
        Teams
      </Link>
      <h1 className="mt-2 text-sm font-medium">
        {team.name} <span className="text-muted-foreground">{team.key}</span>
      </h1>
      <Tabs defaultValue="general" className="mt-4">
        <TabsList>
          <TabsTrigger value="general">General</TabsTrigger>
          <TabsTrigger value="members">Members</TabsTrigger>
          <TabsTrigger value="subteams">Sub-teams</TabsTrigger>
          <TabsTrigger value="cycles">Cycles</TabsTrigger>
        </TabsList>
        <TabsContent value="general">
          <div className="mt-4 flex flex-col gap-3">
            <Input value={name} onChange={(event) => setName(event.target.value)} aria-label="Name" />
            <Input value={key} onChange={(event) => setKey(event.target.value.toUpperCase())} aria-label="Shortcode" />
            <Textarea value={description} onChange={(event) => setDescription(event.target.value)} aria-label="Description" />
            <div className="flex items-center gap-2">
              {icon ? <Emoji value={icon} className="text-base" /> : null}
              <Input value={icon} onChange={(event) => setIcon(event.target.value)} placeholder="Icon" className="w-28" />
              <Input value={color} onChange={(event) => setColor(event.target.value)} aria-label="Color" className="w-32" />
            </div>
            <select className="h-8 rounded-md border border-border bg-card px-2 text-xs" value={visibility} onChange={(event) => setVisibility(event.target.value as typeof visibility)}>
              <option value="public">Public — every member</option>
              <option value="restricted">Restricted — members and parent-team members</option>
              <option value="private">Private — members only</option>
            </select>
            <select className="h-8 rounded-md border border-border bg-card px-2 text-xs" value={estimateScale} onChange={(event) => setEstimateScale(event.target.value as typeof estimateScale)} aria-label="Estimate scale">
              <option value="none">Estimates off</option>
              <option value="points">Points</option>
              <option value="fibonacci">Fibonacci</option>
              <option value="linear">Linear 1–5</option>
              <option value="tshirt">T-shirt</option>
            </select>
            <Button
              disabled={pending}
              onClick={() =>
                void save(
                  () => updateTeamAction({ id: team.id, name, key, description, icon: icon || null, color, visibility, estimateScale }),
                  "Team updated",
                )
              }
            >
              Save
            </Button>
            <div className="mt-4 border-t border-border pt-4">
              <p className="text-sm">Inheritance</p>
              <p className="mt-1 text-xs text-muted-foreground">When a toggle is on, this team follows its parent for that setting.</p>
              {(["workflow", "labels", "cycles", "estimates"] as const).map((flag) => (
                <div key={flag} className="mt-3 flex items-center justify-between">
                  <span className="text-xs capitalize">{flag}</span>
                  <Switch
                    checked={team.inherit[flag]}
                    label={flag}
                    onCheckedChange={(checked) => {
                      void save(() => updateTeamAction({ id: team.id, inherit: { [flag]: checked } }), "Inheritance updated");
                    }}
                  />
                </div>
              ))}
            </div>
            <Button variant="destructive" className="mt-6 w-fit" onClick={() => setConfirmArchive(true)}>
              Archive team
            </Button>
          </div>
        </TabsContent>
        <TabsContent value="members">
          <div className="mt-4 flex gap-2">
            <select className="h-8 flex-1 rounded-md border border-border bg-card px-2 text-xs" value={userId} onChange={(event) => setUserId(event.target.value)}>
              <option value="">Add a member</option>
              {candidates.map((person) => (
                <option key={person.id} value={person.id}>
                  {nameOf(person)}
                </option>
              ))}
            </select>
            <Button
              disabled={!userId || pending}
              onClick={() =>
                void save(async () => {
                  await addTeamMemberAction(team.id, userId, "member");
                  setUserId("");
                }, "Member added")
              }
            >
              Add
            </Button>
          </div>
          <ul className="mt-4 flex flex-col gap-2">
            {members.map((member) => (
              <li key={member.userId} className="flex items-center justify-between gap-3 rounded-md border border-border px-3 py-2 text-sm">
                <div>
                  <div>{nameOf(member)}</div>
                  <div className="text-xs text-muted-foreground">{member.email}</div>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    className="h-8 rounded-md border border-border bg-card px-2 text-xs"
                    value={member.role}
                    onChange={(event) => {
                      const role = event.target.value === "lead" ? "lead" : "member";
                      void save(() => setTeamMemberRoleAction(team.id, member.userId, role), "Role updated");
                    }}
                  >
                    <option value="member">Member</option>
                    <option value="lead">Lead</option>
                  </select>
                  <Button size="sm" variant="ghost" onClick={() => void save(() => removeTeamMemberAction(team.id, member.userId), "Member removed")}>
                    Remove
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </TabsContent>
        <TabsContent value="subteams">
          <div className="mt-4">
            <p className="text-xs text-muted-foreground">Move this team under another team. Depth stays at 5 or less, and a team cannot move under itself.</p>
            <div className="mt-3 flex gap-2">
              <select className="h-8 flex-1 rounded-md border border-border bg-card px-2 text-xs" value={parent} onChange={(event) => setParent(event.target.value)}>
                <option value="">Workspace root</option>
                {teams
                  .filter((item) => item.id !== team.id)
                  .map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name} ({item.key}) · depth {item.depth}
                    </option>
                  ))}
              </select>
              <Button disabled={pending} onClick={() => void save(() => moveTeamAction(team.id, parent || null), "Team moved")}>
                Move under
              </Button>
            </div>
            <ul className="mt-4 flex flex-col gap-2">
              {children.length === 0 ? <li className="text-xs text-muted-foreground">No sub-teams.</li> : null}
              {children.map((child) => (
                <li key={child.id}>
                  <Link href={`/settings/administration/teams/${child.key}`} className="text-sm hover:underline">
                    {child.name} <span className="text-xs text-muted-foreground">{child.key}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </TabsContent>
        <TabsContent value="cycles">
          <div className="mt-4 max-w-md">
            <CycleSettingsForm teamId={team.id} settings={cycleSettings} />
          </div>
        </TabsContent>
      </Tabs>
      <AlertDialog
        open={confirmArchive}
        onOpenChange={setConfirmArchive}
        title={`Archive ${team.name}`}
        description="Archived teams leave the sidebar. Issues stay attached."
        confirmLabel="Archive"
        destructive
        pending={pending}
        onConfirm={() => {
          void save(async () => {
            await archiveTeamAction(team.id);
            setConfirmArchive(false);
          }, "Team archived");
        }}
      />
    </div>
  );
}
