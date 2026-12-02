"use client";

import { EmojiText } from "@cline/ui";
import { useDisplayName } from "@/components/providers/preferences-provider";
import { useMemo } from "react";
import { useMentionMembers } from "./mention-provider";
import { splitMentions } from "./mention-utils";

/** Linear-style mention chip. */
export function MentionPill({ label, title }: { label: string; title?: string }) {
  return (
    <span data-mention="" title={title} className="rounded bg-[#5e6ad2]/15 px-1 font-medium text-[#e6e7ec]">
      {label}
    </span>
  );
}

/** Plain text with emoji shortcodes and `@handle` tokens of workspace members rendered as mention pills. */
export function MentionText({ text, className }: { text: string; className?: string }) {
  const members = useMentionMembers();
  const nameOf = useDisplayName();
  const parts = useMemo(() => splitMentions(text, members), [text, members]);
  const content = parts.map((part, index) =>
    part.type === "mention" ? (
      <MentionPill key={index} label={`@${nameOf(part.member)}`} title={part.member.email} />
    ) : (
      <EmojiText key={index} text={part.text} />
    ),
  );
  return className ? <span className={className}>{content}</span> : <>{content}</>;
}
