import { useState, useCallback, useRef, useEffect, useMemo } from "react";
import { useAnnouncer } from "@/hooks/use-announcer";
import { useLocation } from "wouter";
import { useAuth } from "@clerk/react";
import {
  Music2,
  ClipboardPaste,
  X,
  Loader2,
  Sparkles,
  Link2,
  Mic2,
  BookOpen,
  Lightbulb,
  Heart,
  Network,
  GitFork,
  CheckCircle2,
  FlaskConical,
  GitBranch,
  TrendingUp,
  Eraser,
  Palette,
  GraduationCap,
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useSpeechPlayback } from "@/hooks/use-speech-playback";
import { ReadAloudBar } from "@/components/read-aloud-bar";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { useListSongs, useGetSong, getGetSongQueryKey } from "@workspace/api-client-react";
import { parseLyrics, SECTION_COLORS, type LyricLine, type LyricSection } from "@/lib/lyric-parser";
import { setStudioLoadPayload } from "@/lib/studio-handoff";
import { analyzeLineFiveD, buildConnectionCountMap, type FiveDResult } from "@/lib/deconstructor";
import { calculateSongCohesion, type SongCohesionResult } from "@/lib/cohesion-engine";
import {
  makeLyricsHash,
  loadCachedAnalysisWithLegacy,
  saveCachedAnalysis,
  clearCacheForLyrics,
  findAnalysisAcrossHashes,
} from "@/lib/deconstructor-cache";
import { buildConnectionMap } from "@/lib/connection-map";
import { SongMapGraph, DEFAULT_TRANSFORM } from "@/components/song-map-graph";
import type { ViewTransform } from "@/components/song-map-graph";
import { AppErrorBoundary } from "@/components/app-error-boundary";
import { CohesionMeter } from "@/components/cohesion-meter";
import { ConnectionMapView } from "@/components/connection-map-view";
import { EvolvePanel } from "@/components/evolve-panel";
import { isAiParseFailedError, throwForAiResponse } from "@/lib/ai-error";
import { useRateLimit } from "@/contexts/RateLimitContext";
import { AiParseFailedBanner } from "@/components/ai-parse-failed-banner";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { useKeyboardShortcuts } from "@/hooks/use-keyboard-shortcuts";
import { useEditHistory } from "@/hooks/use-edit-history";
import { buildSongMetadata } from "@/lib/evolve-utils";
import { analyzeFlow, lineSyllables } from "@/lib/flow-analyzer";
import { findStaleSyllableWords } from "@/lib/stale-syllable-check";
import type { SongExplainer } from "@/components/lyric-explainer-panel";

/* ------------------------------------------------------------------ */
/* Types                                                                */
/* ------------------------------------------------------------------ */

interface AIEnrichment {
  literalMeaning?: string;
  /** Songwriter-voice paraphrase from the saved song's explainer (≤20 words). */
  plainEnglish?: string;
  /** True when the explainer's stored quote no longer matches the current line text. */
  plainEnglishStale?: boolean;
  metaphorEngine?: { deviceType: string; explanation: string };
  literaryDevices?: string[];
  emotionalContribution?: { mood: string; intensity: number; role: string };
  cohesion?: { score: number; summary: string };
  loading: boolean;
  error?: string;
  /** Set when the server returned 502 ai_parse_failed. UI shows a friendly retry banner. */
  parseFailed?: boolean;
}

interface SelectedLine {
  line: LyricLine;
  section: LyricSection;
}

/* ------------------------------------------------------------------ */
/* Helpers                                                              */
/* ------------------------------------------------------------------ */

const CONNECTION_TYPE_COLORS: Record<string, string> = {
  rhyme: "text-violet-400",
  echo: "text-blue-400",
  motif: "text-rose-400",
  theme: "text-amber-400",
  structure: "text-emerald-400",
};

const CONNECTION_TYPE_LABELS: Record<string, string> = {
  rhyme: "Rhyme",
  echo: "Echo",
  motif: "Motif",
  theme: "Theme",
  structure: "Structure",
};

function CircleGauge({ score, size = 64 }: { score: number; size?: number }) {
  const radius = (size - 8) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (score / 100) * circumference;
  const color = score >= 70 ? "#a78bfa" : score >= 40 ? "#fbbf24" : "#64748b";

  return (
    <svg width={size} height={size} className="shrink-0">
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke="currentColor"
        strokeWidth={4}
        className="text-white/10"
      />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke={color}
        strokeWidth={4}
        strokeDasharray={circumference}
        strokeDashoffset={dashOffset}
        strokeLinecap="round"
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
        style={{ transition: "stroke-dashoffset 0.5s ease" }}
      />
      <text
        x={size / 2}
        y={size / 2}
        textAnchor="middle"
        dominantBaseline="middle"
        fontSize={size / 4.5}
        fontWeight="bold"
        fill={color}
      >
        {score}
      </text>
    </svg>
  );
}

function Shimmer() {
  return (
    <div className="space-y-2 animate-pulse">
      <div className="h-3 bg-white/10 rounded w-full" />
      <div className="h-3 bg-white/10 rounded w-4/5" />
      <div className="h-3 bg-white/10 rounded w-3/5" />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Deconstructor Panel Content                                          */
/* ------------------------------------------------------------------ */

function DeconstructorContent({
  result,
  ai,
  highlightedLineId,
  onHoverConnection,
  onLeaveConnection,
  isRhythmOutlier,
  sectionAvgSyllables,
  onForge,
  onRefreshPlainEnglish,
  refreshingPlainEnglish,
  canGeneratePlainEnglish,
  onRetryAi,
  onDismissAiError,
}: {
  result: FiveDResult;
  ai: AIEnrichment;
  highlightedLineId: string | null;
  onHoverConnection: (lineId: string) => void;
  onLeaveConnection: () => void;
  isRhythmOutlier?: boolean;
  sectionAvgSyllables?: number;
  onForge?: () => void;
  onRefreshPlainEnglish?: () => void;
  refreshingPlainEnglish?: boolean;
  canGeneratePlainEnglish?: boolean;
  /** Re-run the AI enrichment for the currently selected line. */
  onRetryAi?: () => void;
  /** Dismiss the AI enrichment error banner. */
  onDismissAiError?: () => void;
}) {
  const em = ai.emotionalContribution ?? result.dimensions.emotionalContribution;
  const cohScore = ai.cohesion?.score ?? result.cohesion.score;
  const cohSummary = ai.cohesion?.summary ?? result.dimensions.cohesionSummary;

  const roleBadgeColor: Record<string, string> = {
    Anchor: "bg-violet-500/20 text-violet-300",
    Pivot: "bg-amber-500/20 text-amber-300",
    Builder: "bg-blue-500/20 text-blue-300",
    Release: "bg-emerald-500/20 text-emerald-300",
  };

  return (
    <div className="space-y-3 pb-4">
      <blockquote className="border-l-2 border-primary/60 pl-3 italic text-sm text-foreground/80 leading-relaxed">
        &ldquo;{result.quote}&rdquo;
        <span className="block not-italic text-xs text-muted-foreground mt-1">
          — {result.sectionLabel}
        </span>
      </blockquote>

      {/* In Plain English (from saved-song explainer) */}
      {(ai.plainEnglish || canGeneratePlainEnglish) && (
        <div
          className={`rounded-lg border p-3 space-y-1.5 ${
            ai.plainEnglishStale ? "border-amber-500/40 bg-amber-500/5" : "border-border bg-card/50"
          }`}
        >
          <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
            <BookOpen className="w-3.5 h-3.5" />
            In Plain English
            {ai.plainEnglishStale && (
              <span
                className="ml-1 text-[10px] normal-case tracking-normal text-amber-300/80"
                title="The lyric changed since this paraphrase was generated"
              >
                stale
              </span>
            )}
            {onRefreshPlainEnglish && canGeneratePlainEnglish && (
              <button
                type="button"
                onClick={onRefreshPlainEnglish}
                disabled={refreshingPlainEnglish}
                className="ml-auto text-[10px] normal-case tracking-normal text-muted-foreground/70 hover:text-foreground inline-flex items-center gap-1 disabled:opacity-50"
                title="Regenerate the explainer for this section"
              >
                {refreshingPlainEnglish ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <Sparkles className="w-3 h-3" />
                )}
                {ai.plainEnglish ? "Refresh" : "Generate"}
              </button>
            )}
          </div>
          {ai.plainEnglish ? (
            <p className="text-sm leading-relaxed">{ai.plainEnglish}</p>
          ) : (
            <p className="text-xs text-muted-foreground/70 italic">
              No paraphrase yet for this line. Generate the explainer to see it.
            </p>
          )}
        </div>
      )}

      {/* Literal Meaning */}
      <div className="rounded-lg border border-border bg-card/50 p-3 space-y-1.5">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
          <BookOpen className="w-3.5 h-3.5" />
          Literal Meaning
        </div>
        {ai.loading && !ai.literalMeaning ? (
          <Shimmer />
        ) : (
          <p className="text-sm leading-relaxed">
            {ai.literalMeaning ?? result.dimensions.literalMeaning}
          </p>
        )}
      </div>

      {/* Metaphor & Subtext */}
      <div className="rounded-lg border border-border bg-card/50 p-3 space-y-1.5">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
          <Lightbulb className="w-3.5 h-3.5" />
          Metaphor &amp; Subtext
        </div>
        {ai.loading && !ai.metaphorEngine ? (
          <Shimmer />
        ) : (
          <>
            <Badge variant="secondary" className="text-xs">
              {ai.metaphorEngine?.deviceType ?? result.dimensions.metaphorEngine.deviceType}
            </Badge>
            <p className="text-sm leading-relaxed mt-1">
              {ai.metaphorEngine?.explanation ?? result.dimensions.metaphorEngine.explanation}
            </p>
          </>
        )}
      </div>

      {/* Literary Devices */}
      <div className="rounded-lg border border-border bg-card/50 p-3 space-y-1.5">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
          <Sparkles className="w-3.5 h-3.5" />
          Literary Devices
        </div>
        {ai.loading && !ai.literaryDevices ? (
          <Shimmer />
        ) : (
          <div className="flex flex-wrap gap-1.5 mt-1">
            {(ai.literaryDevices ?? result.dimensions.literaryDevices).map((d) => (
              <Badge key={d} className="text-xs bg-primary/15 text-primary border-primary/30">
                {d}
              </Badge>
            ))}
          </div>
        )}
      </div>

      {/* Emotional Contribution */}
      <div className="rounded-lg border border-border bg-card/50 p-3 space-y-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
          <Heart className="w-3.5 h-3.5" />
          Emotional Contribution
        </div>
        {ai.loading && !ai.emotionalContribution ? (
          <Shimmer />
        ) : (
          <div className="space-y-2">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-sm font-medium">{em.mood}</span>
              <span
                className={`text-xs px-2 py-0.5 rounded-full font-medium ${roleBadgeColor[em.role] ?? "bg-zinc-500/20 text-zinc-300"}`}
              >
                {em.role}
              </span>
            </div>
            <div className="space-y-1">
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>Intensity</span>
                <span>{em.intensity}/10</span>
              </div>
              <Progress value={em.intensity * 10} className="h-1.5" />
            </div>
          </div>
        )}
      </div>

      {/* Cohesion & Connection */}
      <div className="rounded-lg border border-border bg-card/50 p-3 space-y-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
          <Network className="w-3.5 h-3.5" />
          Cohesion &amp; Connection
        </div>
        <div className="flex items-start gap-3">
          <CircleGauge score={cohScore} size={60} />
          <div className="flex-1 min-w-0">
            {ai.loading && !ai.cohesion ? (
              <Shimmer />
            ) : (
              <p className="text-sm leading-relaxed">{cohSummary}</p>
            )}
          </div>
        </div>

        {result.connectionMap.length > 0 && (
          <div className="space-y-1 mt-2 max-h-40 overflow-y-auto pr-1">
            {result.connectionMap.map((conn, i) => (
              <button
                key={i}
                className={`w-full text-left text-xs px-2 py-1.5 rounded transition-colors flex items-center gap-2 hover:bg-white/5 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary ${highlightedLineId === conn.lineId ? "bg-white/10" : ""}`}
                onMouseEnter={() => onHoverConnection(conn.lineId)}
                onMouseLeave={onLeaveConnection}
                onFocus={() => onHoverConnection(conn.lineId)}
                onBlur={onLeaveConnection}
                aria-label={`${CONNECTION_TYPE_LABELS[conn.type]} link to ${conn.sectionLabel}: ${conn.detail}`}
              >
                <Link2
                  className={`w-3 h-3 shrink-0 ${CONNECTION_TYPE_COLORS[conn.type] ?? "text-muted-foreground"}`}
                />
                <span className={`font-medium shrink-0 ${CONNECTION_TYPE_COLORS[conn.type] ?? ""}`}>
                  {CONNECTION_TYPE_LABELS[conn.type]}
                </span>
                <span className="text-muted-foreground truncate">{conn.sectionLabel}</span>
                <span className="text-foreground/60 truncate">{conn.detail}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Singability */}
      <div className="rounded-lg border border-border bg-card/50 p-3 space-y-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
          <Mic2 className="w-3.5 h-3.5" />
          Singability
        </div>
        <div className="space-y-1">
          <div className="flex justify-between text-xs">
            <span className="text-muted-foreground">{result.singability.syllables} syllables</span>
            <span className="text-muted-foreground">
              Ideal: {result.singability.idealMin}–{result.singability.idealMax}
            </span>
          </div>
          <Progress value={result.singability.score * 10} className="h-1.5" />
          <p className="text-xs text-muted-foreground">
            {result.singability.score >= 8
              ? "Excellent flow — sits comfortably in the singable range."
              : result.singability.score >= 5
                ? "Good singability — slight deviation from the ideal range."
                : "Consider adjusting syllable count for easier delivery."}
          </p>
          {isRhythmOutlier && sectionAvgSyllables !== undefined && onForge && (
            <div className="pt-1 flex items-center gap-2 flex-wrap">
              <span className="text-[10px] text-amber-400/70">
                {result.singability.syllables > sectionAvgSyllables ? "Above" : "Below"} section avg
                ({sectionAvgSyllables} syl)
              </span>
              <button
                onClick={onForge}
                className="flex items-center gap-1 text-[10px] text-muted-foreground/60 hover:text-foreground transition-colors underline-offset-2 hover:underline"
                title="Send this line to Variant Forge"
              >
                <GitBranch className="w-3 h-3" />
                Forge this line
              </button>
            </div>
          )}
        </div>
      </div>

      {ai.parseFailed && onRetryAi && <AiParseFailedBanner onRetry={onRetryAi} />}

      {ai.error && !ai.parseFailed && (
        <div className="flex items-center gap-2 text-xs text-destructive/80 bg-destructive/10 rounded px-2 py-1">
          <span className="flex-1">AI enrichment unavailable: {ai.error}</span>
          {onDismissAiError && (
            <button
              type="button"
              onClick={onDismissAiError}
              aria-label="Dismiss error"
              className="shrink-0 text-destructive/40 hover:text-destructive/80 transition-colors"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Main LyricLensPage                                                  */
/* ------------------------------------------------------------------ */

export function LyricLensPage() {
  const { getToken } = useAuth();
  const [location, navigate] = useLocation();
  const { data: songsData } = useListSongs({ limit: 200 });
  const songs = useMemo(() => songsData?.items ?? [], [songsData]);

  const [inputMode, setInputMode] = useState<"library" | "paste">("paste");
  const [selectedSongId, setSelectedSongId] = useState<string>("");
  const [pastedLyrics, setPastedLyrics] = useState<string>(() => {
    try {
      const val = sessionStorage.getItem("lyric-loom-lens-load");
      if (val) {
        sessionStorage.removeItem("lyric-loom-lens-load");
        // Try JSON payload (written by Studio's "Lyric Lens" button).
        try {
          const parsed = JSON.parse(val) as { lyrics?: string };
          if (parsed && typeof parsed === "object" && typeof parsed.lyrics === "string") {
            return parsed.lyrics;
          }
        } catch {}
        // Fall back to legacy plain-string format.
        return val;
      }
    } catch {}
    return "";
  });
  // Lens dirty tracking — pasted lyrics are the only editable surface here.
  // Baseline is whatever the page loaded with (incoming Studio lyrics or
  // empty). Any deviation from that baseline counts as an unsaved edit —
  // including deleting non-empty baseline lyrics down to "" — so we compare
  // against the baseline directly rather than gating on non-empty input.
  const pastedLyricsBaselineRef = useRef<string>(pastedLyrics);
  const pastedLyricsTextareaRef = useRef<HTMLTextAreaElement>(null);
  useUnsavedChangesGuard(
    inputMode === "paste" && pastedLyrics !== pastedLyricsBaselineRef.current,
    "Lyric Lens",
  );
  const [songTitle, setSongTitle] = useState("");

  const [selectedLine, setSelectedLine] = useState<SelectedLine | null>(null);
  const [heuristicResult, setHeuristicResult] = useState<FiveDResult | null>(null);
  const [aiEnrichment, setAiEnrichment] = useState<AIEnrichment>({ loading: false });
  /**
   * Local mirror of the saved-song explainer payload (mutated when the user
   * triggers a per-section refresh from the Lens). Falls back to the value
   * stored on the saved song record from `useListSongs`.
   */
  const [explainerOverride, setExplainerOverride] = useState<{
    songId: number;
    explainer: SongExplainer;
  } | null>(null);
  const [refreshingPlainEnglish, setRefreshingPlainEnglish] = useState(false);
  const [highlightedLineId, setHighlightedLineId] = useState<string | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [mapActiveTypes, setMapActiveTypes] = useState<Set<string>>(
    () => new Set(["rhyme", "echo", "motif", "theme", "structure"]),
  );
  const [showSongMap, setShowSongMap] = useState(false);
  const [showEvolvePanel, setShowEvolvePanel] = useState(false);
  const [savedFromCache, setSavedFromCache] = useState(false);
  const [liveAnalyzedLineIds, setLiveAnalyzedLineIds] = useState<Set<string>>(new Set());
  const [deconstructorTab, setDeconstructorTab] = useState<"analysis" | "map">("analysis");
  const [confirmClear, setConfirmClear] = useState(false);
  const [cacheVersion, setCacheVersion] = useState(0);
  // Pending Forge action — set when a Forge button is clicked while analysis is visible.
  // Stored as `() => action` to avoid React mistaking it for an updater function.
  const [pendingForgeAction, setPendingForgeAction] = useState<(() => void) | null>(null);
  const confirmClearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (confirmClearTimerRef.current !== null) clearTimeout(confirmClearTimerRef.current);
    },
    [],
  );

  // Tool strip scroll-shadow state
  const toolStripRef = useRef<HTMLDivElement>(null);
  const [toolStripScroll, setToolStripScroll] = useState({
    canScrollLeft: false,
    canScrollRight: false,
  });
  useEffect(() => {
    const el = toolStripRef.current;
    if (!el) return;
    const check = () => {
      setToolStripScroll({
        canScrollLeft: el.scrollLeft > 0,
        canScrollRight: el.scrollLeft + el.clientWidth < el.scrollWidth - 1,
      });
    };
    check();
    el.addEventListener("scroll", check, { passive: true });
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => {
      el.removeEventListener("scroll", check);
      ro.disconnect();
    };
  }, []);

  const { announce, liveRegionProps } = useAnnouncer();

  const { toast } = useToast();
  const rateLimit = useRateLimit();

  const lineRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const analysisAbortRef = useRef<AbortController | null>(null);
  /**
   * Persists the Song Map's view transform across panel toggles and tab switches
   * without triggering parent re-renders on every pan/pinch frame.
   */
  const songMapTransformRef = useRef<ViewTransform>(DEFAULT_TRANSFORM);
  const handleSongMapTransformChange = useCallback((t: ViewTransform) => {
    songMapTransformRef.current = t;
  }, []);

  /**
   * Numeric saved-song id for the currently-displayed song (library mode only).
   * When the user is in paste mode there is no saved record and per-line
   * explainer paraphrases are unavailable.
   */
  const currentSongNumericId = useMemo<number | null>(() => {
    if (inputMode !== "library" || !selectedSongId) return null;
    const n = Number(selectedSongId);
    return Number.isFinite(n) ? n : null;
  }, [inputMode, selectedSongId]);

  // Lazy-fetch the full song (lyrics + explainer) when the user picks
  // one from their library. The list endpoint only returns slim summaries.
  const { data: currentFullSong } = useGetSong(currentSongNumericId ?? 0, {
    query: {
      queryKey: getGetSongQueryKey(currentSongNumericId ?? 0),
      enabled: currentSongNumericId != null,
      staleTime: 30_000,
    },
  });

  /* Active lyrics source */
  const activeLyrics = useMemo(() => {
    if (inputMode === "library" && currentSongNumericId != null) {
      return currentFullSong?.lyrics ?? "";
    }
    return pastedLyrics;
  }, [inputMode, currentSongNumericId, currentFullSong, pastedLyrics]);

  /**
   * Resolved explainer payload — uses an in-memory override after a per-section
   * refresh (so the user sees the new paraphrase immediately) and otherwise
   * falls back to the value stored on the saved song record.
   */
  const currentExplainer = useMemo<SongExplainer | null>(() => {
    if (currentSongNumericId == null) return null;
    if (explainerOverride && explainerOverride.songId === currentSongNumericId) {
      return explainerOverride.explainer;
    }
    return (currentFullSong?.explainer as SongExplainer | null | undefined) ?? null;
  }, [currentSongNumericId, currentFullSong, explainerOverride]);

  const parsed = useMemo(
    () => (activeLyrics.trim() ? parseLyrics(activeLyrics) : null),
    [activeLyrics],
  );

  const connectionCounts = useMemo(
    () => (parsed ? buildConnectionCountMap(parsed) : new Map<string, number>()),
    [parsed],
  );

  const cohesionResult = useMemo<SongCohesionResult | null>(() => {
    if (!parsed || parsed.totalLines === 0) return null;
    try {
      return calculateSongCohesion(parsed);
    } catch {
      return null;
    }
  }, [parsed]);

  const evolveMetadata = useMemo(() => {
    if (!parsed || parsed.totalLines === 0) return null;
    try {
      return buildSongMetadata(parsed);
    } catch {
      return null;
    }
  }, [parsed]);

  const flowData = useMemo(() => (parsed ? analyzeFlow(parsed) : new Map()), [parsed]);

  const lyricsHash = useMemo(() => makeLyricsHash(activeLyrics), [activeLyrics]);

  const [readAloudRate, setReadAloudRate] = useState(0.9);
  const [readAloudVoiceURI, setReadAloudVoiceURI] = useState<string | null>(null);

  const speech = useSpeechPlayback(parsed?.sections ?? null, readAloudRate, readAloudVoiceURI);

  /* Track which line IDs have a cached analysis for the current lyrics */
  const cachedLineIds = useMemo(() => {
    if (!parsed || !activeLyrics.trim()) return new Set<string>();
    const ids = new Set<string>();
    for (const section of parsed.sections) {
      for (const line of section.lines) {
        if (loadCachedAnalysisWithLegacy(activeLyrics, lyricsHash, line.id)) {
          ids.add(line.id);
        }
      }
    }
    return ids;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lyricsHash, parsed, cacheVersion]);

  /**
   * Lines that had a saved analysis in a previous lyricsHash but whose text has
   * since changed — shown with an amber "stale" indicator.
   * A line is stale only when:
   *   1. It has no entry under the current lyricsHash (not in cachedLineIds)
   *   2. An entry exists under a different hash
   *   3. The stored quote differs from the current line text (text actually changed)
   */
  const staleLineIds = useMemo(() => {
    if (!parsed || !activeLyrics.trim()) return new Set<string>();
    const ids = new Set<string>();
    for (const section of parsed.sections) {
      for (const line of section.lines) {
        if (cachedLineIds.has(line.id)) continue;
        const found = findAnalysisAcrossHashes(line.id, lyricsHash);
        if (found && found.analysis.quote !== undefined && found.analysis.quote !== line.text) {
          ids.add(line.id);
        }
      }
    }
    return ids;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lyricsHash, parsed, cachedLineIds, cacheVersion]);

  /**
   * Track song IDs we've already shown the stale-syllable toast for so we
   * don't re-notify every time React re-renders or the query refetches.
   */
  const staleSyllableNotifiedRef = useRef<Set<number>>(new Set());

  /**
   * When a saved song is loaded from the library, check whether its lyrics
   * contain any words whose syllable counts changed in task #902.  If so,
   * show a one-time toast so the writer can re-verify their line lengths.
   *
   * The check fires once per song per page session (tracked via
   * staleSyllableNotifiedRef) so it does not re-fire on routine refetches.
   */
  useEffect(() => {
    if (currentSongNumericId == null || !currentFullSong?.lyrics) return;
    if (staleSyllableNotifiedRef.current.has(currentSongNumericId)) return;
    staleSyllableNotifiedRef.current.add(currentSongNumericId);

    const staleWords = findStaleSyllableWords(currentFullSong.lyrics);
    if (staleWords.length === 0) return;

    const wordList = staleWords
      .map((w) => `${w.word} (was ${w.oldCount}, now ${w.newCount})`)
      .join(", ");
    toast({
      title: "Syllable counts updated",
      description: `This song contains words whose counts changed: ${wordList}. Your line lengths may look different than when you saved it.`,
    });
  }, [currentSongNumericId, currentFullSong?.lyrics, toast]);

  /* Handle song select from library */
  const handleSongSelect = useCallback(
    (songId: string) => {
      setSelectedSongId(songId);
      const song = songs.find((s) => String(s.id) === songId);
      setSongTitle(song?.songTitle.split("\n")[0] ?? "");
      setSelectedLine(null);
      setHeuristicResult(null);
      setAiEnrichment({ loading: false });
      setSavedFromCache(false);
      setLiveAnalyzedLineIds(new Set());
      setExplainerOverride(null);
    },
    [songs],
  );

  /**
   * Derived "In plain English" paraphrase for the currently-selected line.
   * Returns the paraphrase plus a `stale` flag when the stored quote no
   * longer matches the current line text (i.e. lyric edited after the
   * explainer was generated).
   */
  const selectedLinePlainEnglish = useMemo<{
    paraphrase: string | undefined;
    stale: boolean;
  } | null>(() => {
    if (!selectedLine) return null;
    if (currentSongNumericId == null) return null;
    const entry = currentExplainer?.lines[selectedLine.line.id];
    if (!entry) return { paraphrase: undefined, stale: false };
    return {
      paraphrase: entry.paraphrase,
      stale: entry.quote !== selectedLine.line.text,
    };
  }, [selectedLine, currentExplainer, currentSongNumericId]);

  /**
   * Per-section refresh — regenerates the section paragraph and every line
   * paraphrase inside it, then mirrors the result into `explainerOverride`
   * so the panel updates without waiting for `useListSongs` to refetch.
   */
  const handleRefreshPlainEnglish = useCallback(async () => {
    if (!selectedLine || !parsed || currentSongNumericId == null) return;
    setRefreshingPlainEnglish(true);
    try {
      const token = await getToken();
      const resp = await fetch("/api/overview/explainer/section", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          songId: currentSongNumericId,
          songTitle,
          sectionId: selectedLine.section.id,
          sections: parsed.sections.map((s) => ({
            id: s.id,
            label: s.label,
            lines: s.lines.map((l) => ({ id: l.id, text: l.text })),
          })),
        }),
      });
      if (!resp.ok) {
        await throwForAiResponse(resp, "Request failed");
      }
      const data = (await resp.json()) as {
        explainer: SongExplainer;
        generatedAt: string;
      };
      setExplainerOverride({
        songId: currentSongNumericId,
        explainer: data.explainer,
      });
    } catch (e) {
      const rate = rateLimit.tripFromError(e);
      if (rate) {
        toast({
          title: "Rate limited",
          description: `Too many AI requests — retry in ${rate.retryAfterSeconds}s.`,
          variant: "destructive",
        });
      } else {
        const message = e instanceof Error ? e.message : "Unknown error";
        toast({
          title: "Plain-English refresh failed",
          description: message,
          variant: "destructive",
        });
      }
    } finally {
      setRefreshingPlainEnglish(false);
    }
  }, [selectedLine, parsed, currentSongNumericId, songTitle, getToken, toast, rateLimit]);

  /**
   * Merge the live AI enrichment with the persisted plain-English paraphrase
   * so DeconstructorContent renders both without us having to mutate
   * `aiEnrichment` state on every explainer change.
   */
  const mergedAiEnrichment = useMemo<AIEnrichment>(() => {
    if (!selectedLinePlainEnglish) return aiEnrichment;
    return {
      ...aiEnrichment,
      plainEnglish: selectedLinePlainEnglish.paraphrase,
      plainEnglishStale: selectedLinePlainEnglish.stale,
    };
  }, [aiEnrichment, selectedLinePlainEnglish]);

  /* Analyze a clicked line */
  const handleLineClick = useCallback(
    async (line: LyricLine, section: LyricSection) => {
      if (!parsed) return;

      analysisAbortRef.current?.abort();
      const abort = new AbortController();
      analysisAbortRef.current = abort;

      setSelectedLine({ line, section });
      if (window.innerWidth < 768) setMobileOpen(true);
      setDeconstructorTab("analysis");

      const result = analyzeLineFiveD(line, section, parsed);
      setHeuristicResult(result);

      /* Check cache first (transparently re-keys legacy hashes) */
      const cached = loadCachedAnalysisWithLegacy(activeLyrics, lyricsHash, line.id);
      if (cached) {
        setSavedFromCache(true);
        setLiveAnalyzedLineIds((prev) => new Set([...prev, line.id]));
        setAiEnrichment({ loading: false, ...cached.ai });
        announce("Analysis ready");
        return;
      }

      setSavedFromCache(false);
      setAiEnrichment({ loading: true });

      const surroundingLines = section.lines
        .filter((l) => l.id !== line.id)
        .slice(Math.max(0, line.lineIndex - 2), line.lineIndex + 3)
        .map((l) => l.text);

      try {
        const token = await getToken();
        const response = await fetch("/api/deconstructor", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({
            line: line.text,
            lineIndex: line.lineIndex,
            sectionType: section.type,
            surroundingLines,
            fullLyrics: activeLyrics.slice(0, 3000),
            songTitle,
          }),
          signal: abort.signal,
        });

        if (!response.ok) {
          await throwForAiResponse(response, "AI request failed");
        }

        const data = (await response.json()) as {
          literalMeaning?: string;
          metaphorEngine?: { deviceType: string; explanation: string };
          literaryDevices?: string[];
          emotionalContribution?: { mood: string; intensity: number; role: string };
          cohesion?: { score: number; summary: string };
        };

        if (!abort.signal.aborted) {
          const enrichment: AIEnrichment = {
            loading: false,
            literalMeaning: data.literalMeaning,
            metaphorEngine: data.metaphorEngine,
            literaryDevices: data.literaryDevices,
            emotionalContribution: data.emotionalContribution,
            cohesion: data.cohesion,
          };
          setAiEnrichment(enrichment);
          announce("Analysis ready");
          setSavedFromCache(true);
          setLiveAnalyzedLineIds((prev) => new Set([...prev, line.id]));
          setCacheVersion((v) => v + 1);
          saveCachedAnalysis(lyricsHash, line.id, {
            heuristic: result,
            ai: {
              literalMeaning: data.literalMeaning,
              metaphorEngine: data.metaphorEngine,
              literaryDevices: data.literaryDevices,
              emotionalContribution: data.emotionalContribution,
              cohesion: data.cohesion,
            },
            savedAt: Date.now(),
            quote: line.text,
          });
        }
      } catch (err) {
        if (!abort.signal.aborted) {
          const rate = rateLimit.tripFromError(err);
          if (rate) {
            setAiEnrichment({
              loading: false,
              error: `Rate limited — retry in ${rate.retryAfterSeconds}s.`,
            });
          } else if (isAiParseFailedError(err)) {
            setAiEnrichment({ loading: false, parseFailed: true });
          } else {
            setAiEnrichment({
              loading: false,
              error: err instanceof Error ? err.message : "Unknown error",
            });
          }
        }
      }
    },
    [parsed, activeLyrics, lyricsHash, songTitle, getToken, rateLimit, announce],
  );

  /* Stop read-aloud when lyrics change */
  useEffect(() => {
    speech.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeLyrics]);

  /* Scroll active read-aloud line into view */
  useEffect(() => {
    if (!speech.activeLineId) return;
    const el = lineRefs.current.get(speech.activeLineId);
    el?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [speech.activeLineId]);

  /* Keyboard nav */
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSelectedLine(null);
        setMobileOpen(false);
        return;
      }
      if (e.key === " " && parsed && parsed.totalLines > 0) {
        const tag = (e.target as HTMLElement).tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
        e.preventDefault();
        speech.toggle();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [parsed, speech]);

  const handleLineHover = useCallback(
    (line: LyricLine, section: LyricSection) => {
      if (!parsed) return;
      setHighlightedLineId(line.id);
      setSelectedLine({ line, section });
      const result = analyzeLineFiveD(line, section, parsed);
      setHeuristicResult(result);
      setAiEnrichment({ loading: false });
      setSavedFromCache(false);
    },
    [parsed],
  );

  const handleToggleMapType = useCallback((type: string) => {
    setMapActiveTypes((prev) => {
      const next = new Set(prev);
      if (next.has(type)) {
        next.delete(type);
      } else {
        next.add(type);
      }
      return next;
    });
  }, []);

  const handleResetMapTypes = useCallback(() => {
    setMapActiveTypes(new Set(["rhyme", "echo", "motif", "theme", "structure"]));
  }, []);

  /** If analysis is visible, gate the forge action behind a confirmation dialog.
   *  Otherwise execute it immediately. */
  const requestForge = useCallback(
    (action: () => void) => {
      if (selectedLine && heuristicResult) {
        // Wrap in arrow so React doesn't treat the stored function as an updater.
        setPendingForgeAction(() => action);
      } else {
        action();
      }
    },
    [selectedLine, heuristicResult],
  );

  const handleForgeLine = useCallback(() => {
    if (!selectedLine) return;
    const line = selectedLine;
    requestForge(() => {
      try {
        sessionStorage.setItem("lyric-loom-variant-forge-load", line.line.text);
        sessionStorage.setItem("lyric-loom-variant-forge-section", line.section.label);
      } catch {}
      navigate("/lyric-lens/variant-forge");
    });
  }, [selectedLine, navigate, requestForge]);

  const handleClearSavedAnalyses = useCallback(() => {
    if (!confirmClear) {
      setConfirmClear(true);
      if (confirmClearTimerRef.current !== null) clearTimeout(confirmClearTimerRef.current);
      confirmClearTimerRef.current = setTimeout(() => {
        setConfirmClear(false);
        confirmClearTimerRef.current = null;
      }, 3000);
      return;
    }
    if (confirmClearTimerRef.current !== null) {
      clearTimeout(confirmClearTimerRef.current);
      confirmClearTimerRef.current = null;
    }
    setConfirmClear(false);
    const count = clearCacheForLyrics(lyricsHash);
    setCacheVersion((v) => v + 1);
    setLiveAnalyzedLineIds(new Set());
    setSavedFromCache(false);
    toast({
      title:
        count > 0
          ? `${count} saved ${count === 1 ? "analysis" : "analyses"} cleared`
          : "No saved analyses to clear",
      description: count > 0 ? "All green indicators have been removed." : undefined,
    });
  }, [confirmClear, lyricsHash, toast]);

  const closePanel = () => {
    const prevLine = selectedLine;
    setSelectedLine(null);
    setMobileOpen(false);
    if (prevLine) {
      lineRefs.current.get(prevLine.line.id)?.focus();
    }
  };

  // ─── Lens edit history + keyboard shortcuts ────────────────────────
  // Coalesced undo/redo for the pasted lyrics textarea (paste mode only).
  const lyricsHistory = useEditHistory(pastedLyrics, setPastedLyrics);

  /**
   * Cmd/Ctrl+S — "save edits". The Lens itself doesn't own a save endpoint;
   * the closest thing to "save these lyrics" is to hand them off to Studio,
   * where the user has the full save / branch / version-history toolkit.
   * In library mode there's nothing to save (lyrics aren't editable), so we
   * fall through to a friendly toast.
   */
  const handleLensSave = useCallback(() => {
    if (inputMode === "paste" && pastedLyrics.trim()) {
      setStudioLoadPayload({
        songTitle: songTitle || "",
        keywordStyles: "",
        styleDescription: "",
        lyrics: pastedLyrics,
        notes: "",
      });
      pastedLyricsBaselineRef.current = pastedLyrics;
      toast({
        title: "Lyrics handed off to Studio",
        description: "Open Studio to save them to your Song Library.",
      });
      navigate("/studio");
      return;
    }
    toast({
      title: "Nothing to save",
      description:
        inputMode === "library"
          ? "Library lyrics are read-only here. Open the song in Studio to edit."
          : "Paste some lyrics first.",
    });
  }, [inputMode, pastedLyrics, songTitle, toast, navigate]);

  /** Cmd/Ctrl+Enter — re-run the analysis on whichever line is selected. */
  const handleLensAnalyzeShortcut = useCallback(() => {
    if (!selectedLine) {
      toast({
        title: "No line selected",
        description: "Click a lyric line to analyze it.",
      });
      return;
    }
    void handleLineClick(selectedLine.line, selectedLine.section);
  }, [selectedLine, handleLineClick, toast]);

  // Undo/redo only target the pasted lyrics textarea — when focus is in
  // some other input (search box, song title, etc.) we let the browser's
  // native undo run instead of hijacking it.
  const isPastedLyricsFocused = () =>
    !!pastedLyricsTextareaRef.current && document.activeElement === pastedLyricsTextareaRef.current;

  // Save / analyze shortcuts are global on the Lens page so they fire
  // from any of its editing fields (pasted lyrics, song title…). We bow
  // out only when focus is inside an overlay surface that floats on top
  // of the Lens (command palette, dialogs, popovers, comboboxes) so
  // those overlays' own keystrokes — and the user's typing in their
  // search boxes — keep working.
  const isLensTextInputFocused = () => {
    const el = document.activeElement;
    if (!(el instanceof HTMLElement)) return false;
    return !!el.closest(
      '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [role="combobox"], [data-radix-popper-content-wrapper], [data-cmdk-root]',
    );
  };

  useKeyboardShortcuts([
    {
      actionId: "lens.save",
      handler: () => {
        if (isLensTextInputFocused()) return false;
        handleLensSave();
        return true;
      },
    },
    {
      actionId: "lens.analyze",
      handler: () => {
        if (isLensTextInputFocused()) return false;
        handleLensAnalyzeShortcut();
        return true;
      },
    },
    {
      actionId: "lens.undo",
      handler: () => {
        if (inputMode !== "paste" || !isPastedLyricsFocused()) return false;
        return lyricsHistory.undo();
      },
    },
    {
      actionId: "lens.redo",
      handler: () => {
        if (inputMode !== "paste" || !isPastedLyricsFocused()) return false;
        return lyricsHistory.redo();
      },
    },
  ]);

  return (
    <div className="flex flex-col h-full bg-background overflow-hidden">
      {/* ---- ARIA live region ---- */}
      <div id="lyric-lens-live" aria-live="polite" aria-atomic="false" className="sr-only" />
      {/* Deconstructor completion announcer */}
      <div {...liveRegionProps} data-testid="deconstructor-live-region" />

      {/* ---- Page header ---- */}
      <div className="shrink-0 px-4 pt-5 pb-3 border-b border-border">
        <div className="max-w-5xl mx-auto space-y-2">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="space-y-0.5">
              <h1 className="text-lg font-bold flex items-center gap-2">
                <span className="text-primary">Lyric Lens</span>
              </h1>
              <p className="text-xs text-muted-foreground">
                Click any line to deconstruct it across five dimensions: meaning, metaphor, devices,
                emotion, and cohesion.
              </p>
            </div>
            <div className="relative min-w-0">
              {toolStripScroll.canScrollLeft && (
                <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-8 bg-gradient-to-r from-background to-transparent" />
              )}
              {toolStripScroll.canScrollRight && (
                <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-8 bg-gradient-to-l from-background to-transparent" />
              )}
              <div
                ref={toolStripRef}
                className="flex items-center gap-2 overflow-x-auto scrollbar-hide min-w-0"
              >
                <Button
                  size="sm"
                  variant={location === "/lyric-lens/rhymesmith" ? "default" : "outline"}
                  className="gap-1.5 h-8 text-xs"
                  onClick={() => navigate("/lyric-lens/rhymesmith")}
                  aria-pressed={location === "/lyric-lens/rhymesmith"}
                >
                  <FlaskConical className="w-3.5 h-3.5" />
                  RhymeSmith
                </Button>
                <Button
                  size="sm"
                  variant={location === "/lyric-lens/variant-forge" ? "default" : "outline"}
                  className="gap-1.5 h-8 text-xs"
                  onClick={() => navigate("/lyric-lens/variant-forge")}
                  aria-pressed={location === "/lyric-lens/variant-forge"}
                >
                  <GitBranch className="w-3.5 h-3.5" />
                  Variant Forge
                </Button>
                <Button
                  size="sm"
                  variant={showEvolvePanel ? "default" : "outline"}
                  className="gap-1.5 h-8 text-xs"
                  onClick={() => setShowEvolvePanel((v) => !v)}
                  disabled={!parsed || parsed.totalLines === 0}
                  aria-pressed={showEvolvePanel}
                >
                  <TrendingUp className="w-3.5 h-3.5" />
                  Evolve
                </Button>
                <Button
                  size="sm"
                  variant={location === "/lyric-lens/overview" ? "default" : "outline"}
                  className="gap-1.5 h-8 text-xs"
                  onClick={() => navigate("/lyric-lens/overview")}
                  aria-pressed={location === "/lyric-lens/overview"}
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  Song Overview
                </Button>
                <Button
                  size="sm"
                  variant={location === "/lyric-lens/style-discovery" ? "default" : "outline"}
                  className="gap-1.5 h-8 text-xs"
                  onClick={() => navigate("/lyric-lens/style-discovery")}
                  aria-pressed={location === "/lyric-lens/style-discovery"}
                >
                  <Palette className="w-3.5 h-3.5" />
                  Style Discovery
                </Button>
                <Button
                  size="sm"
                  variant={location === "/lyric-lens/lyric-coach" ? "default" : "outline"}
                  className="gap-1.5 h-8 text-xs"
                  onClick={() => navigate("/lyric-lens/lyric-coach")}
                  aria-pressed={location === "/lyric-lens/lyric-coach"}
                >
                  <GraduationCap className="w-3.5 h-3.5" />
                  Lyric Coach
                </Button>
                {/* Quota indicator — appears once usage crosses ~70% of the window cap */}
                {!rateLimit.isLimited &&
                  rateLimit.remainingRequests !== undefined &&
                  rateLimit.requestLimit !== undefined &&
                  rateLimit.remainingRequests <= rateLimit.requestLimit * 0.3 && (
                    <div className="flex items-center gap-1.5">
                      <span className="inline-block h-1.5 w-1.5 rounded-full bg-amber-400" />
                      <p className="text-xs text-amber-400/90">
                        {rateLimit.remainingRequests} AI request
                        {rateLimit.remainingRequests !== 1 ? "s" : ""} left this minute
                      </p>
                    </div>
                  )}
              </div>
            </div>
            {/* end .relative wrapper */}
          </div>
        </div>
      </div>

      {/* ---- Evolve panel overlay ---- */}
      {showEvolvePanel && evolveMetadata && (
        <div className="flex-1 overflow-hidden flex min-h-0">
          <div className="flex-1 min-h-0">
            <EvolvePanel
              lyrics={activeLyrics}
              metadata={evolveMetadata as unknown as Record<string, unknown>}
              onClose={() => setShowEvolvePanel(false)}
            />
          </div>
        </div>
      )}

      {/* ---- Main layout ---- */}
      <div className={`flex-1 overflow-hidden flex min-h-0 ${showEvolvePanel ? "hidden" : ""}`}>
        {/* ---- Left: lyrics input + display ---- */}
        <div
          className={`flex flex-col min-h-0 transition-all duration-200 ${selectedLine ? "hidden md:flex md:flex-1" : "flex flex-1"}`}
        >
          <div className="flex-1 overflow-y-auto pb-[50vh]">
            <div className="max-w-2xl mx-auto px-4 py-4 space-y-4">
              {/* Input controls */}
              <div className="space-y-3">
                <div className="flex gap-2 flex-wrap">
                  <Button
                    size="sm"
                    variant={inputMode === "library" ? "default" : "outline"}
                    onClick={() => setInputMode("library")}
                    className="gap-1.5"
                  >
                    <Music2 className="w-3.5 h-3.5" />
                    Load Song
                  </Button>
                  <Button
                    size="sm"
                    variant={inputMode === "paste" ? "default" : "outline"}
                    onClick={() => setInputMode("paste")}
                    className="gap-1.5"
                  >
                    <ClipboardPaste className="w-3.5 h-3.5" />
                    Paste Lyrics
                  </Button>
                  {parsed && parsed.sections.length > 0 && (
                    <Button
                      size="sm"
                      variant={showSongMap ? "default" : "outline"}
                      onClick={() => setShowSongMap((v) => !v)}
                      className="gap-1.5 ml-auto"
                      aria-pressed={showSongMap}
                    >
                      <GitFork className="w-3.5 h-3.5" />
                      Song Map
                    </Button>
                  )}
                </div>

                {inputMode === "library" && (
                  <Select value={selectedSongId} onValueChange={handleSongSelect}>
                    <SelectTrigger className="w-full text-sm">
                      <SelectValue placeholder="Choose a song from your library…" />
                    </SelectTrigger>
                    <SelectContent>
                      {songs
                        .filter((s) => !s.isDeleted && s.snippet?.trim())
                        .map((s) => (
                          <SelectItem key={s.id} value={String(s.id)}>
                            {s.songTitle.split("\n")[0] || "Untitled"}
                          </SelectItem>
                        ))}
                      {songs.filter((s) => !s.isDeleted && s.snippet?.trim()).length === 0 && (
                        <SelectItem value="__empty" disabled>
                          No songs with lyrics saved yet
                        </SelectItem>
                      )}
                    </SelectContent>
                  </Select>
                )}

                {inputMode === "paste" && (
                  <textarea
                    ref={pastedLyricsTextareaRef}
                    value={pastedLyrics}
                    onChange={(e) => {
                      setPastedLyrics(e.target.value);
                      setSelectedLine(null);
                      setHeuristicResult(null);
                      setAiEnrichment({ loading: false });
                      setSavedFromCache(false);
                      setLiveAnalyzedLineIds(new Set());
                    }}
                    placeholder={`Paste your lyrics here…\n\n[Verse 1]\nYour first line goes here\nAnd the second line too\n\n[Chorus]\nThis is the chorus\nSing it loud and true`}
                    rows={8}
                    className="w-full font-mono text-sm resize-y bg-transparent border border-border rounded-md px-3 py-2 focus:outline-none focus:ring-1 focus:ring-primary placeholder:text-muted-foreground/50"
                  />
                )}
              </div>

              {/* Parsed lyric display */}
              {parsed && parsed.sections.length > 0 ? (
                <>
                  {/* Cohesion Meter — always visible when lyrics are loaded */}
                  {cohesionResult && <CohesionMeter result={cohesionResult} />}

                  {/* Song Map graph */}
                  {showSongMap && (
                    <div className="rounded-lg border border-border bg-card/30 p-3">
                      <div className="flex items-center gap-1.5 mb-3">
                        <GitFork className="w-3.5 h-3.5 text-primary" />
                        <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                          Song Map — hover to preview, click for AI analysis
                        </span>
                      </div>
                      <AppErrorBoundary
                        fallback={() => (
                          <div className="flex h-24 items-center justify-center rounded-md bg-muted/30 text-sm text-muted-foreground">
                            Graph unavailable for this song
                          </div>
                        )}
                      >
                        <SongMapGraph
                          parsed={parsed}
                          selectedLineId={selectedLine?.line.id ?? null}
                          highlightedLineId={highlightedLineId}
                          onNodeHover={(_lineId, line, section) => handleLineHover(line, section)}
                          onNodeLeave={() => setHighlightedLineId(null)}
                          onNodeClick={handleLineClick}
                          onDeselect={() => {
                            setSelectedLine(null);
                            setMobileOpen(false);
                          }}
                          initialTransform={songMapTransformRef.current}
                          onTransformChange={handleSongMapTransformChange}
                          songId={currentSongNumericId}
                          songTitle={songTitle}
                        />
                      </AppErrorBoundary>
                    </div>
                  )}

                  {/* Clear saved analyses toolbar */}
                  {cachedLineIds.size > 0 && (
                    <div className="flex items-center justify-end">
                      <button
                        onClick={handleClearSavedAnalyses}
                        className={`flex items-center gap-1.5 text-[10px] font-medium px-2 py-1 rounded border transition-colors ${
                          confirmClear
                            ? "border-rose-500/60 text-rose-400 bg-rose-500/10 hover:bg-rose-500/20"
                            : "border-border text-muted-foreground hover:text-foreground hover:border-border"
                        }`}
                        title={
                          confirmClear
                            ? "Click again to confirm"
                            : "Clear all saved analyses for these lyrics"
                        }
                        aria-label={
                          confirmClear ? "Confirm clear saved analyses" : "Clear saved analyses"
                        }
                      >
                        <Eraser className="w-3 h-3" />
                        {confirmClear ? "Confirm clear?" : "Clear analyses"}
                      </button>
                    </div>
                  )}

                  {/* Line-by-line display */}
                  <div className="space-y-4" role="list" aria-label="Song lyrics">
                    {parsed.sections.map((section) => {
                      const colors = SECTION_COLORS[section.type];
                      const flowSection = flowData.get(section.id);
                      const outlierCount = flowSection?.outlierLineIds.size ?? 0;
                      return (
                        <div
                          key={section.id}
                          className={`rounded-lg border ${colors.border} ${colors.bg} overflow-hidden`}
                          role="listitem"
                        >
                          <div
                            className={`px-3 py-1.5 border-b ${colors.border} flex items-center justify-between gap-2`}
                          >
                            <span
                              className={`text-xs font-semibold uppercase tracking-wider ${colors.text}`}
                            >
                              {section.label}
                            </span>
                            <div className="flex items-center gap-2">
                              {outlierCount > 0 && (
                                <span
                                  className="text-[9px] text-amber-400/50 tabular-nums"
                                  title={`${outlierCount} line${outlierCount === 1 ? "" : "s"} off-rhythm`}
                                  aria-hidden="true"
                                >
                                  {outlierCount} off-rhythm
                                </span>
                              )}
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  const lines = section.lines.map((l) => l.text).join("\n");
                                  const label = section.label;
                                  requestForge(() => {
                                    try {
                                      sessionStorage.setItem(
                                        "lyric-loom-variant-forge-load",
                                        lines,
                                      );
                                      sessionStorage.setItem(
                                        "lyric-loom-variant-forge-section",
                                        label,
                                      );
                                    } catch {}
                                    navigate("/lyric-lens/variant-forge");
                                  });
                                }}
                                className={`flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded border transition-colors ${colors.text} border-current opacity-60 hover:opacity-100`}
                                title={`Send "${section.label}" to Variant Forge`}
                                aria-label={`Send "${section.label}" to Variant Forge`}
                              >
                                <GitBranch className="w-3 h-3" />
                                Forge
                              </button>
                            </div>
                          </div>
                          <div className="py-1">
                            {section.lines.map((line) => {
                              const count = connectionCounts.get(line.id) ?? 0;
                              const isSelected = selectedLine?.line.id === line.id;
                              const isHighlighted = highlightedLineId === line.id;
                              const isReadAloud = speech.activeLineId === line.id;
                              const hasCache =
                                cachedLineIds.has(line.id) || liveAnalyzedLineIds.has(line.id);
                              const isStale = !hasCache && staleLineIds.has(line.id);
                              const isOutlier = flowSection?.outlierLineIds.has(line.id) ?? false;
                              const sylCount = lineSyllables(line.text);
                              return (
                                <button
                                  key={line.id}
                                  ref={(el) => {
                                    if (el) lineRefs.current.set(line.id, el);
                                    else lineRefs.current.delete(line.id);
                                  }}
                                  role="listitem"
                                  tabIndex={0}
                                  onClick={() => handleLineClick(line, section)}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter" || e.key === " ") {
                                      e.preventDefault();
                                      handleLineClick(line, section);
                                    }
                                  }}
                                  aria-label={`Analyze: ${line.text}${hasCache ? " (analysis saved)" : isStale ? " (saved analysis outdated — text changed)" : ""}`}
                                  aria-pressed={isSelected}
                                  className={`w-full text-left px-3 py-1.5 flex items-center gap-2 text-sm font-mono transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary rounded-sm ${
                                    isSelected
                                      ? "bg-primary/20 text-foreground"
                                      : isReadAloud
                                        ? "border-l-2 border-primary bg-primary/10 text-foreground pl-2.5"
                                        : isHighlighted
                                          ? "bg-amber-500/20 text-foreground"
                                          : "hover:bg-white/5 text-foreground/80 hover:text-foreground"
                                  }`}
                                >
                                  <span className="flex-1 leading-relaxed">{line.text}</span>
                                  <span
                                    className={`shrink-0 text-[10px] tabular-nums ${isOutlier ? "text-amber-400/60" : "text-muted-foreground/25"}`}
                                    title={
                                      isOutlier && flowSection
                                        ? `${sylCount} syl — section avg: ${flowSection.avgSyllables}`
                                        : `${sylCount} syllables`
                                    }
                                    aria-hidden="true"
                                  >
                                    {sylCount}
                                  </span>
                                  {hasCache && !isSelected && (
                                    <span
                                      className="shrink-0 w-1.5 h-1.5 rounded-full bg-emerald-400/60"
                                      title="Analysis saved"
                                      aria-hidden="true"
                                    />
                                  )}
                                  {isStale && !isSelected && (
                                    <span
                                      className="shrink-0 w-1.5 h-1.5 rounded-full bg-amber-400/70"
                                      title="Saved analysis is outdated — line text has changed. Click to re-analyse."
                                      aria-hidden="true"
                                    />
                                  )}
                                  {count > 0 && (
                                    <span
                                      className={`shrink-0 text-[10px] font-bold px-1.5 py-0.5 rounded-full ${colors.badge}`}
                                      title={`${count} connection${count === 1 ? "" : "s"}`}
                                      aria-label={`${count} connection${count === 1 ? "" : "s"}`}
                                    >
                                      {count}
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              ) : activeLyrics.trim() ? (
                <div className="text-center py-10 text-muted-foreground text-sm">
                  No parseable lyrics found. Make sure lines are formatted with{" "}
                  <code className="bg-muted px-1 rounded text-xs">[Section]</code> headers.
                </div>
              ) : (
                <div className="text-center py-12 text-muted-foreground/50 text-sm space-y-2">
                  <Music2 className="w-8 h-8 mx-auto opacity-30" />
                  <p>Load a song or paste lyrics to begin.</p>
                  <p className="text-xs">Click any line to get a five-dimensional analysis.</p>
                </div>
              )}
            </div>
          </div>

          {/* ---- Read-Aloud bar ---- */}
          {parsed && parsed.totalLines > 0 && (
            <ReadAloudBar
              isSupported={speech.isSupported}
              state={speech.state}
              voices={speech.voices}
              rate={readAloudRate}
              voiceURI={readAloudVoiceURI}
              disabled={!parsed || parsed.totalLines === 0}
              onToggle={speech.toggle}
              onStop={speech.stop}
              onRateChange={setReadAloudRate}
              onVoiceChange={setReadAloudVoiceURI}
            />
          )}
        </div>

        {/* ---- Right: Deconstructor panel (desktop) ---- */}
        {selectedLine && heuristicResult && (
          <div className="hidden md:flex flex-col w-[380px] shrink-0 border-l border-border min-h-0">
            <div className="flex items-center justify-between px-4 py-2 border-b border-border shrink-0">
              <div className="flex items-center gap-1.5 text-sm font-semibold">
                <Sparkles className="w-4 h-4 text-primary" />
                Deconstructor
                {aiEnrichment.loading && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-muted-foreground" />
                )}
                {!aiEnrichment.loading && savedFromCache && (
                  <span className="flex items-center gap-1 text-[10px] font-medium text-emerald-400/80 ml-1">
                    <CheckCircle2 className="w-3 h-3" />
                    Saved
                  </span>
                )}
              </div>
              <Button
                size="icon"
                variant="ghost"
                className="h-7 w-7"
                onClick={closePanel}
                aria-label="Close panel"
              >
                <X className="w-4 h-4" />
              </Button>
            </div>
            {/* Tab row */}
            <div className="flex shrink-0 border-b border-border px-4">
              <button
                className={`text-xs font-medium py-2 mr-4 border-b-2 transition-colors ${deconstructorTab === "analysis" ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}
                onClick={() => setDeconstructorTab("analysis")}
                aria-selected={deconstructorTab === "analysis"}
                role="tab"
              >
                Analysis
              </button>
              <button
                className={`text-xs font-medium py-2 border-b-2 transition-colors ${deconstructorTab === "map" ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}
                onClick={() => setDeconstructorTab("map")}
                aria-selected={deconstructorTab === "map"}
                role="tab"
              >
                Map
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-4 py-3 pb-[50vh]">
              {deconstructorTab === "analysis" ? (
                <DeconstructorContent
                  result={heuristicResult}
                  ai={mergedAiEnrichment}
                  highlightedLineId={highlightedLineId}
                  onHoverConnection={setHighlightedLineId}
                  onLeaveConnection={() => setHighlightedLineId(null)}
                  isRhythmOutlier={
                    flowData
                      .get(selectedLine.section.id)
                      ?.outlierLineIds.has(selectedLine.line.id) ?? false
                  }
                  sectionAvgSyllables={flowData.get(selectedLine.section.id)?.avgSyllables}
                  onForge={handleForgeLine}
                  onRefreshPlainEnglish={handleRefreshPlainEnglish}
                  refreshingPlainEnglish={refreshingPlainEnglish}
                  canGeneratePlainEnglish={currentSongNumericId != null}
                  onRetryAi={() => handleLineClick(selectedLine.line, selectedLine.section)}
                  onDismissAiError={() =>
                    setAiEnrichment((prev) => ({ ...prev, error: undefined }))
                  }
                />
              ) : (
                <ConnectionMapView
                  groups={buildConnectionMap(heuristicResult)}
                  rootLabel={heuristicResult.quote}
                  onHighlightLine={(id) => setHighlightedLineId(id)}
                  onSelectLine={(lineId) => {
                    setHighlightedLineId(lineId);
                  }}
                  activeTypes={mapActiveTypes}
                  onToggleType={handleToggleMapType}
                  onResetTypes={handleResetMapTypes}
                />
              )}
            </div>
          </div>
        )}
      </div>

      {/* ---- Mobile: bottom drawer ---- */}
      <Drawer
        open={mobileOpen && !!selectedLine && !!heuristicResult}
        onOpenChange={(open) => {
          setMobileOpen(open);
          if (!open) setSelectedLine(null);
        }}
      >
        <DrawerContent className="md:hidden max-h-[85dvh] flex flex-col">
          <DrawerHeader className="shrink-0 border-b border-border pb-0">
            <DrawerTitle className="flex items-center gap-1.5 text-sm font-semibold pb-2">
              <Sparkles className="w-4 h-4 text-primary" />
              Deconstructor
              {aiEnrichment.loading && (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-muted-foreground" />
              )}
              {!aiEnrichment.loading && savedFromCache && (
                <span className="flex items-center gap-1 text-[10px] font-medium text-emerald-400/80 ml-1">
                  <CheckCircle2 className="w-3 h-3" />
                  Saved
                </span>
              )}
            </DrawerTitle>
            {/* Mobile tab row */}
            <div className="flex px-0 -mb-px">
              <button
                className={`text-xs font-medium py-1.5 mr-4 border-b-2 transition-colors ${deconstructorTab === "analysis" ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}
                onClick={() => setDeconstructorTab("analysis")}
                role="tab"
                aria-selected={deconstructorTab === "analysis"}
              >
                Analysis
              </button>
              <button
                className={`text-xs font-medium py-1.5 border-b-2 transition-colors ${deconstructorTab === "map" ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}
                onClick={() => setDeconstructorTab("map")}
                role="tab"
                aria-selected={deconstructorTab === "map"}
              >
                Map
              </button>
            </div>
          </DrawerHeader>
          <div className="flex-1 overflow-y-auto px-4 py-3 pb-[50vh] min-h-0">
            {selectedLine &&
              heuristicResult &&
              (deconstructorTab === "analysis" ? (
                <DeconstructorContent
                  result={heuristicResult}
                  ai={mergedAiEnrichment}
                  highlightedLineId={highlightedLineId}
                  onHoverConnection={setHighlightedLineId}
                  onLeaveConnection={() => setHighlightedLineId(null)}
                  isRhythmOutlier={
                    flowData
                      .get(selectedLine.section.id)
                      ?.outlierLineIds.has(selectedLine.line.id) ?? false
                  }
                  sectionAvgSyllables={flowData.get(selectedLine.section.id)?.avgSyllables}
                  onForge={handleForgeLine}
                  onRefreshPlainEnglish={handleRefreshPlainEnglish}
                  refreshingPlainEnglish={refreshingPlainEnglish}
                  canGeneratePlainEnglish={currentSongNumericId != null}
                  onRetryAi={() => handleLineClick(selectedLine.line, selectedLine.section)}
                  onDismissAiError={() =>
                    setAiEnrichment((prev) => ({ ...prev, error: undefined }))
                  }
                />
              ) : (
                <ConnectionMapView
                  groups={buildConnectionMap(heuristicResult)}
                  rootLabel={heuristicResult.quote}
                  onHighlightLine={(id) => setHighlightedLineId(id)}
                  onSelectLine={(lineId) => {
                    setHighlightedLineId(lineId);
                  }}
                  activeTypes={mapActiveTypes}
                  onToggleType={handleToggleMapType}
                  onResetTypes={handleResetMapTypes}
                />
              ))}
          </div>
        </DrawerContent>
      </Drawer>
      {/* Forge confirmation dialog */}
      {pendingForgeAction && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-background/70 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="forge-confirm-title"
        >
          <div className="bg-card border border-border rounded-xl shadow-2xl p-6 max-w-sm w-full mx-4 space-y-4">
            <div className="space-y-1.5">
              <h3 id="forge-confirm-title" className="text-sm font-semibold text-foreground">
                Leave this analysis?
              </h3>
              <p className="text-sm text-muted-foreground leading-relaxed">
                You'll navigate to Variant Forge. Your current Lyric Lens analysis will stay cached
                and can be resumed when you return.
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPendingForgeAction(null)}
                autoFocus
              >
                Stay here
              </Button>
              <Button
                size="sm"
                onClick={() => {
                  const action = pendingForgeAction;
                  setPendingForgeAction(null);
                  action();
                }}
              >
                Continue to Variant Forge
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default LyricLensPage;
