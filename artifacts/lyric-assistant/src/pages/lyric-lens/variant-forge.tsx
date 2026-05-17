import { useState, useCallback, useMemo, useEffect, useRef } from "react";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { useAnnouncer } from "@/hooks/use-announcer";
import { useCyclingPhrase } from "@/hooks/use-cycling-phrase";
import { LOADING_PHRASES } from "@/lib/loading-phrases";
import { useLocation } from "wouter";
import {
  GitBranch,
  Wand2,
  Loader2,
  Check,
  Copy,
  Send,
  BookmarkPlus,
  RefreshCw,
  AlertCircle,
  AlertTriangle,
  DownloadCloud,
  X,
  Microscope,
  Sparkles,
  Lock,
  LockOpen,
  Music,
  ChevronDown,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { computeRhymeSchemePreservation, detectRhymeScheme } from "@/lib/rhyme-phoneme-utils";
import { inferGenres, type Genre } from "@/lib/rhyme-engine";
import { useToast } from "@/hooks/use-toast";
import { useRateLimit } from "@/contexts/RateLimitContext";
import {
  isQuotaExceededError,
  extractQuotaExceededDetail,
  type QuotaExceededDetail,
} from "@/lib/ai-error";
import { QuotaExceededBanner } from "@/components/quota-exceeded-banner";
import {
  useSaveSong,
  useGenerateVariants,
  useCreateBranch,
  getListBranchesQueryKey,
} from "@workspace/api-client-react";
import type { VariantCard, VariantForgeRequestFlavorIdsItem } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { getListSongsQueryKey } from "@workspace/api-client-react";

const VARIANT_FORGE_LOAD_KEY = "lyric-loom-variant-forge-load";
const VARIANT_FORGE_SECTION_KEY = "lyric-loom-variant-forge-section";
const VARIANT_FORGE_GENRE_OVERRIDE_KEY = "lyric-loom-variant-forge-genre-override";

const ALL_GENRES: Genre[] = [
  "hip-hop",
  "country",
  "folk",
  "pop",
  "r&b",
  "rock",
  "reggaeton",
  "k-pop",
  "jazz",
  "blues",
  "edm",
];

function formatGenreLabel(g: Genre | "auto"): string {
  if (g === "auto") return "Auto";
  if (g === "r&b") return "R&B";
  if (g === "k-pop") return "K-pop";
  if (g === "edm") return "EDM";
  if (g === "hip-hop") return "Hip-hop";
  return g.charAt(0).toUpperCase() + g.slice(1);
}

const LENS_LOAD_KEY = "lyric-loom-lens-load";
// Shared fallback key — Variant Forge writes here so newly-opened Studio tabs
// can pick it up. Already-open Studio tabs receive the data via BroadcastChannel.
const AUTO_SAVE_KEY = "lyric-loom-autosave";
const VARIANT_FORGE_STATE_KEY = "lyric-loom-variant-forge-state";
const STUDIO_SYNC_CHANNEL = "lyric-loom-studio-sync";
const SCHEME_LOCK_THRESHOLD = 0.7;

// Read the raw autosave JSON from localStorage. Prefers the tab-scoped key
// that Studio writes (so same-tab navigation sees the latest edits) and falls
// back to the shared key written by Variant Forge's "Send to Studio" action.
function readAutoSaveRaw(): string | null {
  try {
    const tabId = sessionStorage.getItem("lyric-loom-tab-id");
    if (tabId) {
      const tabRaw = localStorage.getItem(`lyric-loom-autosave-${tabId}`);
      if (tabRaw) return tabRaw;
    }
    return localStorage.getItem(AUTO_SAVE_KEY);
  } catch {
    return null;
  }
}

interface FlavorDef {
  id: string;
  label: string;
  color: string;
}

interface FlavorGroup {
  key: string;
  label: string;
  headerColor: string;
  flavors: FlavorDef[];
}

const FLAVOR_GROUPS: FlavorGroup[] = [
  {
    key: "tone",
    label: "Tone & Mood",
    headerColor: "text-rose-400",
    flavors: [
      {
        id: "darker",
        label: "Darker",
        color: "bg-rose-500/20 text-rose-300 border-rose-500/30",
      },
      {
        id: "vulnerable",
        label: "More Vulnerable",
        color: "bg-rose-500/20 text-rose-300 border-rose-500/30",
      },
      {
        id: "anthemic",
        label: "Anthemic",
        color: "bg-violet-500/20 text-violet-300 border-violet-500/30",
      },
      {
        id: "hopeful",
        label: "Hopeful",
        color: "bg-violet-500/20 text-violet-300 border-violet-500/30",
      },
      {
        id: "melancholic",
        label: "Melancholic",
        color: "bg-rose-500/20 text-rose-300 border-rose-500/30",
      },
      {
        id: "defiant",
        label: "Defiant",
        color: "bg-violet-500/20 text-violet-300 border-violet-500/30",
      },
      {
        id: "nostalgic",
        label: "Nostalgic",
        color: "bg-rose-500/20 text-rose-300 border-rose-500/30",
      },
      {
        id: "ironic",
        label: "Ironic",
        color: "bg-violet-500/20 text-violet-300 border-violet-500/30",
      },
      {
        id: "dreamy",
        label: "Dreamy",
        color: "bg-violet-500/20 text-violet-300 border-violet-500/30",
      },
      {
        id: "urgent",
        label: "Urgent",
        color: "bg-rose-500/20 text-rose-300 border-rose-500/30",
      },
      {
        id: "serene",
        label: "Serene",
        color: "bg-violet-500/20 text-violet-300 border-violet-500/30",
      },
      {
        id: "bittersweet",
        label: "Bittersweet",
        color: "bg-rose-500/20 text-rose-300 border-rose-500/30",
      },
      {
        id: "furious",
        label: "Furious",
        color: "bg-rose-500/20 text-rose-300 border-rose-500/30",
      },
    ],
  },
  {
    key: "style",
    label: "Style & Craft",
    headerColor: "text-amber-400",
    flavors: [
      {
        id: "metaphorical",
        label: "More Metaphorical",
        color: "bg-amber-500/20 text-amber-300 border-amber-500/30",
      },
      {
        id: "catchier",
        label: "Catchier Hook",
        color: "bg-amber-500/20 text-amber-300 border-amber-500/30",
      },
      {
        id: "concise",
        label: "More Concise",
        color: "bg-yellow-500/20 text-yellow-300 border-yellow-500/30",
      },
      {
        id: "poetic",
        label: "More Poetic",
        color: "bg-amber-500/20 text-amber-300 border-amber-500/30",
      },
      {
        id: "conversational",
        label: "Conversational",
        color: "bg-yellow-500/20 text-yellow-300 border-yellow-500/30",
      },
      {
        id: "storytelling",
        label: "Storytelling",
        color: "bg-amber-500/20 text-amber-300 border-amber-500/30",
      },
      {
        id: "stream_of_consciousness",
        label: "Stream of Consciousness",
        color: "bg-yellow-500/20 text-yellow-300 border-yellow-500/30",
      },
      {
        id: "minimalist",
        label: "Minimalist",
        color: "bg-yellow-500/20 text-yellow-300 border-yellow-500/30",
      },
      {
        id: "maximalist",
        label: "Maximalist",
        color: "bg-amber-500/20 text-amber-300 border-amber-500/30",
      },
      {
        id: "repetition_driven",
        label: "Repetition-Driven",
        color: "bg-amber-500/20 text-amber-300 border-amber-500/30",
      },
      {
        id: "question_driven",
        label: "Question-Driven",
        color: "bg-yellow-500/20 text-yellow-300 border-yellow-500/30",
      },
      {
        id: "second_person",
        label: "Second Person",
        color: "bg-amber-500/20 text-amber-300 border-amber-500/30",
      },
      {
        id: "first_person_plural",
        label: "First-Person Plural (We)",
        color: "bg-yellow-500/20 text-yellow-300 border-yellow-500/30",
      },
    ],
  },
  {
    key: "genre",
    label: "Genre",
    headerColor: "text-blue-400",
    flavors: [
      {
        id: "hiphop_flow",
        label: "Hip-Hop Flow",
        color: "bg-blue-500/20 text-blue-300 border-blue-500/30",
      },
      {
        id: "country_storytelling",
        label: "Country Storytelling",
        color: "bg-indigo-500/20 text-indigo-300 border-indigo-500/30",
      },
      {
        id: "gospel",
        label: "Gospel",
        color: "bg-blue-500/20 text-blue-300 border-blue-500/30",
      },
      {
        id: "blues",
        label: "Blues",
        color: "bg-indigo-500/20 text-indigo-300 border-indigo-500/30",
      },
      {
        id: "indie_folk",
        label: "Indie Folk",
        color: "bg-blue-500/20 text-blue-300 border-blue-500/30",
      },
      {
        id: "rnb_smooth",
        label: "R&B Smooth",
        color: "bg-indigo-500/20 text-indigo-300 border-indigo-500/30",
      },
      {
        id: "punk",
        label: "Punk",
        color: "bg-blue-500/20 text-blue-300 border-blue-500/30",
      },
      {
        id: "pop_polish",
        label: "Pop Polish",
        color: "bg-indigo-500/20 text-indigo-300 border-indigo-500/30",
      },
      {
        id: "jazz_phrasing",
        label: "Jazz Phrasing",
        color: "bg-blue-500/20 text-blue-300 border-blue-500/30",
      },
      {
        id: "reggae_rhythm",
        label: "Reggae Rhythm",
        color: "bg-indigo-500/20 text-indigo-300 border-indigo-500/30",
      },
    ],
  },
  {
    key: "imagery",
    label: "Imagery",
    headerColor: "text-emerald-400",
    flavors: [
      {
        id: "nature_infused",
        label: "Nature-Infused",
        color: "bg-emerald-500/20 text-emerald-300 border-emerald-500/30",
      },
      {
        id: "urban_landscape",
        label: "Urban Landscape",
        color: "bg-teal-500/20 text-teal-300 border-teal-500/30",
      },
      {
        id: "body_centered",
        label: "Body-Centered",
        color: "bg-emerald-500/20 text-emerald-300 border-emerald-500/30",
      },
      {
        id: "celestial",
        label: "Celestial",
        color: "bg-teal-500/20 text-teal-300 border-teal-500/30",
      },
      {
        id: "seasonal",
        label: "Seasonal",
        color: "bg-emerald-500/20 text-emerald-300 border-emerald-500/30",
      },
      {
        id: "color_palette",
        label: "Color Palette",
        color: "bg-teal-500/20 text-teal-300 border-teal-500/30",
      },
      {
        id: "sound_focused",
        label: "Sound-Focused",
        color: "bg-emerald-500/20 text-emerald-300 border-emerald-500/30",
      },
      {
        id: "tactile",
        label: "Tactile",
        color: "bg-teal-500/20 text-teal-300 border-teal-500/30",
      },
      {
        id: "taste_metaphor",
        label: "Taste & Food Metaphor",
        color: "bg-emerald-500/20 text-emerald-300 border-emerald-500/30",
      },
      {
        id: "architectural",
        label: "Architectural",
        color: "bg-teal-500/20 text-teal-300 border-teal-500/30",
      },
    ],
  },
  {
    key: "structure",
    label: "Structure",
    headerColor: "text-orange-400",
    flavors: [
      {
        id: "extended_metaphor",
        label: "Extended Metaphor",
        color: "bg-orange-500/20 text-orange-300 border-orange-500/30",
      },
      {
        id: "call_and_response",
        label: "Call & Response",
        color: "bg-slate-500/20 text-slate-300 border-slate-500/30",
      },
      {
        id: "cinematic",
        label: "Cinematic",
        color: "bg-orange-500/20 text-orange-300 border-orange-500/30",
      },
      {
        id: "letter_format",
        label: "Letter Format",
        color: "bg-slate-500/20 text-slate-300 border-slate-500/30",
      },
      {
        id: "manifesto",
        label: "Manifesto",
        color: "bg-orange-500/20 text-orange-300 border-orange-500/30",
      },
      {
        id: "prayer",
        label: "Prayer",
        color: "bg-slate-500/20 text-slate-300 border-slate-500/30",
      },
      {
        id: "apology",
        label: "Apology",
        color: "bg-orange-500/20 text-orange-300 border-orange-500/30",
      },
      {
        id: "celebration",
        label: "Celebration",
        color: "bg-orange-500/20 text-orange-300 border-orange-500/30",
      },
      {
        id: "lament",
        label: "Lament",
        color: "bg-slate-500/20 text-slate-300 border-slate-500/30",
      },
      {
        id: "riddle",
        label: "Riddle",
        color: "bg-slate-500/20 text-slate-300 border-slate-500/30",
      },
    ],
  },
];

const ALL_FLAVORS: FlavorDef[] = FLAVOR_GROUPS.flatMap((g) => g.flavors);

const FLAVOR_COLORS: Record<string, string> = {
  ...Object.fromEntries(ALL_FLAVORS.map((f) => [f.id, f.color])),
  custom: "bg-fuchsia-500/20 text-fuchsia-300 border-fuchsia-500/30",
};

interface PersistedForgeState {
  inputText: string;
  selectedFlavorIds: string[];
  customFlavor: string;
  variants: VariantCard[];
  checkedLines: Record<string, number[]>;
  hasGenerated: boolean;
  schemeLocked: boolean;
  genreOverride?: Genre | "auto";
}

function readOriginSongId(): number | null {
  try {
    const raw = sessionStorage.getItem(LENS_LOAD_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { id?: number };
    return parsed.id ?? null;
  } catch {
    return null;
  }
}

function readSectionLabel(): string | null {
  try {
    return sessionStorage.getItem(VARIANT_FORGE_SECTION_KEY) || null;
  } catch {
    return null;
  }
}

function getForgeStateKey(songId: number | null, section: string | null): string {
  if (songId != null && section) {
    const safeSection = section.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 40);
    return `${VARIANT_FORGE_STATE_KEY}-${songId}-${safeSection}`;
  }
  if (songId != null) {
    return `${VARIANT_FORGE_STATE_KEY}-${songId}`;
  }
  return VARIANT_FORGE_STATE_KEY;
}

function computeForgeKey(): string {
  return getForgeStateKey(readOriginSongId(), readSectionLabel());
}

function saveForgeState(state: PersistedForgeState, key: string): void {
  try {
    sessionStorage.setItem(key, JSON.stringify(state));
  } catch {}
}

function loadForgeState(key: string): PersistedForgeState | null {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as PersistedForgeState;
  } catch {
    return null;
  }
}

function clearForgeState(key: string): void {
  try {
    sessionStorage.removeItem(key);
  } catch {}
}

function readSessionStorage(key: string): string {
  try {
    return sessionStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}

function readStyleKeywordsFromSession(): string[] {
  try {
    const raw = readAutoSaveRaw();
    if (!raw) return [];
    const parsed = JSON.parse(raw) as { outputs?: { keywordStyles?: string } };
    const kw = parsed.outputs?.keywordStyles ?? "";
    return kw
      .split(",")
      .map((k) => k.trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

function readCurrentLyricsFromSession(): string {
  try {
    // Prefer tab-scoped key (same tab navigation) then the shared key (cross-tab fallback)
    const raw = readAutoSaveRaw();
    if (!raw) return "";
    const parsed = JSON.parse(raw) as { outputs?: { lyrics?: string } };
    return parsed.outputs?.lyrics ?? "";
  } catch {
    return "";
  }
}

function diffWords(original: string, variant: string): Array<{ text: string; changed: boolean }> {
  const origWords = original.split(/(\s+)/);
  const varWords = variant.split(/(\s+)/);
  const origSet = new Set(origWords.map((w) => w.toLowerCase().replace(/[^a-z]/g, "")));
  return varWords.map((word) => {
    const clean = word.toLowerCase().replace(/[^a-z]/g, "");
    const changed = clean.length > 0 && !origSet.has(clean);
    return { text: word, changed };
  });
}

function MetricBadge({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className={`flex flex-col items-center px-2 py-1 rounded border text-center ${color}`}>
      <span className="text-[10px] font-medium uppercase tracking-wider opacity-70 leading-none mb-0.5">
        {label}
      </span>
      <span className="text-sm font-bold leading-none">{value}</span>
    </div>
  );
}

function SkeletonCard() {
  return (
    <div className="rounded-xl border border-border bg-card/50 p-4 space-y-3 animate-pulse">
      <div className="flex items-center gap-2">
        <div className="h-5 w-28 bg-white/10 rounded-full" />
      </div>
      <div className="space-y-1.5">
        {Array.from({ length: 6 }, (_, i) => (
          <div
            key={i}
            className={`h-3.5 bg-white/10 rounded ${i % 3 === 2 ? "w-3/4" : "w-full"}`}
          />
        ))}
      </div>
      <div className="flex gap-2 pt-1">
        <div className="h-6 w-14 bg-white/10 rounded" />
        <div className="h-6 w-14 bg-white/10 rounded" />
        <div className="h-6 w-14 bg-white/10 rounded" />
      </div>
    </div>
  );
}

export function VariantForgePage() {
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const rateLimit = useRateLimit();
  const queryClient = useQueryClient();
  const { announce, liveRegionProps } = useAnnouncer();

  // Freeze the per-section storage key at first mount, BEFORE the sectionLabel
  // useState initializer removes the session-storage section key. This ensures
  // the key is scoped to the exact song+section the user navigated from.
  const forgeKeyRef = useRef<string>(computeForgeKey());

  const [originSongId] = useState<number | null>(() => readOriginSongId());

  const [inputText, setInputText] = useState<string>(() => {
    const persisted = loadForgeState(forgeKeyRef.current);
    if (persisted) return persisted.inputText;
    return readSessionStorage(VARIANT_FORGE_LOAD_KEY);
  });
  const [sectionLabel, setSectionLabel] = useState<string>(() => {
    try {
      const label = sessionStorage.getItem(VARIANT_FORGE_SECTION_KEY) ?? "";
      if (label) sessionStorage.removeItem(VARIANT_FORGE_SECTION_KEY);
      return label;
    } catch {
      return "";
    }
  });
  const [selectedFlavorIds, setSelectedFlavorIds] = useState<Set<string>>(() => {
    const persisted = loadForgeState(forgeKeyRef.current);
    if (persisted) return new Set(persisted.selectedFlavorIds);
    return new Set(ALL_FLAVORS.map((f) => f.id));
  });
  const [customFlavor, setCustomFlavor] = useState<string>(() => {
    const persisted = loadForgeState(forgeKeyRef.current);
    return persisted?.customFlavor ?? "";
  });
  const [variants, setVariants] = useState<VariantCard[]>(() => {
    const persisted = loadForgeState(forgeKeyRef.current);
    return persisted?.variants ?? [];
  });
  const [checkedLines, setCheckedLines] = useState<Record<string, Set<number>>>(() => {
    const persisted = loadForgeState(forgeKeyRef.current);
    if (!persisted) return {};
    return Object.fromEntries(
      Object.entries(persisted.checkedLines).map(([k, v]) => [k, new Set(v)]),
    );
  });
  const [savingFlavor, setSavingFlavor] = useState<string | null>(null);
  const [copiedMerge, setCopiedMerge] = useState(false);
  const [hasGenerated, setHasGenerated] = useState<boolean>(() => {
    const persisted = loadForgeState(forgeKeyRef.current);
    return persisted?.hasGenerated ?? false;
  });
  const [schemeLocked, setSchemeLocked] = useState<boolean>(() => {
    const persisted = loadForgeState(forgeKeyRef.current);
    return persisted?.schemeLocked ?? false;
  });
  const [partialFailure, setPartialFailure] = useState(false);
  const [fallbackModel, setFallbackModel] = useState<string | null>(null);
  const [quotaExceeded, setQuotaExceeded] = useState<QuotaExceededDetail | null>(null);
  const [genreOverride, setGenreOverride] = useState<Genre | "auto">(() => {
    const persisted = loadForgeState(forgeKeyRef.current);
    return persisted?.genreOverride ?? "auto";
  });
  const [genreDropdownOpen, setGenreDropdownOpen] = useState(false);
  const genreDropdownRef = useRef<HTMLDivElement>(null);

  // Variant Forge dirty tracking — guard navigation when the user has either
  // edited the input lyrics away from what was loaded or already generated
  // variants they haven't merged back into Studio. Baseline is the input
  // text at mount and is reset by explicit Clear and Load-from-Session;
  // any drift from the baseline (including deletions to "") counts as dirty.
  const inputBaselineRef = useRef<string>(inputText);
  useUnsavedChangesGuard(hasGenerated || inputText !== inputBaselineRef.current, "Variant Forge");

  const styleKeywords = useMemo(() => readStyleKeywordsFromSession(), []);
  const detectedGenres = useMemo(() => inferGenres(styleKeywords), [styleKeywords]);

  useEffect(() => {
    saveForgeState(
      {
        inputText,
        selectedFlavorIds: [...selectedFlavorIds],
        customFlavor,
        variants,
        checkedLines: Object.fromEntries(Object.entries(checkedLines).map(([k, v]) => [k, [...v]])),
        hasGenerated,
        schemeLocked,
        genreOverride,
      },
      forgeKeyRef.current,
    );
  }, [
    inputText,
    selectedFlavorIds,
    customFlavor,
    variants,
    checkedLines,
    hasGenerated,
    schemeLocked,
    genreOverride,
  ]);

  const handleClear = () => {
    clearForgeState(forgeKeyRef.current);
    setInputText("");
    setSectionLabel("");
    setSelectedFlavorIds(new Set(ALL_FLAVORS.map((f) => f.id)));
    setCustomFlavor("");
    setVariants([]);
    setCheckedLines({});
    setHasGenerated(false);
    setPartialFailure(false);
    setQuotaExceeded(null);
    setSchemeLocked(false);
    setGenreOverride("auto");
    inputBaselineRef.current = "";
  };

  const originalLines = useMemo(() => inputText.split("\n"), [inputText]);

  const {
    mutate: generateVariants,
    isPending: isGenerating,
    error: generateError,
    reset: resetGenerateError,
  } = useGenerateVariants({
    mutation: {
      onSuccess: (data) => {
        const generated = data.variants ?? [];
        setVariants(generated);
        setCheckedLines({});
        setHasGenerated(true);
        setPartialFailure(data.partialFailure ?? false);
        setFallbackModel(data.fallbackModel ?? null);
        announce(generated.length === 1 ? "1 variant ready" : `${generated.length} variants ready`);
      },
      onError: (err) => {
        const rate = rateLimit.tripFromError(err);
        if (rate) {
          toast({
            title: "Rate limited",
            description: `Too many AI requests — retry in ${rate.retryAfterSeconds}s.`,
            variant: "destructive",
          });
        } else if (isQuotaExceededError(err)) {
          setQuotaExceeded(extractQuotaExceededDetail(err));
        } else {
          toast({
            title: "Variant generation failed",
            description: err instanceof Error ? err.message : "Unknown error",
            variant: "destructive",
          });
        }
      },
    },
  });

  const { mutate: saveSong } = useSaveSong({
    mutation: {
      onSuccess: (_, variables) => {
        queryClient.invalidateQueries({ queryKey: getListSongsQueryKey() });
        toast({ title: `Saved "${variables.data.songTitle}"` });
        setSavingFlavor(null);
      },
      onError: () => {
        toast({ title: "Save failed", variant: "destructive" });
        setSavingFlavor(null);
      },
    },
  });

  const { mutate: createBranch } = useCreateBranch({
    mutation: {
      onSuccess: (data) => {
        if (originSongId != null) {
          queryClient.invalidateQueries({ queryKey: getListBranchesQueryKey(originSongId) });
        }
        toast({ title: `Branch created: ${data.branch.name}` });
        setSavingFlavor(null);
      },
      onError: () => {
        toast({ title: "Branch creation failed", variant: "destructive" });
        setSavingFlavor(null);
      },
    },
  });

  const handleLoadFromSession = () => {
    const lyrics = readCurrentLyricsFromSession();
    if (lyrics.trim()) {
      setInputText(lyrics);
      setSectionLabel("");
      setVariants([]);
      setHasGenerated(false);
      // Loaded lyrics are the new "clean" baseline — without this, the page
      // would immediately appear dirty just because the input changed.
      inputBaselineRef.current = lyrics;
    } else {
      toast({ title: "No lyrics found in Studio Session", variant: "destructive" });
    }
  };

  // At least one flavor (preset or custom) must be active before forging.
  const hasCustom = customFlavor.trim().length > 0;
  const canForge = hasCustom || selectedFlavorIds.size > 0;

  const handleForge = () => {
    if (!inputText.trim()) {
      toast({ title: "Please paste or load lyrics first", variant: "destructive" });
      return;
    }
    if (!canForge) {
      toast({
        title: "Select at least one flavor or enter a custom transformation",
        variant: "destructive",
      });
      return;
    }
    setQuotaExceeded(null);
    const lines = inputText.split("\n");
    // Only send preset flavorIds when some are selected; omit the field entirely
    // if the user is running custom-only (backend will use its default set otherwise,
    // but that is intentionally avoided by passing an empty array — instead we rely
    // on the backend's fallback only when flavorIds is omitted altogether).
    const flavorIds = [...selectedFlavorIds] as VariantForgeRequestFlavorIdsItem[];
    const activeGenre = genreOverride !== "auto" ? genreOverride : (detectedGenres[0] ?? null);
    generateVariants({
      data: {
        lines,
        ...(flavorIds.length > 0 ? { flavorIds } : {}),
        ...(hasCustom ? { customFlavor: customFlavor.trim() } : {}),
        ...(schemeLocked && detectedScheme ? { lockedScheme: detectedScheme } : {}),
        ...(activeGenre ? { genreHint: activeGenre } : {}),
      },
    });
  };

  const toggleFlavor = (id: string) => {
    setSelectedFlavorIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        // Allow deselecting down to 0 if a custom flavor is active
        if (next.size > 1 || hasCustom) next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const toggleGroupAll = (groupFlavors: FlavorDef[]) => {
    setSelectedFlavorIds((prev) => {
      const next = new Set(prev);
      const groupIds = groupFlavors.map((f) => f.id);
      const allSelected = groupIds.every((id) => next.has(id));
      if (allSelected) {
        // Deselect group — allow down to 0 if custom is active, otherwise keep 1
        const remaining = [...next].filter((id) => !groupIds.includes(id));
        if (remaining.length === 0 && !hasCustom) return prev;
        groupIds.forEach((id) => next.delete(id));
      } else {
        groupIds.forEach((id) => next.add(id));
      }
      return next;
    });
  };

  const toggleLine = (flavorId: string, lineIdx: number) => {
    setCheckedLines((prev) => {
      const next = { ...prev };
      if (!next[flavorId]) next[flavorId] = new Set();
      else next[flavorId] = new Set(next[flavorId]);
      if (next[flavorId]!.has(lineIdx)) {
        next[flavorId]!.delete(lineIdx);
      } else {
        next[flavorId]!.add(lineIdx);
      }
      return next;
    });
  };

  const toggleSelectAll = (flavorId: string, lines: string[]) => {
    setCheckedLines((prev) => {
      const existing = prev[flavorId];
      const allSelected = existing && existing.size === lines.length;
      const next = { ...prev };
      if (allSelected) {
        next[flavorId] = new Set();
      } else {
        next[flavorId] = new Set(lines.map((_, i) => i));
      }
      return next;
    });
  };

  const mergedLines = useMemo(() => {
    if (variants.length === 0) return originalLines;
    return originalLines.map((origLine, lineIdx) => {
      for (const variant of variants) {
        const flavorChecked = checkedLines[variant.flavorId];
        if (flavorChecked?.has(lineIdx)) {
          return variant.lines[lineIdx] ?? origLine;
        }
      }
      return origLine;
    });
  }, [originalLines, variants, checkedLines]);

  const mergedText = mergedLines.join("\n");
  const hasAnyChecked = Object.values(checkedLines).some((s) => s.size > 0);

  const schemePreservationMap = useMemo(() => {
    const map: Record<string, number> = {};
    for (const variant of variants) {
      map[variant.flavorId] = computeRhymeSchemePreservation(originalLines, variant.lines);
    }
    return map;
  }, [variants, originalLines]);

  const detectedScheme = useMemo(() => detectRhymeScheme(originalLines), [originalLines]);

  useEffect(() => {
    if (!genreDropdownOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setGenreDropdownOpen(false);
    };
    const handleClick = (e: MouseEvent) => {
      if (genreDropdownRef.current && !genreDropdownRef.current.contains(e.target as Node)) {
        setGenreDropdownOpen(false);
      }
    };
    document.addEventListener("keydown", handleKey);
    document.addEventListener("mousedown", handleClick);
    return () => {
      document.removeEventListener("keydown", handleKey);
      document.removeEventListener("mousedown", handleClick);
    };
  }, [genreDropdownOpen]);

  const schemeHasRhymes = useMemo(() => {
    if (!detectedScheme) return false;
    const counts: Record<string, number> = {};
    for (const c of detectedScheme) {
      counts[c] = (counts[c] ?? 0) + 1;
    }
    return Object.values(counts).some((n) => n > 1);
  }, [detectedScheme]);

  const displayedVariants = useMemo(() => {
    if (!schemeLocked || variants.length === 0) return variants;
    const passing = variants.filter(
      (v) => (schemePreservationMap[v.flavorId] ?? 1) >= SCHEME_LOCK_THRESHOLD,
    );
    const failing = variants.filter(
      (v) => (schemePreservationMap[v.flavorId] ?? 1) < SCHEME_LOCK_THRESHOLD,
    );
    return [...passing, ...failing];
  }, [variants, schemeLocked, schemePreservationMap]);

  const handleCopyMerged = () => {
    navigator.clipboard.writeText(mergedText);
    setCopiedMerge(true);
    setTimeout(() => setCopiedMerge(false), 2000);
  };

  const handleSendToStudio = () => {
    // Write to localStorage as a fallback for tabs opened after this action
    try {
      const raw = localStorage.getItem(AUTO_SAVE_KEY);
      const existing = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
      const outputs = (existing.outputs as Record<string, unknown>) ?? {};
      outputs.lyrics = mergedText;
      existing.outputs = outputs;
      localStorage.setItem(AUTO_SAVE_KEY, JSON.stringify(existing));
    } catch {
      try {
        localStorage.setItem(AUTO_SAVE_KEY, JSON.stringify({ outputs: { lyrics: mergedText } }));
      } catch {}
    }
    // Notify already-open Studio tabs immediately. Include the current tab's
    // ID (if available) so only the Studio session that navigated to Variant
    // Forge receives the update — other open Studio tabs keep their own drafts.
    try {
      const tabId = (() => {
        try {
          return sessionStorage.getItem("lyric-loom-tab-id");
        } catch {
          return null;
        }
      })();
      const ch = new BroadcastChannel(STUDIO_SYNC_CHANNEL);
      ch.postMessage({ lyrics: mergedText, ...(tabId ? { targetTabId: tabId } : {}) });
      ch.close();
    } catch {}
    navigate("/studio");
  };

  const handleSendToLyricLens = () => {
    try {
      sessionStorage.setItem(LENS_LOAD_KEY, mergedText);
    } catch {}
    navigate("/lyric-lens");
  };

  const handleSaveAsBranch = useCallback(
    (variant: VariantCard, songTitle?: string) => {
      const variantLyrics = variant.lines.join("\n");
      setSavingFlavor(variant.flavorId);
      if (originSongId != null) {
        createBranch({
          songId: originSongId,
          data: { name: `Variant — ${variant.flavorName}`, lyrics: variantLyrics },
        });
      } else {
        const branchTitle = `${songTitle ?? "Untitled"} — ${variant.flavorName}`;
        saveSong({
          data: {
            songTitle: branchTitle,
            lyrics: variantLyrics,
            keywordStyles: "",
            styleDescription: "",
            notes: `Variant Forge branch: ${variant.flavorName}`,
            excludeStyles: "",
          },
        });
      }
    },
    [originSongId, createBranch, saveSong],
  );

  const guessedTitle = useMemo(() => {
    try {
      // Prefer tab-scoped key (same tab navigation) then the shared key (cross-tab fallback)
      const raw = readAutoSaveRaw();
      if (!raw) return "";
      const parsed = JSON.parse(raw) as { outputs?: { songTitle?: string } };
      return parsed.outputs?.songTitle?.split("\n")[0] ?? "";
    } catch {
      return "";
    }
  }, []);

  const retryable = !isGenerating && hasGenerated;
  const { phrase: generatingPhrase, visible: generatingPhraseVisible } = useCyclingPhrase(
    LOADING_PHRASES,
    2500,
    isGenerating,
  );

  const skeletonCount = selectedFlavorIds.size + (hasCustom ? 1 : 0);

  return (
    <div className="flex flex-col h-full bg-background overflow-hidden">
      {/* Screen reader live region */}
      <div {...liveRegionProps} data-testid="variant-forge-live-region" />
      {/* Header */}
      <div className="shrink-0 px-4 pt-5 pb-3 border-b border-border">
        <div className="max-w-6xl mx-auto space-y-0.5">
          <h1 className="text-lg font-bold flex items-center gap-2">
            <GitBranch className="w-5 h-5 text-primary" />
            <span className="text-primary">Variant Forge</span>
          </h1>
          <p className="text-xs text-muted-foreground">
            Generate creative transformations of your lyrics across 56 flavors — cherry-pick lines
            and merge them into a refined draft.
          </p>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto pb-[50vh]">
        <div className="max-w-6xl mx-auto px-4 py-5 space-y-6">
          {/* Input section */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Lyrics Input
              </span>
              <div className="flex items-center gap-2">
                {(inputText.trim() || hasGenerated) && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={handleClear}
                    className="gap-1.5 h-7 text-xs text-muted-foreground hover:text-destructive"
                  >
                    <X className="w-3.5 h-3.5" />
                    Clear
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="outline"
                  onClick={handleLoadFromSession}
                  className="gap-1.5 h-7 text-xs"
                >
                  <DownloadCloud className="w-3.5 h-3.5" />
                  Load from Session
                </Button>
              </div>
            </div>
            {sectionLabel && (
              <div className="flex items-center gap-2 px-3 py-1.5 rounded-md border border-primary/30 bg-primary/10 text-xs font-semibold text-primary">
                <GitBranch className="w-3.5 h-3.5 shrink-0" />
                <span>Section: {sectionLabel}</span>
                <button
                  onClick={() => setSectionLabel("")}
                  className="ml-auto text-primary/60 hover:text-primary transition-colors"
                  aria-label="Dismiss section label"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}
            <textarea
              value={inputText}
              onChange={(e) => {
                setInputText(e.target.value);
                setSectionLabel("");
                setVariants([]);
                setHasGenerated(false);
              }}
              placeholder={`Paste your lyrics here, or click "Load from Session"…\n\n[Verse 1]\nYour lyrics go here\nEach line will be transformed\n\n[Chorus]\nThe hook goes here`}
              rows={8}
              className="w-full font-mono text-sm resize-y bg-transparent border border-border rounded-md px-3 py-2 focus:outline-none focus:ring-1 focus:ring-primary placeholder:text-muted-foreground/50"
            />

            {/* Custom Flavor — pinned prominently above preset groups */}
            <div
              className={`rounded-lg border px-3 py-2.5 space-y-1.5 transition-colors ${
                hasCustom
                  ? "border-fuchsia-500/50 bg-fuchsia-500/8"
                  : "border-fuchsia-500/20 bg-fuchsia-500/5"
              }`}
            >
              <label
                htmlFor="custom-flavor-input"
                className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-fuchsia-400"
              >
                <Sparkles className="w-3 h-3" />
                Custom Flavor
              </label>
              <input
                id="custom-flavor-input"
                type="text"
                value={customFlavor}
                onChange={(e) => setCustomFlavor(e.target.value)}
                maxLength={300}
                placeholder='Describe your own transformation, e.g. "Rewrite as if sung by a sailor at sea"'
                className="w-full text-sm bg-transparent border border-fuchsia-500/20 rounded-md px-3 py-1.5 focus:outline-none focus:ring-1 focus:ring-fuchsia-500/50 placeholder:text-muted-foreground/40 text-foreground"
              />
              {hasCustom && (
                <p className="text-[10px] text-fuchsia-400/70">
                  A &ldquo;Custom&rdquo; variant will be generated first using this instruction.
                </p>
              )}
            </div>

            {/* Scheme lock — shown only when the input has detectable rhyme patterns */}
            {detectedScheme && schemeHasRhymes && (
              <div className="flex items-center gap-2 rounded-lg border border-border bg-card/30 px-3 py-2">
                <span className="text-[11px] text-muted-foreground">Detected scheme:</span>
                <code
                  className="text-[11px] font-mono font-bold text-primary tracking-widest"
                  data-testid="detected-scheme-badge"
                >
                  {detectedScheme}
                </code>
                <div className="flex-1" />
                <button
                  onClick={() => setSchemeLocked((prev) => !prev)}
                  className={`flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
                    schemeLocked
                      ? "border-amber-500/50 bg-amber-500/15 text-amber-300 hover:bg-amber-500/20"
                      : "border-border text-muted-foreground hover:border-foreground/30"
                  }`}
                  aria-pressed={schemeLocked}
                  aria-label={schemeLocked ? "Unlock rhyme scheme" : "Lock rhyme scheme"}
                  data-testid="scheme-lock-toggle"
                >
                  {schemeLocked ? (
                    <Lock className="w-3 h-3" aria-hidden="true" />
                  ) : (
                    <LockOpen className="w-3 h-3" aria-hidden="true" />
                  )}
                  {schemeLocked ? "Scheme locked" : "Lock scheme"}
                </button>
              </div>
            )}

            {/* Genre chip */}
            <div className="flex items-center gap-2 rounded-lg border border-border bg-card/30 px-3 py-2">
              <Music className="w-3.5 h-3.5 text-muted-foreground shrink-0" aria-hidden="true" />
              <span className="text-[11px] text-muted-foreground">Genre:</span>
              <code
                className="text-[11px] font-mono font-bold text-primary tracking-widest"
                data-testid="detected-genre-badge"
              >
                {genreOverride !== "auto"
                  ? formatGenreLabel(genreOverride)
                  : detectedGenres[0]
                    ? formatGenreLabel(detectedGenres[0])
                    : "auto"}
              </code>
              <div className="flex-1" />
              <div className="relative" ref={genreDropdownRef}>
                <button
                  onClick={() => setGenreDropdownOpen((prev) => !prev)}
                  className={`flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
                    genreOverride !== "auto"
                      ? "border-primary/50 bg-primary/15 text-primary hover:bg-primary/20"
                      : "border-border text-muted-foreground hover:border-foreground/30"
                  }`}
                  aria-expanded={genreDropdownOpen}
                  aria-haspopup="listbox"
                  aria-label={
                    genreOverride !== "auto"
                      ? `Genre override: ${formatGenreLabel(genreOverride)} — click to change`
                      : "Override genre — click to select"
                  }
                  data-testid="genre-override-trigger"
                >
                  {genreOverride !== "auto" ? formatGenreLabel(genreOverride) : "Override"}
                  <ChevronDown className="w-3 h-3" aria-hidden="true" />
                </button>
                {genreDropdownOpen && (
                  <div
                    className="absolute right-0 top-full mt-1 z-20 min-w-[120px] rounded-lg border border-border bg-popover shadow-lg py-1"
                    role="listbox"
                    aria-label="Select genre override"
                  >
                    <button
                      role="option"
                      aria-selected={genreOverride === "auto"}
                      onClick={() => {
                        setGenreOverride("auto");
                        setGenreDropdownOpen(false);
                        try {
                          sessionStorage.removeItem(VARIANT_FORGE_GENRE_OVERRIDE_KEY);
                        } catch {}
                      }}
                      className={`w-full text-left px-3 py-1.5 text-[12px] hover:bg-accent transition-colors ${
                        genreOverride === "auto" ? "font-semibold text-primary" : "text-foreground"
                      }`}
                    >
                      Auto-detect
                    </button>
                    {ALL_GENRES.map((g) => (
                      <button
                        key={g}
                        role="option"
                        aria-selected={genreOverride === g}
                        onClick={() => {
                          setGenreOverride(g);
                          setGenreDropdownOpen(false);
                          try {
                            sessionStorage.setItem(VARIANT_FORGE_GENRE_OVERRIDE_KEY, g);
                          } catch {}
                        }}
                        className={`w-full text-left px-3 py-1.5 text-[12px] hover:bg-accent transition-colors ${
                          genreOverride === g ? "font-semibold text-primary" : "text-foreground"
                        }`}
                      >
                        {formatGenreLabel(g)}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Flavor groups */}
            <div className="space-y-3">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Preset Flavors
              </span>
              {FLAVOR_GROUPS.map((group) => {
                const groupIds = group.flavors.map((f) => f.id);
                const allGroupSelected = groupIds.every((id) => selectedFlavorIds.has(id));
                return (
                  <div key={group.key} className="space-y-1.5">
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-[10px] font-bold uppercase tracking-widest ${group.headerColor}`}
                      >
                        {group.label}
                      </span>
                      <button
                        onClick={() => toggleGroupAll(group.flavors)}
                        className="text-[10px] text-muted-foreground/60 hover:text-muted-foreground transition-colors ml-auto"
                        aria-label={
                          allGroupSelected
                            ? `Deselect all ${group.label}`
                            : `Select all ${group.label}`
                        }
                      >
                        {allGroupSelected ? "Deselect all" : "Select all"}
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {group.flavors.map((flavor) => {
                        const active = selectedFlavorIds.has(flavor.id);
                        return (
                          <button
                            key={flavor.id}
                            onClick={() => toggleFlavor(flavor.id)}
                            className={`px-2.5 py-0.5 rounded-full border text-[11px] font-medium transition-all ${
                              active
                                ? flavor.color
                                : "bg-transparent border-border text-muted-foreground hover:border-foreground/30"
                            }`}
                            aria-pressed={active}
                          >
                            {flavor.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>

            <Button
              onClick={handleForge}
              disabled={isGenerating || !inputText.trim() || !canForge || rateLimit.isLimited}
              className="gap-2 w-full sm:w-auto"
              title={
                rateLimit.isLimited ? `Rate limited — retry in ${rateLimit.remaining}s` : undefined
              }
            >
              {isGenerating ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : retryable ? (
                <RefreshCw className="w-4 h-4" />
              ) : (
                <Wand2 className="w-4 h-4" />
              )}
              {isGenerating
                ? "Forging variants…"
                : rateLimit.isLimited
                  ? `Retry in ${rateLimit.remaining}s`
                  : retryable
                    ? "Forge Again"
                    : "Forge Variants"}
            </Button>

            {quotaExceeded && !isGenerating && (
              <QuotaExceededBanner
                detail={quotaExceeded}
                onDismiss={() => setQuotaExceeded(null)}
                testId="variant-forge-quota-nudge"
              />
            )}

            {generateError && !isGenerating && !quotaExceeded && (
              <div className="flex items-center gap-2 text-sm text-destructive bg-destructive/10 rounded-md px-3 py-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span className="flex-1">
                  {generateError instanceof Error ? generateError.message : "Generation failed"}
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={handleForge}
                  className="gap-1 h-7 text-xs"
                >
                  <RefreshCw className="w-3 h-3" />
                  Retry
                </Button>
                <button
                  type="button"
                  onClick={resetGenerateError}
                  aria-label="Dismiss error"
                  className="shrink-0 text-destructive/50 hover:text-destructive transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>

          {/* Variant cards grid */}
          {(isGenerating || hasGenerated) && (
            <div className="space-y-3">
              <span
                role="status"
                aria-live="polite"
                aria-atomic="true"
                className="text-xs font-semibold uppercase tracking-wider text-muted-foreground"
              >
                {isGenerating ? (
                  <span
                    className={`transition-opacity duration-200 ${generatingPhraseVisible ? "opacity-100" : "opacity-0"}`}
                  >
                    {generatingPhrase}
                  </span>
                ) : (
                  "Variant Cards"
                )}
              </span>

              {/* Fallback-model notice — shown when the API switched to a secondary model */}
              {!isGenerating && fallbackModel && (
                <div
                  role="status"
                  data-testid="fallback-model-notice"
                  className="flex items-start gap-2 rounded-md border border-blue-500/30 bg-blue-500/10 px-3 py-2 text-xs text-blue-300"
                >
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    These variants were generated by <strong>{fallbackModel}</strong> (fallback
                    model).
                  </span>
                </div>
              )}

              {/* Partial-failure notice — shown when at least one flavor fell back to originals */}
              {!isGenerating && partialFailure && (
                <div
                  role="status"
                  data-testid="partial-failure-notice"
                  className="flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-300"
                >
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    Some flavors couldn&apos;t be generated and the originals were kept. You can
                    still cherry-pick from the successful variants.
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {isGenerating
                  ? Array.from({ length: skeletonCount }, (_, i) => <SkeletonCard key={i} />)
                  : displayedVariants.map((variant) => {
                      const flavorColor =
                        FLAVOR_COLORS[variant.flavorId] ??
                        "bg-muted/20 text-muted-foreground border-border";
                      const checked = checkedLines[variant.flavorId] ?? new Set<number>();
                      const allSelected = checked.size === variant.lines.length;
                      const isSaving = savingFlavor === variant.flavorId;
                      const isSchemeLockFail =
                        schemeLocked &&
                        (schemePreservationMap[variant.flavorId] ?? 1) < SCHEME_LOCK_THRESHOLD;

                      return (
                        <div
                          key={variant.flavorId}
                          data-testid={`variant-card-${variant.flavorId}`}
                          className={`rounded-xl border border-border bg-card/50 p-4 flex flex-col gap-3 transition-opacity ${isSchemeLockFail ? "opacity-50" : ""}`}
                        >
                          {/* Card header */}
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <Badge
                                className={`text-xs font-medium px-2.5 py-0.5 border ${flavorColor}`}
                                variant="outline"
                              >
                                {variant.flavorName}
                              </Badge>
                              {variant.failed && (
                                <span
                                  data-testid={`flavor-failed-${variant.flavorId}`}
                                  className="flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-300"
                                  title="AI generation failed for this flavor — originals shown"
                                >
                                  <AlertTriangle className="h-2.5 w-2.5" aria-hidden="true" />
                                  Originals kept
                                </span>
                              )}
                            </div>
                            <button
                              onClick={() => toggleSelectAll(variant.flavorId, variant.lines)}
                              className="text-[10px] font-medium text-muted-foreground hover:text-foreground transition-colors"
                              aria-label={allSelected ? "Deselect all lines" : "Select all lines"}
                            >
                              {allSelected ? "Deselect all" : "Select all"}
                            </button>
                          </div>

                          {/* Lines with diff highlighting */}
                          <div className="flex-1 space-y-0.5">
                            {variant.lines.map((line, lineIdx) => {
                              const isChecked = checked.has(lineIdx);
                              const origLine = originalLines[lineIdx] ?? "";
                              const diffParts = diffWords(origLine, line);
                              const isHeader =
                                line.trim().startsWith("[") && line.trim().endsWith("]");

                              return (
                                <label
                                  key={lineIdx}
                                  className={`flex items-start gap-2 px-2 py-1 rounded cursor-pointer transition-colors text-sm font-mono leading-snug ${
                                    isChecked ? "bg-primary/10" : "hover:bg-white/5"
                                  } ${isHeader ? "opacity-60 cursor-default pointer-events-none" : ""}`}
                                >
                                  {!isHeader && (
                                    <input
                                      type="checkbox"
                                      checked={isChecked}
                                      onChange={() => toggleLine(variant.flavorId, lineIdx)}
                                      className="mt-0.5 shrink-0 accent-primary"
                                      aria-label={`Select line ${lineIdx + 1}: ${line}`}
                                    />
                                  )}
                                  {isHeader && <span className="w-3.5 shrink-0" />}
                                  <span className="flex-1 flex flex-wrap">
                                    {diffParts.map((part, pi) => (
                                      <span
                                        key={pi}
                                        className={
                                          part.changed
                                            ? "text-amber-300 underline decoration-amber-400/50"
                                            : ""
                                        }
                                      >
                                        {part.text}
                                      </span>
                                    ))}
                                  </span>
                                </label>
                              );
                            })}
                          </div>

                          {/* Metrics */}
                          <div className="flex gap-2 flex-wrap items-center">
                            <MetricBadge
                              label="Syllables"
                              value={variant.metrics.syllableConsistency}
                              color="bg-violet-500/10 text-violet-300 border-violet-500/20"
                            />
                            <MetricBadge
                              label="Rhyme"
                              value={variant.metrics.rhymeStrength}
                              color="bg-blue-500/10 text-blue-300 border-blue-500/20"
                            />
                            <MetricBadge
                              label="Theme"
                              value={variant.metrics.thematicAlignment}
                              color="bg-emerald-500/10 text-emerald-300 border-emerald-500/20"
                            />
                            {(() => {
                              const score = schemePreservationMap[variant.flavorId] ?? 1;
                              const preserved = score >= SCHEME_LOCK_THRESHOLD;
                              const label = preserved ? "Scheme ✓" : "Scheme ✗";
                              const tip = preserved
                                ? "Rhyme scheme preserved"
                                : `${Math.round(score * 100)}% of rhyme pairs preserved`;
                              return (
                                <TooltipProvider>
                                  <Tooltip>
                                    <TooltipTrigger asChild>
                                      <span
                                        className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-medium cursor-default select-none ${
                                          preserved
                                            ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/20"
                                            : "bg-rose-500/10 text-rose-300 border-rose-500/20"
                                        }`}
                                      >
                                        {label}
                                      </span>
                                    </TooltipTrigger>
                                    <TooltipContent side="top" className="text-xs">
                                      {tip}
                                    </TooltipContent>
                                  </Tooltip>
                                </TooltipProvider>
                              );
                            })()}
                            {isSchemeLockFail && (
                              <span
                                data-testid={`scheme-lock-fail-${variant.flavorId}`}
                                className="inline-flex items-center gap-1 rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-400"
                              >
                                <Lock className="w-2.5 h-2.5" aria-hidden="true" />
                                Breaks locked scheme
                              </span>
                            )}
                          </div>

                          {/* Save as Branch */}
                          <Button
                            size="sm"
                            variant="outline"
                            className="gap-1.5 w-full h-7 text-xs mt-1"
                            onClick={() => handleSaveAsBranch(variant, guessedTitle)}
                            disabled={isSaving}
                          >
                            {isSaving ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <BookmarkPlus className="w-3.5 h-3.5" />
                            )}
                            Save as Branch
                          </Button>
                        </div>
                      );
                    })}
              </div>
            </div>
          )}

          {/* Spacer for sticky panel */}
          {hasGenerated && <div className="h-28" />}
        </div>
      </div>

      {/* Sticky Merge Panel */}
      {hasGenerated && !isGenerating && (
        <div className="shrink-0 border-t border-border bg-card/80 backdrop-blur-sm px-4 pt-3 pb-3">
          <div className="max-w-6xl mx-auto flex flex-col gap-2">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  Merged Draft
                </p>
                <span className="text-xs text-muted-foreground/60 truncate">
                  {hasAnyChecked
                    ? `— ${Object.values(checkedLines).reduce((sum, s) => sum + s.size, 0)} line${Object.values(checkedLines).reduce((sum, s) => sum + s.size, 0) === 1 ? "" : "s"} cherry-picked`
                    : "— showing original (no lines selected)"}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-1.5 h-8 text-xs"
                  onClick={handleCopyMerged}
                >
                  <span className="relative flex items-center w-3.5 h-3.5">
                    <Copy
                      className={`w-3.5 h-3.5 absolute inset-0 transition-all duration-200 ${copiedMerge ? "opacity-0 scale-75" : "opacity-100 scale-100"}`}
                    />
                    <Check
                      className={`w-3.5 h-3.5 absolute inset-0 transition-all duration-200 text-primary ${copiedMerge ? "opacity-100 scale-100" : "opacity-0 scale-75"}`}
                    />
                  </span>
                  {copiedMerge ? "Copied!" : "Copy Merged"}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-1.5 h-8 text-xs"
                  onClick={handleSendToLyricLens}
                  disabled={!mergedText}
                  title="Send merged draft to Lyric Lens for re-analysis"
                >
                  <Microscope className="w-3.5 h-3.5" />
                  Send to Lyric Lens
                </Button>
                <Button size="sm" className="gap-1.5 h-8 text-xs" onClick={handleSendToStudio}>
                  <Send className="w-3.5 h-3.5" />
                  Send to Studio
                </Button>
              </div>
            </div>
            <pre className="w-full max-h-28 overflow-y-auto rounded-md border border-border bg-background/60 px-3 py-2 text-xs font-mono text-foreground/80 whitespace-pre-wrap leading-relaxed">
              {mergedText || <span className="text-muted-foreground/50 italic">No lyrics yet</span>}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}

export default VariantForgePage;
