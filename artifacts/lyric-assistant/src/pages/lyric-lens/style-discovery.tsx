import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import {
  useListSongs,
  useListRecentSongs,
  useUpdateSong,
  useGetSong,
  getGetSongQueryKey,
} from "@workspace/api-client-react";
import type { SavedSong } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Sparkles, Check, ChevronDown, ChevronRight, X, Undo2, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { throwForAiResponse } from "@/lib/ai-error";
import { useRateLimit } from "@/contexts/RateLimitContext";

interface ScoredTerm {
  id: number;
  keyword: string;
  tier: number | null;
  elementType: string | null;
  subElement: string | null;
  score: number;
  active: boolean;
  genreBoosted: boolean;
}

const ELEMENT_TYPE_ORDER = [
  "Genre",
  "Style",
  "Mood",
  "Instrumentation",
  "Vocal Elements",
  "Production",
  "Rhythm",
  "Blended Music",
  "Era",
  "Lyrical Composition",
  "Song Structure",
  "Other",
];

const TIER_LABELS: Record<number, string> = {
  1: "Genre & Style",
  2: "Mood & Texture",
  3: "Technical",
  4: "Other",
};

const TIER_CHIP_CLASS: Record<number, string> = {
  1: "bg-primary/10 text-primary border-primary/20",
  2: "bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-400/20",
  3: "bg-destructive/10 text-destructive border-destructive/20",
  4: "bg-muted text-foreground/70 border-foreground/15",
};

function tierClass(tier: number | null) {
  return tier != null ? (TIER_CHIP_CLASS[tier] ?? TIER_CHIP_CLASS[4]) : TIER_CHIP_CLASS[4];
}

function TermChip({
  term,
  pendingRemoval,
  onAdd,
  onToggleRemoval,
}: {
  term: ScoredTerm;
  pendingRemoval: boolean;
  onAdd: () => void;
  onToggleRemoval: () => void;
}) {
  const baseClass = tierClass(term.tier);

  if (term.active) {
    return (
      <button
        onClick={onToggleRemoval}
        title={pendingRemoval ? "Click to undo removal" : "Click to mark for removal"}
        className={cn(
          "group inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-all",
          pendingRemoval
            ? "bg-muted/50 text-muted-foreground border-muted-foreground/20 opacity-60"
            : baseClass,
        )}
      >
        {pendingRemoval ? (
          <>
            <Undo2 className="h-3 w-3 shrink-0 opacity-60" />
            <span className="line-through">{term.keyword}</span>
          </>
        ) : (
          <>
            <Check className="h-3 w-3 shrink-0" />
            <span>{term.keyword}</span>
          </>
        )}
        {term.subElement && (
          <span className="ml-0.5 opacity-50 text-[10px]">· {term.subElement}</span>
        )}
      </button>
    );
  }

  return (
    <button
      onClick={onAdd}
      title={`Add "${term.keyword}" to style`}
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-all",
        "hover:brightness-95 dark:hover:brightness-110 active:scale-95",
        baseClass,
      )}
    >
      <span>{term.keyword}</span>
      {term.genreBoosted && <Sparkles className="h-2.5 w-2.5 shrink-0 opacity-60" />}
      {term.subElement && (
        <span className="ml-0.5 opacity-50 text-[10px]">· {term.subElement}</span>
      )}
    </button>
  );
}

function SkeletonChips({ count }: { count: number }) {
  return (
    <div className="flex flex-wrap gap-2">
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="h-7 rounded-full bg-muted animate-pulse"
          style={{ width: `${60 + (i % 4) * 20}px` }}
        />
      ))}
    </div>
  );
}

export default function StyleDiscoveryPage() {
  const { data: recentSongs } = useListRecentSongs();
  const { data: allSongsData } = useListSongs({ limit: 200 });
  const allSongs = useMemo(() => allSongsData?.items ?? [], [allSongsData]);
  const { mutate: updateSong } = useUpdateSong();
  const { toast } = useToast();
  const rateLimit = useRateLimit();

  const queryClient = useQueryClient();
  const [selectedSongId, setSelectedSongId] = useState<number | null>(null);
  const { data: selectedSong } = useGetSong(selectedSongId ?? 0, {
    query: {
      queryKey: getGetSongQueryKey(selectedSongId ?? 0),
      enabled: selectedSongId != null,
      staleTime: 30_000,
    },
  });
  const [suggestions, setSuggestions] = useState<ScoredTerm[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [pendingRemovals, setPendingRemovals] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState("");
  const [openSections, setOpenSections] = useState<Set<string>>(new Set(ELEMENT_TYPE_ORDER));
  const [tierFilters, setTierFilters] = useState<Record<string, string>>({});
  const [fetchKey, setFetchKey] = useState(0);

  const pendingRemovalsRef = useRef<Set<string>>(new Set());
  const selectedSongRef = useRef<SavedSong | null>(null);

  useEffect(() => {
    pendingRemovalsRef.current = pendingRemovals;
  }, [pendingRemovals]);

  useEffect(() => {
    selectedSongRef.current = selectedSong ?? null;
  }, [selectedSong]);

  useEffect(() => {
    if (selectedSongId == null && recentSongs && recentSongs.length > 0) {
      setSelectedSongId(recentSongs[0].id);
    }
  }, [recentSongs, selectedSongId]);

  const commitRemovals = useCallback(
    (song: SavedSong, removals: Set<string>) => {
      if (removals.size === 0 || !song) return;
      const parts = song.keywordStyles
        .split(",")
        .map((s) => s.trim())
        .filter((s) => s.length > 0 && !removals.has(s.toLowerCase()));
      const newKeywordStyles = parts.join(", ");
      updateSong(
        {
          id: song.id,
          data: {
            songTitle: song.songTitle,
            lyrics: song.lyrics,
            keywordStyles: newKeywordStyles,
            styleDescription: song.styleDescription,
            notes: song.notes,
            excludeStyles: song.excludeStyles,
            folderId: song.folderId,
          },
        },
        {
          onSuccess: () => {
            queryClient.setQueryData<SavedSong>(getGetSongQueryKey(song.id), (prev) =>
              prev ? { ...prev, keywordStyles: newKeywordStyles } : prev,
            );
            setFetchKey((k) => k + 1);
          },
        },
      );
    },
    [updateSong, queryClient],
  );

  useEffect(() => {
    return () => {
      const song = selectedSongRef.current;
      const removals = pendingRemovalsRef.current;
      if (song && removals.size > 0) {
        commitRemovals(song, removals);
      }
    };
  }, [commitRemovals]);

  const handleApplyRemovals = useCallback(() => {
    if (!selectedSong || pendingRemovals.size === 0) return;
    commitRemovals(selectedSong, pendingRemovals);
    setPendingRemovals(new Set());
  }, [selectedSong, pendingRemovals, commitRemovals]);

  useEffect(() => {
    if (!selectedSong) return;
    let cancelled = false;
    setIsLoading(true);

    (async () => {
      try {
        const resp = await fetch("/api/style-discovery/suggest", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            songId: selectedSong.id,
            keywordStyles: selectedSong.keywordStyles,
            lyrics: selectedSong.lyrics,
          }),
        });
        if (!resp.ok) {
          await throwForAiResponse(resp, "Request failed");
        }
        const data = (await resp.json()) as { terms: ScoredTerm[] };
        if (!cancelled) setSuggestions(data.terms ?? []);
      } catch (e) {
        if (cancelled) return;
        setSuggestions([]);
        const rate = rateLimit.tripFromError(e);
        if (rate) {
          toast({
            title: "Rate limited",
            description: `Too many AI requests — retry in ${rate.retryAfterSeconds}s.`,
            variant: "destructive",
          });
        } else {
          toast({
            title: "Couldn't load suggestions",
            description: "Something went wrong fetching style suggestions. Please try again.",
            variant: "destructive",
          });
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
    // selectedSong is intentionally omitted — only its primitive properties are needed
    // to control when the fetch fires. Adding the full object would cause refetches on
    // every identity change even when the underlying data has not changed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    selectedSong?.id,
    selectedSong?.keywordStyles,
    selectedSong?.lyrics,
    fetchKey,
    toast,
    rateLimit,
  ]);

  const handleAddTerm = useCallback(
    (term: ScoredTerm) => {
      if (!selectedSong) return;
      const current = selectedSong.keywordStyles.trim();
      const newKeywordStyles = current ? `${current}, ${term.keyword}` : term.keyword;

      const song = selectedSong;
      updateSong(
        {
          id: song.id,
          data: {
            songTitle: song.songTitle,
            lyrics: song.lyrics,
            keywordStyles: newKeywordStyles,
            styleDescription: song.styleDescription,
            notes: song.notes,
            excludeStyles: song.excludeStyles,
            folderId: song.folderId,
          },
        },
        {
          onSuccess: () => {
            queryClient.setQueryData<SavedSong>(getGetSongQueryKey(song.id), (prev) =>
              prev ? { ...prev, keywordStyles: newKeywordStyles } : prev,
            );
          },
        },
      );

      setSuggestions((prev) => prev.map((t) => (t.id === term.id ? { ...t, active: true } : t)));
    },
    [selectedSong, updateSong, queryClient],
  );

  const handleToggleRemoval = useCallback((keyword: string) => {
    setPendingRemovals((prev) => {
      const next = new Set(prev);
      const lower = keyword.toLowerCase();
      if (next.has(lower)) {
        next.delete(lower);
      } else {
        next.add(lower);
      }
      return next;
    });
  }, []);

  const handleSongChange = useCallback(
    (songId: string) => {
      if (selectedSong && pendingRemovals.size > 0) {
        commitRemovals(selectedSong, pendingRemovals);
        setPendingRemovals(new Set());
      }
      const n = Number(songId);
      if (Number.isFinite(n) && allSongs.some((s) => s.id === n)) {
        setSelectedSongId(n);
        setSuggestions([]);
      }
    },
    [selectedSong, pendingRemovals, commitRemovals, allSongs],
  );

  const filteredSuggestions = search.trim()
    ? suggestions.filter((t) => t.keyword.toLowerCase().includes(search.toLowerCase().trim()))
    : suggestions;

  const topPicks = filteredSuggestions.slice(0, 16);

  const currentStyles = selectedSong?.keywordStyles
    ? selectedSong.keywordStyles
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    : [];

  const groupedByType = ELEMENT_TYPE_ORDER.map((type) => ({
    type,
    terms: filteredSuggestions.filter((t) => t.elementType === type),
  }));

  const toggleSection = (type: string) => {
    setOpenSections((prev) => {
      const next = new Set(prev);
      if (next.has(type)) next.delete(type);
      else next.add(type);
      return next;
    });
  };

  return (
    <div className="flex flex-col h-full overflow-hidden bg-background">
      <div className="border-b border-border bg-card px-6 py-4 shrink-0">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-3 min-w-0">
            <Sparkles className="h-5 w-5 text-primary shrink-0" />
            <div className="min-w-0">
              <h1 className="text-lg font-semibold truncate">Style Discovery</h1>
              <p className="text-xs text-muted-foreground">
                Explore terms from the Music Terms Database matched to your song
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            {pendingRemovals.size > 0 && (
              <button
                onClick={handleApplyRemovals}
                className="inline-flex items-center gap-1.5 rounded-md bg-destructive/10 border border-destructive/20 text-destructive px-3 py-1.5 text-xs font-medium hover:bg-destructive/20 transition-colors"
              >
                <X className="h-3 w-3" />
                Apply removals ({pendingRemovals.size})
              </button>
            )}

            <select
              value={selectedSong ? String(selectedSong.id) : ""}
              onChange={(e) => handleSongChange(e.target.value)}
              className="rounded-md border border-border bg-background text-sm px-3 py-1.5 text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 max-w-[220px] truncate"
            >
              {!selectedSong && <option value="">— pick a song —</option>}
              {allSongs.map((s) => (
                <option key={s.id} value={String(s.id)}>
                  {s.songTitle || "Untitled"}
                </option>
              ))}
            </select>
          </div>
        </div>

        {currentStyles.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {currentStyles.map((style) => (
              <span
                key={style}
                className={cn(
                  "inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium",
                  pendingRemovals.has(style.toLowerCase())
                    ? "bg-muted/50 text-muted-foreground line-through opacity-60"
                    : "bg-primary/10 text-primary border-primary/20",
                )}
              >
                {style}
              </span>
            ))}
          </div>
        )}
      </div>

      {!selectedSong && !recentSongs ? (
        <div className="flex-1 flex items-center justify-center">
          <div className="text-center max-w-xs">
            <Sparkles className="h-10 w-10 text-muted-foreground/30 mx-auto mb-3" />
            <p className="text-muted-foreground text-sm">
              Select a song above to start discovering related style terms.
            </p>
          </div>
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto">
          <div className="px-6 pt-5 pb-3 sticky top-0 bg-background z-10 border-b border-border/50">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search all terms…"
                className="w-full rounded-md border border-border bg-background pl-9 pr-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
              {search && (
                <button
                  onClick={() => setSearch("")}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="px-6 py-5 space-y-8">
            <section>
              <div className="flex items-center gap-2 mb-3">
                <h2 className="text-sm font-semibold text-foreground">Top Picks</h2>
                <span className="text-xs text-muted-foreground">
                  — matched to your song's style and lyrics
                </span>
              </div>

              {isLoading ? (
                <SkeletonChips count={12} />
              ) : topPicks.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  {search ? "No terms match your search." : "No song selected or no matches found."}
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {topPicks.map((term) => (
                    <div key={term.id} className="relative">
                      {term.genreBoosted && !term.active && (
                        <span className="absolute -top-1 -right-1 z-10 text-[9px] font-bold text-primary bg-primary/10 rounded-full px-1 leading-tight border border-primary/20 whitespace-nowrap">
                          ✦ genre
                        </span>
                      )}
                      <TermChip
                        term={term}
                        pendingRemoval={pendingRemovals.has(term.keyword.toLowerCase())}
                        onAdd={() => handleAddTerm(term)}
                        onToggleRemoval={() => handleToggleRemoval(term.keyword)}
                      />
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section>
              <h2 className="text-sm font-semibold text-foreground mb-4">Browse by Type</h2>

              <div className="space-y-3">
                {groupedByType.map(({ type, terms: typeTerms }) => {
                  const isOpen = openSections.has(type);
                  const tierFilter = tierFilters[type] ?? "all";
                  const visibleTerms =
                    tierFilter === "all"
                      ? typeTerms
                      : typeTerms.filter((t) => t.tier === Number(tierFilter));

                  return (
                    <div key={type} className="border border-border rounded-lg overflow-hidden">
                      <button
                        onClick={() => toggleSection(type)}
                        className="w-full flex items-center justify-between px-4 py-3 bg-card hover:bg-muted/50 transition-colors text-left"
                      >
                        <div className="flex items-center gap-2">
                          {isOpen ? (
                            <ChevronDown className="h-4 w-4 text-muted-foreground" />
                          ) : (
                            <ChevronRight className="h-4 w-4 text-muted-foreground" />
                          )}
                          <span className="text-sm font-medium">{type}</span>
                          <span className="text-xs text-muted-foreground">
                            ({typeTerms.length})
                          </span>
                        </div>

                        {isOpen && (
                          <select
                            value={tierFilter}
                            onChange={(e) => {
                              e.stopPropagation();
                              setTierFilters((prev) => ({ ...prev, [type]: e.target.value }));
                            }}
                            onClick={(e) => e.stopPropagation()}
                            className="rounded border border-border bg-background text-xs px-2 py-1 text-muted-foreground focus:outline-none"
                          >
                            <option value="all">All Tiers</option>
                            {[1, 2, 3, 4].map((t) => (
                              <option key={t} value={String(t)}>
                                T{t} — {TIER_LABELS[t]}
                              </option>
                            ))}
                          </select>
                        )}
                      </button>

                      {isOpen && (
                        <div className="px-4 py-3 bg-background border-t border-border/50">
                          {isLoading ? (
                            <SkeletonChips count={8} />
                          ) : visibleTerms.length === 0 ? (
                            <p className="text-xs text-muted-foreground italic">
                              {typeTerms.length === 0
                                ? "No terms in this category"
                                : "No terms match the selected tier"}
                            </p>
                          ) : (
                            <div className="flex flex-wrap gap-2">
                              {visibleTerms.map((term) => (
                                <TermChip
                                  key={term.id}
                                  term={term}
                                  pendingRemoval={pendingRemovals.has(term.keyword.toLowerCase())}
                                  onAdd={() => handleAddTerm(term)}
                                  onToggleRemoval={() => handleToggleRemoval(term.keyword)}
                                />
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
