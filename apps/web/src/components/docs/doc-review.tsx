"use client";

import type { DocCommentRecord, MemberItem, PermissionRecord } from "@cline/db";
import type { RbacRole } from "@cline/config/constants";
import { RBAC_ROLES } from "@cline/config/constants";
import { Button } from "@cline/ui";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createCommentAction, publishDocAction, resolveCommentAction, setDocPermissionAction, setDocRestrictedAction, unpublishDocAction } from "@/lib/actions";

function selectedBlockId() {
  const root = document.querySelector("[data-editor-root]");
  const selected = root?.querySelector("[data-block-id]");
  const active = document.activeElement?.closest("[data-block-id]");
  return active?.getAttribute("data-block-id") || selected?.getAttribute("data-block-id") || "";
}

export function DocReview({
  docId,
  comments,
  permissions,
  members,
  restricted,
  visibility,
  canComment,
  canEdit,
  canOwn,
}: {
  docId: string;
  comments: DocCommentRecord[];
  permissions: PermissionRecord[];
  members: MemberItem[];
  restricted: boolean;
  visibility: "internal" | "public";
  canComment: boolean;
  canEdit: boolean;
  canOwn: boolean;
}) {
  const router = useRouter();
  const [blockId, setBlockId] = useState("");
  const [body, setBody] = useState("");
  const [userId, setUserId] = useState(members[0]?.id ?? "");
  const [role, setRole] = useState<RbacRole>("viewer");
  const [message, setMessage] = useState<string | null>(null);

  return (
    <aside className="flex w-80 shrink-0 flex-col gap-6 border-l border-border p-4">
      <section>
        <h2 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Review</h2>
        <ul className="mt-3 flex flex-col gap-3">
          {comments.length === 0 ? <li className="text-xs text-muted-foreground">No comments yet.</li> : null}
          {comments.map((comment) => (
            <li key={comment.id} className="rounded-md border border-border p-2 text-xs">
              <div className="font-mono text-[10px] text-muted-foreground">{comment.blockId}</div>
              <p className="mt-1 whitespace-pre-wrap">{comment.body}</p>
              <div className="mt-2 flex items-center justify-between text-[10px] text-muted-foreground">
                <span>{comment.authorName ?? "Someone"}{comment.resolvedAt ? " · resolved" : ""}</span>
                {canComment ? (
                  <button type="button" onClick={() => void resolveCommentAction(docId, comment.id, !comment.resolvedAt).then(() => router.refresh())}>
                    {comment.resolvedAt ? "Reopen" : "Resolve"}
                  </button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
        {canComment ? (
          <form
            className="mt-3 flex flex-col gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (!blockId || !body.trim()) return;
              void createCommentAction(docId, blockId, body).then(() => {
                setBody("");
                router.refresh();
              });
            }}
          >
            <input value={blockId} onChange={(event) => setBlockId(event.target.value)} placeholder="Block id" className="h-8 rounded-md border border-border bg-card px-2 text-xs" />
            <button type="button" className="self-start text-[11px] text-muted-foreground" onClick={() => setBlockId(selectedBlockId())}>
              Use selected block
            </button>
            <textarea value={body} onChange={(event) => setBody(event.target.value)} placeholder="Comment" className="min-h-16 rounded-md border border-border bg-card px-2 py-1 text-xs" />
            <Button size="sm" type="submit">
              Comment
            </Button>
          </form>
        ) : null}
      </section>
      {canOwn ? (
        <section className="flex flex-col gap-2 text-xs">
          <h2 className="font-medium uppercase tracking-wide text-muted-foreground">Access</h2>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={restricted} onChange={(event) => void setDocRestrictedAction(docId, event.target.checked).then(() => router.refresh())} />
            Restricted
          </label>
          <ul>
            {permissions.map((permission) => (
              <li key={permission.id} className="flex items-center justify-between py-1">
                <span>{members.find((member) => member.id === permission.userId)?.email ?? permission.userId}</span>
                <button type="button" onClick={() => void setDocPermissionAction(docId, permission.userId, null).then(() => router.refresh())}>
                  {permission.role} ×
                </button>
              </li>
            ))}
          </ul>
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
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              if (!userId) return;
              void setDocPermissionAction(docId, userId, role).then(() => router.refresh());
            }}
          >
            Save override
          </Button>
        </section>
      ) : null}
      {canEdit ? (
        <section className="text-xs">
          <h2 className="font-medium uppercase tracking-wide text-muted-foreground">Publish</h2>
          <p className="mt-1 text-muted-foreground">Visibility is {visibility}. The public page is a static snapshot.</p>
          <div className="mt-2 flex gap-2">
            <Button
              size="sm"
              onClick={() => {
                void publishDocAction(docId).then((slug) => setMessage(`/p/${slug}`));
              }}
            >
              Publish
            </Button>
            <Button size="sm" variant="outline" onClick={() => void unpublishDocAction(docId).then(() => { setMessage(null); router.refresh(); })}>
              Unpublish
            </Button>
          </div>
          {message ? <p className="mt-2 text-muted-foreground">{message}</p> : null}
        </section>
      ) : null}
    </aside>
  );
}
