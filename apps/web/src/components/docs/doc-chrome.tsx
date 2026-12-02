"use client";

import type { DocCommentRecord, MemberItem, PermissionRecord } from "@cline/db";
import type { RbacRole } from "@cline/config/constants";
import { RBAC_ROLES } from "@cline/config/constants";
import { Button, Popover, PopoverContent, PopoverTrigger, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@cline/ui";
import { ChevronRight, MessageSquare } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useDisplayName } from "@/components/providers/preferences-provider";
import { publishDocAction, saveDocAsTemplateAction, setDocPermissionAction, setDocRestrictedAction, unpublishDocAction } from "@/lib/actions";
import type { EditorMention } from "@/components/editor/blocksuite-editor";
import { DocCanvas } from "./doc-canvas";
import { BLOCK_SELECTION_EVENT, type BlockSelectionDetail } from "./doc-events";
import { DocReview } from "./doc-review";
import { DocTitle } from "./doc-title";

export function DocChrome({
  docId,
  title,
  icon,
  plainText,
  visibility,
  restricted,
  updatedLabel,
  trail,
  comments,
  permissions,
  members,
  mentions,
  canComment,
  canEdit,
  canOwn,
}: {
  docId: string;
  title: string;
  icon: string | null;
  plainText: string;
  visibility: "internal" | "public";
  restricted: boolean;
  updatedLabel: string;
  trail: { href: string; label: string }[];
  comments: DocCommentRecord[];
  permissions: PermissionRecord[];
  members: MemberItem[];
  mentions: EditorMention[];
  canComment: boolean;
  canEdit: boolean;
  canOwn: boolean;
}) {
  const [commentsOpen, setCommentsOpen] = useState(false);
  useEffect(() => {
    const onSelect = (event: Event) => {
      const detail = (event as CustomEvent<BlockSelectionDetail>).detail;
      if (detail?.docId === docId && detail.open) setCommentsOpen(true);
    };
    window.addEventListener(BLOCK_SELECTION_EVENT, onSelect);
    return () => window.removeEventListener(BLOCK_SELECTION_EVENT, onSelect);
  }, [docId]);

  return (
    <section className="min-h-screen">
      <header className="sticky top-0 z-20 flex h-12 items-center gap-3 border-b border-border bg-background/95 px-4 backdrop-blur">
        <nav className="flex min-w-0 flex-1 items-center gap-1 overflow-hidden text-xs text-muted-foreground">
          <Link href="/docs" className="shrink-0 hover:text-foreground">
            Documents
          </Link>
          {trail.map((crumb) => (
            <span key={crumb.href} className="flex min-w-0 items-center gap-1">
              <ChevronRight className="h-3 w-3 shrink-0" />
              <Link href={crumb.href} className="truncate hover:text-foreground">
                {crumb.label}
              </Link>
            </span>
          ))}
          <ChevronRight className="h-3 w-3 shrink-0" />
          <span className="truncate text-foreground">{title}</span>
        </nav>
        <div className="flex shrink-0 items-center gap-1">
          {canOwn ? <ShareMenu docId={docId} restricted={restricted} permissions={permissions} members={members} /> : null}
          {canEdit ? <SaveTemplate docId={docId} /> : null}
          {canEdit ? <PublishControl docId={docId} visibility={visibility} /> : null}
          {canComment ? (
            <Button size="sm" variant="outline" onClick={() => setCommentsOpen(true)}>
              <MessageSquare className="h-3.5 w-3.5" />
              Comments
              <span className="text-muted-foreground">{comments.length}</span>
            </Button>
          ) : null}
        </div>
      </header>
      <div className="mx-auto max-w-3xl px-8 py-8">
        <DocTitle id={docId} initial={title} icon={icon} readOnly={!canEdit} />
        <p className="mt-2 text-sm text-muted-foreground">Last updated {updatedLabel}</p>
        <DocCanvas docId={docId} plainText={plainText} readOnly={!canEdit} mentions={mentions} canComment={canComment} />
      </div>
      <DocReview docId={docId} comments={comments} canComment={canComment} open={commentsOpen} onOpenChange={setCommentsOpen} />
    </section>
  );
}

function SaveTemplate({ docId }: { docId: string }) {
  const [name, setName] = useState("");
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button size="sm" variant="outline">
          Save as template
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-64 p-2">
        <form
          className="flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void saveDocAsTemplateAction({ docId, name })
              .then(() => {
                setName("");
                setOpen(false);
              })
              .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not save the template"));
          }}
        >
          <input value={name} onChange={(event) => setName(event.target.value)} placeholder="Template name" className="h-8 rounded-md border border-border bg-card px-2 text-xs" required />
          <Button type="submit" size="sm">
            Save
          </Button>
          {error ? <p className="text-xs text-destructive">{error}</p> : null}
        </form>
      </PopoverContent>
    </Popover>
  );
}

function ShareMenu({
  docId,
  restricted,
  permissions,
  members,
}: {
  docId: string;
  restricted: boolean;
  permissions: PermissionRecord[];
  members: MemberItem[];
}) {
  const router = useRouter();
  const nameOf = useDisplayName();
  const [userId, setUserId] = useState(members[0]?.id ?? "");
  const [role, setRole] = useState<RbacRole>("viewer");
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button size="sm" variant="outline">
          Share
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-80 p-3" align="end">
        <p className="text-xs font-medium">Access</p>
        <button
          type="button"
          role="switch"
          aria-checked={restricted}
          onClick={() => void setDocRestrictedAction(docId, !restricted).then(() => router.refresh())}
          className="mt-2 flex w-full items-center justify-between rounded-md py-1 text-left text-xs"
        >
          <span>
            <span className="block text-foreground">Restricted</span>
            <span className="text-[11px] text-muted-foreground">{restricted ? "Only people listed below" : "Members can open this page"}</span>
          </span>
          <span className={`relative h-5 w-9 rounded-full ${restricted ? "bg-primary" : "bg-muted"}`}>
            <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-foreground transition-transform ${restricted ? "translate-x-4" : "translate-x-0.5"}`} />
          </span>
        </button>
        <ul className="mt-2 max-h-40 overflow-y-auto">
          {permissions.length === 0 ? <li className="py-1 text-[11px] text-muted-foreground">No overrides yet.</li> : null}
          {permissions.map((permission) => {
            const member = members.find((item) => item.id === permission.userId);
            const label = member ? nameOf(member) : permission.userId;
            return (
              <li key={permission.id} className="flex items-center justify-between gap-2 py-1 text-xs">
                <span className="min-w-0 truncate">{label}</span>
                <button type="button" className="shrink-0 capitalize text-muted-foreground hover:text-foreground" onClick={() => void setDocPermissionAction(docId, permission.userId, null).then(() => router.refresh())}>
                  {permission.role} ×
                </button>
              </li>
            );
          })}
        </ul>
        {members.length > 0 ? (
          <div className="mt-2 flex flex-col gap-2">
            <Select value={userId} onValueChange={setUserId}>
              <SelectTrigger aria-label="Person">
                <SelectValue placeholder="Person" />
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
              <SelectTrigger aria-label="Role">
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
            <Button size="sm" variant="secondary" disabled={!userId} onClick={() => userId && void setDocPermissionAction(docId, userId, role).then(() => router.refresh())}>
              Add {role}
            </Button>
          </div>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}

function PublishControl({ docId, visibility }: { docId: string; visibility: "internal" | "public" }) {
  const router = useRouter();
  const [slug, setSlug] = useState<string | null>(null);
  return (
    <div className="flex items-center gap-1">
      {visibility === "public" ? (
        <Button size="sm" variant="ghost" onClick={() => void unpublishDocAction(docId).then(() => router.refresh())}>
          Unpublish
        </Button>
      ) : null}
      <Button
        size="sm"
        variant="outline"
        onClick={() => {
          void publishDocAction(docId).then((next) => {
            setSlug(`/p/${next}`);
            router.refresh();
          });
        }}
      >
        Publish
      </Button>
      {slug ? (
        <a href={slug} className="max-w-24 truncate text-[11px] text-primary hover:underline">
          {slug}
        </a>
      ) : null}
    </div>
  );
}
