import { useState, useEffect, useRef, useCallback } from "react";
import React from "react";
import { useUser, useClerk } from "@clerk/react";
import {
  useGetSettings,
  useUpdateSettings,
  getGetSettingsQueryKey,
} from "@workspace/api-client-react";
import type {
  UserSettingsFontSize,
  UserSettingsTheme,
  UserSettingsResponseLength,
  UpdateSettingsRequest,
  UpdateSettingsRequestColorAccent,
  UpdateSettingsRequestTheme,
  UpdateSettingsRequestEmojiInLyrics,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Settings,
  User,
  Bell,
  LogOut,
  ExternalLink,
  Loader2,
  Paintbrush,
  BrainCircuit,
  Sliders,
  Accessibility,
  Camera,
  Trash2,
  Check,
  Music2,
  X,
  Keyboard,
  Archive,
} from "lucide-react";
import { useLocation } from "wouter";
import {
  type ShortcutActionId,
  type ShortcutBinding,
  type ShortcutOverrides,
  parseShortcutOverrides,
  resolveBinding,
  formatBindingKeys,
  findConflictingActionId,
  ACTION_META,
} from "@/lib/keyboard-shortcut-actions";
import { KEYBOARD_SHORTCUTS } from "@/lib/help-content";
import { useNavigationGuard } from "@/contexts/NavigationGuardContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { BillingTab } from "@/components/billing-tab";
import { ExportDownloadList } from "@/components/export-download-list";

/* ------------------------------------------------------------------ */
/* Constants                                                            */
/* ------------------------------------------------------------------ */

const THEME_OPTIONS: { value: UserSettingsTheme; label: string; bg: string; dot: string }[] = [
  {
    value: "system",
    label: "System",
    bg: "bg-gradient-to-br from-zinc-800 to-zinc-200",
    dot: "bg-zinc-500",
  },
  { value: "dark", label: "Dark", bg: "bg-zinc-900", dot: "bg-zinc-300" },
  { value: "light", label: "Light", bg: "bg-zinc-100", dot: "bg-zinc-700" },
  { value: "midnight", label: "Midnight", bg: "bg-[#080d18]", dot: "bg-[#3b82f6]" },
  { value: "sunset", label: "Sunset", bg: "bg-[#150806]", dot: "bg-[#f97316]" },
  { value: "forest", label: "Forest", bg: "bg-[#04120a]", dot: "bg-[#22c55e]" },
  { value: "ocean", label: "Ocean", bg: "bg-[#041219]", dot: "bg-[#06b6d4]" },
  { value: "arctic", label: "Arctic", bg: "bg-[#dff0f7]", dot: "bg-[#0ea5e9]" },
  { value: "rose-gold", label: "Rose Gold", bg: "bg-[#180810]", dot: "bg-[#f43f5e]" },
  { value: "neon", label: "Neon", bg: "bg-[#060615]", dot: "bg-[#00ff96]" },
  { value: "solarized", label: "Solarized", bg: "bg-[#002b36]", dot: "bg-[#268bd2]" },
  { value: "mocha", label: "Mocha", bg: "bg-[#120b05]", dot: "bg-[#d97706]" },
  { value: "ash", label: "Ash", bg: "bg-[#0f1013]", dot: "bg-[#94a3b8]" },
];

const ACCENT_OPTIONS: { value: string; label: string; hex: string | null }[] = [
  { value: "blue", label: "Blue", hex: "#3b82f6" },
  { value: "purple", label: "Purple", hex: "#a855f7" },
  { value: "green", label: "Green", hex: "#22c55e" },
  { value: "rose", label: "Rose", hex: "#f43f5e" },
  { value: "orange", label: "Orange", hex: "#f97316" },
  { value: "red", label: "Red", hex: "#ef4444" },
  { value: "yellow", label: "Yellow", hex: "#eab308" },
  { value: "teal", label: "Teal", hex: "#14b8a6" },
  { value: "indigo", label: "Indigo", hex: "#6366f1" },
  { value: "pink", label: "Pink", hex: "#ec4899" },
  { value: "amber", label: "Amber", hex: "#f59e0b" },
  { value: "cyan", label: "Cyan", hex: "#06b6d4" },
  { value: "lime", label: "Lime", hex: "#84cc16" },
  { value: "violet", label: "Violet", hex: "#8b5cf6" },
  { value: "slate", label: "Slate", hex: "#64748b" },
  { value: "custom", label: "Custom", hex: null },
];

const TONE_OPTIONS = [
  { value: "neutral", label: "Neutral" },
  { value: "poetic", label: "Poetic" },
  { value: "playful", label: "Playful" },
  { value: "serious", label: "Serious" },
  { value: "uplifting", label: "Uplifting" },
  { value: "melancholic", label: "Melancholic" },
  { value: "aggressive", label: "Aggressive" },
  { value: "romantic", label: "Romantic" },
  { value: "sarcastic", label: "Sarcastic" },
  { value: "inspirational", label: "Inspirational" },
  { value: "raw", label: "Raw" },
  { value: "cinematic", label: "Cinematic" },
  { value: "nostalgic", label: "Nostalgic" },
  { value: "spiritual", label: "Spiritual" },
  { value: "dark", label: "Dark" },
  { value: "energetic", label: "Energetic" },
];

const GENRE_PRESETS = [
  "none",
  "hip-hop",
  "pop",
  "r&b",
  "country",
  "rock",
  "jazz",
  "gospel",
  "reggae",
  "soul",
  "blues",
  "electronic",
  "folk",
  "latin",
  "afrobeat",
  "trap",
  "drill",
  "other",
];

const GENRE_LABELS: Record<string, string> = {
  none: "None",
  "hip-hop": "Hip-Hop",
  pop: "Pop",
  "r&b": "R&B",
  country: "Country",
  rock: "Rock",
  jazz: "Jazz",
  gospel: "Gospel",
  reggae: "Reggae",
  soul: "Soul",
  blues: "Blues",
  electronic: "Electronic",
  folk: "Folk",
  latin: "Latin",
  afrobeat: "Afrobeat",
  trap: "Trap",
  drill: "Drill",
  other: "Other",
};

const LANGUAGE_PRESETS = [
  "English",
  "Spanish",
  "French",
  "German",
  "Portuguese",
  "Italian",
  "Japanese",
  "Korean",
  "Mandarin",
  "Hindi",
  "Arabic",
  "Dutch",
  "Russian",
  "Swedish",
  "Polish",
  "Turkish",
  "Indonesian",
  "Vietnamese",
  "Thai",
  "Swahili",
  "AAVE",
];

/* ------------------------------------------------------------------ */
/* Helpers                                                              */
/* ------------------------------------------------------------------ */

function resizeImageToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = (ev) => {
      const img = new Image();
      img.onerror = reject;
      img.onload = () => {
        const SIZE = 256;
        const canvas = document.createElement("canvas");
        canvas.width = SIZE;
        canvas.height = SIZE;
        const ctx = canvas.getContext("2d");
        if (!ctx) return reject(new Error("canvas error"));
        const scale = Math.max(SIZE / img.width, SIZE / img.height);
        const w = img.width * scale;
        const h = img.height * scale;
        const x = (SIZE - w) / 2;
        const y = (SIZE - h) / 2;
        ctx.drawImage(img, x, y, w, h);
        resolve(canvas.toDataURL("image/jpeg", 0.88));
      };
      img.src = ev.target!.result as string;
    };
    reader.readAsDataURL(file);
  });
}

/* ------------------------------------------------------------------ */
/* Sub-components                                                        */
/* ------------------------------------------------------------------ */

function SettingRow({
  label,
  description,
  children,
}: {
  label: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-4 max-w-lg">
      <div className="space-y-0.5 flex-1">
        <Label className="text-sm font-medium">{label}</Label>
        {description && <p className="text-xs text-muted-foreground">{description}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

function SaveBar({
  dirty,
  isPending,
  onSave,
}: {
  dirty: boolean;
  isPending: boolean;
  onSave: () => void;
}) {
  return (
    <div className="flex items-center gap-3 pt-1">
      <Button onClick={onSave} disabled={!dirty || isPending} className="gap-2">
        {isPending && <Loader2 className="w-4 h-4 animate-spin" />}
        Save Changes
      </Button>
      {dirty && <span className="text-xs text-amber-500">Unsaved changes</span>}
    </div>
  );
}

function KeyboardShortcutsEditor({
  value,
  onChange,
}: {
  value: ShortcutOverrides;
  onChange: (next: ShortcutOverrides) => void;
}) {
  const [recording, setRecording] = useState<ShortcutActionId | null>(null);
  // When a captured combo collides with another action's effective binding,
  // we stash a per-action warning here instead of applying the override.
  // Cleared when the user starts re-recording the same row, dismisses it,
  // or successfully records a non-conflicting combo. (Task #439.)
  const [conflict, setConflict] = useState<{
    actionId: ShortcutActionId;
    attempted: ShortcutBinding;
    conflictsWith: ShortcutActionId;
  } | null>(null);

  useEffect(() => {
    if (!recording) return;
    const handler = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (["Control", "Meta", "Shift", "Alt"].includes(e.key)) return;
      if (e.key === "Escape") {
        setRecording(null);
        return;
      }
      const binding: ShortcutBinding = {
        key: e.key,
        ctrlOrMeta: e.metaKey || e.ctrlKey || undefined,
        shift: e.shiftKey || undefined,
        alt: e.altKey || undefined,
      };
      const conflictsWith = findConflictingActionId(binding, recording, value);
      if (conflictsWith) {
        // Block the save and surface a banner naming the other action.
        setConflict({ actionId: recording, attempted: binding, conflictsWith });
        setRecording(null);
        return;
      }
      setConflict((c) => (c?.actionId === recording ? null : c));
      onChange({ ...value, [recording]: binding });
      setRecording(null);
    };
    window.addEventListener("keydown", handler, { capture: true });
    return () => window.removeEventListener("keydown", handler, { capture: true });
  }, [recording, value, onChange]);

  const categories = Array.from(new Set(KEYBOARD_SHORTCUTS.map((s) => s.category)));

  return (
    <div className="space-y-5 max-w-lg">
      {categories.map((category) => (
        <div key={category}>
          <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
            {category}
          </h4>
          <div className="space-y-1">
            {KEYBOARD_SHORTCUTS.filter((s) => s.category === category).map((shortcut, idx) => {
              const actionId = shortcut.actionId as ShortcutActionId | undefined;
              const isRemappable = !!actionId;
              const displayKeys = isRemappable
                ? formatBindingKeys(resolveBinding(actionId!, value))
                : shortcut.keys;
              const isOverridden = isRemappable && !!value[actionId!];
              const isRecording = isRemappable && recording === actionId;
              const rowConflict = isRemappable && conflict?.actionId === actionId ? conflict : null;
              return (
                <div
                  key={`${category}-${idx}`}
                  className="flex flex-col py-2 px-3 rounded-md hover:bg-muted/30"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-foreground">{shortcut.label}</span>
                    <div className="flex items-center gap-2">
                      {isRecording ? (
                        <span className="text-xs text-primary animate-pulse px-2 py-1 bg-primary/10 border border-primary/30 rounded">
                          Press keys… (Esc to cancel)
                        </span>
                      ) : (
                        <div className="flex items-center gap-1">
                          {displayKeys.map((k, i) => (
                            <React.Fragment key={i}>
                              {i > 0 && <span className="text-muted-foreground text-xs">+</span>}
                              <kbd className="px-1.5 py-0.5 bg-muted border border-border rounded text-xs font-mono">
                                {k}
                              </kbd>
                            </React.Fragment>
                          ))}
                          {isOverridden && (
                            <span className="text-xs text-primary ml-1">(custom)</span>
                          )}
                          {!isRemappable && (
                            <span className="text-xs text-muted-foreground ml-1">Fixed</span>
                          )}
                        </div>
                      )}
                      {isRemappable && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7 px-2 text-xs"
                          onClick={() => {
                            // Starting a new recording for this row clears any
                            // previously captured conflict for the same row.
                            if (conflict?.actionId === actionId) setConflict(null);
                            setRecording(isRecording ? null : actionId!);
                          }}
                        >
                          {isRecording ? "Cancel" : "Change"}
                        </Button>
                      )}
                      {isRemappable && isOverridden && !isRecording && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7 px-2 text-xs text-muted-foreground hover:text-destructive"
                          onClick={() => {
                            const next = { ...value };
                            delete next[actionId!];
                            onChange(next);
                          }}
                        >
                          Reset
                        </Button>
                      )}
                    </div>
                  </div>
                  {rowConflict && (
                    <div
                      role="alert"
                      data-testid={`shortcut-conflict-${actionId}`}
                      className="mt-1 ml-0 text-xs text-destructive bg-destructive/10 border border-destructive/30 rounded px-2 py-1 flex items-start justify-between gap-2"
                    >
                      <span>
                        <strong>{formatBindingKeys(rowConflict.attempted).join(" + ")}</strong> is
                        already used by{" "}
                        <strong>{ACTION_META[rowConflict.conflictsWith].label}</strong> (
                        {ACTION_META[rowConflict.conflictsWith].category}). Pick a different combo.
                      </span>
                      <button
                        type="button"
                        className="text-destructive hover:underline shrink-0"
                        onClick={() => setConflict(null)}
                        aria-label="Dismiss shortcut conflict warning"
                      >
                        Dismiss
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ))}
      <p className="text-xs text-muted-foreground pt-1">
        Click "Change" on any customizable shortcut, then press your new key combination. Fixed
        shortcuts cannot be remapped. Press Escape to cancel recording.
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Main Page                                                            */
/* ------------------------------------------------------------------ */

export function SettingsPage() {
  const { user, isLoaded } = useUser();
  const { signOut, openUserProfile } = useClerk();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [, navigate] = useLocation();

  const handleClose = useCallback(() => {
    if (window.history.length <= 1) {
      navigate("/studio");
    } else {
      window.history.back();
    }
  }, [navigate]);

  const { data: settings, isLoading } = useGetSettings();
  const updateMutation = useUpdateSettings();

  /* Profile */
  const [displayName, setDisplayName] = useState("");
  const [emailNotifications, setEmailNotifications] = useState(false);
  const [profileImage, setProfileImage] = useState<string | null>(null);

  /* Appearance */
  const [fontSize, setFontSize] = useState<UserSettingsFontSize>("medium");
  const [theme, setTheme] = useState<UserSettingsTheme>("system");
  const [colorAccent, setColorAccent] = useState("blue");
  const [customAccentHex, setCustomAccentHex] = useState("#7c3aed");
  const [compactMode, setCompactMode] = useState(false);

  /* AI & Writing */
  const [genreWeighting, setGenreWeighting] = useState(false);
  const [selectedTones, setSelectedTones] = useState<string[]>(["neutral"]);
  const [selectedGenres, setSelectedGenres] = useState<string[]>(["none"]);
  const [customGenre, setCustomGenre] = useState("");
  const [customGenreActive, setCustomGenreActive] = useState(false);
  const [langSelect, setLangSelect] = useState("English");
  const [customLang, setCustomLang] = useState("");
  const [responseLength, setResponseLength] = useState<UserSettingsResponseLength>("medium");
  const [emojiInLyrics, setEmojiInLyrics] = useState<UpdateSettingsRequestEmojiInLyrics>("off");

  /* AI Post-Processing */
  const [filterCliches, setFilterCliches] = useState(true);
  const [quickAnswer, setQuickAnswer] = useState(false);

  /* Suno */
  const [sunoProfileUrl, setSunoProfileUrl] = useState("");
  const [defaultInstrumental, setDefaultInstrumental] = useState(false);

  /* Studio Session Behavior */
  const [autoSave, setAutoSave] = useState(true);
  const [showWordCount, setShowWordCount] = useState(false);
  const [lineNumbers, setLineNumbers] = useState(false);
  const [spellcheck, setSpellcheck] = useState(true);
  const [showExcludeStyles, setShowExcludeStyles] = useState(false);
  const [lineageViewMode, setLineageViewMode] = useState<"snapshot" | "hierarchy">("snapshot");

  /* Accessibility */
  const [reduceMotion, setReduceMotion] = useState(false);
  const [highContrast, setHighContrast] = useState(false);
  const [dyslexiaFont, setDyslexiaFont] = useState(false);

  /* Keyboard Shortcuts */
  const [localOverrides, setLocalOverrides] = useState<ShortcutOverrides>({});

  /* Per-section dirty flags */
  const [profileDirty, setProfileDirty] = useState(false);
  const [appearanceDirty, setAppearanceDirty] = useState(false);
  const [aiDirty, setAiDirty] = useState(false);
  const [studioDirty, setStudioDirty] = useState(false);
  const [accessibilityDirty, setAccessibilityDirty] = useState(false);
  const [keyboardDirty, setKeyboardDirty] = useState(false);
  const [sunoDirty, setSunoDirty] = useState(false);

  const anyDirty =
    profileDirty ||
    appearanceDirty ||
    aiDirty ||
    studioDirty ||
    accessibilityDirty ||
    keyboardDirty ||
    sunoDirty;

  const { setIsDirty: setGuardDirty } = useNavigationGuard();

  /* Sync from server */
  useEffect(() => {
    if (!settings) return;
    setDisplayName(settings.displayName ?? "");
    setEmailNotifications(settings.emailNotifications);
    setProfileImage(settings.profileImage ?? null);
    setFontSize(settings.fontSize as UserSettingsFontSize);
    setTheme(settings.theme as UserSettingsTheme);
    setColorAccent(settings.colorAccent);
    setCustomAccentHex(settings.customAccentHex ?? "#7c3aed");
    setCompactMode(settings.compactMode);
    setResponseLength(settings.responseLength as UserSettingsResponseLength);

    // Tones — API returns string[]
    {
      const apiTones = Array.isArray(settings.defaultTone)
        ? settings.defaultTone
        : [settings.defaultTone as string];
      const validTones = apiTones.filter((t) => TONE_OPTIONS.some((o) => o.value === t));
      setSelectedTones(validTones.length > 0 ? validTones : ["neutral"]);
    }

    // Genres — API returns string[]
    {
      const apiGenres = Array.isArray(settings.defaultGenre)
        ? settings.defaultGenre
        : [settings.defaultGenre as string];
      const presetGenres = apiGenres.filter((g) => g && GENRE_PRESETS.includes(g));
      const customGenres = apiGenres.filter((g) => g && !GENRE_PRESETS.includes(g));
      if (presetGenres.length > 0) {
        setSelectedGenres(presetGenres);
      } else if (customGenres.length === 0) {
        setSelectedGenres(["none"]);
      } else {
        setSelectedGenres([]);
      }
      if (customGenres.length > 0) {
        setCustomGenreActive(true);
        setCustomGenre(customGenres[0]);
      } else {
        setCustomGenreActive(false);
        setCustomGenre("");
      }
    }

    // Language
    if (LANGUAGE_PRESETS.includes(settings.language)) {
      setLangSelect(settings.language);
      setCustomLang("");
    } else {
      setLangSelect("__custom__");
      setCustomLang(settings.language);
    }

    setEmojiInLyrics((settings.emojiInLyrics ?? "off") as UpdateSettingsRequestEmojiInLyrics);
    setGenreWeighting(settings.genreWeighting ?? false);
    setFilterCliches(settings.filterCliches ?? true);
    setQuickAnswer(settings.quickAnswer ?? false);
    setSunoProfileUrl(settings.sunoProfileUrl ?? "");
    setDefaultInstrumental(settings.defaultInstrumental ?? false);
    setAutoSave(settings.autoSave);
    setShowWordCount(settings.showWordCount);
    setLineNumbers(settings.lineNumbers);
    setSpellcheck(settings.spellcheck);
    setShowExcludeStyles(settings.showExcludeStyles ?? false);
    setLineageViewMode((settings.lineageViewMode ?? "snapshot") as "snapshot" | "hierarchy");
    setReduceMotion(settings.reduceMotion);
    setHighContrast(settings.highContrast);
    setDyslexiaFont(settings.dyslexiaFont);
    setLocalOverrides(parseShortcutOverrides(settings.shortcutOverrides));
  }, [settings]);

  /* Clear navigation guard on unmount */
  useEffect(() => {
    return () => {
      setGuardDirty(false);
    };
  }, [setGuardDirty]);

  /* Keep navigation guard in sync with any section being dirty */
  useEffect(() => {
    setGuardDirty(anyDirty);
  }, [anyDirty, setGuardDirty]);

  /* beforeunload guard */
  useEffect(() => {
    if (!anyDirty) return;
    const handler = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [anyDirty]);

  /* Escape key to close */
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const active = document.activeElement;
      if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) return;
      handleClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [handleClose]);

  /* Build save payload */
  const buildPayload = (): UpdateSettingsRequest => ({
    displayName: displayName || null,
    emailNotifications,
    profileImage: profileImage ?? null,
    fontSize,
    theme: theme as UpdateSettingsRequestTheme,
    colorAccent: colorAccent as UpdateSettingsRequestColorAccent,
    customAccentHex: colorAccent === "custom" ? customAccentHex : null,
    compactMode,
    defaultTone: selectedTones,
    defaultGenre: [
      ...selectedGenres,
      ...(customGenreActive && customGenre.trim() ? [customGenre.trim()] : []),
    ],
    responseLength,
    language: langSelect === "__custom__" ? customLang : langSelect,
    emojiInLyrics,
    genreWeighting,
    filterCliches,
    quickAnswer,
    sunoProfileUrl: sunoProfileUrl.trim() || null,
    defaultInstrumental,
    autoSave,
    showWordCount,
    lineNumbers,
    spellcheck,
    showExcludeStyles,
    lineageViewMode,
    reduceMotion,
    highContrast,
    dyslexiaFont,
    shortcutOverrides:
      Object.keys(localOverrides).length > 0 ? JSON.stringify(localOverrides) : null,
  });

  const makeSaveHandler = (clearDirty: () => void) => () => {
    updateMutation.mutate(
      { data: buildPayload() },
      {
        onSuccess: () => {
          toast({ title: "Settings saved" });
          clearDirty();
          queryClient.invalidateQueries({ queryKey: getGetSettingsQueryKey() });
        },
        onError: (err) => {
          toast({
            title: "Failed to save settings",
            description: err.message,
            variant: "destructive",
          });
        },
      },
    );
  };

  const handleSaveProfile = makeSaveHandler(() => setProfileDirty(false));
  const handleSaveAppearance = makeSaveHandler(() => setAppearanceDirty(false));
  const handleSaveAi = makeSaveHandler(() => setAiDirty(false));
  const handleSaveStudio = makeSaveHandler(() => setStudioDirty(false));
  const handleSaveAccessibility = makeSaveHandler(() => setAccessibilityDirty(false));
  const handleSaveKeyboard = makeSaveHandler(() => setKeyboardDirty(false));
  const handleSaveSuno = makeSaveHandler(() => setSunoDirty(false));

  const handleSignOut = () => signOut({ redirectUrl: "/" });

  /* Avatar upload */
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await resizeImageToBase64(file);
      setProfileImage(dataUrl);
      setProfileDirty(true);
    } catch {
      toast({ title: "Failed to process image", variant: "destructive" });
    }
    e.target.value = "";
  };

  const avatarSrc = profileImage || user?.imageUrl || null;

  /* ---------------------------------------------------------------- */
  /* Render                                                             */
  /* ---------------------------------------------------------------- */
  return (
    <div className="flex flex-col h-full overflow-y-auto p-8 pb-[50vh] bg-background">
      <div className="max-w-2xl mx-auto w-full space-y-8">
        <div className="flex items-center gap-3">
          <Settings className="w-6 h-6 text-primary" />
          <h1 className="text-3xl font-bold tracking-tight">Settings</h1>
          <Button
            variant="ghost"
            size="icon"
            className="ml-auto"
            aria-label="Close Settings"
            onClick={handleClose}
          >
            <X className="w-5 h-5" />
          </Button>
        </div>

        {/* ---- Billing & Plan ---- */}
        <BillingTab />

        {/* ---- Profile Card ---- */}
        <Card className="border-border bg-card/50">
          <CardHeader>
            <div className="flex items-center gap-2">
              <User className="w-4 h-4 text-primary" />
              <CardTitle>Profile</CardTitle>
              {settings?.isAdmin && (
                <Badge
                  variant="outline"
                  data-testid="admin-mode-badge-settings"
                  title="Admin mode active — tier and quota gates are bypassed for your account."
                  className="text-[10px] px-1.5 py-0 h-5 leading-none uppercase tracking-wider text-primary border-primary/40 bg-primary/10"
                >
                  Admin
                </Badge>
              )}
            </div>
            <CardDescription>Your identity in Lyric Loom.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            {!isLoaded || isLoading ? (
              <Loader2 className="w-5 h-5 animate-spin text-primary" />
            ) : (
              <>
                {/* Avatar */}
                <div className="flex items-end gap-4">
                  <div className="relative group">
                    {avatarSrc ? (
                      <img
                        src={avatarSrc}
                        alt="Avatar"
                        className="w-20 h-20 rounded-full border-2 border-border object-cover"
                      />
                    ) : (
                      <div className="w-20 h-20 rounded-full border-2 border-border bg-muted flex items-center justify-center text-2xl font-semibold text-muted-foreground">
                        {(displayName || user?.fullName || "?")[0]?.toUpperCase()}
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="absolute inset-0 rounded-full bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center"
                    >
                      <Camera className="w-6 h-6 text-white" />
                    </button>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Button
                      variant="outline"
                      size="sm"
                      className="gap-2 text-xs"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <Camera className="w-3.5 h-3.5" />
                      Upload Photo
                    </Button>
                    {profileImage && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="gap-2 text-xs text-muted-foreground hover:text-destructive"
                        onClick={() => {
                          setProfileImage(null);
                          setProfileDirty(true);
                        }}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Remove
                      </Button>
                    )}
                    <p className="text-xs text-muted-foreground">
                      JPG, PNG or GIF · resized to 256×256
                    </p>
                  </div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handleFileChange}
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 max-w-sm">
                  <div className="space-y-1.5">
                    <Label htmlFor="display-name">Display Name</Label>
                    <Input
                      id="display-name"
                      value={displayName}
                      onChange={(e) => {
                        setDisplayName(e.target.value);
                        setProfileDirty(true);
                      }}
                      placeholder="How should we call you?"
                      className="bg-background"
                    />
                    <p className="text-xs text-muted-foreground">
                      Shown in the sidebar. Separate from your Clerk name.
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between max-w-sm">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <Bell className="w-4 h-4 text-muted-foreground" />
                      <Label htmlFor="email-notifications">Email Notifications</Label>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Receive updates and tips via email.
                    </p>
                  </div>
                  <Switch
                    id="email-notifications"
                    checked={emailNotifications}
                    onCheckedChange={(v) => {
                      setEmailNotifications(v);
                      setProfileDirty(true);
                    }}
                  />
                </div>

                <Button
                  variant="outline"
                  size="sm"
                  className="gap-2"
                  onClick={() => openUserProfile()}
                >
                  <ExternalLink className="w-4 h-4" />
                  Manage Clerk Account
                </Button>

                <SaveBar
                  dirty={profileDirty}
                  isPending={updateMutation.isPending}
                  onSave={handleSaveProfile}
                />
              </>
            )}
          </CardContent>
        </Card>

        {/* ---- Appearance Card ---- */}
        <Card className="border-border bg-card/50">
          <CardHeader>
            <div className="flex items-center gap-2">
              <Paintbrush className="w-4 h-4 text-primary" />
              <CardTitle>Appearance</CardTitle>
            </div>
            <CardDescription>Customize how Lyric Loom looks.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {isLoading ? (
              <Loader2 className="w-5 h-5 animate-spin text-primary" />
            ) : (
              <>
                {/* Theme grid */}
                <div className="space-y-2">
                  <Label>Theme</Label>
                  <div className="grid grid-cols-4 sm:grid-cols-5 gap-2">
                    {THEME_OPTIONS.map((t) => (
                      <button
                        key={t.value}
                        type="button"
                        onClick={() => {
                          setTheme(t.value);
                          setAppearanceDirty(true);
                        }}
                        className={cn(
                          "relative flex flex-col items-center gap-1.5 rounded-lg p-2 border-2 transition-all text-xs font-medium",
                          theme === t.value
                            ? "border-primary bg-primary/10"
                            : "border-border bg-background hover:border-border hover:bg-muted/50",
                        )}
                      >
                        <div
                          className={cn(
                            "w-8 h-6 rounded-md relative flex items-center justify-center border border-white/10",
                            t.bg,
                          )}
                        >
                          <div className={cn("w-2.5 h-2.5 rounded-full", t.dot)} />
                        </div>
                        <span className="leading-tight text-center">{t.label}</span>
                        {theme === t.value && (
                          <Check className="w-3 h-3 text-primary absolute top-1 right-1" />
                        )}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Color Accent swatches */}
                <div className="space-y-2">
                  <Label>Color Accent</Label>
                  <div className="grid grid-cols-8 gap-2">
                    {ACCENT_OPTIONS.map((a) => (
                      <button
                        key={a.value}
                        type="button"
                        title={a.label}
                        onClick={() => {
                          setColorAccent(a.value);
                          setAppearanceDirty(true);
                        }}
                        className={cn(
                          "w-8 h-8 rounded-full border-2 transition-all flex items-center justify-center",
                          colorAccent === a.value
                            ? "border-foreground scale-110 shadow-md"
                            : "border-transparent hover:border-border hover:scale-105",
                        )}
                        style={a.hex ? { backgroundColor: a.hex } : undefined}
                      >
                        {!a.hex && (
                          <div className="w-full h-full rounded-full bg-gradient-to-br from-red-400 via-green-400 to-blue-400 flex items-center justify-center">
                            {colorAccent === "custom" && (
                              <Check className="w-3.5 h-3.5 text-white drop-shadow" />
                            )}
                          </div>
                        )}
                        {a.hex && colorAccent === a.value && (
                          <Check className="w-3.5 h-3.5 text-white drop-shadow" />
                        )}
                      </button>
                    ))}
                  </div>
                  {colorAccent === "custom" && (
                    <div className="flex items-center gap-3 mt-2">
                      <input
                        type="color"
                        value={customAccentHex}
                        onChange={(e) => {
                          setCustomAccentHex(e.target.value);
                          setAppearanceDirty(true);
                        }}
                        className="w-10 h-10 rounded cursor-pointer border-0 bg-transparent p-0"
                      />
                      <div>
                        <p className="text-xs font-medium">Custom hex color</p>
                        <p className="text-xs text-muted-foreground">{customAccentHex}</p>
                      </div>
                    </div>
                  )}
                </div>

                <SettingRow label="Font Size" description="Base text size across the app.">
                  <Select
                    value={fontSize}
                    onValueChange={(v) => {
                      setFontSize(v as UserSettingsFontSize);
                      setAppearanceDirty(true);
                    }}
                  >
                    <SelectTrigger className="w-36 bg-background">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="small">Small</SelectItem>
                      <SelectItem value="medium">Medium</SelectItem>
                      <SelectItem value="large">Large</SelectItem>
                      <SelectItem value="x-large">Extra Large</SelectItem>
                    </SelectContent>
                  </Select>
                </SettingRow>

                <SettingRow
                  label="Compact Mode"
                  description="Tighter spacing to fit more on screen."
                >
                  <Switch
                    checked={compactMode}
                    onCheckedChange={(v) => {
                      setCompactMode(v);
                      setAppearanceDirty(true);
                    }}
                  />
                </SettingRow>

                <SaveBar
                  dirty={appearanceDirty}
                  isPending={updateMutation.isPending}
                  onSave={handleSaveAppearance}
                />
              </>
            )}
          </CardContent>
        </Card>

        {/* ---- AI & Writing Card ---- */}
        <Card className="border-border bg-card/50">
          <CardHeader>
            <div className="flex items-center gap-2">
              <BrainCircuit className="w-4 h-4 text-primary" />
              <CardTitle>AI &amp; Writing</CardTitle>
            </div>
            <CardDescription>Default AI behavior applied to new Studio Sessions.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            {isLoading ? (
              <Loader2 className="w-5 h-5 animate-spin text-primary" />
            ) : (
              <>
                {/* Default Tone — chip multi-select */}
                <div className="space-y-2">
                  <div>
                    <Label>Default Tone</Label>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      The lyrical voice the AI defaults to. Select one or more.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {TONE_OPTIONS.map((t) => {
                      const isSelected = selectedTones.includes(t.value);
                      return (
                        <button
                          key={t.value}
                          type="button"
                          onClick={() => {
                            if (isSelected) {
                              if (selectedTones.length === 1) return;
                              setSelectedTones((prev) => prev.filter((v) => v !== t.value));
                            } else {
                              setSelectedTones((prev) => [...prev, t.value]);
                            }
                            setAiDirty(true);
                          }}
                          className={cn(
                            "px-3 py-1.5 rounded-full text-xs font-medium border transition-all",
                            isSelected
                              ? "bg-primary text-primary-foreground border-primary"
                              : "bg-background text-foreground/70 border-border hover:border-primary/50 hover:text-foreground",
                          )}
                        >
                          {t.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Default Genre — chip multi-select */}
                <div className="space-y-2">
                  <div>
                    <Label>Default Genre</Label>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Genre context for AI suggestions. Select one or more.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {GENRE_PRESETS.map((g) => {
                      const isSelected = selectedGenres.includes(g);
                      return (
                        <button
                          key={g}
                          type="button"
                          onClick={() => {
                            if (g === "none") {
                              // "None" is mutually exclusive — clear everything else
                              if (!isSelected) {
                                setSelectedGenres(["none"]);
                                setCustomGenreActive(false);
                              }
                              // Cannot deselect "none" if it's the only selection
                            } else if (isSelected) {
                              if (selectedGenres.length === 1 && !customGenreActive) return;
                              setSelectedGenres((prev) => prev.filter((v) => v !== g));
                            } else {
                              // Selecting any real genre removes "none"
                              setSelectedGenres((prev) => [...prev.filter((v) => v !== "none"), g]);
                            }
                            setAiDirty(true);
                          }}
                          className={cn(
                            "px-3 py-1.5 rounded-full text-xs font-medium border transition-all",
                            isSelected
                              ? "bg-primary text-primary-foreground border-primary"
                              : "bg-background text-foreground/70 border-border hover:border-primary/50 hover:text-foreground",
                          )}
                        >
                          {GENRE_LABELS[g] ?? g}
                        </button>
                      );
                    })}
                    {/* Custom genre pill */}
                    <button
                      type="button"
                      onClick={() => {
                        setCustomGenreActive((prev) => {
                          if (prev && selectedGenres.length === 0) return prev;
                          return !prev;
                        });
                        // Activating custom genre is mutually exclusive with "none"
                        setSelectedGenres((prev) => prev.filter((v) => v !== "none"));
                        setAiDirty(true);
                      }}
                      className={cn(
                        "px-3 py-1.5 rounded-full text-xs font-medium border transition-all",
                        customGenreActive
                          ? "bg-primary text-primary-foreground border-primary"
                          : "bg-background text-foreground/70 border-border hover:border-primary/50 hover:text-foreground",
                      )}
                    >
                      Custom…
                    </button>
                  </div>
                  {customGenreActive && (
                    <Input
                      value={customGenre}
                      onChange={(e) => {
                        setCustomGenre(e.target.value);
                        setAiDirty(true);
                      }}
                      placeholder="e.g. Bossa Nova, Afropop, Neo-Soul…"
                      className="bg-background max-w-sm"
                    />
                  )}
                </div>

                <SettingRow
                  label="Response Length"
                  description="How much content the AI generates."
                >
                  <Select
                    value={responseLength}
                    onValueChange={(v) => {
                      setResponseLength(v as UserSettingsResponseLength);
                      setAiDirty(true);
                    }}
                  >
                    <SelectTrigger className="w-40 bg-background">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="short">Short</SelectItem>
                      <SelectItem value="medium">Medium</SelectItem>
                      <SelectItem value="detailed">Detailed</SelectItem>
                    </SelectContent>
                  </Select>
                </SettingRow>

                <SettingRow
                  label="Emoji in generated lyrics"
                  description="Where the AI may include emoji or symbols."
                >
                  <Select
                    value={emojiInLyrics}
                    onValueChange={(v) => {
                      setEmojiInLyrics(v as UpdateSettingsRequestEmojiInLyrics);
                      setAiDirty(true);
                    }}
                  >
                    <SelectTrigger className="w-48 bg-background">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="off">Off</SelectItem>
                      <SelectItem value="title-only">Song title only</SelectItem>
                      <SelectItem value="headers-only">Section headers only</SelectItem>
                      <SelectItem value="title-and-headers">Title &amp; section headers</SelectItem>
                      <SelectItem value="anywhere">Anywhere</SelectItem>
                    </SelectContent>
                  </Select>
                </SettingRow>

                <div className="space-y-2 max-w-lg">
                  <div className="flex items-center justify-between">
                    <div>
                      <Label>Language / Dialect</Label>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        The language the AI writes in.
                      </p>
                    </div>
                    <Select
                      value={langSelect}
                      onValueChange={(v) => {
                        setLangSelect(v);
                        setAiDirty(true);
                      }}
                    >
                      <SelectTrigger className="w-40 bg-background">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {LANGUAGE_PRESETS.map((lang) => (
                          <SelectItem key={lang} value={lang}>
                            {lang}
                          </SelectItem>
                        ))}
                        <SelectItem value="__custom__">Custom…</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  {langSelect === "__custom__" && (
                    <Input
                      value={customLang}
                      onChange={(e) => {
                        setCustomLang(e.target.value);
                        setAiDirty(true);
                      }}
                      placeholder="e.g. Scots Gaelic, Spanglish, Patois…"
                      className="bg-background max-w-sm"
                    />
                  )}
                </div>

                <SettingRow
                  label="Genre Weighting (Suno % syntax)"
                  description="When genre blending is detected, the AI will express the primary genre with percentage weighting, e.g. Rock Fusion (80%), Conga (20%)."
                >
                  <Switch
                    checked={genreWeighting}
                    onCheckedChange={(v) => {
                      setGenreWeighting(v);
                      setAiDirty(true);
                    }}
                  />
                </SettingRow>

                <SettingRow
                  label="Filter AI lyric clichés"
                  description="After generating lyrics, run a second AI pass to replace overused phrases with fresher alternatives. Turn off if you prefer the raw output or want to experiment with intentional stylistic choices."
                >
                  <Switch
                    checked={filterCliches}
                    onCheckedChange={(v) => {
                      setFilterCliches(v);
                      setAiDirty(true);
                    }}
                  />
                </SettingRow>

                <SettingRow
                  label="Quick answer (default on)"
                  description="When enabled, questions are automatically routed to the fast model for a brief conversational reply instead of a full generation. You can still toggle this per-message in the chat toolbar."
                >
                  <Switch
                    checked={quickAnswer}
                    onCheckedChange={(v) => {
                      setQuickAnswer(v);
                      setAiDirty(true);
                    }}
                  />
                </SettingRow>

                <SaveBar
                  dirty={aiDirty}
                  isPending={updateMutation.isPending}
                  onSave={handleSaveAi}
                />
              </>
            )}
          </CardContent>
        </Card>

        {/* ---- Studio Session Behavior Card ---- */}
        <Card className="border-border bg-card/50">
          <CardHeader>
            <div className="flex items-center gap-2">
              <Sliders className="w-4 h-4 text-primary" />
              <CardTitle>Studio Session Behavior</CardTitle>
            </div>
            <CardDescription>Configure how the editor behaves during sessions.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            {isLoading ? (
              <Loader2 className="w-5 h-5 animate-spin text-primary" />
            ) : (
              <>
                <SettingRow
                  label="Auto-save Sessions"
                  description="Automatically save your work every 30 seconds."
                >
                  <Switch
                    checked={autoSave}
                    onCheckedChange={(v) => {
                      setAutoSave(v);
                      setStudioDirty(true);
                    }}
                  />
                </SettingRow>
                <SettingRow
                  label="Show Word Count"
                  description="Display live word and syllable count below the editor."
                >
                  <Switch
                    checked={showWordCount}
                    onCheckedChange={(v) => {
                      setShowWordCount(v);
                      setStudioDirty(true);
                    }}
                  />
                </SettingRow>
                <SettingRow
                  label="Line Numbering"
                  description="Show line numbers in the lyrics editor."
                >
                  <Switch
                    checked={lineNumbers}
                    onCheckedChange={(v) => {
                      setLineNumbers(v);
                      setStudioDirty(true);
                    }}
                  />
                </SettingRow>
                <SettingRow
                  label="Spellcheck"
                  description="Enable browser spellcheck on the lyrics editor."
                >
                  <Switch
                    checked={spellcheck}
                    onCheckedChange={(v) => {
                      setSpellcheck(v);
                      setStudioDirty(true);
                    }}
                  />
                </SettingRow>
                <SettingRow
                  label="Show Exclude Styles"
                  description="Show an AI-generated list of style tags to exclude from your Suno prompt."
                >
                  <Switch
                    checked={showExcludeStyles}
                    onCheckedChange={(v) => {
                      setShowExcludeStyles(v);
                      setStudioDirty(true);
                    }}
                  />
                </SettingRow>
                <SettingRow
                  label="Default Song Lineage View"
                  description="Choose how the Song Lineage page displays version history by default."
                >
                  <select
                    className="text-sm rounded-md border border-input bg-background px-3 py-1.5 text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                    value={lineageViewMode}
                    onChange={(e) => {
                      setLineageViewMode(e.target.value as "snapshot" | "hierarchy");
                      setStudioDirty(true);
                    }}
                  >
                    <option value="snapshot">Snapshot Tree</option>
                    <option value="hierarchy">Text Hierarchy</option>
                  </select>
                </SettingRow>
                <SaveBar
                  dirty={studioDirty}
                  isPending={updateMutation.isPending}
                  onSave={handleSaveStudio}
                />
              </>
            )}
          </CardContent>
        </Card>

        {/* ---- Accessibility Card ---- */}
        <Card className="border-border bg-card/50">
          <CardHeader>
            <div className="flex items-center gap-2">
              <Accessibility className="w-4 h-4 text-primary" />
              <CardTitle>Accessibility</CardTitle>
            </div>
            <CardDescription>
              Options to improve readability and reduce visual strain.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            {isLoading ? (
              <Loader2 className="w-5 h-5 animate-spin text-primary" />
            ) : (
              <>
                <SettingRow label="Reduce Motion" description="Disable animations and transitions.">
                  <Switch
                    checked={reduceMotion}
                    onCheckedChange={(v) => {
                      setReduceMotion(v);
                      setAccessibilityDirty(true);
                    }}
                  />
                </SettingRow>
                <SettingRow
                  label="High Contrast"
                  description="Increase color contrast for better legibility."
                >
                  <Switch
                    checked={highContrast}
                    onCheckedChange={(v) => {
                      setHighContrast(v);
                      setAccessibilityDirty(true);
                    }}
                  />
                </SettingRow>
                <SettingRow
                  label="Dyslexia-Friendly Font"
                  description="Switch the app font to OpenDyslexic."
                >
                  <Switch
                    checked={dyslexiaFont}
                    onCheckedChange={(v) => {
                      setDyslexiaFont(v);
                      setAccessibilityDirty(true);
                    }}
                  />
                </SettingRow>
                <SaveBar
                  dirty={accessibilityDirty}
                  isPending={updateMutation.isPending}
                  onSave={handleSaveAccessibility}
                />
              </>
            )}
          </CardContent>
        </Card>

        {/* ---- Keyboard Shortcuts Card ---- */}
        <Card className="border-border bg-card/50">
          <CardHeader>
            <div className="flex items-center gap-2">
              <Keyboard className="w-4 h-4 text-primary" />
              <CardTitle>Keyboard Shortcuts</CardTitle>
            </div>
            <CardDescription>
              Customize key bindings for common actions. Click "Change" on any row, then press your
              desired combo.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            {isLoading ? (
              <Loader2 className="w-5 h-5 animate-spin text-primary" />
            ) : (
              <>
                <KeyboardShortcutsEditor
                  value={localOverrides}
                  onChange={(next) => {
                    setLocalOverrides(next);
                    setKeyboardDirty(true);
                  }}
                />
                <SaveBar
                  dirty={keyboardDirty}
                  isPending={updateMutation.isPending}
                  onSave={handleSaveKeyboard}
                />
              </>
            )}
          </CardContent>
        </Card>

        {/* ---- Suno Card ---- */}
        <Card className="border-border bg-card/50">
          <CardHeader>
            <div className="flex items-center gap-2">
              <Music2 className="w-4 h-4 text-primary" />
              <CardTitle>Suno</CardTitle>
            </div>
            <CardDescription>Settings specific to your Suno workflow.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            {isLoading ? (
              <Loader2 className="w-5 h-5 animate-spin text-primary" />
            ) : (
              <>
                <div className="space-y-2 max-w-lg">
                  <Label className="text-sm font-medium">Suno Profile URL</Label>
                  <p className="text-xs text-muted-foreground">
                    Save your Suno profile link for quick access. Paste your full profile URL (e.g.{" "}
                    <span className="font-mono">https://suno.com/@username</span>).
                  </p>
                  <div className="flex gap-2">
                    <Input
                      value={sunoProfileUrl}
                      onChange={(e) => {
                        setSunoProfileUrl(e.target.value);
                        setSunoDirty(true);
                      }}
                      placeholder="https://suno.com/@username"
                      className="bg-background flex-1"
                    />
                    {sunoProfileUrl.trim() && (
                      <a
                        href={sunoProfileUrl.trim()}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-3 py-2 text-xs rounded-md border border-border bg-background hover:bg-accent hover:text-accent-foreground transition-colors shrink-0"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        Open
                      </a>
                    )}
                  </div>
                </div>

                <SettingRow
                  label="Instrumental Mode"
                  description="Skip lyric generation by default and focus entirely on style keywords and mood descriptions — ideal for background music or Suno's instrumental tracks."
                >
                  <Switch
                    checked={defaultInstrumental}
                    onCheckedChange={(v) => {
                      setDefaultInstrumental(v);
                      setSunoDirty(true);
                    }}
                  />
                </SettingRow>

                <SaveBar
                  dirty={sunoDirty}
                  isPending={updateMutation.isPending}
                  onSave={handleSaveSuno}
                />
              </>
            )}
          </CardContent>
        </Card>

        {/* ---- Export Your Data Card ---- */}
        <Card className="border-border bg-card/50">
          <CardHeader>
            <div className="flex items-center gap-2">
              <Archive className="w-4 h-4 text-primary" />
              <CardTitle>Export Your Data</CardTitle>
            </div>
            <CardDescription>
              Download a copy of your content. Each section produces one or more ZIP files — you can
              download them individually or all at once.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-4 sm:grid-cols-2">
              {/* My Data */}
              <div className="rounded-lg border border-border bg-background/40 p-4 space-y-3">
                <div>
                  <p className="text-sm font-medium">My Data</p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Songs, ideas, settings and account summary. API keys are never exported.
                  </p>
                </div>
                <ExportDownloadList
                  manifestUrl="/api/export/data/manifest"
                  partUrl={(partId) => `/api/export/data/part/${partId}`}
                  filenamePrefix="lyric-loom-data"
                  emptyMessage="No songs or ideas saved yet."
                />
              </div>

              {/* Cover Art */}
              <div className="rounded-lg border border-border bg-background/40 p-4 space-y-3">
                <div>
                  <p className="text-sm font-medium">Cover Art</p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    All your generated and uploaded cover images, batched into ZIP files of up to 50
                    images each.
                  </p>
                </div>
                <ExportDownloadList
                  manifestUrl="/api/export/cover-art/manifest"
                  partUrl={(partId) => `/api/export/cover-art/part/${partId}`}
                  filenamePrefix="lyric-loom-cover-art"
                  emptyMessage="No cover art saved yet."
                />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* ---- Account Card ---- */}
        <Card className="border-border bg-card/50">
          <CardHeader>
            <CardTitle>Account</CardTitle>
            <CardDescription>Sign out of your Lyric Loom session.</CardDescription>
          </CardHeader>
          <CardContent>
            <Button
              variant="outline"
              className="gap-2 border-destructive/30 text-destructive hover:bg-destructive/10 hover:text-destructive"
              onClick={handleSignOut}
            >
              <LogOut className="w-4 h-4" />
              Sign Out
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export default SettingsPage;
