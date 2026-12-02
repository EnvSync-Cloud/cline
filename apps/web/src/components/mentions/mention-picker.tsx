"use client";

import { cn } from "@cline/ui";
import { useEffect, useRef } from "react";
import { avatarHue, initialsOf } from "@/components/docs/doc-comment-threads";
import type { MentionMember } from "./mention-utils";

function MemberAvatar({ member, name }: { member: MentionMember; name: string }) {
  if (member.avatarUrl) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img alt="" src={member.avatarUrl} className="h-[18px] w-[18px] shrink-0 rounded-full object-cover" />;
  }
  return (
    <span
      aria-hidden
      className="inline-flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full text-[8px] font-semibold text-white/90"
      style={{ background: `hsl(${avatarHue(member.id)} 38% 36%)` }}
    >
      {initialsOf(name)}
    </span>
  );
}

/**
 * Linear-style member list. Rendered inside a `relative` wrapper around the text field and positioned
 * above or below it. Rows keep focus in the text field (mouse down is cancelled).
 */
export function MentionPicker({
  members,
  activeIndex,
  nameOf,
  placement,
  onPick,
  onHover,
}: {
  members: MentionMember[];
  activeIndex: number;
  nameOf: (member: MentionMember) => string;
  placement: "up" | "down";
  onPick: (member: MentionMember) => void;
  onHover: (index: number) => void;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${activeIndex}"]`)?.scrollIntoView({ block: "nearest" });
  }, [activeIndex]);
  return (
    <div
      ref={listRef}
      role="listbox"
      aria-label="Mention a member"
      data-mention-picker=""
      onMouseDown={(event) => event.preventDefault()}
      className={cn(
        "absolute left-0 z-50 max-h-[248px] w-[280px] max-w-full overflow-y-auto rounded-lg border border-line-strong bg-surface-overlay p-1 text-[13px] shadow-[0_8px_24px_rgba(0,0,0,0.45)]",
        placement === "up" ? "bottom-full mb-1.5" : "top-full mt-1.5",
      )}
    >
      {members.map((member, index) => {
        const name = nameOf(member);
        return (
          <button
            key={member.id}
            type="button"
            role="option"
            aria-selected={index === activeIndex}
            data-index={index}
            onClick={() => onPick(member)}
            onMouseMove={() => onHover(index)}
            className={cn("flex h-[30px] w-full items-center gap-2 rounded-md px-2 text-left", index === activeIndex ? "bg-white/[0.06]" : "hover:bg-white/[0.04]")}
          >
            <MemberAvatar member={member} name={name} />
            <span className="min-w-0 truncate text-ink">{name}</span>
            <span className="ml-auto min-w-0 shrink truncate pl-2 text-[12px] text-ink-muted">{member.email.split("@")[0]}</span>
          </button>
        );
      })}
    </div>
  );
}
