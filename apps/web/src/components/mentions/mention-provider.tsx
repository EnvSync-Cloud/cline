"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { MentionMember } from "./mention-utils";

const MentionMembersContext = createContext<MentionMember[]>([]);

/** Active workspace members that can be @-mentioned. Mounted once in the app layout. */
export function MentionMembersProvider({ members, children }: { members: MentionMember[]; children: ReactNode }) {
  const value = useMemo(() => members, [members]);
  return <MentionMembersContext.Provider value={value}>{children}</MentionMembersContext.Provider>;
}

export function useMentionMembers(): MentionMember[] {
  return useContext(MentionMembersContext);
}
