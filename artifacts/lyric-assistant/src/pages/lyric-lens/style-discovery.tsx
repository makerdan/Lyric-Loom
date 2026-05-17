import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { useAnnouncer } from "@/hooks/use-announcer";
import { usePersistedBookmarks } from "@/hooks/use-persisted-bookmarks";
import {
  useListSongs,
  useListRecentSongs,
  useUpdateSong,
  useGetSong,
  getGetSongQueryKey,
} from "@workspace/api-client-react";
import type { SavedSong } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Sparkles,
  Check,
  ChevronDown,
  ChevronRight,
  X,
  Undo2,
  Search,
  Info,
  Bookmark,
  BookmarkCheck,
  Copy,
  WifiOff,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import {
  isQuotaExceededError,
  extractQuotaExceededDetail,
  throwForAiResponse,
  type QuotaExceededDetail,
} from "@/lib/ai-error";
import { QuotaExceededBanner } from "@/components/quota-exceeded-banner";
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

/** Stable key used to track the Top Picks section in the openSections set. */
const TOP_PICKS_KEY = "__top_picks__";

const OPEN_SECTIONS_STORAGE_KEY = "style-discovery:openSections";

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

const ACTIVE_CHIP_CLASS = "bg-green-500/10 text-green-700 dark:text-green-400 border-green-400/20";

const TYPE_DESCRIPTIONS: Record<string, string> = {
  Genre: "Top-level musical genre (e.g. Pop, Jazz, Metal)",
  Style: "Specific sub-genre or stylistic aesthetic",
  Mood: "Emotional atmosphere and feel of the music",
  Instrumentation: "Featured instruments and sonic palette",
  "Vocal Elements": "Vocal style, technique, and arrangement",
  Production: "Production approach and sonic character",
  Rhythm: "Tempo, groove, and rhythmic patterns",
  "Blended Music": "Cross-genre or fusion characteristics",
  Era: "Musical era, decade, or historical period",
  "Lyrical Composition": "Lyrical style, themes, and narrative approach",
  "Song Structure": "Arrangement, form, and compositional patterns",
  Other: "Miscellaneous or uncategorized terms",
};

function tierClass(tier: number | null) {
  return tier != null ? (TIER_CHIP_CLASS[tier] ?? TIER_CHIP_CLASS[4]) : TIER_CHIP_CLASS[4];
}

function TermChip({
  term,
  pendingRemoval,
  onAdd,
  onToggleRemoval,
  onBookmark,
  isBookmarked,
}: {
  term: ScoredTerm;
  pendingRemoval: boolean;
  onAdd: () => void;
  onToggleRemoval: () => void;
  onBookmark?: () => void;
  isBookmarked?: boolean;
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
            : ACTIVE_CHIP_CLASS,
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
    <div className="group relative inline-flex items-center">
      <button
        onClick={onAdd}
        title={`Add "${term.keyword}" to style`}
        className={cn(
          "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-all",
          "hover:brightness-95 dark:hover:brightness-110 active:scale-95",
          onBookmark ? "pr-6" : "",
          baseClass,
        )}
      >
        <span>{term.keyword}</span>
        {term.genreBoosted && <Sparkles className="h-2.5 w-2.5 shrink-0 opacity-60" />}
        {term.subElement && (
          <span className="ml-0.5 opacity-50 text-[10px]">· {term.subElement}</span>
        )}
      </button>
      {onBookmark && (
        <button
          onClick={(e) => {
            e.stopPropagation();
            onBookmark();
          }}
          title={isBookmarked ? "Remove bookmark" : "Bookmark this term"}
          className="absolute right-1.5 p-0.5 rounded opacity-0 group-hover:opacity-100 transition-opacity text-muted-foreground hover:text-primary"
        >
          {isBookmarked ? (
            <BookmarkCheck className="h-3 w-3 text-primary" />
          ) : (
            <Bookmark className="h-3 w-3" />
          )}
        </button>
      )}
    </div>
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

function LegendModal({ onClose }: { onClose: () => void }) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
      onClick={onClose}
    >
      <div
        className="bg-card border border-border rounded-xl shadow-xl p-5 max-w-sm w-full mx-4 max-h-[80vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-semibold">Style Term Legend</h3>
          <button
            onClick={onClose}
            className="p-1 rounded hover:bg-muted transition-colors text-muted-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mb-5">
          <h4 className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider mb-2">
            Tiers
          </h4>
          <div className="space-y-1.5">
            {[1, 2, 3, 4].map((tier) => (
              <div key={tier} className="flex items-center gap-2">
                <span
                  className={cn(
                    "inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium shrink-0",
                    TIER_CHIP_CLASS[tier],
                  )}
                >
                  T{tier}
                </span>
                <span className="text-xs text-foreground">{TIER_LABELS[tier]}</span>
              </div>
            ))}
            <div className="flex items-center gap-2">
              <span
                className={cn(
                  "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium shrink-0",
                  ACTIVE_CHIP_CLASS,
                )}
              >
                <Check className="h-2.5 w-2.5" />
                Active
              </span>
              <span className="text-xs text-foreground">Added to your current song</span>
            </div>
          </div>
        </div>

        <div>
          <h4 className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider mb-2">
            Categories
          </h4>
          <div className="space-y-2">
            {ELEMENT_TYPE_ORDER.map((type) => (
              <div key={type} className="grid grid-cols-[110px_1fr] gap-2 items-start">
                <span className="text-xs font-medium text-foreground">{type}</span>
                <span className="text-xs text-muted-foreground">{TYPE_DESCRIPTIONS[type]}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function BookmarkSidebar({
  bookmarked,
  pendingSync,
  onAddToSong,
  onRemoveBookmark,
  onCopyAll,
  onClose,
}: {
  bookmarked: ScoredTerm[];
  pendingSync: boolean;
  onAddToSong: (term: ScoredTerm) => void;
  onRemoveBookmark: (term: ScoredTerm) => void;
  onCopyAll: () => void;
  onClose: () => void;
}) {
  const grouped = ELEMENT_TYPE_ORDER.map((type) => ({
    type,
    terms: bookmarked.filter((t) => t.elementType === type),
  })).filter(({ terms }) => terms.length > 0);

  const untyped = bookmarked.filter(
    (t) => !t.elementType || !ELEMENT_TYPE_ORDER.includes(t.elementType),
  );

  return (
    <div className="w-56 xl:w-64 border-l border-border flex flex-col overflow-hidden shrink-0 bg-card">
      <div className="px-3 py-2.5 border-b border-border flex items-center justify-between shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <Bookmark className="h-3.5 w-3.5 text-primary shrink-0" />
          <span className="text-sm font-medium truncate">Bookmarks</span>
          {bookmarked.length > 0 && (
            <span className="text-xs text-muted-foreground shrink-0">({bookmarked.length})</span>
          )}
          {pendingSync && (
            <span
              title="Bookmarks not yet saved to server — will retry when online"
              className="inline-flex items-center gap-0.5 text-[10px] text-amber-500 shrink-0"
            >
              <WifiOff className="h-3 w-3" />
            </span>
          )}
        </div>
        <div className="flex items-center gap-0.5 shrink-0">
          {bookmarked.length > 0 && (
            <button
              onClick={onCopyAll}
              title="Copy all bookmarked terms to clipboard"
              className="p-1 rounded hover:bg-muted transition-colors text-muted-foreground hover:text-foreground"
            >
              <Copy className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            onClick={onClose}
            title="Close bookmarks"
            className="p-1 rounded hover:bg-muted transition-colors text-muted-foreground hover:text-foreground"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto pb-[50vh]">
        {bookmarked.length === 0 ? (
          <div className="px-3 py-8 text-center">
            <Bookmark className="h-6 w-6 text-muted-foreground/30 mx-auto mb-2" />
            <p className="text-xs text-muted-foreground">No bookmarks yet.</p>
            <p className="text-xs text-muted-foreground/70 mt-1 leading-relaxed">
              Hover a term chip and click the bookmark icon to save it here.
            </p>
          </div>
        ) : (
          <div className="py-1">
            {grouped.map(({ type, terms }) => (
              <div key={type} className="mb-1">
                <div className="px-3 py-1 text-[10px] font-semibold text-muted-foreground uppercase tracking-wider sticky top-0 bg-card">
                  {type}
                </div>
                {terms.map((term) => (
                  <div
                    key={term.id}
                    className="px-3 py-1.5 flex items-center gap-1 group/item hover:bg-muted/50 transition-colors"
                  >
                    <span className="flex-1 text-xs truncate" title={term.keyword}>
                      {term.keyword}
                    </span>
                    <button
                      onClick={() => onAddToSong(term)}
                      title={`Add "${term.keyword}" to song`}
                      className="p-0.5 rounded opacity-0 group-hover/item:opacity-100 transition-opacity text-muted-foreground hover:text-primary shrink-0"
                    >
                      <Check className="h-3 w-3" />
                    </button>
                    <button
                      onClick={() => onRemoveBookmark(term)}
                      title="Remove bookmark"
                      className="p-0.5 rounded opacity-0 group-hover/item:opacity-100 transition-opacity text-muted-foreground hover:text-destructive shrink-0"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            ))}
            {untyped.length > 0 && (
              <div className="mb-1">
                <div className="px-3 py-1 text-[10px] font-semibold text-muted-foreground uppercase tracking-wider sticky top-0 bg-card">
                  Uncategorized
                </div>
                {untyped.map((term) => (
                  <div
                    key={term.id}
                    className="px-3 py-1.5 flex items-center gap-1 group/item hover:bg-muted/50 transition-colors"
                  >
                    <span className="flex-1 text-xs truncate" title={term.keyword}>
                      {term.keyword}
                    </span>
                    <button
                      onClick={() => onAddToSong(term)}
                      title={`Add "${term.keyword}" to song`}
                      className="p-0.5 rounded opacity-0 group-hover/item:opacity-100 transition-opacity text-muted-foreground hover:text-primary shrink-0"
                    >
                      <Check className="h-3 w-3" />
                    </button>
                    <button
                      onClick={() => onRemoveBookmark(term)}
                      title="Remove bookmark"
                      className="p-0.5 rounded opacity-0 group-hover/item:opacity-100 transition-opacity text-muted-foreground hover:text-destructive shrink-0"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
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
  const { announce, announceImmediate, liveRegionProps } = useAnnouncer();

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
  const [quotaExceeded, setQuotaExceeded] = useState<QuotaExceededDetail | null>(null);
  const [pendingRemovals, setPendingRemovals] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState("");
  const [openSections, setOpenSections] = useState<Set<string>>(() => {
    try {
      const stored = localStorage.getItem(OPEN_SECTIONS_STORAGE_KEY);
      if (stored) {
        const parsed: unknown = JSON.parse(stored);
        if (Array.isArray(parsed)) return new Set<string>(parsed as string[]);
      }
    } catch {
      // ignore malformed data
    }
    return new Set([TOP_PICKS_KEY]);
  });
  const [tierFilters, setTierFilters] = useState<Record<string, string>>({});
  const [fetchKey, setFetchKey] = useState(0);
  const [hasFailed, setHasFailed] = useState(false);
  const [legendOpen, setLegendOpen] = useState(false);
  const [bookmarked, setBookmarked, pendingSync] = usePersistedBookmarks<ScoredTerm>(
    "lyric-loom-style-bookmarks",
    "/api/settings/bookmarks",
  );
  const [sidebarOpen, setSidebarOpen] = useState(false);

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
    setQuotaExceeded(null);
    setHasFailed(false);

    const RETRY_DELAYS_MS = [1_000, 2_000];

    (async () => {
      try {
        let lastError: unknown;
        let succeeded = false;

        for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt++) {
          if (cancelled) return;
          let nonRetryable = false;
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
              // 4xx errors (quota, rate-limit, auth) are not transient — don't retry
              nonRetryable = resp.status >= 400 && resp.status < 500;
              await throwForAiResponse(resp, "Request failed");
            }
            const data = (await resp.json()) as { terms: ScoredTerm[] };
            if (!cancelled) {
              const terms = data.terms ?? [];
              setSuggestions(terms);
              if (terms.length > 0) {
                announce(
                  terms.length === 1 ? "1 suggestion ready" : `${terms.length} suggestions ready`,
                );
              } else {
                announceImmediate("No suggestions found");
              }
              succeeded = true;
            }
            break;
          } catch (e) {
            lastError = e;
            if (nonRetryable || cancelled) break;
            if (attempt < RETRY_DELAYS_MS.length) {
              await new Promise<void>((resolve) => setTimeout(resolve, RETRY_DELAYS_MS[attempt]));
            }
          }
        }

        if (!succeeded && lastError !== undefined && !cancelled) {
          setSuggestions([]);
          const rate = rateLimit.tripFromError(lastError);
          if (rate) {
            toast({
              title: "Rate limited",
              description: `Too many AI requests — retry in ${rate.retryAfterSeconds}s.`,
              variant: "destructive",
            });
          } else if (isQuotaExceededError(lastError)) {
            setQuotaExceeded(extractQuotaExceededDetail(lastError));
          } else {
            // Show inline Try Again UI instead of a dismissable toast
            setHasFailed(true);
          }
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
      const existingKeywords = current
        .split(",")
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);
      if (existingKeywords.includes(term.keyword.toLowerCase())) return;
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
        setQuotaExceeded(null);
      }
    },
    [selectedSong, pendingRemovals, commitRemovals, allSongs],
  );

  const handleBookmark = useCallback(
    (term: ScoredTerm) => {
      setBookmarked((prev) => {
        const exists = prev.some((b) => b.id === term.id);
        if (exists) return prev.filter((b) => b.id !== term.id);
        const next = [...prev, term];
        if (next.length === 1) setSidebarOpen(true);
        return next;
      });
    },
    [setBookmarked],
  );

  const handleRemoveBookmark = useCallback(
    (term: ScoredTerm) => {
      setBookmarked((prev) => prev.filter((b) => b.id !== term.id));
    },
    [setBookmarked],
  );

  const handleCopyBookmarks = useCallback(() => {
    const text = bookmarked.map((b) => b.keyword).join(", ");
    navigator.clipboard.writeText(text).then(
      () => {
        toast({
          title: "Copied to clipboard",
          description: `${bookmarked.length} bookmarked term${bookmarked.length === 1 ? "" : "s"} copied.`,
        });
      },
      () => {
        toast({
          title: "Copy failed",
          description: "Could not access the clipboard. Try copying manually.",
          variant: "destructive",
        });
      },
    );
  }, [bookmarked, toast]);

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
      try {
        localStorage.setItem(OPEN_SECTIONS_STORAGE_KEY, JSON.stringify([...next]));
      } catch {
        // ignore storage errors (e.g. private-browsing quota)
      }
      return next;
    });
  };

  return (
    <div className="flex flex-col h-full overflow-hidden bg-background">
      <div {...liveRegionProps} data-testid="style-discovery-live-region" />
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

          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={() => setLegendOpen(true)}
              title="Show tier & category legend"
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background text-xs px-2.5 py-1.5 text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
            >
              <Info className="h-3.5 w-3.5" />
              Legend
            </button>

            <button
              onClick={() => setSidebarOpen((prev) => !prev)}
              title={sidebarOpen ? "Close bookmarks panel" : "Open bookmarks panel"}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs transition-colors",
                sidebarOpen
                  ? "border-primary/30 bg-primary/10 text-primary"
                  : "border-border bg-background text-muted-foreground hover:text-foreground hover:bg-muted",
              )}
            >
              <Bookmark className="h-3.5 w-3.5" />
              {bookmarked.length > 0 && <span className="font-medium">{bookmarked.length}</span>}
              {pendingSync && (
                <span title="Bookmarks pending sync — will retry when online">
                  <WifiOff className="h-3 w-3 text-amber-500" />
                </span>
              )}
            </button>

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

      {legendOpen && <LegendModal onClose={() => setLegendOpen(false)} />}

      <div className="flex-1 flex overflow-hidden">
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
          <div className="flex-1 overflow-y-auto pb-[50vh]">
            <div className="px-6 pt-5 pb-3 sticky top-0 bg-background z-10 border-b border-border">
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
              {quotaExceeded && !isLoading && (
                <QuotaExceededBanner
                  detail={quotaExceeded}
                  onDismiss={() => setQuotaExceeded(null)}
                  testId="style-discovery-quota-nudge"
                />
              )}

              {hasFailed && !isLoading ? (
                <div className="flex flex-col items-center justify-center py-12 gap-3 text-center">
                  <p className="text-sm text-muted-foreground">
                    Couldn&apos;t load suggestions. Check your connection and try again.
                  </p>
                  <button
                    onClick={() => {
                      setHasFailed(false);
                      setFetchKey((k) => k + 1);
                    }}
                    className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
                  >
                    Try Again
                  </button>
                </div>
              ) : (
                <>
                  <div className="border border-border rounded-lg overflow-hidden">
                    <button
                      onClick={() => toggleSection(TOP_PICKS_KEY)}
                      className="w-full flex items-center gap-2 px-4 py-3 bg-card hover:bg-muted/50 transition-colors text-left"
                    >
                      {openSections.has(TOP_PICKS_KEY) ? (
                        <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" />
                      ) : (
                        <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
                      )}
                      <span className="text-sm font-medium">Top Picks</span>
                      {topPicks.length > 0 && (
                        <span className="text-xs text-muted-foreground">({topPicks.length})</span>
                      )}
                      <span className="text-xs text-muted-foreground">
                        — matched to your song's style and lyrics
                      </span>
                    </button>

                    {openSections.has(TOP_PICKS_KEY) && (
                      <div className="px-4 py-3 bg-background border-t border-border">
                        {isLoading ? (
                          <SkeletonChips count={12} />
                        ) : topPicks.length === 0 ? (
                          <p className="text-sm text-muted-foreground">
                            {search
                              ? "No terms match your search."
                              : "No song selected or no matches found."}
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
                                  onBookmark={!term.active ? () => handleBookmark(term) : undefined}
                                  isBookmarked={bookmarked.some((b) => b.id === term.id)}
                                />
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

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
                          <div
                            key={type}
                            className="border border-border rounded-lg overflow-hidden"
                          >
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
                              <div className="px-4 py-3 bg-background border-t border-border">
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
                                        pendingRemoval={pendingRemovals.has(
                                          term.keyword.toLowerCase(),
                                        )}
                                        onAdd={() => handleAddTerm(term)}
                                        onToggleRemoval={() => handleToggleRemoval(term.keyword)}
                                        onBookmark={
                                          !term.active ? () => handleBookmark(term) : undefined
                                        }
                                        isBookmarked={bookmarked.some((b) => b.id === term.id)}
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
                </>
              )}
            </div>
          </div>
        )}

        {sidebarOpen && (
          <BookmarkSidebar
            bookmarked={bookmarked}
            pendingSync={pendingSync}
            onAddToSong={handleAddTerm}
            onRemoveBookmark={handleRemoveBookmark}
            onCopyAll={handleCopyBookmarks}
            onClose={() => setSidebarOpen(false)}
          />
        )}
      </div>
    </div>
  );
}
