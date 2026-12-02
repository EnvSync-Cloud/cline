"use client";

import type { DocCommentRecord, MemberItem, PermissionRecord } from "@cline/db";
import type { RbacRole } from "@cline/config/constants";
import { RBAC_ROLES } from "@cline/config/constants";
import { Button } from "@cline/ui";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createCommentAction, publishDocAction, resolveCommentAction, setDocPermissionAction, setDocRestrictedAction, unpublishDocAction } from "@/lib/actions";

const field = "h-8 w-full rounded-md border border-border bg-background px-2 text-xs text-foreground outline-none placeholder:text-muted-foreground/70 focus:border-primary/50";

function selectedBlockId() {
  const root = document.querySelector("[data-editor-root]");
  const selected = root?.querySelector("[data-block-id]");
  const active = document.activeElement?.closest("[data-block-id]");
  return active?.getAttribute("data-block-id") || selected?.getAttribute("data-block-id") || "";
}

function memberLabel(member: MemberItem | undefined, fallback: string) {
  if (!member) return fallback;
  return member.name || member.email;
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
  const [busy, setBusy] = useState(false);

  return (
    <aside className="sticky top-0 flex h-screen w-80 shrink-0 flex-col gap-6 overflow-y-auto border-l border-border bg-sidebar/50 p-4">
      <section>
        <div className="flex items-baseline justify-between">
          <h2 className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Review</h2>
          <span className="text-[11px] text-muted-foreground">{comments.length}</span>
        </div>
        <ul className="mt-3 flex flex-col gap-2">
          {comments.length === 0 ? (
            <li className="rounded-md border border-dashed border-border px-3 py-4 text-xs text-muted-foreground">No comments yet.</li>
          ) : null}
          {comments.map((comment) => (
            <li key={comment.id} className={`rounded-md border border-border bg-card/60 p-2.5 text-xs ${comment.resolvedAt ? "opacity-60" : ""}`}>
              <div className="truncate font-mono text-[10px] text-muted-foreground">{comment.blockId}</div>
              <p className="mt-1 whitespace-pre-wrap leading-relaxed">{comment.body}</p>
              <div className="mt-2 flex items-center justify-between text-[10px] text-muted-foreground">
                <span>
                  {comment.authorName ?? "Someone"}
                  {comment.resolvedAt ? " · resolved" : ""}
                </span>
                {canComment ? (
                  <button
                    type="button"
                    className="rounded px-1.5 py-0.5 hover:bg-accent hover:text-foreground"
                    onClick={() => void resolveCommentAction(docId, comment.id, !comment.resolvedAt).then(() => router.refresh())}
                  >
                    {comment.resolvedAt ? "Reopen" : "Resolve"}
                  </button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
        {canComment ? (
          <form
            className="mt-3 rounded-lg border border-border bg-card/40 p-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (!blockId || !body.trim() || busy) return;
              setBusy(true);
              void createCommentAction(docId, blockId, body)
                .then(() => {
                  setBody("");
                  router.refresh();
                })
                .finally(() => setBusy(false));
            }}
          >
            <div className="flex items-center gap-1">
              <input value={blockId} onChange={(event) => setBlockId(event.target.value)} placeholder="Block id" aria-label="Block id" className={field} />
              <button
                type="button"
                className="h-8 shrink-0 rounded-md px-2 text-[11px] text-primary hover:bg-accent"
                onClick={() => setBlockId(selectedBlockId())}
              >
                Selected
              </button>
            </div>
            <textarea
              value={body}
              onChange={(event) => setBody(event.target.value)}
              placeholder="Leave a comment"
              aria-label="Comment"
              className="mt-2 min-h-20 w-full resize-y rounded-md border border-border bg-background px-2 py-1.5 text-xs leading-relaxed outline-none placeholder:text-muted-foreground/70 focus:border-primary/50"
            />
            <div className="mt-2 flex justify-end">
              <Button size="sm" type="submit" disabled={busy || !blockId || !body.trim()}>
                Comment
              </Button>
            </div>
          </form>
        ) : null}
      </section>

      {canOwn ? (
        <section className="border-t border-border pt-5">
          <h2 className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Access</h2>
          <button
            type="button"
            role="switch"
            aria-checked={restricted}
            onClick={() => void setDocRestrictedAction(docId, !restricted).then(() => router.refresh())}
            className="mt-3 flex w-full items-center justify-between rounded-md px-1 py-1 text-xs"
          >
            <span>
              <span className="block text-foreground">Restricted</span>
              <span className="text-[11px] text-muted-foreground">{restricted ? "Only people listed below" : "Members can open this page"}</span>
            </span>
            <span className={`relative h-5 w-9 rounded-full transition-colors ${restricted ? "bg-primary" : "bg-muted"}`}>
              <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-foreground transition-transform ${restricted ? "translate-x-4" : "translate-x-0.5"}`} />
            </span>
          </button>
          <ul className="mt-2 flex flex-col">
            {permissions.length === 0 ? <li className="px-1 py-2 text-[11px] text-muted-foreground">No overrides yet.</li> : null}
            {permissions.map((permission) => {
              const member = members.find((item) => item.id === permission.userId);
              return (
                <li key={permission.id} className="flex items-center justify-between gap-2 rounded-md px-1 py-1.5 hover:bg-accent/50">
                  <span className="min-w-0">
                    <span className="block truncate text-xs">{memberLabel(member, permission.userId)}</span>
                    {member?.name ? <span className="block truncate text-[10px] text-muted-foreground">{member.email}</span> : null}
                  </span>
                  <button
                    type="button"
                    className="shrink-0 rounded-full bg-secondary px-2 py-0.5 text-[10px] capitalize text-secondary-foreground hover:bg-destructive/20"
                    onClick={() => void setDocPermissionAction(docId, permission.userId, null).then(() => router.refresh())}
                  >
                    {permission.role} ×
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="mt-2 flex gap-1">
            <select aria-label="Person" value={userId} onChange={(event) => setUserId(event.target.value)} className={`${field} min-w-0 flex-1`}>
              {members.map((member) => (
                <option key={member.id} value={member.id}>
                  {memberLabel(member, member.email)}
                </option>
              ))}
            </select>
            <select aria-label="Role" value={role} onChange={(event) => setRole(event.target.value as RbacRole)} className={`${field} w-[5.5rem] shrink-0 capitalize`}>
              {RBAC_ROLES.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </div>
          <Button
            size="sm"
            variant="secondary"
            className="mt-2 w-full"
            disabled={!userId}
            onClick={() => {
              if (!userId) return;
              void setDocPermissionAction(docId, userId, role).then(() => router.refresh());
            }}
          >
            Add {role}
          </Button>
        </section>
      ) : null}

      {canEdit ? (
        <section className="border-t border-border pt-5 text-xs">
          <div className="flex items-center justify-between">
            <h2 className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Publish</h2>
            <span className={`rounded-full px-2 py-0.5 text-[10px] capitalize ${visibility === "public" ? "bg-primary/15 text-primary" : "bg-secondary text-muted-foreground"}`}>
              {visibility}
            </span>
          </div>
          <p className="mt-2 leading-relaxed text-muted-foreground">The public page is a static snapshot. Assignees and internal notes stay off it.</p>
          <div className="mt-3 flex gap-2">
            <Button
              size="sm"
              onClick={() => {
                void publishDocAction(docId).then((slug) => {
                  setMessage(`/p/${slug}`);
                  router.refresh();
                });
              }}
            >
              Publish
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                void unpublishDocAction(docId).then(() => {
                  setMessage(null);
                  router.refresh();
                })
              }
            >
              Unpublish
            </Button>
          </div>
          {message ? (
            <a href={message} className="mt-2 block truncate text-primary hover:underline">
              {message}
            </a>
          ) : null}
        </section>
      ) : null}
    </aside>
  );
}
