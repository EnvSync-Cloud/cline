"use client";

import { updatePreferencesAction } from "@/lib/actions";
import type { CustomEmojiRecord, UserPreferencesRecord } from "@cline/db";
import { formatDisplayName } from "@cline/helpers/display-name";
import { EmojiProvider, toast, type EmojiCustom } from "@cline/ui";
import { createContext, useContext, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";

type PreferencesContextValue = {
  preferences: UserPreferencesRecord;
  emojis: EmojiCustom[];
  updatePreferences: (patch: Partial<UserPreferencesRecord>) => void;
};

const PreferencesContext = createContext<PreferencesContextValue | null>(null);

const FALLBACK: UserPreferencesRecord = {
  userId: "",
  displayNameMode: "full",
  firstDayOfWeek: 1,
  defaultHomeView: "my_issues",
  convertEmoticons: true,
  commentSendKey: "cmd_enter",
  fontSize: "default",
  pointerCursors: false,
  underlineLinks: false,
  disableAnimated: false,
  theme: "dark",
  diagramStyle: "mermaid",
  uiState: {},
  updatedAt: new Date(0).toISOString(),
};

function applyAttributes(preferences: UserPreferencesRecord) {
  const root = document.documentElement;
  root.dataset.fontSize = preferences.fontSize;
  root.dataset.pointerCursors = String(preferences.pointerCursors);
  root.dataset.underlineLinks = String(preferences.underlineLinks);
  root.dataset.reduceMotion = String(preferences.disableAnimated);
  root.dataset.theme = "dark";
}

export function PreferencesProvider({
  initial,
  emojis,
  children,
}: {
  initial: UserPreferencesRecord;
  emojis: CustomEmojiRecord[];
  children: ReactNode;
}) {
  const [preferences, setPreferences] = useState(initial);
  const chain = useRef(Promise.resolve());
  const custom = useMemo<EmojiCustom[]>(
    () =>
      emojis.map((emoji) => ({
        shortcode: emoji.shortcode,
        src: `/api/media/${emoji.mediaId}`,
        animated: emoji.contentType === "image/gif" || emoji.contentType === "image/apng" || emoji.contentType === "image/webp",
      })),
    [emojis],
  );

  useLayoutEffect(() => {
    applyAttributes(preferences);
  }, [preferences]);

  function updatePreferences(patch: Partial<UserPreferencesRecord>) {
    setPreferences((current) => ({
      ...current,
      ...patch,
      theme: "dark",
      uiState: patch.uiState ? { ...current.uiState, ...patch.uiState } : current.uiState,
    }));
    chain.current = chain.current
      .then(async () => {
        const saved = await updatePreferencesAction(patch);
        setPreferences(saved);
      })
      .catch((error: unknown) => {
        toast("Could not save preferences", error instanceof Error ? error.message : "Try again.");
      });
  }

  return (
    <PreferencesContext.Provider value={{ preferences, emojis: custom, updatePreferences }}>
      <EmojiProvider custom={custom} animated={!preferences.disableAnimated}>
        {children}
      </EmojiProvider>
    </PreferencesContext.Provider>
  );
}

export function usePreferences(): PreferencesContextValue {
  return useContext(PreferencesContext) ?? { preferences: FALLBACK, emojis: [], updatePreferences() {} };
}

export function useDisplayName() {
  const { preferences } = usePreferences();
  return (user: { name?: string | null; email?: string | null }) => formatDisplayName(user, preferences.displayNameMode);
}