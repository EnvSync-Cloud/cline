"use client";

import {
  copyInviteLinkAction,
  createInviteLinkAction,
  inviteMembersAction,
  removeMemberAction,
  resendInviteAction,
  revokeInviteAction,
  revokeInviteLinkAction,
  setMemberRoleAction,
  suspendMemberAction,
  unsuspendMemberAction,
} from "@/lib/actions";
import { useDisplayName } from "@/components/providers/preferences-provider";
import type { InviteLinkRecord, MemberRecord } from "@cline/db";
import {
  AlertDialog,
  Avatar,
  AvatarFallback,
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Textarea,
  toast,
} from "@cline/ui";
import { useMemo, useState } from "react";

type TeamOption = { id: string; name: string; key: string };
type PendingInvite = { id: string; email: string; role: "admin" | "member"; expiresAt: string };

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong.";
}

function seen(value: string | null): string {
  if (!value) return "Never";
  return new Date(value).toLocaleString();
}

export function MembersPanel({
  members,
  invites,
  links,
  teams,
  actorId,
}: {
  members: MemberRecord[];
  invites: PendingInvite[];
  links: InviteLinkRecord[];
  teams: TeamOption[];
  actorId: string;
}) {
  const nameOf = useDisplayName();
  const [inviteOpen, setInviteOpen] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [emails, setEmails] = useState("");
  const [role, setRole] = useState<"admin" | "member">("member");
  const [teamIds, setTeamIds] = useState<string[]>([]);
  const [linkLabel, setLinkLabel] = useState("");
  const [linkRole, setLinkRole] = useState<"admin" | "member">("member");
  const [linkTeams, setLinkTeams] = useState<string[]>([]);
  const [maxUses, setMaxUses] = useState("");
  const [expiresInDays, setExpiresInDays] = useState("");
  const [freshUrl, setFreshUrl] = useState<string | null>(null);
  const [reasonFor, setReasonFor] = useState<MemberRecord | null>(null);
  const [reason, setReason] = useState("");
  const [removeFor, setRemoveFor] = useState<MemberRecord | null>(null);
  const [pending, setPending] = useState(false);
  const activeAdmins = useMemo(() => members.filter((member) => member.role === "admin" && member.status === "active").length, [members]);

  function toggle(list: string[], id: string, set: (next: string[]) => void) {
    set(list.includes(id) ? list.filter((item) => item !== id) : [...list, id]);
  }

  return (
    <div className="mx-auto w-full max-w-[920px] px-8 py-10">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight text-foreground">Members</h1>
          <p className="mt-1 text-[13px] text-muted-foreground">Roles, access, and invites. Removed people stay on historical work.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => setLinkOpen(true)}>
            Invite link
          </Button>
          <Button onClick={() => setInviteOpen(true)}>Invite members</Button>
        </div>
      </div>

      <Table className="mt-6">
        <TableHeader>
          <TableRow>
            <TableHead>Member</TableHead>
            <TableHead>Role</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Teams</TableHead>
            <TableHead>Last seen</TableHead>
            <TableHead />
          </TableRow>
        </TableHeader>
        <TableBody>
          {members.map((member) => (
            <TableRow key={member.id}>
              <TableCell>
                <div className="flex items-center gap-2">
                  <Avatar>
                    <AvatarFallback>{(member.name || member.email).slice(0, 2).toUpperCase()}</AvatarFallback>
                  </Avatar>
                  <div>
                    <div className="text-sm">{nameOf(member)}</div>
                    <div className="text-xs text-muted-foreground">{member.email}</div>
                  </div>
                </div>
              </TableCell>
              <TableCell>
                <Select
                  value={member.role}
                  onValueChange={(value) => {
                    const next = value === "admin" ? "admin" : "member";
                    void setMemberRoleAction(member.id, next).catch((error: unknown) => toast("Could not change role", messageOf(error)));
                  }}
                >
                  <SelectTrigger className="w-28">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="admin">Admin</SelectItem>
                    <SelectItem value="member">Member</SelectItem>
                  </SelectContent>
                </Select>
              </TableCell>
              <TableCell>
                <Badge variant={member.status === "active" ? "success" : member.status === "suspended" ? "warning" : "danger"}>{member.status}</Badge>
              </TableCell>
              <TableCell className="text-xs text-muted-foreground">{member.teams.map((team) => team.key).join(", ") || "—"}</TableCell>
              <TableCell className="text-xs text-muted-foreground">{seen(member.lastSeenAt)}</TableCell>
              <TableCell>
                <DropdownMenu>
                  <DropdownMenuTrigger className="rounded px-2 py-1 text-xs text-muted-foreground hover:bg-accent">Actions</DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    {member.status === "suspended" ? (
                      <DropdownMenuItem
                        onSelect={() => {
                          void unsuspendMemberAction(member.id).catch((error: unknown) => toast("Could not unsuspend", messageOf(error)));
                        }}
                      >
                        Unsuspend
                      </DropdownMenuItem>
                    ) : member.status === "active" ? (
                      <DropdownMenuItem
                        disabled={member.id === actorId || (member.role === "admin" && activeAdmins < 2)}
                        onSelect={() => {
                          setReason("");
                          setReasonFor(member);
                        }}
                      >
                        Suspend
                      </DropdownMenuItem>
                    ) : null}
                    <DropdownMenuItem
                      disabled={member.status === "removed" || member.id === actorId || (member.role === "admin" && member.status === "active" && activeAdmins < 2)}
                      onSelect={() => setRemoveFor(member)}
                    >
                      Remove
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>

      <h2 className="mt-10 text-sm font-medium">Pending invites</h2>
      {invites.length === 0 ? <p className="mt-2 text-xs text-muted-foreground">No open email invites.</p> : null}
      <div className="mt-2 flex flex-col gap-2">
        {invites.map((invite) => (
          <div key={invite.id} className="flex items-center justify-between gap-3 rounded-md border border-border px-3 py-2 text-sm">
            <div>
              <div>{invite.email}</div>
              <div className="text-xs text-muted-foreground">
                {invite.role} · expires {new Date(invite.expiresAt).toLocaleDateString()}
              </div>
            </div>
            <div className="flex gap-2">
              <Button size="sm" variant="ghost" onClick={() => void resendInviteAction(invite.id).then(() => toast("Invite resent")).catch((error: unknown) => toast("Could not resend", messageOf(error)))}>
                Resend
              </Button>
              <Button size="sm" variant="ghost" onClick={() => void revokeInviteAction(invite.id).then(() => toast("Invite revoked")).catch((error: unknown) => toast("Could not revoke", messageOf(error)))}>
                Revoke
              </Button>
            </div>
          </div>
        ))}
      </div>

      <h2 className="mt-10 text-sm font-medium">Invite links</h2>
      <p className="mt-1 text-xs text-muted-foreground">Copy rotates the token. The previous URL stops working. Revoked links stay revoked.</p>
      <div className="mt-3 flex flex-col gap-2">
        {links.map((link) => (
          <div key={link.id} className="flex items-center justify-between gap-3 rounded-md border border-border px-3 py-2 text-sm">
            <div>
              <div>{link.label || "Invite link"}</div>
              <div className="text-xs text-muted-foreground">
                {link.role} · used {link.useCount}
                {link.maxUses != null ? ` / ${link.maxUses}` : ""}
                {link.revokedAt ? " · revoked" : ""}
              </div>
            </div>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="ghost"
                disabled={Boolean(link.revokedAt)}
                onClick={() => {
                  void copyInviteLinkAction(link.id)
                    .then(async (result) => {
                      await navigator.clipboard.writeText(result.url);
                      setFreshUrl(result.url);
                      toast("New link copied", "The previous URL no longer works.");
                    })
                    .catch((error: unknown) => toast("Could not copy", messageOf(error)));
                }}
              >
                Copy
              </Button>
              <Button size="sm" variant="ghost" disabled={Boolean(link.revokedAt)} onClick={() => void revokeInviteLinkAction(link.id).then(() => toast("Link revoked")).catch((error: unknown) => toast("Could not revoke", messageOf(error)))}>
                Revoke
              </Button>
            </div>
          </div>
        ))}
      </div>
      {freshUrl ? <p className="mt-3 break-all rounded-md border border-border bg-card px-3 py-2 text-xs">{freshUrl}</p> : null}

      <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Invite members</DialogTitle>
            <DialogDescription>One email per line. Each person gets a single-use SMTP invite.</DialogDescription>
          </DialogHeader>
          <Textarea value={emails} onChange={(event) => setEmails(event.target.value)} placeholder="ada@example.com" />
          <Select value={role} onValueChange={(value) => setRole(value === "admin" ? "admin" : "member")}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="member">Member</SelectItem>
              <SelectItem value="admin">Admin</SelectItem>
            </SelectContent>
          </Select>
          <div className="mt-2 flex flex-wrap gap-2">
            {teams.map((team) => (
              <button key={team.id} type="button" className={`rounded-full border px-2 py-0.5 text-xs ${teamIds.includes(team.id) ? "border-primary text-foreground" : "border-border text-muted-foreground"}`} onClick={() => toggle(teamIds, team.id, setTeamIds)}>
                {team.key}
              </button>
            ))}
          </div>
          <DialogFooter>
            <Button
              disabled={pending}
              onClick={() => {
                setPending(true);
                void inviteMembersAction({ emails, role, teamIds })
                  .then((result) => {
                    if (result.failed.length) toast("Some invites failed", result.failed.map((item) => `${item.email}: ${item.error}`).join(" "));
                    else toast(result.sent.every((item) => item.emailed) ? "Invites sent" : "Invites created", result.sent.find((item) => item.inviteUrl)?.inviteUrl);
                    setEmails("");
                    setInviteOpen(false);
                  })
                  .catch((error: unknown) => toast("Could not invite", messageOf(error)))
                  .finally(() => setPending(false));
              }}
            >
              Send
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={linkOpen} onOpenChange={setLinkOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create invite link</DialogTitle>
            <DialogDescription>The URL is shown once. Copying it later rotates the token.</DialogDescription>
          </DialogHeader>
          <Input value={linkLabel} onChange={(event) => setLinkLabel(event.target.value)} placeholder="Label" />
          <Select value={linkRole} onValueChange={(value) => setLinkRole(value === "admin" ? "admin" : "member")}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="member">Member</SelectItem>
              <SelectItem value="admin">Admin</SelectItem>
            </SelectContent>
          </Select>
          <div className="flex gap-2">
            <Input value={maxUses} onChange={(event) => setMaxUses(event.target.value)} placeholder="Max uses" inputMode="numeric" />
            <Input value={expiresInDays} onChange={(event) => setExpiresInDays(event.target.value)} placeholder="Expires in days" inputMode="numeric" />
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            {teams.map((team) => (
              <button key={team.id} type="button" className={`rounded-full border px-2 py-0.5 text-xs ${linkTeams.includes(team.id) ? "border-primary text-foreground" : "border-border text-muted-foreground"}`} onClick={() => toggle(linkTeams, team.id, setLinkTeams)}>
                {team.key}
              </button>
            ))}
          </div>
          <DialogFooter>
            <Button
              disabled={pending}
              onClick={() => {
                setPending(true);
                void createInviteLinkAction({
                  label: linkLabel,
                  role: linkRole,
                  teamIds: linkTeams,
                  maxUses: maxUses.trim() ? Number(maxUses) : null,
                  expiresInDays: expiresInDays.trim() ? Number(expiresInDays) : null,
                })
                  .then(async (result) => {
                    setFreshUrl(result.url);
                    await navigator.clipboard.writeText(result.url).catch(() => undefined);
                    toast("Invite link created");
                    setLinkOpen(false);
                    setLinkLabel("");
                  })
                  .catch((error: unknown) => toast("Could not create the link", messageOf(error)))
                  .finally(() => setPending(false));
              }}
            >
              Create
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={Boolean(reasonFor)}
        onOpenChange={(open) => {
          if (!open) setReasonFor(null);
        }}
        title={reasonFor ? `Suspend ${reasonFor.email}` : "Suspend"}
        description="Their sessions are deleted. They cannot sign in until an admin unsuspends them."
        confirmLabel="Suspend"
        destructive
        pending={pending}
        onConfirm={() => {
          if (!reasonFor) return;
          setPending(true);
          void suspendMemberAction(reasonFor.id, reason)
            .then(() => {
              toast("Member suspended");
              setReasonFor(null);
            })
            .catch((error: unknown) => toast("Could not suspend", messageOf(error)))
            .finally(() => setPending(false));
        }}
      >
        <Textarea value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Reason" className="mb-3" />
      </AlertDialog>

      <AlertDialog
        open={Boolean(removeFor)}
        onOpenChange={(open) => {
          if (!open) setRemoveFor(null);
        }}
        title={removeFor ? `Remove ${removeFor.email}` : "Remove"}
        description="This keeps their name on past issues and comments. It does not delete the account."
        confirmLabel="Remove"
        destructive
        pending={pending}
        onConfirm={() => {
          if (!removeFor) return;
          setPending(true);
          void removeMemberAction(removeFor.id)
            .then(() => {
              toast("Member removed");
              setRemoveFor(null);
            })
            .catch((error: unknown) => toast("Could not remove", messageOf(error)))
            .finally(() => setPending(false));
        }}
      />
    </div>
  );
}
