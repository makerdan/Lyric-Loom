import React, { createContext, useContext, useEffect, useMemo } from "react";
import { useGetSettings } from "@workspace/api-client-react";
import type { UserSettings } from "@workspace/api-client-react";

type UserPreferences = Pick<
  UserSettings,
  | "fontSize"
  | "theme"
  | "colorAccent"
  | "customAccentHex"
  | "compactMode"
  | "defaultTone"
  | "defaultGenre"
  | "defaultModel"
  | "responseLength"
  | "language"
  | "emojiInLyrics"
  | "autoSave"
  | "showWordCount"
  | "lineNumbers"
  | "spellcheck"
  | "showExcludeStyles"
  | "filterCliches"
  | "quickAnswer"
  | "reduceMotion"
  | "highContrast"
  | "dyslexiaFont"
  | "profileImage"
  | "shortcutOverrides"
>;

const defaults: UserPreferences = {
  fontSize: "medium",
  theme: "system",
  colorAccent: "blue",
  customAccentHex: null,
  compactMode: false,
  defaultTone: ["neutral"],
  defaultGenre: ["hip-hop"],
  defaultModel: null,
  responseLength: "medium",
  language: "English",
  emojiInLyrics: "off",
  autoSave: true,
  showWordCount: false,
  lineNumbers: false,
  spellcheck: true,
  showExcludeStyles: false,
  filterCliches: true,
  quickAnswer: false,
  reduceMotion: false,
  highContrast: false,
  dyslexiaFont: false,
  profileImage: null,
  shortcutOverrides: null,
};

const UserPreferencesContext = createContext<UserPreferences>(defaults);

export function useUserPreferences() {
  return useContext(UserPreferencesContext);
}

function hexToHsl(hex: string): string {
  const clean = hex.replace("#", "");
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
        break;
      case g:
        h = ((b - r) / d + 2) / 6;
        break;
      case b:
        h = ((r - g) / d + 4) / 6;
        break;
    }
  }
  return `${Math.round(h * 360)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%`;
}

const STANDARD_THEMES = new Set(["light", "dark", "system"]);

function applyPreferences(prefs: UserPreferences) {
  const root = document.documentElement;
  root.setAttribute("data-font-size", prefs.fontSize);
  root.setAttribute("data-accent", prefs.colorAccent);
  root.setAttribute("data-compact", String(prefs.compactMode));
  root.setAttribute("data-reduce-motion", String(prefs.reduceMotion));
  root.setAttribute("data-high-contrast", String(prefs.highContrast));
  root.setAttribute("data-dyslexia-font", String(prefs.dyslexiaFont));

  const resolvedTheme =
    prefs.theme === "system"
      ? window.matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light"
      : prefs.theme;

  if (STANDARD_THEMES.has(prefs.theme)) {
    if (resolvedTheme === "light") {
      root.classList.add("light-theme");
      root.classList.remove("dark-theme");
    } else {
      root.classList.remove("light-theme");
      root.classList.add("dark-theme");
    }
  } else {
    root.classList.remove("light-theme");
    root.classList.remove("dark-theme");
  }

  root.setAttribute("data-theme", prefs.theme);

  if (prefs.colorAccent === "custom" && prefs.customAccentHex) {
    const hsl = hexToHsl(prefs.customAccentHex);
    root.style.setProperty("--primary", hsl);
    root.style.setProperty("--ring", hsl);
    root.style.setProperty("--sidebar-primary", hsl);
    root.style.setProperty("--sidebar-ring", hsl);
  } else {
    root.style.removeProperty("--primary");
    root.style.removeProperty("--ring");
    root.style.removeProperty("--sidebar-primary");
    root.style.removeProperty("--sidebar-ring");
  }
}

export function UserPreferencesProvider({ children }: { children: React.ReactNode }) {
  const { data: settings } = useGetSettings();

  const prefs: UserPreferences = useMemo(
    () =>
      settings
        ? {
            fontSize: settings.fontSize,
            theme: settings.theme,
            colorAccent: settings.colorAccent,
            customAccentHex: settings.customAccentHex,
            compactMode: settings.compactMode,
            defaultTone: settings.defaultTone,
            defaultGenre: settings.defaultGenre,
            defaultModel: settings.defaultModel,
            responseLength: settings.responseLength,
            language: settings.language,
            emojiInLyrics: settings.emojiInLyrics,
            autoSave: settings.autoSave,
            showWordCount: settings.showWordCount,
            lineNumbers: settings.lineNumbers,
            spellcheck: settings.spellcheck,
            showExcludeStyles: settings.showExcludeStyles,
            filterCliches: settings.filterCliches,
            quickAnswer: settings.quickAnswer,
            reduceMotion: settings.reduceMotion,
            highContrast: settings.highContrast,
            dyslexiaFont: settings.dyslexiaFont,
            profileImage: settings.profileImage,
            shortcutOverrides: settings.shortcutOverrides ?? null,
          }
        : defaults,
    // Explicit field deps so the prefs reference only changes when a value
    // actually changes. Array fields (defaultTone, defaultGenre) rely on
    // React Query's structural sharing for reference stability.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      settings?.fontSize,
      settings?.theme,
      settings?.colorAccent,
      settings?.customAccentHex,
      settings?.compactMode,
      settings?.defaultTone,
      settings?.defaultGenre,
      settings?.defaultModel,
      settings?.responseLength,
      settings?.language,
      settings?.emojiInLyrics,
      settings?.autoSave,
      settings?.showWordCount,
      settings?.lineNumbers,
      settings?.spellcheck,
      settings?.showExcludeStyles,
      settings?.filterCliches,
      settings?.quickAnswer,
      settings?.reduceMotion,
      settings?.highContrast,
      settings?.dyslexiaFont,
      settings?.profileImage,
      settings?.shortcutOverrides,
    ],
  );

  useEffect(() => {
    applyPreferences(prefs);
    // Individual primitive fields are listed (not `prefs`) so the effect only
    // re-runs when a visually relevant setting actually changes. Array fields
    // and non-visual settings are intentionally omitted.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    prefs.fontSize,
    prefs.theme,
    prefs.colorAccent,
    prefs.customAccentHex,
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
    // Only `prefs.theme` is listed — we only need to re-subscribe the media
    // query listener when the theme mode itself changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefs.theme]);

  return (
    <UserPreferencesContext.Provider value={prefs}>{children}</UserPreferencesContext.Provider>
  );
}
