import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { Link } from "wouter";
import { useAuth } from "@clerk/react";
import { useAnnouncer } from "@/hooks/use-announcer";
import {
  ChevronLeft,
  ChevronDown,
  FlaskConical,
  Music,
  Undo2,
  Copy,
  Replace,
  Plus,
  Loader2,
  Sparkles,
  Info,
  Clock,
  Volume2,
  WifiOff,
} from "lucide-react";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useToast } from "@/hooks/use-toast";
import {
  type RhymeToolkitResult,
  type RhymeSuggestion,
  inferGenres,
  type Genre,
} from "@/lib/rhyme-engine";
import {
  loadRhymeCache,
  saveRhymeCache,
  RHYME_CACHE_MISS,
  type RhymeCachePayload,
} from "@/lib/rhyme-cache";
import { useRhymeWorker } from "@/hooks/use-rhyme-worker";
import { usePrefetchRhymes } from "@/hooks/use-prefetch-rhymes";
import { parseLyrics } from "@/lib/lyric-parser";
import { analyzeSingability, type SingabilityIssue } from "@/lib/singability-engine";
import { SingabilityPanel } from "@/components/singability-panel";
import {
  isAiParseFailedError,
  isQuotaExceededError,
  extractQuotaExceededDetail,
  throwForAiResponse,
  type QuotaExceededDetail,
} from "@/lib/ai-error";
import { QuotaExceededBanner } from "@/components/quota-exceeded-banner";
import { useRateLimit } from "@/contexts/RateLimitContext";
import { AiParseFailedBanner } from "@/components/ai-parse-failed-banner";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { cn } from "@/lib/utils";

const RHYMESMITH_LOAD_KEY = "lyric-loom-rhymesmith-load";
const RHYMESMITH_GENRE_OVERRIDE_KEY = "lyric-loom-rhymesmith-genre-override";
const RHYMESMITH_RESOLVED_GENRES_KEY = "lyric-loom-rhymesmith-resolved-genres";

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

interface LoadedSong {
  lyrics?: string;
  songTitle?: string;
  keywordStyles?: string;
  styleDescription?: string;
  genres?: Genre[];
}

interface WordSelection {
  word: string;
  lineText: string;
  selStart: number;
  selEnd: number;
  lineStart: number;
  lineEnd: number;
}

function SuitabilityDots({
  suitability,
  aiOverride,
}: {
  suitability: RhymeSuggestion["suitability"];
  aiOverride?: { syllableMatch: number; thematicFit: number; emotionalTone: number };
}) {
  const s = aiOverride ?? suitability;

  function Dot({ value, color }: { value: number; color: string }) {
    return (
      <span className="flex gap-0.5">
        {[1, 2, 3].map((i) => (
          <span
            key={i}
            className={cn(
              "inline-block w-1.5 h-1.5 rounded-full",
              i <= value ? color : "bg-muted-foreground/20",
            )}
          />
        ))}
      </span>
    );
  }

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="flex items-center gap-1 cursor-default" aria-label="Suitability scores">
          <Dot value={s.syllableMatch} color="bg-violet-500" />
          <Dot value={s.thematicFit} color="bg-amber-500" />
          <Dot value={s.emotionalTone} color="bg-teal-500" />
        </span>
      </TooltipTrigger>
      <TooltipContent side="top" className="text-xs space-y-0.5 max-w-[180px]">
        <p>
          <span className="text-violet-400 font-medium">Syllable match:</span> {s.syllableMatch}/3
        </p>
        <p>
          <span className="text-amber-400 font-medium">Thematic fit:</span> {s.thematicFit}/3
        </p>
        <p>
          <span className="text-teal-400 font-medium">Emotional tone:</span> {s.emotionalTone}/3
        </p>
      </TooltipContent>
    </Tooltip>
  );
}

function SuggestionCard({
  suggestion,
  aiOverride,
  sampleLine,
  onReplace,
  onInsert,
  onCopy,
  isHovered,
  onHover,
  targetSyllables,
}: {
  suggestion: RhymeSuggestion;
  aiOverride?: { word: string; syllableMatch: number; thematicFit: number; emotionalTone: number };
  sampleLine?: string;
  onReplace: (word: string) => void;
  onInsert: (line: string) => void;
  onCopy: (word: string) => void;
  isHovered: boolean;
  onHover: (word: string | null) => void;
  targetSyllables?: number;
}) {
  return (
    <div
      className={cn(
        "group rounded-md border transition-all duration-150 px-3 py-2 space-y-1.5",
        isHovered
          ? "border-primary/40 bg-primary/5"
          : "border-border bg-card/40 hover:border-border hover:bg-card/70",
      )}
      onMouseEnter={() => onHover(suggestion.word)}
      onMouseLeave={() => onHover(null)}
    >
      <div className="flex items-center gap-2 flex-wrap">
        <span className="font-semibold text-sm text-foreground">{suggestion.word}</span>
        <span className="text-[10px] text-muted-foreground/60">{suggestion.syllables}syl</span>
        {targetSyllables !== undefined && suggestion.syllables !== targetSyllables && (
          <span
            className={`text-[10px] tabular-nums ${suggestion.syllables > targetSyllables ? "text-red-400/50" : "text-emerald-400/50"}`}
            title={`${suggestion.syllables > targetSyllables ? "+" : ""}${suggestion.syllables - targetSyllables} syllables vs target word`}
            aria-hidden="true"
          >
            {suggestion.syllables > targetSyllables ? "+" : "−"}
            {Math.abs(suggestion.syllables - targetSyllables)}
          </span>
        )}
        {suggestion.suitability.prosodyFit === 2 && (
          <Tooltip>
            <TooltipTrigger asChild>
              <span className="text-[10px] text-emerald-400/70 bg-emerald-500/10 border border-emerald-500/20 rounded px-1 py-0.5 cursor-default select-none leading-none">
                fits meter
              </span>
            </TooltipTrigger>
            <TooltipContent side="top" className="text-xs max-w-[180px]">
              Syllable count matches the open slot in this line
            </TooltipContent>
          </Tooltip>
        )}
        {suggestion.matchedAs && (
          <>
            <Tooltip>
              <TooltipTrigger asChild>
                <span className="text-[10px] text-amber-400/70 bg-amber-500/10 border border-amber-500/20 rounded px-1 py-0.5 cursor-default select-none leading-none italic">
                  /{suggestion.matchedAs}/
                </span>
              </TooltipTrigger>
              <TooltipContent side="top" className="text-xs max-w-[220px]">
                Matched via alternate pronunciation — sounds like &ldquo;{suggestion.matchedAs}
                &rdquo;
              </TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  aria-label={`Hear pronunciation of ${suggestion.matchedAs}`}
                  className="inline-flex items-center justify-center w-4 h-4 rounded text-amber-400/60 hover:text-amber-400 hover:bg-amber-500/10 transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-amber-400/50"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (!window.speechSynthesis) return;
                    window.speechSynthesis.cancel();
                    const utt = new SpeechSynthesisUtterance(suggestion.matchedAs);
                    utt.rate = 0.85;
                    window.speechSynthesis.speak(utt);
                  }}
                >
                  <Volume2 className="w-3 h-3" />
                </button>
              </TooltipTrigger>
              <TooltipContent side="top" className="text-xs">
                Hear pronunciation
              </TooltipContent>
            </Tooltip>
          </>
        )}
        <SuitabilityDots
          suitability={suggestion.suitability}
          aiOverride={
            aiOverride
              ? {
                  syllableMatch: aiOverride.syllableMatch,
                  thematicFit: aiOverride.thematicFit,
                  emotionalTone: aiOverride.emotionalTone,
                }
              : undefined
          }
        />
        <div className="flex gap-1 ml-auto opacity-0 group-hover:opacity-100 transition-opacity">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                size="icon"
                variant="ghost"
                className="h-6 w-6"
                onClick={() => onReplace(suggestion.word)}
                aria-label={`Replace with ${suggestion.word}`}
              >
                <Replace className="w-3 h-3" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="top" className="text-xs">
              Replace word
            </TooltipContent>
          </Tooltip>
          {sampleLine && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-6 w-6"
                  onClick={() => onInsert(sampleLine)}
                  aria-label={`Insert sample line with ${suggestion.word}`}
                >
                  <Plus className="w-3 h-3" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="top" className="text-xs">
                Insert sample line below
              </TooltipContent>
            </Tooltip>
          )}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                size="icon"
                variant="ghost"
                className="h-6 w-6"
                onClick={() => onCopy(suggestion.word)}
                aria-label={`Copy ${suggestion.word}`}
              >
                <Copy className="w-3 h-3" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="top" className="text-xs">
              Copy word
            </TooltipContent>
          </Tooltip>
        </div>
      </div>

      {isHovered && sampleLine && (
        <p className="text-[11px] text-muted-foreground/80 italic leading-relaxed border-t border-border pt-1.5">
          "{sampleLine}"
        </p>
      )}
    </div>
  );
}

function CategoryGrid({
  suggestions,
  aiOverrideMap,
  sampleLines,
  onReplace,
  onInsert,
  onCopy,
  loading,
  emptyLabel,
  targetSyllables,
}: {
  suggestions: RhymeSuggestion[];
  aiOverrideMap: Record<
    string,
    { syllableMatch: number; thematicFit: number; emotionalTone: number }
  >;
  sampleLines: Record<string, string>;
  onReplace: (word: string) => void;
  onInsert: (line: string) => void;
  onCopy: (word: string) => void;
  loading: boolean;
  emptyLabel: string;
  targetSyllables?: number;
}) {
  const [hoveredWord, setHoveredWord] = useState<string | null>(null);

  if (suggestions.length === 0 && loading) {
    return (
      <div className="flex items-center gap-1.5 text-xs text-muted-foreground/60 py-2">
        <Loader2 className="w-3 h-3 animate-spin" />
        Generating…
      </div>
    );
  }

  if (suggestions.length === 0) {
    return <p className="text-xs text-muted-foreground/50 italic py-1">{emptyLabel}</p>;
  }

  return (
    <div className="grid grid-cols-1 gap-1.5">
      {suggestions.map((s) => (
        <SuggestionCard
          key={s.word}
          suggestion={s}
          aiOverride={
            aiOverrideMap[s.word] ? { word: s.word, ...aiOverrideMap[s.word] } : undefined
          }
          sampleLine={sampleLines[s.word]}
          onReplace={onReplace}
          onInsert={onInsert}
          onCopy={onCopy}
          isHovered={hoveredWord === s.word}
          onHover={setHoveredWord}
          targetSyllables={targetSyllables}
        />
      ))}
    </div>
  );
}

export default function RhymeSmithPage() {
  const { getToken } = useAuth();
  const { toast } = useToast();
  const rateLimit = useRateLimit();
  const { announce, announceImmediate, liveRegionProps } = useAnnouncer();
  const { compute } = useRhymeWorker();

  const [lyrics, setLyrics] = useState("");

  usePrefetchRhymes(lyrics);
  const [songTitle, setSongTitle] = useState<string | undefined>();
  const [styleKeywords, setStyleKeywords] = useState<string[]>([]);
  const [genreOverride, setGenreOverride] = useState<Genre | "auto">("auto");
  const [resolvedGenres, setResolvedGenres] = useState<Genre[]>(() => {
    // When a new song is being loaded via LOAD_KEY, do NOT restore stale genres
    // from a previous song — the LOAD_KEY effect will set the correct genres.
    // Only restore from sessionStorage on a plain page-reload (no LOAD_KEY present).
    try {
      if (sessionStorage.getItem(RHYMESMITH_LOAD_KEY)) return [];
      const raw = sessionStorage.getItem(RHYMESMITH_RESOLVED_GENRES_KEY);
      const parsed = raw ? (JSON.parse(raw) as unknown) : null;
      if (Array.isArray(parsed) && parsed.length > 0) return parsed as Genre[];
    } catch {}
    return [];
  });
  const [genreDropdownOpen, setGenreDropdownOpen] = useState(false);
  const genreDropdownRef = useRef<HTMLDivElement>(null);
  const [history, setHistory] = useState<string[]>([]);
  const [selection, setSelection] = useState<WordSelection | null>(null);
  const [localResult, setLocalResult] = useState<RhymeToolkitResult | null>(null);
  const [localLoading, setLocalLoading] = useState(false);
  const [aiResult, setAiResult] = useState<RhymeCachePayload | null>(null);
  const [aiFromCache, setAiFromCache] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiParseFailed, setAiParseFailed] = useState(false);
  const [aiQuotaExceeded, setAiQuotaExceeded] = useState<QuotaExceededDetail | null>(null);
  const lastAiRequestRef = useRef<{
    word: string;
    lineText: string;
    result: RhymeToolkitResult;
  } | null>(null);
  /** Monotonically-increasing id; used to discard stale compute() responses. */
  const selectionIdRef = useRef(0);
  const [lineHighlight, setLineHighlight] = useState<{
    top: number;
    height: number;
    fading: boolean;
  } | null>(null);
  const [showAssonanceHighlight, setShowAssonanceHighlight] = useState(false);
  const [showConsonanceHighlight, setShowConsonanceHighlight] = useState(false);
  const [overlayScrollTop, setOverlayScrollTop] = useState(0);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(RHYMESMITH_LOAD_KEY);
      if (raw) {
        // Always clear any stale genres from a previous song before applying
        // the incoming song's genres. This prevents cross-song genre leakage.
        sessionStorage.removeItem(RHYMESMITH_RESOLVED_GENRES_KEY);
        const data = JSON.parse(raw) as LoadedSong;
        if (data.lyrics) setLyrics(data.lyrics);
        if (data.songTitle) setSongTitle(data.songTitle);
        const hasExplicitGenres =
          Array.isArray(data.genres) && (data.genres as unknown[]).length > 0;
        if (data.keywordStyles) {
          setStyleKeywords(
            data.keywordStyles
              .split(/[,;]+/)
              .map((k) => k.trim())
              .filter(Boolean),
          );
        }
        if (hasExplicitGenres) {
          // Mark genres as locked from handoff so the keyword-sync effect
          // (which will fire because styleKeywords just changed) does NOT
          // overwrite these authoritative stored genres with fresh inference.
          if (data.keywordStyles) genresLockedFromHandoffRef.current = true;
          setResolvedGenres(data.genres as Genre[]);
        }
        sessionStorage.removeItem(RHYMESMITH_LOAD_KEY);
      }
    } catch {}
  }, []);

  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(RHYMESMITH_GENRE_OVERRIDE_KEY);
      if (saved && (saved === "auto" || ALL_GENRES.includes(saved as Genre))) {
        setGenreOverride(saved as Genre | "auto");
      }
    } catch {}
  }, []);

  useEffect(() => {
    try {
      sessionStorage.setItem(RHYMESMITH_GENRE_OVERRIDE_KEY, genreOverride);
    } catch {}
  }, [genreOverride]);

  useEffect(() => {
    if (!genreDropdownOpen) return;
    function handleOutside(e: MouseEvent) {
      if (genreDropdownRef.current && !genreDropdownRef.current.contains(e.target as Node)) {
        setGenreDropdownOpen(false);
      }
    }
    function handleEscape(e: KeyboardEvent) {
      if (e.key === "Escape") setGenreDropdownOpen(false);
    }
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [genreDropdownOpen]);

  const detectedGenres = useMemo(() => inferGenres(styleKeywords), [styleKeywords]);
  const displayGenre: Genre | "unknown" =
    genreOverride !== "auto" ? genreOverride : (detectedGenres[0] ?? "unknown");

  // Tracks whether the initial mount cycle has completed for the keyword-sync effect.
  const keywordsSyncedRef = useRef(false);
  // Set to true by the LOAD_KEY effect when it provides BOTH keywords and explicit
  // genres. Consumed once in the sync effect to prevent inference from overwriting
  // authoritative stored genres during the initial hydration render cycle.
  const genresLockedFromHandoffRef = useRef(false);

  // When the writer changes style keywords, adopt the freshly-inferred genres.
  // On the very first mount we skip the update so that genres already set via
  // the lazy initializer (page-reload path) or LOAD_KEY handler are preserved.
  // After mount, an empty keyword list explicitly clears the resolved genres so
  // stale inferences don't bias the toolkit after the writer removes all style context.
  // When genres arrived via the LOAD_KEY handoff alongside keywords, those stored
  // genres are kept verbatim for that first post-load cycle (lock consumed once).
  useEffect(() => {
    if (!keywordsSyncedRef.current) {
      keywordsSyncedRef.current = true;
      if (styleKeywords.length > 0) {
        setResolvedGenres(detectedGenres);
      }
      return;
    }
    if (genresLockedFromHandoffRef.current) {
      genresLockedFromHandoffRef.current = false;
      return;
    }
    setResolvedGenres(styleKeywords.length > 0 ? detectedGenres : []);
  }, [detectedGenres, styleKeywords.length]);

  // Persist resolved genres so they survive page reloads within the same tab.
  // Explicitly remove the key when genres are cleared so a future page reload
  // does not restore stale genres from an earlier session.
  useEffect(() => {
    try {
      if (resolvedGenres.length > 0) {
        sessionStorage.setItem(RHYMESMITH_RESOLVED_GENRES_KEY, JSON.stringify(resolvedGenres));
      } else {
        sessionStorage.removeItem(RHYMESMITH_RESOLVED_GENRES_KEY);
      }
    } catch {}
  }, [resolvedGenres]);

  const fireAiEnrichment = useCallback(
    async (word: string, lineText: string, result: RhymeToolkitResult) => {
      // Cache hit — serve instantly, no network call
      const cached = loadRhymeCache(word, styleKeywords);
      if (cached !== RHYME_CACHE_MISS) {
        setAiResult(cached.payload);
        setAiFromCache(true);
        const total =
          result.perfect.length +
          result.slant.length +
          result.multisyllabic.length +
          result.internal.length +
          (cached.payload.enrichedSuggestions.rhymingSynonyms?.length ?? 0) +
          (cached.payload.enrichedSuggestions.plainSynonyms?.length ?? 0);
        if (total === 0) {
          announceImmediate("No rhymes found");
        } else {
          announce(total === 1 ? "1 rhyme ready" : `${total} rhymes ready`);
        }
        return;
      }

      lastAiRequestRef.current = { word, lineText, result };
      setAiLoading(true);
      setAiResult(null);
      setAiFromCache(false);
      setAiParseFailed(false);
      setAiQuotaExceeded(null);
      try {
        const token = await getToken();
        const resp = await fetch("/api/rhymesmith", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({
            word,
            lineText,
            songContext: { title: songTitle, styleKeywords },
            localSuggestions: {
              perfect: result.perfect.map((s) => s.word),
              slant: result.slant.map((s) => s.word),
              multisyllabic: result.multisyllabic.map((s) => s.word),
              internal: result.internal.map((s) => s.word),
              assonance: result.assonance.map((s) => s.word),
              consonance: result.consonance.map((s) => s.word),
            },
          }),
        });
        if (resp.ok) {
          const data = (await resp.json()) as RhymeCachePayload;
          setAiResult(data);
          saveRhymeCache(word, styleKeywords, data);
          const total =
            result.perfect.length +
            result.slant.length +
            result.multisyllabic.length +
            result.internal.length +
            (data.enrichedSuggestions.rhymingSynonyms?.length ?? 0) +
            (data.enrichedSuggestions.plainSynonyms?.length ?? 0);
          if (total === 0) {
            announceImmediate("No rhymes found");
          } else {
            announce(total === 1 ? "1 rhyme ready" : `${total} rhymes ready`);
          }
        } else {
          await throwForAiResponse(resp, "AI request failed");
        }
      } catch (err) {
        if (isAiParseFailedError(err)) {
          setAiParseFailed(true);
        } else if (isQuotaExceededError(err)) {
          setAiQuotaExceeded(extractQuotaExceededDetail(err));
        } else {
          const rate = rateLimit.tripFromError(err);
          if (rate) {
            toast({
              title: "Rate limited",
              description: `Too many AI requests — retry in ${rate.retryAfterSeconds}s.`,
              variant: "destructive",
            });
          }
          // Other non-parse errors are silently swallowed (legacy behaviour) —
          // the user still has the local rhyme toolkit.
        }
      } finally {
        setAiLoading(false);
      }
    },
    [getToken, songTitle, styleKeywords, rateLimit, toast, announce, announceImmediate],
  );

  const handleRetryAi = useCallback(() => {
    const last = lastAiRequestRef.current;
    if (!last) return;
    void fireAiEnrichment(last.word, last.lineText, last.result);
  }, [fireAiEnrichment]);

  const handleDoubleClick = useCallback(
    async (e: React.MouseEvent<HTMLTextAreaElement>) => {
      const textarea = e.currentTarget;
      const selStart = textarea.selectionStart;
      const selEnd = textarea.selectionEnd;
      if (selStart === selEnd) return;

      const selected = lyrics.slice(selStart, selEnd);
      const word = selected.replace(/[^a-zA-Z']/g, "");
      if (!word || word.length < 2) return;

      const lineStart = lyrics.lastIndexOf("\n", selStart - 1) + 1;
      let lineEnd = lyrics.indexOf("\n", selEnd);
      if (lineEnd === -1) lineEnd = lyrics.length;
      const lineText = lyrics.slice(lineStart, lineEnd);

      // Stamp this selection so any previous in-flight compute() can be
      // identified as stale and its result discarded.
      const myId = ++selectionIdRef.current;

      setSelection({ word, lineText, selStart, selEnd, lineStart, lineEnd });
      setAiResult(null);
      setAiFromCache(false);
      setLocalResult(null);
      setLocalLoading(true);
      announceImmediate(`Showing rhyme suggestions for ${word}`);

      const result = await compute(
        word,
        lineText,
        styleKeywords,
        genreOverride !== "auto"
          ? [genreOverride]
          : resolvedGenres.length > 0
            ? resolvedGenres
            : undefined,
      );

      // If a newer selection was made while we were computing, drop this result.
      if (myId !== selectionIdRef.current) return;

      setLocalResult(result);
      setLocalLoading(false);
      void fireAiEnrichment(word, lineText, result);
    },
    [
      lyrics,
      styleKeywords,
      genreOverride,
      resolvedGenres,
      fireAiEnrichment,
      announceImmediate,
      compute,
    ],
  );

  const handleReplace = useCallback(
    (newWord: string) => {
      if (!selection) return;
      setHistory((h) => [...h.slice(-49), lyrics]);
      const { selStart, selEnd } = selection;
      const newLyrics = lyrics.slice(0, selStart) + newWord + lyrics.slice(selEnd);
      setLyrics(newLyrics);
      setSelection((prev) =>
        prev ? { ...prev, word: newWord, selEnd: selStart + newWord.length } : null,
      );
      toast({ description: `Replaced with "${newWord}"` });
    },
    [selection, lyrics, toast],
  );

  const handleInsert = useCallback(
    (sampleLine: string) => {
      if (!selection) return;
      setHistory((h) => [...h.slice(-49), lyrics]);
      const { lineEnd } = selection;
      const newLyrics = lyrics.slice(0, lineEnd) + "\n" + sampleLine + lyrics.slice(lineEnd);
      setLyrics(newLyrics);
      toast({ description: "Sample line inserted below." });
    },
    [selection, lyrics, toast],
  );

  const handleCopy = useCallback(
    (word: string) => {
      void navigator.clipboard.writeText(word);
      toast({ description: `Copied "${word}" to clipboard.` });
    },
    [toast],
  );

  const handleUndo = useCallback(() => {
    if (history.length === 0) return;
    const prev = history[history.length - 1];
    setHistory((h) => h.slice(0, -1));
    setLyrics(prev);
  }, [history]);

  const isDirty = selection !== null || history.length > 0;
  useUnsavedChangesGuard(isDirty, "RhymeSmith");

  const parsedLyrics = useMemo(() => (lyrics.trim() ? parseLyrics(lyrics) : null), [lyrics]);

  const singabilityReport = useMemo(
    () => (parsedLyrics ? analyzeSingability(parsedLyrics, lyrics) : null),
    [parsedLyrics, lyrics],
  );

  const handleIssueClick = useCallback(
    (issue: SingabilityIssue) => {
      if (issue.lineCharOffset === null || issue.lineLength === null) return;
      const ta = textareaRef.current;
      if (!ta) return;

      ta.focus();
      ta.setSelectionRange(issue.lineCharOffset, issue.lineCharOffset + issue.lineLength);

      const style = getComputedStyle(ta);
      const lineHeight = parseFloat(style.lineHeight) || 22;
      const paddingTop = parseFloat(style.paddingTop) || 8;
      const lineIndex = (lyrics.slice(0, issue.lineCharOffset).match(/\n/g) ?? []).length;
      const top = paddingTop + lineIndex * lineHeight - ta.scrollTop;

      setLineHighlight({ top, height: lineHeight, fading: false });

      const fadeTimer = setTimeout(
        () => setLineHighlight((p) => (p ? { ...p, fading: true } : null)),
        1000,
      );
      const clearTimer = setTimeout(() => setLineHighlight(null), 1500);
      return () => {
        clearTimeout(fadeTimer);
        clearTimeout(clearTimer);
      };
    },
    [lyrics],
  );

  const aiOverrideMaps = useMemo(() => {
    const maps: Record<
      string,
      Record<string, { syllableMatch: number; thematicFit: number; emotionalTone: number }>
    > = {
      perfect: {},
      slant: {},
      multisyllabic: {},
      internal: {},
      assonance: {},
      consonance: {},
      rhymingSynonyms: {},
      plainSynonyms: {},
    };
    if (!aiResult) return maps;
    for (const [cat, items] of Object.entries(aiResult.enrichedSuggestions)) {
      if (!items) continue;
      for (const item of items) {
        if (cat in maps) {
          maps[cat][item.word] = {
            syllableMatch: item.syllableMatch,
            thematicFit: item.thematicFit,
            emotionalTone: item.emotionalTone,
          };
        }
      }
    }
    return maps;
  }, [aiResult]);

  const rhymingSynonyms = useMemo<RhymeSuggestion[]>(() => {
    if (!aiResult?.enrichedSuggestions.rhymingSynonyms) return [];
    return aiResult.enrichedSuggestions.rhymingSynonyms.map((item) => ({
      word: item.word,
      syllables: item.word.replace(/[^aeiouy]/gi, "").length || 1,
      suitability: {
        syllableMatch: item.syllableMatch,
        thematicFit: item.thematicFit,
        emotionalTone: item.emotionalTone,
        total: item.syllableMatch + item.thematicFit + item.emotionalTone,
      },
      ...(item.matchedAs ? { matchedAs: item.matchedAs } : {}),
    }));
  }, [aiResult]);

  const plainSynonyms = useMemo<RhymeSuggestion[]>(() => {
    if (!aiResult?.enrichedSuggestions.plainSynonyms) return [];
    return aiResult.enrichedSuggestions.plainSynonyms.map((item) => ({
      word: item.word,
      syllables: item.word.replace(/[^aeiouy]/gi, "").length || 1,
      suitability: {
        syllableMatch: item.syllableMatch,
        thematicFit: item.thematicFit,
        emotionalTone: item.emotionalTone,
        total: item.syllableMatch + item.thematicFit + item.emotionalTone,
      },
      ...(item.matchedAs ? { matchedAs: item.matchedAs } : {}),
    }));
  }, [aiResult]);

  const sampleLines = aiResult?.sampleLines ?? {};

  const assonanceWordSet = useMemo<Set<string> | null>(() => {
    if (!showAssonanceHighlight || !localResult || localResult.assonance.length === 0) return null;
    return new Set(localResult.assonance.map((s) => s.word.toLowerCase()));
  }, [showAssonanceHighlight, localResult]);

  const consonanceWordSet = useMemo<Set<string> | null>(() => {
    if (!showConsonanceHighlight || !localResult || localResult.consonance.length === 0)
      return null;
    return new Set(localResult.consonance.map((s) => s.word.toLowerCase()));
  }, [showConsonanceHighlight, localResult]);

  const highlightActive = assonanceWordSet !== null || consonanceWordSet !== null;

  const highlightedNodes = useMemo(() => {
    if (!highlightActive) return null;
    const tokens = lyrics.split(/(\b[a-zA-Z']+\b)/);
    return tokens.map((token, i) => {
      const lower = token.toLowerCase();
      if (assonanceWordSet?.has(lower)) {
        return (
          <span
            key={i}
            className="rounded-[2px] underline decoration-amber-400 decoration-2 underline-offset-2"
            style={{ backgroundColor: "rgb(251 191 36 / 0.22)", color: "transparent" }}
          >
            {token}
          </span>
        );
      }
      if (consonanceWordSet?.has(lower)) {
        return (
          <span
            key={i}
            className="rounded-[2px] underline decoration-teal-400 decoration-2 underline-offset-2"
            style={{ backgroundColor: "rgb(45 212 191 / 0.20)", color: "transparent" }}
          >
            {token}
          </span>
        );
      }
      return (
        <span key={i} style={{ color: "transparent" }}>
          {token}
        </span>
      );
    });
  }, [highlightActive, lyrics, assonanceWordSet, consonanceWordSet]);

  return (
    <div className="flex flex-col h-full bg-background">
      {/* Screen reader live region */}
      <div {...liveRegionProps} data-testid="rhymesmith-live-region" />
      {/* Header */}
      <div className="flex items-center gap-3 px-4 py-3 border-b border-border shrink-0">
        <Link
          href="/lyric-lens"
          className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
          Lyric Lens
        </Link>
        <span className="text-border">/</span>
        <div className="flex items-center gap-2">
          <FlaskConical className="w-4 h-4 text-primary" />
          <h1 className="text-sm font-semibold text-foreground">RhymeSmith Toolkit</h1>
        </div>
        {songTitle && (
          <>
            <span className="text-border">/</span>
            <span className="text-xs text-muted-foreground truncate max-w-[180px]">
              {songTitle}
            </span>
          </>
        )}
        {styleKeywords.length > 0 && (
          <div className="flex gap-1 ml-2">
            {styleKeywords.slice(0, 4).map((kw) => (
              <span
                key={kw}
                className="text-[10px] px-1.5 py-0.5 rounded-full bg-primary/10 text-primary/80"
              >
                {kw}
              </span>
            ))}
          </div>
        )}
        {/* Genre detection chip */}
        <div className="relative ml-1" ref={genreDropdownRef}>
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                onClick={() => setGenreDropdownOpen((v) => !v)}
                aria-expanded={genreDropdownOpen}
                aria-haspopup="listbox"
                aria-label={`Genre: ${formatGenreLabel(displayGenre === "unknown" ? "auto" : displayGenre)}. Click to override.`}
                className={cn(
                  "flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-full border transition-colors cursor-pointer",
                  genreOverride !== "auto"
                    ? "bg-indigo-500/20 text-indigo-300 border-indigo-500/40 hover:bg-indigo-500/30"
                    : "bg-muted/30 text-muted-foreground/60 border-border/50 hover:bg-muted/50 hover:text-muted-foreground/80",
                )}
              >
                <Music className="w-2.5 h-2.5 flex-shrink-0" />
                <span>
                  {genreOverride !== "auto"
                    ? formatGenreLabel(genreOverride)
                    : displayGenre === "unknown"
                      ? "Unknown genre"
                      : formatGenreLabel(displayGenre)}
                </span>
                <ChevronDown className="w-2.5 h-2.5 flex-shrink-0 opacity-50" />
              </button>
            </TooltipTrigger>
            <TooltipContent side="bottom" className="text-xs max-w-[200px]">
              {genreOverride !== "auto"
                ? `Genre manually set to ${formatGenreLabel(genreOverride)} — click to change`
                : displayGenre === "unknown"
                  ? "No genre detected from style keywords — click to set one manually"
                  : `Detected genre: ${formatGenreLabel(displayGenre)} — click to override`}
            </TooltipContent>
          </Tooltip>
          {genreDropdownOpen && (
            <div
              role="listbox"
              aria-label="Select genre"
              className="absolute left-0 top-full mt-1 z-50 rounded-md border border-border bg-popover shadow-lg py-1 min-w-[130px]"
            >
              <button
                role="option"
                aria-selected={genreOverride === "auto"}
                type="button"
                onClick={() => {
                  setGenreOverride("auto");
                  setGenreDropdownOpen(false);
                }}
                className={cn(
                  "w-full text-left text-xs px-3 py-1.5 hover:bg-accent/50 transition-colors",
                  genreOverride === "auto"
                    ? "text-foreground font-medium"
                    : "text-muted-foreground",
                )}
              >
                Auto-detect
              </button>
              <div className="my-0.5 border-t border-border/50" />
              {ALL_GENRES.map((g) => (
                <button
                  key={g}
                  role="option"
                  aria-selected={genreOverride === g}
                  type="button"
                  onClick={() => {
                    setGenreOverride(g);
                    setGenreDropdownOpen(false);
                  }}
                  className={cn(
                    "w-full text-left text-xs px-3 py-1.5 hover:bg-accent/50 transition-colors",
                    genreOverride === g ? "text-indigo-300 font-medium" : "text-muted-foreground",
                  )}
                >
                  {formatGenreLabel(g)}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="ml-auto flex items-center gap-2">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                onClick={handleUndo}
                disabled={history.length === 0}
                aria-label="Undo last change"
              >
                <Undo2 className="w-3.5 h-3.5" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom" className="text-xs">
              Undo
            </TooltipContent>
          </Tooltip>
        </div>
      </div>

      {/* Body */}
      <div className="flex flex-1 overflow-hidden">
        {/* Left: Lyrics editor */}
        <div className="flex flex-col w-[45%] min-w-[280px] border-r border-border p-4 gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
              Lyrics
            </span>
            <Tooltip>
              <TooltipTrigger asChild>
                <Info className="w-3.5 h-3.5 text-muted-foreground/40 cursor-default" />
              </TooltipTrigger>
              <TooltipContent side="right" className="text-xs max-w-[220px]">
                Double-click any word to open the rhyme toolkit for that word.
              </TooltipContent>
            </Tooltip>
            <div className="ml-auto flex items-center gap-1.5">
              {highlightActive && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span className="flex items-center gap-2 px-2 py-0.5 rounded-full border border-border/50 bg-muted/30 text-[10px] text-muted-foreground/70 select-none cursor-default mr-0.5">
                      {showAssonanceHighlight && (
                        <span className="flex items-center gap-1">
                          <span className="inline-block w-2.5 h-2.5 rounded-sm bg-amber-400/60 ring-1 ring-amber-400/40 flex-shrink-0" />
                          Assonance
                        </span>
                      )}
                      {showAssonanceHighlight && showConsonanceHighlight && (
                        <span className="text-border">·</span>
                      )}
                      {showConsonanceHighlight && (
                        <span className="flex items-center gap-1">
                          <span className="inline-block w-2.5 h-2.5 rounded-sm bg-teal-400/60 ring-1 ring-teal-400/40 flex-shrink-0" />
                          Consonance
                        </span>
                      )}
                    </span>
                  </TooltipTrigger>
                  <TooltipContent side="bottom" className="text-xs max-w-[220px] space-y-1">
                    <p className="font-medium text-foreground/80">Highlight key</p>
                    <p className="flex items-center gap-1.5">
                      <span className="inline-block w-2.5 h-2.5 rounded-sm bg-amber-400/60 ring-1 ring-amber-400/40 flex-shrink-0" />
                      <span>
                        <span className="text-amber-300 font-medium">Amber</span> — assonance
                        (shared vowel sounds)
                      </span>
                    </p>
                    <p className="flex items-center gap-1.5">
                      <span className="inline-block w-2.5 h-2.5 rounded-sm bg-teal-400/60 ring-1 ring-teal-400/40 flex-shrink-0" />
                      <span>
                        <span className="text-teal-300 font-medium">Teal</span> — consonance (shared
                        consonant sounds)
                      </span>
                    </p>
                  </TooltipContent>
                </Tooltip>
              )}
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    onClick={() => setShowAssonanceHighlight((v) => !v)}
                    disabled={!localResult || localResult.assonance.length === 0}
                    aria-pressed={showAssonanceHighlight}
                    className={cn(
                      "text-[10px] font-semibold px-2 py-0.5 rounded-full border transition-colors select-none",
                      showAssonanceHighlight
                        ? "bg-amber-400/20 border-amber-400/60 text-amber-300"
                        : "bg-transparent border-border text-muted-foreground/50 hover:border-amber-400/40 hover:text-amber-300/70",
                      (!localResult || localResult.assonance.length === 0) &&
                        "opacity-40 cursor-not-allowed",
                    )}
                  >
                    Assonance
                  </button>
                </TooltipTrigger>
                <TooltipContent side="bottom" className="text-xs max-w-[200px]">
                  {!localResult
                    ? "Double-click a word first to find assonance matches"
                    : localResult.assonance.length === 0
                      ? "No assonance matches found for the selected word"
                      : showAssonanceHighlight
                        ? "Hide assonance highlights"
                        : `Highlight ${localResult.assonance.length} assonance match${localResult.assonance.length === 1 ? "" : "es"} in the lyrics`}
                </TooltipContent>
              </Tooltip>
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    onClick={() => setShowConsonanceHighlight((v) => !v)}
                    disabled={!localResult || localResult.consonance.length === 0}
                    aria-pressed={showConsonanceHighlight}
                    className={cn(
                      "text-[10px] font-semibold px-2 py-0.5 rounded-full border transition-colors select-none",
                      showConsonanceHighlight
                        ? "bg-teal-400/20 border-teal-400/60 text-teal-300"
                        : "bg-transparent border-border text-muted-foreground/50 hover:border-teal-400/40 hover:text-teal-300/70",
                      (!localResult || localResult.consonance.length === 0) &&
                        "opacity-40 cursor-not-allowed",
                    )}
                  >
                    Consonance
                  </button>
                </TooltipTrigger>
                <TooltipContent side="bottom" className="text-xs max-w-[200px]">
                  {!localResult
                    ? "Double-click a word first to find consonance matches"
                    : localResult.consonance.length === 0
                      ? "No consonance matches found for the selected word"
                      : showConsonanceHighlight
                        ? "Hide consonance highlights"
                        : `Highlight ${localResult.consonance.length} consonance match${localResult.consonance.length === 1 ? "" : "es"} in the lyrics`}
                </TooltipContent>
              </Tooltip>
            </div>
          </div>

          {selection && (
            <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-md bg-amber-500/10 border border-amber-500/30 text-xs">
              <span className="text-muted-foreground">Analysing:</span>
              <span className="font-bold text-amber-400">"{selection.word}"</span>
              {localLoading && !aiLoading && (
                <span className="flex items-center gap-1 ml-auto text-muted-foreground/60">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  Computing…
                </span>
              )}
              {aiLoading && (
                <span className="flex items-center gap-1 ml-auto text-muted-foreground/60">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  AI enriching…
                </span>
              )}
              {!localLoading && !aiLoading && aiResult && !aiFromCache && (
                <span className="flex items-center gap-1 ml-auto text-teal-400/80">
                  <Sparkles className="w-3 h-3" />
                  AI enriched
                </span>
              )}
              {!localLoading && !aiLoading && aiResult && aiFromCache && (
                <span
                  className="flex items-center gap-1 ml-auto text-amber-400/60"
                  title="Results served from local cache — no AI call was made"
                >
                  <Clock className="w-3 h-3" />
                  Cached
                </span>
              )}
            </div>
          )}

          {selection && aiParseFailed && !aiLoading && (
            <AiParseFailedBanner onRetry={handleRetryAi} />
          )}

          {selection && aiQuotaExceeded && !aiLoading && (
            <QuotaExceededBanner
              detail={aiQuotaExceeded}
              onDismiss={() => setAiQuotaExceeded(null)}
              testId="rhymesmith-quota-nudge"
            />
          )}

          <div className="relative flex-1 min-h-0 flex flex-col">
            <Textarea
              ref={textareaRef}
              value={lyrics}
              onChange={(e) => setLyrics(e.target.value)}
              onDoubleClick={handleDoubleClick}
              onScroll={(e) => setOverlayScrollTop(e.currentTarget.scrollTop)}
              placeholder={`Paste your lyrics here…\n\nDouble-click any word to open the rhyme toolkit for that word.`}
              className="h-full resize-none font-mono text-sm leading-relaxed bg-card/30 border-border focus:border-primary/40 selection:bg-amber-500/30"
              spellCheck={false}
            />

            {/* Assonance / consonance word highlight overlay */}
            {highlightActive && (
              <div
                className="absolute inset-0 pointer-events-none overflow-hidden rounded-md"
                aria-hidden="true"
              >
                <div
                  className="font-mono text-sm leading-relaxed whitespace-pre-wrap break-words px-3 py-2"
                  style={{ marginTop: -overlayScrollTop }}
                >
                  {highlightedNodes}
                </div>
              </div>
            )}

            {/* Line highlight overlay */}
            {lineHighlight && (
              <div
                className="absolute left-0 right-0 pointer-events-none border-l-2 border-amber-400 bg-amber-400/10"
                style={{
                  top: lineHighlight.top,
                  height: lineHighlight.height,
                  opacity: lineHighlight.fading ? 0 : 1,
                  transition: lineHighlight.fading ? "opacity 500ms ease-out" : "none",
                }}
                aria-hidden="true"
              />
            )}

            {/* Floating singability score badge */}
            {singabilityReport && (
              <div
                className={`absolute bottom-2 right-2 flex items-center gap-1.5 px-2 py-1 rounded-full border text-[11px] font-bold tabular-nums backdrop-blur-sm pointer-events-none select-none ${
                  singabilityReport.score >= 85
                    ? "bg-emerald-500/10 text-emerald-400 border-emerald-400/30"
                    : singabilityReport.score >= 70
                      ? "bg-amber-500/10 text-amber-400 border-amber-400/30"
                      : singabilityReport.score >= 50
                        ? "bg-orange-500/10 text-orange-400 border-orange-400/30"
                        : "bg-rose-500/10 text-rose-400 border-rose-400/30"
                }`}
                title="Singability score — see the panel on the right"
              >
                <span>♪</span>
                <span>{singabilityReport.score}</span>
              </div>
            )}
          </div>

          {lyrics.length === 0 && (
            <p className="text-[11px] text-muted-foreground/40 text-center">
              Or open a song from your{" "}
              <Link
                href="/workspace"
                className="underline hover:text-muted-foreground transition-colors"
              >
                Song Library
              </Link>
            </p>
          )}
        </div>

        {/* Right: Suggestion panel */}
        <div className="flex-1 flex flex-col overflow-hidden">
          {!selection ? (
            <SingabilityPanel report={singabilityReport} onIssueClick={handleIssueClick} />
          ) : (
            <div className="flex flex-col h-full overflow-hidden">
              <div className="px-4 pt-4 pb-2 shrink-0">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[10px] uppercase tracking-widest text-muted-foreground/60 font-semibold">
                      Rhyme suggestions for
                    </p>
                    <p className="text-xl font-bold text-foreground tracking-tight mt-0.5">
                      "{selection.word}"
                    </p>
                    <p className="text-[11px] text-muted-foreground/60 mt-0.5 truncate max-w-[340px]">
                      in: <em>{selection.lineText}</em>
                    </p>
                  </div>
                </div>
              </div>

              {localResult?.rhymesUnavailable && !localLoading && (
                <div
                  role="status"
                  data-testid="rhymes-unavailable-notice"
                  className="mx-4 mb-2 flex items-center gap-1.5 rounded-md border border-border/50 bg-muted/30 px-3 py-2 text-[11px] text-muted-foreground/70"
                >
                  <WifiOff className="w-3 h-3 shrink-0" aria-hidden="true" />
                  Rhyme suggestions temporarily unavailable
                </div>
              )}

              <Tabs
                defaultValue="perfect"
                className="flex flex-col flex-1 overflow-hidden px-4 pb-4"
              >
                <TabsList className="shrink-0 w-full justify-start overflow-x-auto gap-0 h-8 bg-muted/40 mb-3">
                  <TabsTrigger value="perfect" className="text-[11px] px-2.5 h-7">
                    Perfect
                    {localResult && (
                      <span className="ml-1 text-[9px] text-muted-foreground/60">
                        ({localResult.perfect.length})
                      </span>
                    )}
                  </TabsTrigger>
                  <TabsTrigger value="slant" className="text-[11px] px-2.5 h-7">
                    Slant
                    {localResult && (
                      <span className="ml-1 text-[9px] text-muted-foreground/60">
                        ({localResult.slant.length})
                      </span>
                    )}
                  </TabsTrigger>
                  <TabsTrigger value="multi" className="text-[11px] px-2.5 h-7">
                    Multisyl.
                    {localResult && (
                      <span className="ml-1 text-[9px] text-muted-foreground/60">
                        ({localResult.multisyllabic.length})
                      </span>
                    )}
                  </TabsTrigger>
                  <TabsTrigger value="internal" className="text-[11px] px-2.5 h-7">
                    Internal
                    {localResult && (
                      <span className="ml-1 text-[9px] text-muted-foreground/60">
                        ({localResult.internal.length})
                      </span>
                    )}
                  </TabsTrigger>
                  {localResult && (localResult.assonance?.length ?? 0) > 0 && (
                    <TabsTrigger value="assonance" className="text-[11px] px-2.5 h-7">
                      Assonance
                      <span className="ml-1 text-[9px] text-muted-foreground/60">
                        ({localResult.assonance.length})
                      </span>
                    </TabsTrigger>
                  )}
                  {localResult && (localResult.consonance?.length ?? 0) > 0 && (
                    <TabsTrigger value="consonance" className="text-[11px] px-2.5 h-7">
                      Consonance
                      <span className="ml-1 text-[9px] text-muted-foreground/60">
                        ({localResult.consonance.length})
                      </span>
                    </TabsTrigger>
                  )}
                  <TabsTrigger value="rsynonyms" className="text-[11px] px-2.5 h-7">
                    Rhyme+Syn.
                    {rhymingSynonyms.length > 0 && (
                      <span className="ml-1 text-[9px] text-muted-foreground/60">
                        ({rhymingSynonyms.length})
                      </span>
                    )}
                    {aiLoading && <Loader2 className="w-2.5 h-2.5 ml-1 animate-spin" />}
                  </TabsTrigger>
                  <TabsTrigger value="synonyms" className="text-[11px] px-2.5 h-7">
                    Synonyms
                    {plainSynonyms.length > 0 && (
                      <span className="ml-1 text-[9px] text-muted-foreground/60">
                        ({plainSynonyms.length})
                      </span>
                    )}
                    {aiLoading && <Loader2 className="w-2.5 h-2.5 ml-1 animate-spin" />}
                  </TabsTrigger>
                </TabsList>

                <div className="flex-1 overflow-y-auto pb-[50vh]">
                  <TabsContent value="perfect" className="mt-0 h-full">
                    <CategoryGrid
                      suggestions={localResult?.perfect ?? []}
                      aiOverrideMap={aiOverrideMaps.perfect}
                      sampleLines={sampleLines}
                      onReplace={handleReplace}
                      onInsert={handleInsert}
                      onCopy={handleCopy}
                      loading={localLoading}
                      emptyLabel="No perfect rhymes found for this word."
                      targetSyllables={localResult?.targetSyllables}
                    />
                  </TabsContent>
                  <TabsContent value="slant" className="mt-0 h-full">
                    <CategoryGrid
                      suggestions={localResult?.slant ?? []}
                      aiOverrideMap={aiOverrideMaps.slant}
                      sampleLines={sampleLines}
                      onReplace={handleReplace}
                      onInsert={handleInsert}
                      onCopy={handleCopy}
                      loading={localLoading}
                      emptyLabel="No slant rhymes found for this word."
                      targetSyllables={localResult?.targetSyllables}
                    />
                  </TabsContent>
                  <TabsContent value="multi" className="mt-0 h-full">
                    <CategoryGrid
                      suggestions={localResult?.multisyllabic ?? []}
                      aiOverrideMap={aiOverrideMaps.multisyllabic}
                      sampleLines={sampleLines}
                      onReplace={handleReplace}
                      onInsert={handleInsert}
                      onCopy={handleCopy}
                      loading={localLoading}
                      emptyLabel="No multisyllabic rhymes detected for this word."
                      targetSyllables={localResult?.targetSyllables}
                    />
                  </TabsContent>
                  <TabsContent value="internal" className="mt-0 h-full">
                    <CategoryGrid
                      suggestions={localResult?.internal ?? []}
                      aiOverrideMap={aiOverrideMaps.internal}
                      sampleLines={sampleLines}
                      onReplace={handleReplace}
                      onInsert={handleInsert}
                      onCopy={handleCopy}
                      loading={localLoading}
                      emptyLabel="No internal rhyme candidates found in this line."
                      targetSyllables={localResult?.targetSyllables}
                    />
                  </TabsContent>
                  <TabsContent value="assonance" className="mt-0 h-full">
                    <CategoryGrid
                      suggestions={localResult?.assonance ?? []}
                      aiOverrideMap={aiOverrideMaps.assonance}
                      sampleLines={sampleLines}
                      onReplace={handleReplace}
                      onInsert={handleInsert}
                      onCopy={handleCopy}
                      loading={localLoading}
                      emptyLabel="No assonance matches found for this word."
                      targetSyllables={localResult?.targetSyllables}
                    />
                  </TabsContent>
                  <TabsContent value="consonance" className="mt-0 h-full">
                    <CategoryGrid
                      suggestions={localResult?.consonance ?? []}
                      aiOverrideMap={aiOverrideMaps.consonance}
                      sampleLines={sampleLines}
                      onReplace={handleReplace}
                      onInsert={handleInsert}
                      onCopy={handleCopy}
                      loading={localLoading}
                      emptyLabel="No consonance matches found for this word."
                      targetSyllables={localResult?.targetSyllables}
                    />
                  </TabsContent>
                  <TabsContent value="rsynonyms" className="mt-0 h-full">
                    <CategoryGrid
                      suggestions={rhymingSynonyms}
                      aiOverrideMap={aiOverrideMaps.rhymingSynonyms}
                      sampleLines={sampleLines}
                      onReplace={handleReplace}
                      onInsert={handleInsert}
                      onCopy={handleCopy}
                      loading={aiLoading}
                      emptyLabel="AI is computing rhyming synonyms…"
                      targetSyllables={localResult?.targetSyllables}
                    />
                  </TabsContent>
                  <TabsContent value="synonyms" className="mt-0 h-full">
                    <CategoryGrid
                      suggestions={plainSynonyms}
                      aiOverrideMap={aiOverrideMaps.plainSynonyms}
                      sampleLines={sampleLines}
                      onReplace={handleReplace}
                      onInsert={handleInsert}
                      onCopy={handleCopy}
                      loading={aiLoading}
                      emptyLabel="AI is generating synonym suggestions…"
                      targetSyllables={localResult?.targetSyllables}
                    />
                  </TabsContent>
                </div>
              </Tabs>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
