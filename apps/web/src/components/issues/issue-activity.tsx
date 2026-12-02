"use client";

import { useDisplayName } from "@/components/providers/preferences-provider";
import type { IssueFeedItem } from "@cline/db";
import { Markdown } from "@/components/kanban/markdown";

function textValue(value: unknown): string {
  if (value == null || value === "") return "none";
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return String(value);
  if (typeof value === "object") {
    const record = value as { name?: unknown; value?: unknown; excerpt?: unknown; id?: unknown };
    if (typeof record.name === "string") return record.name;
    if ("value" in record) return textValue(record.value);
    if (typeof record.excerpt === "string") return record.excerpt;
    if (typeof record.id === "string") return record.id;
  }
  return "updated";
}

function sentence(item: IssueFeedItem): string {
  const removed = Boolean(item.fromValue && typeof item.fromValue === "object" && (item.fromValue as { removed?: boolean }).removed);
  switch (item.activityType) {
    case "created":
      return "created the issue";
    case "title":
      return `renamed it to ${textValue(item.toValue)}`;
    case "description":
      return "updated the description";
    case "state":
      return `set status to ${textValue(item.toValue)}`;
    case "priority":
      return `set priority to ${textValue(item.toValue)}`;
    case "assignee":
      return "changed the assignee";
    case "estimate":
      return `set the estimate to ${textValue(item.toValue)}`;
    case "due_date":
      return `set the due date to ${textValue(item.toValue)}`;
    case "label_added":
      return `added the label ${textValue(item.toValue)}`;
    case "label_removed":
      return `removed the label ${textValue(item.fromValue)}`;
    case "project_added":
      return `added the project ${textValue(item.toValue)}`;
    case "project_removed":
      return `removed the project ${textValue(item.fromValue)}`;
    case "relation_added":
      return "linked an issue";
    case "relation_removed":
      return "removed a link";
    case "parent":
      return "changed the parent";
    case "cycle":
      return "changed the cycle";
    case "team":
      return "changed the team";
    case "comment":
      return "commented";
    case "link_added":
      return removed ? "removed a resource" : "added a link";
    case "branch_linked":
      return "linked a branch";
    case "pr_linked":
      return "linked a pull request";
    default:
      return item.activityType ? item.activityType.replaceAll("_", " ") : "updated the issue";
  }
}

export function IssueActivity({ items }: { items: IssueFeedItem[] }) {
  const nameOf = useDisplayName();
  return (
    <section className="mt-8">
      <h2 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Activity</h2>
      {items.length === 0 ? <p className="mt-2 text-xs text-muted-foreground">No activity yet.</p> : null}
      <ol className="mt-3 flex flex-col gap-3">
        {items.map((item) => {
          const name = nameOf({ name: item.actorName, email: item.actorEmail });
          return (
            <li key={item.id} className="text-xs">
              <div className="flex items-baseline gap-2">
                <span className="font-medium">{name}</span>
                <span className="text-muted-foreground">{sentence(item)}</span>
                <time className="ml-auto shrink-0 text-muted-foreground" dateTime={item.createdAt}>
                  {new Date(item.createdAt).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
                </time>
              </div>
              {item.comment ? (
                <div className="mt-1 rounded-md border border-border bg-card/40 px-3 py-2">
                  <Markdown>{item.comment.body}</Markdown>
                </div>
              ) : null}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
