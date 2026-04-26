import React, { createContext, useContext, useEffect } from "react";
import { useGetSettings } from "@workspace/api-client-react";
import type { UserSettings } from "@workspace/api-client-react";

type UserPreferences = Pick<
  UserSettings,
  | "fontSize"
  | "theme"
  | "colorAccent"
  | "compactMode"
  | "defaultTone"
  | "defaultGenre"
  | "responseLength"
  | "language"
  | "autoSave"
  | "showWordCount"
  | "lineNumbers"
  | "spellcheck"
  | "reduceMotion"
  | "highContrast"
  | "dyslexiaFont"
>;

const defaults: UserPreferences = {
  fontSize: "medium",
  theme: "system",
  colorAccent: "blue",
  compactMode: false,
  defaultTone: "neutral",
  defaultGenre: "hip-hop",
  responseLength: "medium",
  language: "English",
  autoSave: false,
  showWordCount: false,
  lineNumbers: false,
  spellcheck: true,
  reduceMotion: false,
  highContrast: false,
  dyslexiaFont: false,
};

const UserPreferencesContext = createContext<UserPreferences>(defaults);

export function useUserPreferences() {
  return useContext(UserPreferencesContext);
}

function applyPreferences(prefs: UserPreferences) {
  const root = document.documentElement;
  root.setAttribute("data-font-size", prefs.fontSize);
  root.setAttribute("data-accent", prefs.colorAccent);
  root.setAttribute("data-compact", String(prefs.compactMode));
  root.setAttribute("data-reduce-motion", String(prefs.reduceMotion));
  root.setAttribute("data-high-contrast", String(prefs.highContrast));
  root.setAttribute("data-dyslexia-font", String(prefs.dyslexiaFont));

  const effectiveTheme =
    prefs.theme === "system"
      ? window.matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light"
      : prefs.theme;

  if (effectiveTheme === "light") {
    root.classList.add("light-theme");
    root.classList.remove("dark-theme");
  } else {
    root.classList.remove("light-theme");
    root.classList.add("dark-theme");
  }

  root.setAttribute("data-theme", prefs.theme);
}

export function UserPreferencesProvider({ children }: { children: React.ReactNode }) {
  const { data: settings } = useGetSettings();

  const prefs: UserPreferences = settings
    ? {
        fontSize: settings.fontSize,
        theme: settings.theme,
        colorAccent: settings.colorAccent,
        compactMode: settings.compactMode,
        defaultTone: settings.defaultTone,
        defaultGenre: settings.defaultGenre,
        responseLength: settings.responseLength,
        language: settings.language,
        autoSave: settings.autoSave,
        showWordCount: settings.showWordCount,
        lineNumbers: settings.lineNumbers,
        spellcheck: settings.spellcheck,
        reduceMotion: settings.reduceMotion,
        highContrast: settings.highContrast,
        dyslexiaFont: settings.dyslexiaFont,
      }
    : defaults;

  useEffect(() => {
    applyPreferences(prefs);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    prefs.fontSize,
    prefs.theme,
    prefs.colorAccent,
    prefs.compactMode,
    prefs.reduceMotion,
    prefs.highContrast,
    prefs.dyslexiaFont,
  ]);

  useEffect(() => {
    if (prefs.theme !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const handler = () => applyPreferences(prefs);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefs.theme]);

  return (
    <UserPreferencesContext.Provider value={prefs}>{children}</UserPreferencesContext.Provider>
  );
}
