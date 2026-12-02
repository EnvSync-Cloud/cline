"use client";

import { useDisplayName } from "@/components/providers/preferences-provider";
import { setMemberRoleAction } from "@/lib/actions";
import type { MemberRecord } from "@cline/db";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, toast } from "@cline/ui";

const ROWS: [string, string, string][] = [
  ["Edit workspace settings", "Yes", "No"],
  ["Invite people and manage invite links", "Yes", "No"],
  ["Suspend, unsuspend, or remove members", "Yes", "No"],
  ["Promote or demote roles", "Yes", "No"],
  ["Create, move, and archive teams", "Yes", "No"],
  ["See public teams", "Yes", "Yes"],
  ["See restricted teams", "Yes", "Members and parent-team members"],
  ["See private teams", "Yes", "Members only"],
];

export function PermissionsPanel({ admins }: { admins: Pick<MemberRecord, "id" | "email" | "name" | "role" | "status">[] }) {
  const nameOf = useDisplayName();
  return (
    <div className="mx-auto w-full max-w-[680px] px-8 py-10">
      <h1 className="text-[22px] font-semibold tracking-tight text-foreground">Permissions</h1>
      <p className="mt-1 text-[13px] text-muted-foreground">Admin and member access for this workspace.</p>
      <Table className="mt-6">
        <TableHeader>
          <TableRow>
            <TableHead>Capability</TableHead>
            <TableHead>Admin</TableHead>
            <TableHead>Member</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {ROWS.map(([capability, admin, member]) => (
            <TableRow key={capability}>
              <TableCell>{capability}</TableCell>
              <TableCell className="text-xs">{admin}</TableCell>
              <TableCell className="text-xs">{member}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <h2 className="mt-8 text-sm font-medium text-foreground">Admins</h2>
      <p className="mt-1 text-xs text-muted-foreground">Transfer ownership by promoting another admin, then demoting yourself when you are not the last admin.</p>
      <ul className="mt-3 flex flex-col gap-2">
        {admins.map((admin) => (
          <li key={admin.id} className="flex items-center justify-between gap-3 rounded-md border border-border px-3 py-2">
            <div>
              <div className="text-sm">{nameOf(admin)}</div>
              <div className="text-xs text-muted-foreground">
                {admin.email} · {admin.status}
              </div>
            </div>
            <Select
              value={admin.role}
              onValueChange={(value) => {
                const role = value === "admin" ? "admin" : "member";
                void setMemberRoleAction(admin.id, role).catch((error: unknown) => toast("Could not change role", error instanceof Error ? error.message : "Try again."));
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
          </li>
        ))}
      </ul>
    </div>
  );
}
