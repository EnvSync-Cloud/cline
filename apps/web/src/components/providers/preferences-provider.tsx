"use client";

import { updatePreferencesAction } from "@/lib/actions";
import { THEME_STORAGE_KEY, isThemeId, themeIdFromUnknown, type ThemeId } from "@/lib/themes";
import type { CustomEmojiRecord, UserPreferencesRecord } from "@cline/db";
import { formatDisplayName } from "@cline/helpers/display-name";
import { EmojiProvider, toast, type EmojiCustom } from "@cline/ui";
import { createContext, useContext, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";

type PreferencesContextValue = {
  preferences: UserPreferencesRecord;
  emojis: EmojiCustom[];
  updatePreferences: (patch: Partial<UserPreferencesRecord>) => void;
  setTheme: (id: ThemeId) => void;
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

function rememberTheme(theme: ThemeId) {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Private mode and blocked storage still keep the in-memory attribute.
  }
}

function applyAttributes(preferences: UserPreferencesRecord) {
  const root = document.documentElement;
  root.dataset.fontSize = preferences.fontSize;
  root.dataset.pointerCursors = String(preferences.pointerCursors);
  root.dataset.underlineLinks = String(preferences.underlineLinks);
  root.dataset.reduceMotion = String(preferences.disableAnimated);
  const theme = themeIdFromUnknown(preferences.uiState.theme);
  root.dataset.theme = theme;
  root.classList.toggle("dark", theme !== "paper");
  rememberTheme(theme);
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
        setPreferences((current) => ({
          ...saved,
          theme: "dark",
          uiState: {
            ...saved.uiState,
            ...(isThemeId(current.uiState.theme) ? { theme: current.uiState.theme } : {}),
          },
        }));
      })
      .catch((error: unknown) => {
        toast("Could not save preferences", error instanceof Error ? error.message : "Try again.");
      });
  }

  function setTheme(id: ThemeId) {
    if (!isThemeId(id)) return;
    document.documentElement.dataset.theme = id;
    rememberTheme(id);
    setPreferences((current) => ({
      ...current,
      uiState: { ...current.uiState, theme: id },
    }));
    chain.current = chain.current
      .then(async () => {
        const response = await fetch("/api/preferences/appearance", {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ theme: id }),
        });
        if (response.ok) return;
        const body = (await response.json().catch(() => null)) as { message?: string } | null;
        throw new Error(body?.message || "Try again.");
      })
      .catch((error: unknown) => {
        toast("Could not save theme", error instanceof Error ? error.message : "Try again.");
      });
  }

  return (
    <PreferencesContext.Provider value={{ preferences, emojis: custom, updatePreferences, setTheme }}>
      <EmojiProvider custom={custom} animated={!preferences.disableAnimated}>
        {children}
      </EmojiProvider>
    </PreferencesContext.Provider>
  );
}

export function usePreferences(): PreferencesContextValue {
  return useContext(PreferencesContext) ?? { preferences: FALLBACK, emojis: [], updatePreferences() {}, setTheme() {} };
}

export function useDisplayName() {
  const { preferences } = usePreferences();
  return (user: { name?: string | null; email?: string | null }) => formatDisplayName(user, preferences.displayNameMode);
}