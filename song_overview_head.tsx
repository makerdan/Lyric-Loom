import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { Link, useLocation } from "wouter";
import { useAuth } from "@clerk/react";
import {
  ChevronLeft,
  Sparkles,
  Loader2,
  BarChart3,
  Clock,
  AlignLeft,
  FileText,
  Hash,
  Music2,
  Activity,
  PuzzleIcon,
  Telescope,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { parseLyrics } from "@/lib/lyric-parser";
import { buildSongOverview, type ArcSection, type NarrativeRole } from "@/lib/song-overview";
import { NarrativeArcPanel } from "@/components/narrative-arc-panel";
import { RhymeSchemeMapView } from "@/components/rhyme-scheme-map";
import { StructureGapsPanel } from "@/components/structure-gaps-panel";
import { LyricExplainerPanel, type SongExplainer } from "@/components/lyric-explainer-panel";
import { getAllMissingSections, insertSectionIntoLyrics } from "@/lib/suggest-section";
import { cn } from "@/lib/utils";
import {
  useGetSong,
  useUpdateSong,
  getGetSongQueryKey,
  type SavedSongSummary,
} from "@workspace/api-client-react";
import { SongCardFull } from "@/components/workspace/SongCardFull";
import { useToast } from "@/hooks/use-toast";
import { ToastAction } from "@/components/ui/toast";
import { throwForAiResponse } from "@/lib/ai-error";
import { useRateLimit } from "@/contexts/RateLimitContext";
import type { SectionType } from "@/lib/lyric-parser";
import { setStudioLoadPayload } from "@/lib/studio-handoff";

const OVERVIEW_LOAD_KEY = "lyric-loom-overview-load";

interface LoadedSong {
  id?: number;
  lyrics?: string;
  songTitle?: string;
  keywordStyles?: string;
  styleDescription?: string;
  notes?: string;
  excludeStyles?: string;
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function singabilityColor(score: number): string {
  if (score >= 85) return "text-emerald-400";
  if (score >= 70) return "text-amber-400";
  if (score >= 50) return "text-orange-400";
  return "text-rose-400";
}

interface StatTileProps {
  icon: React.ReactNode;
  label: string;
  value: string | number;
  valueClass?: string;
}
function StatTile({ icon, label, value, valueClass }: StatTileProps) {
  return (
    <div className="flex flex-col gap-1 p-3 rounded-lg bg-card/40 border border-border">
      <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-muted-foreground/60">
        {icon}
        {label}
      </div>
      <span
        className={cn(
          "text-xl font-black tabular-nums leading-none",
          valueClass ?? "text-foreground",
        )}
      >
        {value}
      </span>
    </div>
  );
}

export default function SongOverviewPage() {
  const { getToken } = useAuth();
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const rateLimit = useRateLimit();

  const [lyrics, setLyrics] = useState("");
  const [songTitle, setSongTitle] = useState<string | undefined>();
  const [songId, setSongId] = useState<number | null>(null);
  const [keywordStyles, setKeywordStyles] = useState("");
  const [styleDescription, setStyleDescription] = useState("");
  const [notes, setNotes] = useState("");
  const [excludeStyles, setExcludeStyles] = useState("");

  // ── More Like This state ──────────────────────────────────────────────────
  const [mltItems, setMltItems] = useState<SavedSongSummary[] | null>(null);
  const [mltSearchEventId, setMltSearchEventId] = useState<string | null>(null);
  const [mltLoading, setMltLoading] = useState(false);
  const [mltPending, setMltPending] = useState(false);
  const [mltError, setMltError] = useState<string | null>(null);
  const mltAnnounceRef = useRef<((msg: string) => void) | null>(null);

  const [arcSections, setArcSections] = useState<ArcSection[]>([]);
  const [arcLoading, setArcLoading] = useState(false);
  const [arcError, setArcError] = useState<string | null>(null);

  /**
   * Local mirror of the saved-song explainer payload so updates from the
   * panel (which round-trips through the API) appear immediately without
   * needing to wait for `useListSongs` to refetch.
   */
  const [explainer, setExplainer] = useState<SongExplainer | null>(null);
  const [explainerGeneratedAt, setExplainerGeneratedAt] = useState<string | null>(null);

  const updateSongMutation = useUpdateSong();
  const { data: currentFullSong } = useGetSong(songId ?? 0, {
    query: {
      queryKey: getGetSongQueryKey(songId ?? 0),
      enabled: songId != null,
      staleTime: 30_000,
    },
  });

  /** Hydrate explainer state from the saved-song record once it loads. */
  useEffect(() => {
    if (songId == null) {
      setExplainer(null);
      setExplainerGeneratedAt(null);
      return;
    }
    if (!currentFullSong || currentFullSong.id !== songId) return;
    setExplainer((currentFullSong.explainer as SongExplainer | null | undefined) ?? null);
    setExplainerGeneratedAt(currentFullSong.explainerGeneratedAt ?? null);
  }, [songId, currentFullSong]);

  const handleExplainerUpdate = useCallback(
    (next: SongExplainer | null, generatedAt: string | null) => {
      setExplainer(next);
      setExplainerGeneratedAt(generatedAt);
    },
    [],
  );

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(OVERVIEW_LOAD_KEY);
      if (raw) {
        const data = JSON.parse(raw) as LoadedSong;
        if (data.lyrics) setLyrics(data.lyrics);
        if (data.songTitle) setSongTitle(data.songTitle);
        if (typeof data.id === "number") setSongId(data.id);
        if (data.keywordStyles) setKeywordStyles(data.keywordStyles);
        if (data.styleDescription) setStyleDescription(data.styleDescription);
        if (data.notes) setNotes(data.notes);
        if (data.excludeStyles) setExcludeStyles(data.excludeStyles);
        sessionStorage.removeItem(OVERVIEW_LOAD_KEY);
      }
    } catch {}
  }, []);

  const parsed = useMemo(() => (lyrics.trim() ? parseLyrics(lyrics) : null), [lyrics]);
  const overview = useMemo(
    () => (parsed ? buildSongOverview(parsed, lyrics) : null),
    [parsed, lyrics],
  );

  const missingSections = useMemo(() => {
    if (!parsed) return [];
    const sectionCounts = new Map<SectionType, number>();
    for (const s of parsed.sections) {
      sectionCounts.set(s.type, (sectionCounts.get(s.type) ?? 0) + 1);
    }
    return getAllMissingSections(sectionCounts, keywordStyles);
  }, [parsed, keywordStyles]);

  useEffect(() => {
    if (overview) {
      setArcSections(overview.arc.sections);
    } else {
      setArcSections([]);
    }
    setArcError(null);
  }, [overview]);

  const handleRoleChange = useCallback((sectionId: string, role: NarrativeRole) => {
    setArcSections((prev) =>
      prev.map((s) => (s.sectionId === sectionId ? { ...s, role, source: "user" } : s)),
    );
  }, []);

  const handleAnalyseArc = useCallback(async () => {
    if (!parsed || arcSections.length === 0) return;
    setArcLoading(true);
    setArcError(null);

    try {
      const token = await getToken();
      const resp = await fetch("/api/overview/arc", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          sections: arcSections.map((s) => ({
            id: s.sectionId,
            label: s.sectionLabel,
            lines:
              parsed.sections.find((ps) => ps.id === s.sectionId)?.lines.map((l) => l.text) ?? [],
          })),
        }),
      });

      if (!resp.ok) {
        await throwForAiResponse(resp, "Request failed");
      }

      const data = (await resp.json()) as {
        sections: Array<{ id: string; role: NarrativeRole; rationale: string }>;
      };

      setArcSections((prev) =>
        prev.map((s) => {
          const match = data.sections.find((r) => r.id === s.sectionId);
          return match ? { ...s, role: match.role, rationale: match.rationale, source: "ai" } : s;
        }),
      );
    } catch (e) {
      const rate = rateLimit.tripFromError(e);
      if (rate) {
        setArcError(`Rate limited — retry in ${rate.retryAfterSeconds}s.`);
      } else {
        setArcError(e instanceof Error ? e.message : "Request failed — check your connection.");
      }
    } finally {
      setArcLoading(false);
    }
  }, [parsed, arcSections, getToken, rateLimit]);

  const handleInsertSection = useCallback(
    (sectionType: SectionType, label: string, lines: string[]) => {
      const newLyrics = insertSectionIntoLyrics(lyrics, sectionType, label, lines);
      setLyrics(newLyrics);

      const openInStudio = () => {
        setStudioLoadPayload({
          id: songId ?? undefined,
          songTitle: songTitle ?? "",
          keywordStyles,
          styleDescription,
          lyrics: newLyrics,
          notes,
          excludeStyles,
        });
        navigate("/studio");
      };

      if (songId != null) {
        updateSongMutation.mutate(
          {
            id: songId,
            data: {
              songTitle: songTitle ?? "",
              lyrics: newLyrics,
              keywordStyles,
              styleDescription,
              notes,
              excludeStyles,
            },
          },
          {
            onSuccess: () => {
              toast({
                title: `[${label}] inserted and saved`,
                action: (
                  <ToastAction altText="Open in Studio" onClick={openInStudio}>
                    Open in Studio
                  </ToastAction>
                ),
              });
            },
            onError: () => {
              toast({
                title: `[${label}] inserted (save failed — check connection)`,
                variant: "destructive",
              });
            },
          },
        );
      } else {
        toast({
          title: `[${label}] added to lyrics`,
          action: (
            <ToastAction altText="Open in Studio" onClick={openInStudio}>
              Open in Studio
            </ToastAction>
          ),
        });
      }
    },
    [
      lyrics,
      songId,
      songTitle,
      keywordStyles,
      styleDescription,
      notes,
      excludeStyles,
      navigate,
      updateSongMutation,
      toast,
    ],
  );

  // ── More Like This handler ────────────────────────────────────────────────
  const handleMoreLikeThis = useCallback(async () => {
    if (songId == null) return;
    setMltLoading(true);
    setMltPending(false);
    setMltError(null);
    setMltItems(null);
    setMltSearchEventId(null);
    try {
      const token = await getToken();
      const resp = await fetch("/api/search/similar", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ seedSongId: songId }),
      });
      if (resp.status === 202) {
        setMltPending(true);
        return;
      }
      if (!resp.ok) {
        const body = (await resp.json().catch(() => ({}))) as { error?: string };
        setMltError(body.error ?? `Request failed (${resp.status})`);
        return;
      }
      const data = (await resp.json()) as {
        items: SavedSongSummary[];
        total: number;
        _telemetry?: { searchEventId?: string };
      };
      setMltItems(data.items);
      setMltSearchEventId(data._telemetry?.searchEventId ?? null);
    } catch (e) {
      setMltError(e instanceof Error ? e.message : "Request failed — check your connection.");
    } finally {
      setMltLoading(false);
    }
  }, [songId, getToken]);

  const hasLyrics = !!parsed;
  const stats = overview?.globalStats;

  return (
    <div className="flex flex-col h-screen overflow-hidden bg-background">
      {/* Header */}
      <div className="shrink-0 h-14 border-b border-border flex items-center gap-3 px-4">
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 shrink-0"
          onClick={() => navigate("/lyric-lens")}
        >
          <ChevronLeft className="w-4 h-4" />
        </Button>

        <div className="flex items-center gap-2 flex-1 min-w-0">
          <BarChart3 className="w-4 h-4 text-primary shrink-0" />
          <h1 className="text-sm font-semibold text-foreground truncate">Song Overview</h1>
          {songTitle && (
            <span className="text-sm text-muted-foreground/60 truncate">— {songTitle}</span>
          )}
        </div>

        {songId != null && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                size="sm"
                variant="outline"
                className="gap-1.5 h-8 text-xs shrink-0"
                onClick={() => void handleMoreLikeThis()}
                disabled={mltLoading}
              >
                {mltLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Telescope className="w-3.5 h-3.5" />
                )}
                More like this
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom" className="text-xs max-w-[200px]">
              Find songs in your library with similar style and lyrics
            </TooltipContent>
          </Tooltip>
        )}
        {hasLyrics && arcSections.length > 0 && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                size="sm"
                variant="outline"
                className="gap-1.5 h-8 text-xs shrink-0"
                onClick={() => void handleAnalyseArc()}
                disabled={arcLoading || rateLimit.isLimited}
              >
                {arcLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                {rateLimit.isLimited ? `Retry in ${rateLimit.remaining}s` : "Analyse Arc"}
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom" className="text-xs max-w-[200px]">
              {rateLimit.isLimited
                ? `Rate limited — retry in ${rateLimit.remaining}s`
                : "AI reads your lyrics and assigns narrative roles to each section"}
            </TooltipContent>
          </Tooltip>
        )}
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto">
        {!hasLyrics ? (
          /* Empty state — paste lyrics */
          <div className="flex flex-col items-center justify-center gap-4 h-full max-w-lg mx-auto px-6 py-12">
            <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center">
              <BarChart3 className="w-6 h-6 text-primary/60" />
            </div>
            <div className="text-center space-y-1">
              <p className="font-semibold text-foreground">Paste lyrics to get started</p>
              <p className="text-sm text-muted-foreground/60">
                Or open a song from your{" "}
                <Link
                  href="/workspace"
                  className="underline hover:text-muted-foreground transition-colors"
                >
                  Song Library
                </Link>{" "}
                using the song card menu.
              </p>
            </div>
            <Textarea
              value={lyrics}
              onChange={(e) => setLyrics(e.target.value)}
              placeholder={`Paste your lyrics here…\n\n[Verse 1]\nLyrics go here…\n\n[Chorus]\n…`}
              className="w-full h-48 resize-none font-mono text-sm bg-card/30 border-border focus:border-primary/40"
              spellCheck={false}
            />
          </div>
        ) : (
          <div className="p-5 grid grid-cols-1 lg:grid-cols-2 gap-5 max-w-5xl mx-auto">
            {/* ── LEFT COLUMN ── */}
            <div className="flex flex-col gap-5">
              {/* Narrative Arc */}
              <section className="rounded-xl border border-border bg-card/30 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground/70">
                    Narrative Arc
                  </h2>
                  <span className="text-[10px] text-muted-foreground/40 italic">
                    Click a role badge to change it
                  </span>
                </div>
                <NarrativeArcPanel
                  sections={arcSections}
                  loading={arcLoading}
                  error={arcError}
                  onRoleChange={handleRoleChange}
                />
              </section>

              {/* Lyric Explainer (plain English) */}
              {parsed && (
                <LyricExplainerPanel
                  songId={songId}
                  songTitle={songTitle ?? ""}
                  parsed={parsed}
                  explainer={explainer}
                  generatedAt={explainerGeneratedAt}
                  onExplainerUpdate={handleExplainerUpdate}
                  getToken={getToken}
                />
              )}

              {/* Structure Gaps */}
              <section className="rounded-xl border border-border bg-card/30 p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <PuzzleIcon className="w-3.5 h-3.5 text-muted-foreground/60 shrink-0" />
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground/70">
                    Structure Gaps
                  </h2>
                  {missingSections.length > 0 && (
                    <span className="ml-auto text-[10px] bg-muted/40 border border-border text-muted-foreground/60 rounded-full px-2 py-0.5">
                      {missingSections.length} missing
                    </span>
                  )}
                </div>
                <StructureGapsPanel
                  missingSections={missingSections}
                  lyrics={lyrics}
                  keywordStyles={keywordStyles}
                  styleDescription={styleDescription}
                  songId={songId != null ? String(songId) : undefined}
                  getToken={getToken}
                  onInsert={handleInsertSection}
                />
              </section>

              {/* Global Stats */}
              {stats && (
                <section className="rounded-xl border border-border bg-card/30 p-4 space-y-3">
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground/70">
                    Global Stats
                  </h2>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    <StatTile
                      icon={<Hash className="w-3 h-3" />}
                      label="Sections"
                      value={stats.sectionCount}
                    />
                    <StatTile
                      icon={<AlignLeft className="w-3 h-3" />}
                      label="Lines"
                      value={stats.totalLines}
                    />
                    <StatTile
                      icon={<FileText className="w-3 h-3" />}
                      label="Words"
                      value={stats.totalWords}
                    />
                    <StatTile
                      icon={<Activity className="w-3 h-3" />}
                      label="Avg syl/line"
                      value={stats.avgSyllablesPerLine}
                    />
                    <StatTile
                      icon={<Clock className="w-3 h-3" />}
                      label="Est. duration"
                      value={formatDuration(stats.estimatedDurationSec)}
                    />
                    <StatTile
                      icon={<Music2 className="w-3 h-3" />}
                      label="Singability"
                      value={`${stats.singabilityScore}`}
                      valueClass={singabilityColor(stats.singabilityScore)}
                    />
                  </div>
                  <p className="text-[10px] text-muted-foreground/40 italic">
                    Singability: {stats.singabilityLabel} · duration estimated at 0.28s/syllable
                  </p>
                </section>
              )}
            </div>

            {/* ── RIGHT COLUMN ── */}
            <div className="flex flex-col gap-5">
              {/* Recurring Motifs */}
              {overview && (
                <section className="rounded-xl border border-border bg-card/30 p-4 space-y-3">
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground/70">
                    Recurring Motifs
                  </h2>
                  {overview.motifs.length === 0 ? (
                    <p className="text-sm text-muted-foreground/50 py-4 text-center">
                      No recurring motifs detected — try adding more repeated imagery or phrases.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {overview.motifs.map((motif, i) => {
                        const maxCount = overview.motifs[0]?.count ?? 1;
                        const barWidth = Math.round((motif.count / maxCount) * 100);
                        return (
                          <div key={motif.word} className="flex items-center gap-2.5">
                            {/* Rank */}
                            <span className="text-[10px] text-muted-foreground/30 w-3 shrink-0 tabular-nums">
                              {i + 1}
                            </span>
                            {/* Word + bar */}
                            <div className="flex-1 min-w-0 space-y-0.5">
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-semibold text-foreground/80">
                                  {motif.word}
                                </span>
                                <span className="text-[10px] text-muted-foreground/50">
                                  ×{motif.count}
                                </span>
                              </div>
                              <div className="h-1 bg-muted/30 rounded-full overflow-hidden">
                                <div
                                  className="h-full bg-violet-500/60 rounded-full"
                                  style={{ width: `${barWidth}%` }}
                                />
                              </div>
                            </div>
                            {/* Section pills */}
                            <div className="flex flex-wrap gap-1 justify-end max-w-[130px]">
                              {motif.sections.slice(0, 4).map((sec) => (
                                <span
                                  key={sec}
                                  className="text-[9px] bg-muted/40 border border-border rounded px-1 py-0.5 text-muted-foreground/60 leading-none"
                                >
                                  {sec}
                                </span>
                              ))}
                              {motif.sections.length > 4 && (
                                <span className="text-[9px] text-muted-foreground/40">
                                  +{motif.sections.length - 4}
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              )}

              {/* Rhyme Scheme Map */}
              {overview && (
                <section className="rounded-xl border border-border bg-card/30 p-4 space-y-3">
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground/70">
                    Rhyme Scheme Map
                  </h2>
                  <RhymeSchemeMapView rhymeMap={overview.rhymeMap} />
                </section>
              )}
            </div>
          </div>
        )}

        {/* ── More Like This Results Panel ── */}
        {(mltLoading || mltPending || mltError || mltItems !== null) && (
          <div className="max-w-5xl mx-auto w-full px-5 pb-10">
            <section className="rounded-xl border border-border bg-card/20 p-4 space-y-3">
              <div className="flex items-center gap-2">
                <Telescope className="w-3.5 h-3.5 text-primary/70 shrink-0" />
                <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground/70 flex-1">
                  More Like This
                </h2>
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-6 w-6 shrink-0"
                  onClick={() => {
                    setMltItems(null);
                    setMltError(null);
                    setMltPending(false);
                  }}
                >
                  <X className="w-3.5 h-3.5" />
                </Button>
              </div>

              {mltLoading && (
                <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground/60">
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  Finding similar songs…
                </div>
              )}

              {mltPending && !mltLoading && (
                <div className="py-4 text-sm text-muted-foreground/60 text-center space-y-1">
                  <p className="font-medium text-foreground/70">Indexing in progress</p>
                  <p>
                    This song hasn&apos;t been indexed yet. Try again in a moment — indexing usually
                    takes under a minute.
                  </p>
                </div>
              )}

              {mltError && !mltLoading && (
                <p className="py-4 text-sm text-destructive text-center">{mltError}</p>
              )}

              {mltItems !== null && !mltLoading && (
                <>
                  {mltItems.length === 0 ? (
                    <p className="py-4 text-sm text-muted-foreground/60 text-center">
                      No similar songs found yet — add more songs to your library to get
                      recommendations.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {mltItems.map((song, idx) => (
                        <SongCardFull
                          key={song.id}
                          song={song}
                          onMoveRequest={() => undefined}
                          isSelected={false}
                          onToggleSelect={() => undefined}
                          selectMode={false}
                          announceRef={mltAnnounceRef}
                          searchEventId={mltSearchEventId}
                          searchPosition={idx}
                        />
                      ))}
                    </div>
                  )}
                </>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
