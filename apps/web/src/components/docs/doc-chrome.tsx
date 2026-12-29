"use client";

import type { RelationSuggestion } from "@/lib/relation-rank";
import type { DocCommentRecord, DocLinkRecord, DocProperties, MemberItem, PermissionRecord } from "@cline/db";
import type { RbacRole } from "@cline/config/constants";
import { RBAC_ROLES } from "@cline/config/constants";
import { Button, Popover, PopoverContent, PopoverTrigger, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@cline/ui";
import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { captureEvent } from "@/lib/analytics/client";
import { DELETE_DOC_EVENT } from "@/lib/shortcuts/events";
import { useDisplayName } from "@/components/providers/preferences-provider";
import { createCommentAction, publishDocAction, resolveCommentAction, saveDocAsTemplateAction, setDocPermissionAction, setDocRestrictedAction, unpublishDocAction } from "@/lib/actions";
import type { EditorMention } from "@/components/editor/blocksuite-editor";
import { DocCanvas } from "./doc-canvas";
import { groupThreads, type Draft, type Thread } from "./doc-comment-threads";
import { ObjectAsk } from "@/components/agent/object-ask";
import { DocActionsMenu } from "./doc-actions-menu";
import { DocOutline } from "./doc-outline";
import { DOC_FRAME_CLASS } from "./doc-column-layout";
import { DocMarginComments, findBlock } from "./doc-margin-comments";
import { DocThreadsPopover } from "./doc-threads-popover";
import { DeleteDocDialog } from "./doc-delete-dialog";
import { DocPropertiesRail } from "./doc-properties";
import { DocTitle } from "./doc-title";

export function DocChrome({
  docId,
  title,
  icon,
  plainText,
  initialHtml,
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
  folderId,
  properties,
  links,
  pages,
  projects,
  releases,
  suggestions,
}: {
  docId: string;
  title: string;
  icon: string | null;
  plainText: string;
  initialHtml: string;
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
  folderId: string | null;
  properties: DocProperties;
  links: DocLinkRecord[];
  pages: { id: string; title: string }[];
  projects: { id: string; name: string }[];
  releases: { id: string; name: string }[];
  suggestions: RelationSuggestion[];
}) {
  const router = useRouter();
  const rowRef = useRef<HTMLDivElement>(null);
  const threads = useMemo(() => groupThreads(comments), [comments]);
  const [active, setActive] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [templateOpen, setTemplateOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [propertiesOpen, setPropertiesOpen] = useState(false);

  useEffect(() => {
    if (!canOwn) return;
    const openDelete = () => setDeleteOpen(true);
    window.addEventListener(DELETE_DOC_EVENT, openDelete);
    return () => window.removeEventListener(DELETE_DOC_EVENT, openDelete);
  }, [canOwn]);

  useEffect(() => {
    captureEvent("doc_opened", { docId });
  }, [docId]);

  useEffect(() => {
    if (!flash) return;
    const timer = window.setTimeout(() => setFlash(null), 1600);
    return () => window.clearTimeout(timer);
  }, [flash]);

  const activate = useCallback((blockId: string | null) => {
    setActive(blockId);
    setFocusId(null);
  }, []);

  const startComment = useCallback(
    (blockId: string, excerpt: string) => {
      if (threads.some((thread) => thread.blockId === blockId)) {
        // The block already has a thread, so a new comment is a reply in it.
        setDraft(null);
        setActive(blockId);
        setFocusId(blockId);
        return;
      }
      setActive(null);
      setDraft({ blockId, excerpt });
    },
    [threads],
  );

  const jump = useCallback((blockId: string) => {
    setDraft(null);
    setActive(blockId);
    setFocusId(null);
    setFlash(blockId);
    const el = rowRef.current ? findBlock(rowRef.current, blockId) : null;
    el?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, []);

  const submitDraft = useCallback(
    async (body: string) => {
      if (!draft) return;
      await createCommentAction(docId, draft.blockId, body, draft.excerpt);
      setActive(draft.blockId);
      setDraft(null);
      router.refresh();
    },
    [docId, draft, router],
  );

  const reply = useCallback(
    async (thread: Thread, body: string) => {
      await createCommentAction(docId, thread.blockId, body, thread.excerpt);
      router.refresh();
    },
    [docId, router],
  );

  const resolve = useCallback(
    async (thread: Thread, resolved: boolean) => {
      for (const comment of thread.comments) {
        if (Boolean(comment.resolvedAt) !== resolved) await resolveCommentAction(docId, comment.id, resolved);
      }
      if (resolved) setActive(null);
      router.refresh();
    },
    [docId, router],
  );

  const rail = (key: string) => (
    <DocPropertiesRail key={key} docId={docId} properties={properties} links={links} members={members} pages={pages} projects={projects} releases={releases} suggestions={suggestions} canEdit={canEdit} />
  );

  return (
    <section className="min-h-screen" data-doc-id={docId} data-doc-can-own={canOwn ? "true" : "false"} data-doc-can-edit={canEdit ? "true" : "false"} data-doc-title={title} data-doc-folder={folderId ?? ""}>
      <header className="sticky top-0 z-20 flex h-11 items-center gap-3 border-b border-border/70 bg-background/80 px-4 backdrop-blur">
        <nav className="flex min-w-0 items-center gap-1 overflow-hidden text-xs text-muted-foreground">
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
        <DocActionsMenu
          docId={docId}
          title={title}
          plainText={plainText}
          visibility={visibility}
          canEdit={canEdit}
          canOwn={canOwn}
          onShare={() => setShareOpen(true)}
          onSaveTemplate={() => setTemplateOpen(true)}
          onDelete={() => setDeleteOpen(true)}
        />
        <div className="flex-1" />
        <div className="flex shrink-0 items-center gap-1">
          <Button size="sm" variant="outline" className="lg:hidden" onClick={() => setPropertiesOpen(true)}>
            Properties
          </Button>
          <ObjectAsk kind="doc" contextId={docId} playbooks={["docs"]} />
          {canOwn ? <ShareMenu open={shareOpen} onOpenChange={setShareOpen} docId={docId} restricted={restricted} permissions={permissions} members={members} /> : null}
          {canEdit ? <SaveTemplate docId={docId} open={templateOpen} onOpenChange={setTemplateOpen} /> : null}
          {canEdit ? <PublishControl docId={docId} visibility={visibility} /> : null}
          {canComment || comments.length > 0 ? <DocThreadsPopover threads={threads} total={comments.length} onJump={jump} /> : null}
        </div>
      </header>
      <div className="flex min-w-0 items-start">
      <div className="min-w-0 flex-1">
      <DocOutline />
      <div className={DOC_FRAME_CLASS}>
      <DocMarginComments
        docId={docId}
        threads={threads}
        canComment={canComment}
        active={active}
        draft={draft}
        flash={flash}
        focusId={focusId}
        rowRef={rowRef}
        onActivate={activate}
        onStartComment={startComment}
        onCancelDraft={() => setDraft(null)}
        onSubmitDraft={submitDraft}
        onReply={reply}
        onResolve={resolve}
      >
        <DocTitle id={docId} initial={title} icon={icon} readOnly={!canEdit} />
        <p className="mt-1 text-[13px] text-muted-foreground">Last updated {updatedLabel}</p>
        <DocCanvas docId={docId} plainText={plainText} initialHtml={initialHtml} readOnly={!canEdit} mentions={mentions} canComment={canComment} onComment={startComment} />
      </DocMarginComments>
      </div>
      </div>
      <div className="sticky top-12 hidden w-[280px] shrink-0 self-start border-l border-border/70 lg:block">{rail("desk")}</div>
      </div>
      {propertiesOpen ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button type="button" aria-label="Close properties" className="absolute inset-0 bg-black/50" onClick={() => setPropertiesOpen(false)} />
          <div className="absolute inset-y-0 right-0 flex w-[min(100%,320px)] flex-col overflow-y-auto bg-background shadow-2xl">
            <div className="flex h-12 shrink-0 items-center justify-between border-b border-border px-4">
              <span className="text-[13px] font-medium">Properties</span>
              <Button size="sm" variant="ghost" onClick={() => setPropertiesOpen(false)}>
                Close
              </Button>
            </div>
            {rail("sheet")}
          </div>
        </div>
      ) : null}
      <DeleteDocDialog doc={{ id: docId, title, folderId }} open={deleteOpen} onOpenChange={setDeleteOpen} />
    </section>
  );
}

function SaveTemplate({ docId, open, onOpenChange: setOpen }: { docId: string; open: boolean; onOpenChange: (open: boolean) => void }) {
  const [name, setName] = useState("");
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
  open,
  onOpenChange,
  docId,
  restricted,
  permissions,
  members,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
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
    <Popover open={open} onOpenChange={onOpenChange}>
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
