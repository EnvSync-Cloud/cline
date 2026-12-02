"use client";

import type { MemberItem, PermissionRecord } from "@cline/db";
import type { RbacRole } from "@cline/config/constants";
import { RBAC_ROLES } from "@cline/config/constants";
import { Button, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@cline/ui";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useDisplayName } from "@/components/providers/preferences-provider";
import { setFolderPermissionAction, setFolderRestrictedAction } from "@/lib/actions";

export function FolderAccess({
  folderId,
  name,
  restricted,
  permissions,
  members,
}: {
  folderId: string;
  name: string;
  restricted: boolean;
  permissions: PermissionRecord[];
  members: MemberItem[];
}) {
  const router = useRouter();
  const nameOf = useDisplayName();
  const [userId, setUserId] = useState(members[0]?.id ?? "");
  const [role, setRole] = useState<RbacRole>("viewer");
  return (
    <section className="mb-6 rounded-md border border-border p-3 text-xs">
      <h2 className="text-sm font-medium">{name}</h2>
      <label className="mt-2 flex items-center gap-2">
        <input type="checkbox" checked={restricted} onChange={(event) => void setFolderRestrictedAction(folderId, event.target.checked).then(() => router.refresh())} />
        Restricted folder
      </label>
      <ul className="mt-2">
        {permissions.map((permission) => {
          const member = members.find((item) => item.id === permission.userId);
          const label = member ? nameOf(member) : permission.userId;
          return (
          <li key={permission.id} className="flex justify-between py-1">
            <span>{label}</span>
            <button type="button" onClick={() => void setFolderPermissionAction(folderId, permission.userId, null).then(() => router.refresh())}>
              {permission.role} ×
            </button>
          </li>
          );
        })}
      </ul>
      {members.length > 0 ? (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Select value={userId} onValueChange={setUserId}>
            <SelectTrigger className="w-44" aria-label="Person">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {members.map((member) => (
                <SelectItem key={member.id} value={member.id}>
                  {nameOf(member)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={role} onValueChange={(value) => setRole(value as RbacRole)}>
            <SelectTrigger className="w-28" aria-label="Role">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {RBAC_ROLES.map((item) => (
                <SelectItem key={item} value={item} className="capitalize">
                  {item}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button size="sm" variant="outline" onClick={() => userId && void setFolderPermissionAction(folderId, userId, role).then(() => router.refresh())}>
            Save override
          </Button>
        </div>
      ) : null}
    </section>
  );
}
