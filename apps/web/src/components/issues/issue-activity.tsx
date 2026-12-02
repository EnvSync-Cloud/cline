"use client";

import { useDisplayName } from "@/components/providers/preferences-provider";
import type { IssueFeedItem } from "@cline/db";
import { Markdown } from "@/components/kanban/markdown";
import { Bell, BellOff } from "lucide-react";
import { useState } from "react";
import { UserDot } from "./status-icon";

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

function relative(iso: string): string {
  const seconds = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (seconds < 60) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function IssueActivity({ items, viewerName }: { items: IssueFeedItem[]; viewerName: string }) {
  const nameOf = useDisplayName();
  const [subscribed, setSubscribed] = useState(true);
  return (
    <section>
      <div className="flex items-center justify-between">
        <h2 className="text-[13px] font-medium text-foreground">Activity</h2>
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-pressed={subscribed}
            onClick={() => setSubscribed((value) => !value)}
            className="inline-flex items-center gap-1.5 rounded-md px-1.5 py-1 text-[12px] text-muted-foreground transition-colors hover:bg-white/[0.05] hover:text-foreground"
          >
            {subscribed ? <BellOff className="h-3.5 w-3.5" /> : <Bell className="h-3.5 w-3.5" />}
            {subscribed ? "Unsubscribe" : "Subscribe"}
          </button>
          <UserDot name={viewerName} className="h-5 w-5 text-[9px]" />
        </div>
      </div>
      {items.length === 0 ? <p className="mt-3 text-[13px] text-muted-foreground">No activity yet.</p> : null}
      <ol className="mt-3 flex flex-col gap-2.5">
        {items.map((item) => {
          const name = nameOf({ name: item.actorName, email: item.actorEmail });
          if (item.comment) {
            const agentName = item.comment.authorAppName;
            const display = agentName || name;
            return (
              <li key={item.id} className="rounded-lg border border-white/[0.08] bg-white/[0.02] px-3.5 py-3">
                <div className="flex items-center gap-2 text-[13px]">
                  <UserDot name={display} className="h-5 w-5 text-[9px]" />
                  <span className="font-medium">{display}</span>
                  {agentName ? <span className="rounded-full bg-[#5e6ad2]/15 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-[#a5b4fc]">Agent</span> : null}
                  {item.comment.kind !== "comment" ? <span className="text-[10px] uppercase text-muted-foreground">{item.comment.kind}</span> : null}
                  <time className="text-muted-foreground" dateTime={item.createdAt} title={new Date(item.createdAt).toLocaleString()}>
                    {relative(item.createdAt)}
                  </time>
                </div>
                <div className="mt-2">
                  <Markdown className="text-[13px] leading-relaxed">{item.comment.body}</Markdown>
                </div>
              </li>
            );
          }
          return (
            <li key={item.id} className="flex items-center gap-2 text-[13px] text-muted-foreground">
              <UserDot name={name} />
              <span className="min-w-0 truncate">
                <span className="text-foreground/80">{name}</span> {sentence(item)}
              </span>
              <span aria-hidden>·</span>
              <time className="shrink-0" dateTime={item.createdAt} title={new Date(item.createdAt).toLocaleString()}>
                {relative(item.createdAt)}
              </time>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
