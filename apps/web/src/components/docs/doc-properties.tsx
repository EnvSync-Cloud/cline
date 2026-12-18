"use client";

import { addDocLinkAction, dismissRelationAction, removeDocLinkAction, updateDocPropertiesAction } from "@/lib/actions";
import type { RelationSuggestion } from "@/lib/relation-rank";
import type { DocLinkRecord, DocLinkTarget, DocProperties, MemberItem } from "@cline/db";
import { cn, toast } from "@cline/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";

const STATUS = [
  { value: "", label: "No status" },
  { value: "draft", label: "Draft" },
  { value: "in_review", label: "In review" },
  { value: "final", label: "Final" },
] as const;

type PageOption = { id: string; title: string };
type NamedOption = { id: string; name: string };

export function DocPropertiesRail({
  docId,
  properties,
  links,
  members,
  pages,
  projects,
  releases,
  suggestions,
  canEdit,
  className,
}: {
  docId: string;
  properties: DocProperties;
  links: DocLinkRecord[];
  members: MemberItem[];
  pages: PageOption[];
  projects: NamedOption[];
  releases: NamedOption[];
  suggestions: RelationSuggestion[];
  canEdit: boolean;
  className?: string;
}) {
  const router = useRouter();
  const [draft, setDraft] = useState(properties);
  const [pageId, setPageId] = useState("");
  const [projectId, setProjectId] = useState("");
  const [releaseId, setReleaseId] = useState("");
  const [issueKey, setIssueKey] = useState("");
  const [hidden, setHidden] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const linked = (type: DocLinkTarget) => new Set(links.filter((link) => link.targetType === type).map((link) => link.targetId));
  const visibleSuggestions = suggestions.filter((item) => !hidden.includes(`${item.sourceType}:${item.sourceId}`));

  function save(patch: Partial<DocProperties>, next: DocProperties) {
    setDraft(next);
    if (!canEdit) return;
    setSaving(true);
    void updateDocPropertiesAction(docId, patch)
      .then((saved) => setDraft(saved))
      .catch((error: unknown) => {
        setDraft(properties);
        toast("Could not save", error instanceof Error ? error.message : "Could not save.");
      })
      .finally(() => setSaving(false));
  }

  return (
    <aside className={cn("h-fit w-full border-border/70 px-4 py-5", className)}>
      <p className="mb-2 text-[12px] text-muted-foreground">Properties{saving ? " · Saving" : ""}</p>
      <Field label="Date">
        <input
          type="date"
          value={draft.date ?? ""}
          disabled={!canEdit}
          aria-label="Date"
          onChange={(event) => save({ date: event.target.value || null }, { ...draft, date: event.target.value || null })}
          className={inputClass}
        />
      </Field>
      <Field label="Status">
        <select
          value={draft.status}
          disabled={!canEdit}
          aria-label="Status"
          onChange={(event) => {
            const status = event.target.value as DocProperties["status"];
            save({ status }, { ...draft, status });
          }}
          className={inputClass}
        >
          {STATUS.map((option) => (
            <option key={option.value || "none"} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Attendees">
        <div className="flex flex-col gap-1">
          {draft.attendeeIds.map((id) => {
            const member = members.find((item) => item.id === id);
            return (
              <span key={id} className="flex items-center justify-between gap-2 text-[12px]">
                <span className="truncate">{member?.name?.trim() || member?.email || "Member"}</span>
                {canEdit ? (
                  <button
                    type="button"
                    className="text-muted-foreground hover:text-foreground"
                    onClick={() => {
                      const attendeeIds = draft.attendeeIds.filter((item) => item !== id);
                      save({ attendeeIds }, { ...draft, attendeeIds });
                    }}
                  >
                    Remove
                  </button>
                ) : null}
              </span>
            );
          })}
          {canEdit ? (
            <select
              aria-label="Add attendee"
              value=""
              onChange={(event) => {
                const id = event.target.value;
                if (!id || draft.attendeeIds.includes(id)) return;
                const attendeeIds = [...draft.attendeeIds, id];
                save({ attendeeIds }, { ...draft, attendeeIds });
              }}
              className={inputClass}
            >
              <option value="">Add attendee</option>
              {members
                .filter((member) => !draft.attendeeIds.includes(member.id))
                .map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.name?.trim() || member.email}
                  </option>
                ))}
            </select>
          ) : draft.attendeeIds.length === 0 ? (
            <span className="text-[12px] text-muted-foreground">No attendees</span>
          ) : null}
        </div>
      </Field>
      <Field label="Context">
        <textarea
          value={draft.context}
          disabled={!canEdit}
          rows={4}
          aria-label="Context"
          placeholder="Why this note exists"
          onChange={(event) => setDraft({ ...draft, context: event.target.value })}
          onBlur={() => {
            if (draft.context === properties.context) return;
            save({ context: draft.context }, draft);
          }}
          className={cn(inputClass, "min-h-20 py-1.5")}
        />
      </Field>
      <Field label="Playbook">
        <label className="flex items-center gap-2 text-[12px]">
          <input
            type="checkbox"
            checked={draft.playbook}
            disabled={!canEdit}
            aria-label="Playbook"
            onChange={(event) => save({ playbook: event.target.checked }, { ...draft, playbook: event.target.checked })}
          />
          The agent can use this page as instructions
        </label>
      </Field>
      <Field label="Related">
        <ul className="flex flex-col gap-1">
          {links.map((link) => (
            <li key={link.id} className="flex items-center justify-between gap-2">
              <Link href={link.href} className="min-w-0 truncate text-[12px] hover:underline">
                {link.title}
              </Link>
              {canEdit ? (
                <button
                  type="button"
                  className="shrink-0 text-[12px] text-muted-foreground hover:text-foreground"
                  onClick={() => {
                    void removeDocLinkAction(docId, link.id)
                      .then(() => router.refresh())
                      .catch((error: unknown) => toast("Could not remove", error instanceof Error ? error.message : "Could not remove."));
                  }}
                >
                  Remove
                </button>
              ) : null}
            </li>
          ))}
        </ul>
        {canEdit ? (
          <div className="mt-2 flex flex-col gap-1.5">
            <select value={pageId} onChange={(event) => setPageId(event.target.value)} aria-label="Related document" className={inputClass}>
              <option value="">Related document</option>
              {pages
                .filter((page) => page.id !== docId && !linked("doc").has(page.id))
                .map((page) => (
                  <option key={page.id} value={page.id}>
                    {page.title}
                  </option>
                ))}
            </select>
            <button
              type="button"
              disabled={!pageId}
              className="h-7 rounded-md border border-border text-[12px] disabled:opacity-40"
              onClick={() => {
                void addDocLinkAction(docId, "doc", pageId)
                  .then(() => {
                    setPageId("");
                    router.refresh();
                  })
                  .catch((error: unknown) => toast("Could not link", error instanceof Error ? error.message : "Could not link."));
              }}
            >
              Add document
            </button>
            <select value={projectId} onChange={(event) => setProjectId(event.target.value)} aria-label="Related project" className={inputClass}>
              <option value="">Related project</option>
              {projects
                .filter((project) => !linked("project").has(project.id))
                .map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                  </option>
                ))}
            </select>
            <button
              type="button"
              disabled={!projectId}
              className="h-7 rounded-md border border-border text-[12px] disabled:opacity-40"
              onClick={() => {
                void addDocLinkAction(docId, "project", projectId)
                  .then(() => {
                    setProjectId("");
                    router.refresh();
                  })
                  .catch((error: unknown) => toast("Could not link", error instanceof Error ? error.message : "Could not link."));
              }}
            >
              Add project
            </button>
            <select value={releaseId} onChange={(event) => setReleaseId(event.target.value)} aria-label="Related release" className={inputClass}>
              <option value="">Related release</option>
              {releases
                .filter((release) => !linked("release").has(release.id))
                .map((release) => (
                  <option key={release.id} value={release.id}>
                    {release.name}
                  </option>
                ))}
            </select>
            <button
              type="button"
              disabled={!releaseId}
              className="h-7 rounded-md border border-border text-[12px] disabled:opacity-40"
              onClick={() => {
                void addDocLinkAction(docId, "release", releaseId)
                  .then(() => {
                    setReleaseId("");
                    router.refresh();
                  })
                  .catch((error: unknown) => toast("Could not link", error instanceof Error ? error.message : "Could not link."));
              }}
            >
              Add release
            </button>
            <form
              className="flex gap-1"
              onSubmit={(event) => {
                event.preventDefault();
                const key = issueKey.trim();
                if (!key) return;
                void addDocLinkAction(docId, "issue", key)
                  .then(() => {
                    setIssueKey("");
                    router.refresh();
                  })
                  .catch((error: unknown) => toast("Could not link", error instanceof Error ? error.message : "Could not link."));
              }}
            >
              <input value={issueKey} onChange={(event) => setIssueKey(event.target.value)} placeholder="CLN-123" aria-label="Related issue" className={inputClass} />
              <button type="submit" className="h-7 shrink-0 rounded-md border border-border px-2 text-[12px]">
                Add
              </button>
            </form>
          </div>
        ) : null}
        {visibleSuggestions.length > 0 ? (
          <div className="mt-2 flex flex-col gap-1.5">
            <span className="text-[12px] text-muted-foreground">Suggestions</span>
            {visibleSuggestions.map((item) => (
              <div key={`${item.sourceType}:${item.sourceId}`} className="flex flex-col gap-0.5">
                <div className="flex items-center justify-between gap-2">
                  <Link href={item.href} className="min-w-0 truncate text-[12px] hover:underline">
                    {item.title}
                  </Link>
                  {canEdit ? (
                    <span className="flex shrink-0 gap-2">
                      <button
                        type="button"
                        className="text-[12px] text-muted-foreground hover:text-foreground"
                        aria-label={`Accept ${item.title}`}
                        onClick={() => {
                          setHidden((current) => [...current, `${item.sourceType}:${item.sourceId}`]);
                          void addDocLinkAction(docId, item.sourceType, item.sourceId)
                            .then(() => router.refresh())
                            .catch((error: unknown) => {
                              setHidden((current) => current.filter((key) => key !== `${item.sourceType}:${item.sourceId}`));
                              toast("Could not link", error instanceof Error ? error.message : "Could not link.");
                            });
                        }}
                      >
                        Accept
                      </button>
                      <button
                        type="button"
                        className="text-[12px] text-muted-foreground hover:text-foreground"
                        aria-label={`Dismiss ${item.title}`}
                        onClick={() => {
                          setHidden((current) => [...current, `${item.sourceType}:${item.sourceId}`]);
                          void dismissRelationAction(docId, item.sourceType, item.sourceId)
                            .then(() => router.refresh())
                            .catch((error: unknown) => {
                              setHidden((current) => current.filter((key) => key !== `${item.sourceType}:${item.sourceId}`));
                              toast("Could not dismiss", error instanceof Error ? error.message : "Could not dismiss.");
                            });
                        }}
                      >
                        Dismiss
                      </button>
                    </span>
                  ) : null}
                </div>
                {item.snippet ? <p className="truncate text-[11px] text-muted-foreground">{item.snippet}</p> : null}
              </div>
            ))}
          </div>
        ) : null}
      </Field>
    </aside>
  );
}

const inputClass = "h-7 w-full rounded-md border border-border bg-card px-2 text-[12px] text-foreground disabled:opacity-60";

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 border-b border-border/40 py-2.5">
      <span className="text-[12px] text-muted-foreground">{label}</span>
      {children}
    </div>
  );
}
