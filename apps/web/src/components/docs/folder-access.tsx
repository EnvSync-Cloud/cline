"use client";

import type { MemberItem, PermissionRecord } from "@cline/db";
import type { RbacRole } from "@cline/config/constants";
import { RBAC_ROLES } from "@cline/config/constants";
import { Button } from "@cline/ui";
import { useState } from "react";
import { useRouter } from "next/navigation";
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
        {permissions.map((permission) => (
          <li key={permission.id} className="flex justify-between py-1">
            <span>{members.find((member) => member.id === permission.userId)?.email ?? permission.userId}</span>
            <button type="button" onClick={() => void setFolderPermissionAction(folderId, permission.userId, null).then(() => router.refresh())}>
              {permission.role} ×
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-2 flex flex-wrap gap-2">
        <select value={userId} onChange={(event) => setUserId(event.target.value)} className="h-8 rounded-md border border-border bg-card px-2">
          {members.map((member) => (
            <option key={member.id} value={member.id}>
              {member.email}
            </option>
          ))}
        </select>
        <select value={role} onChange={(event) => setRole(event.target.value as RbacRole)} className="h-8 rounded-md border border-border bg-card px-2">
          {RBAC_ROLES.map((item) => (
            <option key={item}>{item}</option>
          ))}
        </select>
        <Button size="sm" variant="outline" onClick={() => userId && void setFolderPermissionAction(folderId, userId, role).then(() => router.refresh())}>
          Save override
        </Button>
      </div>
    </section>
  );
}
