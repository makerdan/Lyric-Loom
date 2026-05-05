import React, { useState, useRef } from "react";
import {
  useGetTerms,
  getGetTermsQueryKey,
  useGetSettings,
  usePatchTermVerified,
  useVerifyTerm,
  useUnverifyTerm,
} from "@workspace/api-client-react";
import type { Term, TermsListResponse } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useUser } from "@clerk/react";
import {
  Search,
  BookOpen,
  Loader2,
  AlertCircle,
  Filter,
  ShieldCheck,
  ShieldOff,
  BadgeCheck,
  CircleDashed,
  ChevronDown,
  ChevronUp,
  X,
  Music2,
} from "lucide-react";
import { Link } from "wouter";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useDebounce } from "@/hooks/use-debounce";
import { useKeyboardShortcuts } from "@/hooks/use-keyboard-shortcuts";
import { useEditHistory } from "@/hooks/use-edit-history";
import { useUserPreferences } from "@/contexts/UserPreferencesContext";
import { parseShortcutOverrides, resolveBinding } from "@/lib/keyboard-shortcut-actions";

const TIER_LABELS: Record<number, string> = {
  1: "Genre & Style",
  2: "Mood & Texture",
  3: "Technical",
  4: "Other",
};

const TIER_COLORS: Record<number, string> = {
  1: "bg-primary/10 text-primary border-primary/20",
  2: "bg-accent/50 text-accent-foreground border-accent/50",
  3: "bg-destructive/10 text-destructive border-destructive/20",
  4: "bg-muted text-foreground/70 border-foreground/20",
};

const ELEMENT_TYPES = [
  "Blended Music",
  "Era",
  "Genre",
  "Instrumentation",
  "Lyrical Composition",
  "Mood",
  "Other",
  "Production",
  "Rhythm",
  "Song Structure",
  "Style",
  "Vocal Elements",
];

const SUB_ELEMENTS = [
  "Sound Design",
  "Expression",
  "Fusion",
  "Descriptor",
  "Texture",
  "Theme",
  "Instrument",
  "Hybrid",
  "Section",
  "Vocal Style",
  "Beat",
  "Style",
  "Sound Effect",
  "Performance",
  "Vocal Technique",
  "Technique",
  "Composition",
  "Melody",
  "Tempo",
  "Effect",
];

const SOURCES = ["Suno Verified", "User Contribution"];

const ALL_TIERS = [1, 2, 3, 4];

function VerifyButton({ term, isSignedIn }: { term: Term; isSignedIn: boolean }) {
  const queryClient = useQueryClient();
  const [pending, setPending] = useState(false);
  const [signInPromptOpen, setSignInPromptOpen] = useState(false);

  const { mutate: verify } = useVerifyTerm({
    mutation: {
      onMutate: () => setPending(true),
      onSuccess: () => {
        void queryClient.invalidateQueries({ queryKey: ["/api/terms"] });
      },
      onSettled: () => setPending(false),
    },
  });

  const { mutate: unverify } = useUnverifyTerm({
    mutation: {
      onMutate: () => setPending(true),
      onSuccess: () => {
        void queryClient.invalidateQueries({ queryKey: ["/api/terms"] });
      },
      onSettled: () => setPending(false),
    },
  });

  if (term.globallyVerified) return null;

  if (!isSignedIn) {
    return (
      <Popover open={signInPromptOpen} onOpenChange={setSignInPromptOpen}>
        <PopoverTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className="h-6 w-6 shrink-0 text-foreground/25 hover:text-foreground/40 hover:bg-muted/30 transition-colors"
            onClick={(e) => {
              e.stopPropagation();
              setSignInPromptOpen(true);
            }}
            data-testid={`btn-verify-term-${term.id}`}
            aria-label="Sign in to verify this term"
          >
            <CircleDashed className="w-4 h-4" />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          side="top"
          className="w-52 p-3 text-sm"
          onClick={(e) => e.stopPropagation()}
        >
          <p className="text-foreground/80 mb-2">Sign in to verify this term.</p>
          <Link href="/sign-in" className="text-primary hover:underline font-medium">
            Sign in →
          </Link>
        </PopoverContent>
      </Popover>
    );
  }

  const isUserVerified = term.userVerified;

  return (
    <TooltipProvider delayDuration={300}>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className={`h-6 w-6 shrink-0 transition-colors ${
              isUserVerified
                ? "text-teal-400 hover:text-teal-300 hover:bg-teal-500/10"
                : "text-foreground/40 hover:text-teal-400 hover:bg-teal-500/10"
            }`}
            disabled={pending}
            onClick={(e) => {
              e.stopPropagation();
              if (isUserVerified) {
                unverify({ termId: term.id });
              } else {
                verify({ termId: term.id });
              }
            }}
            data-testid={`btn-verify-term-${term.id}`}
          >
            {pending ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : isUserVerified ? (
              <BadgeCheck className="w-4 h-4" />
            ) : (
              <CircleDashed className="w-4 h-4" />
            )}
          </Button>
        </TooltipTrigger>
        <TooltipContent side="top" className="text-xs">
          {isUserVerified ? "Remove your verification" : "Mark as verified"}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

export function TermsPage() {
  const { user, isLoaded } = useUser();
  const isSignedIn = isLoaded && !!user;

  const searchInputRef = useRef<HTMLInputElement>(null);

  const [search, setSearch] = useState("");
  const [tierFilter, setTierFilter] = useState<string>("all");
  const [elementTypeFilter, setElementTypeFilter] = useState<string>("all");
  const [subElementFilter, setSubElementFilter] = useState<string>("all");
  const [sourceFilter, setSourceFilter] = useState<string>("all");
  const [verifiedFilter, setVerifiedFilter] = useState<string>("all");
  const [expandedCards, setExpandedCards] = useState<Record<number, boolean>>({});
  const [genreBoostDismissed, setGenreBoostDismissed] = useState(false);
  const debouncedSearch = useDebounce(search, 300);

  const prefs = useUserPreferences();
  const shortcutOverrides = parseShortcutOverrides(prefs.shortcutOverrides);

  const searchHistory = useEditHistory(search, setSearch, { debounceMs: 300 });

  const isSearchFocused = () => document.activeElement === searchInputRef.current;

  const undoBinding = resolveBinding("terms.undo", shortcutOverrides);
  const redoBinding = resolveBinding("terms.redo", shortcutOverrides);

  useKeyboardShortcuts([
    {
      key: "/",
      allowInInputs: false,
      handler: () => {
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return true;
      },
    },
    {
      key: undoBinding.key,
      ctrlOrMeta: undoBinding.ctrlOrMeta,
      shift: undoBinding.shift,
      alt: undoBinding.alt,
      allowInInputs: true,
      handler: () => {
        if (!isSearchFocused()) return false;
        return searchHistory.undo();
      },
    },
    {
      key: redoBinding.key,
      ctrlOrMeta: redoBinding.ctrlOrMeta,
      shift: redoBinding.shift,
      alt: redoBinding.alt,
      allowInInputs: true,
      handler: () => {
        if (!isSearchFocused()) return false;
        return searchHistory.redo();
      },
    },
  ]);

  const toggleCard = (id: number) => {
    setExpandedCards((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const queryClient = useQueryClient();
  const { data: settingsData } = useGetSettings();
  const isAdmin = settingsData?.isAdmin ?? false;
  const rawGenres = settingsData?.defaultGenre;
  const defaultGenre = Array.isArray(rawGenres)
    ? (rawGenres.find((g) => g !== "none") ?? null)
    : null;
  const patchVerified = usePatchTermVerified();

  const isGenreBoostActive = !!(
    defaultGenre &&
    defaultGenre !== "none" &&
    !debouncedSearch &&
    !genreBoostDismissed
  );

  const queryParams = {
    q: debouncedSearch || undefined,
    tier: tierFilter !== "all" ? Number(tierFilter) : undefined,
    elementType: elementTypeFilter !== "all" ? elementTypeFilter : undefined,
    subElement: subElementFilter !== "all" ? subElementFilter : undefined,
    source: sourceFilter !== "all" ? sourceFilter : undefined,
    verified: verifiedFilter !== "all" ? verifiedFilter : undefined,
    genreBoost: isGenreBoostActive ? defaultGenre! : undefined,
    limit: 50,
  };

  const myVerificationsCountParams = { verified: "Mine" as const, limit: 1 };
  const myVerificationsCountKey = getGetTermsQueryKey(myVerificationsCountParams);
  const { data: myVerificationsData } = useGetTerms(myVerificationsCountParams, {
    query: { enabled: isSignedIn, queryKey: myVerificationsCountKey },
  });
  const myVerificationsCount = myVerificationsData?.total ?? 0;

  const queryKey = getGetTermsQueryKey(queryParams);

  const {
    data: termsData,
    isLoading,
    isError,
  } = useGetTerms(queryParams, {
    query: { enabled: true, queryKey },
  });

  const handleToggleVerified = (termId: number, currentVerified: string | null) => {
    const newVerified = currentVerified === "Yes" ? "No" : "Yes";

    queryClient.setQueryData<TermsListResponse>(queryKey, (prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        terms: prev.terms.map((t) => (t.id === termId ? { ...t, verified: newVerified } : t)),
      };
    });

    patchVerified.mutate(
      { id: termId, data: { verified: newVerified as "Yes" | "No" } },
      {
        onError: () => {
          queryClient.setQueryData<TermsListResponse>(queryKey, (prev) => {
            if (!prev) return prev;
            return {
              ...prev,
              terms: prev.terms.map((t) =>
                t.id === termId ? { ...t, verified: currentVerified } : t,
              ),
            };
          });
        },
      },
    );
  };

  const hasFilters =
    tierFilter !== "all" ||
    elementTypeFilter !== "all" ||
    subElementFilter !== "all" ||
    sourceFilter !== "all" ||
    verifiedFilter !== "all";

  const clearAll = () => {
    setTierFilter("all");
    setElementTypeFilter("all");
    setSubElementFilter("all");
    setSourceFilter("all");
    setVerifiedFilter("all");
  };

  return (
    <div className="flex flex-col h-full overflow-y-auto p-8 pb-[50vh] bg-background">
      <div className="max-w-6xl mx-auto w-full space-y-6">
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-4 flex-wrap">
            <h1 className="text-3xl font-bold tracking-tight">Music Terms Database</h1>
            {isSignedIn && myVerificationsCount > 0 && (
              <button
                type="button"
                onClick={() => setVerifiedFilter("Mine")}
                className="flex items-center gap-2 text-sm text-teal-400 hover:text-teal-300 bg-teal-500/10 hover:bg-teal-500/20 border border-teal-500/20 rounded-lg px-3 py-1.5 transition-colors shrink-0"
                data-testid="btn-my-verifications-count"
              >
                <BadgeCheck className="w-4 h-4" />
                <span>
                  <span className="font-semibold">{myVerificationsCount}</span>{" "}
                  {myVerificationsCount === 1 ? "term" : "terms"} you've verified
                </span>
              </button>
            )}
          </div>
          <p className="text-foreground text-lg max-w-2xl">
            Browse 5,000+ musical keywords and styles the AI uses to construct precise Suno prompts.
          </p>
        </div>

        <div className="flex flex-col gap-3">
          {/* Row 1: search */}
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-foreground/50" />
            <Input
              ref={searchInputRef}
              type="search"
              placeholder="Search keywords, genres, or descriptions..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-10 h-12 text-base bg-card border-border shadow-sm focus-visible:ring-primary rounded-xl"
              data-testid="input-search-terms"
            />
          </div>

          {/* Row 2: tier + element type */}
          <div className="flex gap-2 flex-wrap">
            <div className="flex items-center gap-1.5">
              <Filter className="w-4 h-4 text-foreground/50 shrink-0" />
              <Select value={tierFilter} onValueChange={setTierFilter}>
                <SelectTrigger
                  className="h-12 w-[160px] bg-card border border-white/20 rounded-xl"
                  data-testid="select-tier-filter"
                >
                  <SelectValue placeholder="All Tiers" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Tiers</SelectItem>
                  {ALL_TIERS.map((t) => (
                    <SelectItem key={t} value={String(t)}>
                      Tier {t} — {TIER_LABELS[t]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <Select value={elementTypeFilter} onValueChange={setElementTypeFilter}>
              <SelectTrigger
                className="h-12 w-[180px] bg-card border border-white/20 rounded-xl"
                data-testid="select-element-type-filter"
              >
                <SelectValue placeholder="All Types" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Types</SelectItem>
                {ELEMENT_TYPES.map((et) => (
                  <SelectItem key={et} value={et}>
                    {et}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Row 3: sub-element + source + verified */}
          <div className="flex gap-2 flex-wrap">
            <div className="flex items-center gap-1.5">
              <Filter className="w-4 h-4 text-foreground/40 shrink-0" />
              <Select value={subElementFilter} onValueChange={setSubElementFilter}>
                <SelectTrigger
                  className="h-10 w-[190px] bg-card border border-white/20 rounded-xl text-sm"
                  data-testid="select-sub-element-filter"
                >
                  <SelectValue placeholder="All Sub-Elements" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Sub-Elements</SelectItem>
                  {SUB_ELEMENTS.map((se) => (
                    <SelectItem key={se} value={se}>
                      {se}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <Select value={sourceFilter} onValueChange={setSourceFilter}>
              <SelectTrigger
                className="h-10 w-[190px] bg-card border border-white/20 rounded-xl text-sm"
                data-testid="select-source-filter"
              >
                <SelectValue placeholder="All Sources" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Sources</SelectItem>
                {SOURCES.map((s) => (
                  <SelectItem key={s} value={s}>
                    {s}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={verifiedFilter} onValueChange={setVerifiedFilter}>
              <SelectTrigger
                className="h-10 w-[180px] bg-card border border-white/20 rounded-xl text-sm"
                data-testid="select-verified-filter"
              >
                <SelectValue placeholder="Any Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Any Status</SelectItem>
                <SelectItem value="Yes">Verified</SelectItem>
                <SelectItem value="No">Unverified</SelectItem>
                {isSignedIn && <SelectItem value="Mine">My Verifications</SelectItem>}
              </SelectContent>
            </Select>
          </div>
        </div>

        {isSignedIn && !isAdmin && (
          <p className="text-xs text-foreground flex items-center gap-1.5">
            <CircleDashed className="w-3.5 h-3.5 text-teal-500/60" />
            Click the circle icon on any unverified term to mark it as personally verified.
          </p>
        )}

        {hasFilters && (
          <div className="flex items-center gap-2 flex-wrap text-sm text-foreground">
            <span>Filtering by:</span>
            {tierFilter !== "all" && (
              <Badge
                variant="outline"
                className={`${TIER_COLORS[Number(tierFilter)] ?? ""} cursor-pointer`}
                onClick={() => setTierFilter("all")}
              >
                Tier {tierFilter} — {TIER_LABELS[Number(tierFilter)]} ×
              </Badge>
            )}
            {elementTypeFilter !== "all" && (
              <Badge
                variant="outline"
                className="cursor-pointer"
                onClick={() => setElementTypeFilter("all")}
              >
                {elementTypeFilter} ×
              </Badge>
            )}
            {subElementFilter !== "all" && (
              <Badge
                variant="outline"
                className="cursor-pointer"
                onClick={() => setSubElementFilter("all")}
              >
                {subElementFilter} ×
              </Badge>
            )}
            {sourceFilter !== "all" && (
              <Badge
                variant="outline"
                className="bg-sky-500/10 text-sky-400 border-sky-500/20 cursor-pointer"
                onClick={() => setSourceFilter("all")}
              >
                {sourceFilter} ×
              </Badge>
            )}
            {verifiedFilter !== "all" && (
              <Badge
                variant="outline"
                className="bg-teal-500/10 text-teal-400 border-teal-500/20 cursor-pointer"
                onClick={() => setVerifiedFilter("all")}
              >
                {verifiedFilter === "Yes"
                  ? "Verified"
                  : verifiedFilter === "Mine"
                    ? "My Verifications"
                    : "Unverified"}{" "}
                ×
              </Badge>
            )}
            <button
              onClick={clearAll}
              className="text-xs text-foreground/60 hover:text-foreground underline underline-offset-2 transition-colors ml-1"
            >
              Clear all
            </button>
          </div>
        )}

        {isGenreBoostActive && (
          <div className="flex items-center gap-2 text-sm text-foreground/80 bg-primary/5 border border-primary/20 rounded-lg px-3 py-2">
            <Music2 className="w-4 h-4 text-primary/70 shrink-0" />
            <span>
              Showing results for your preferred genre:{" "}
              <span className="font-semibold text-primary">{defaultGenre}</span>
            </span>
            <button
              type="button"
              onClick={() => setGenreBoostDismissed(true)}
              className="ml-auto flex items-center gap-1 text-xs text-foreground/50 hover:text-foreground transition-colors"
              aria-label="Dismiss genre prioritisation"
            >
              Dismiss
              <X className="w-3 h-3" />
            </button>
          </div>
        )}

        <div className="space-y-4">
          {isLoading ? (
            <div className="flex flex-col items-center justify-center py-20 text-foreground">
              <Loader2 className="w-8 h-8 animate-spin mb-4 text-primary" />
              Searching terms...
            </div>
          ) : isError ? (
            <div className="flex flex-col items-center justify-center py-20 text-destructive bg-destructive/10 rounded-lg border border-destructive/20">
              <AlertCircle className="w-8 h-8 mb-4" />
              Failed to load terms database.
            </div>
          ) : !termsData?.terms || termsData.terms.length === 0 ? (
            <div className="text-center py-20 border border-dashed border-border rounded-xl bg-card/30">
              <BookOpen className="w-12 h-12 mx-auto text-foreground/50 mb-4" />
              <h3 className="text-lg font-medium">No terms found</h3>
              <p className="text-foreground mt-1">Try a different search or filter.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 items-start">
              {termsData.terms.map((term) => (
                <Card
                  key={term.id}
                  className="border-border bg-card hover:border-primary/50 transition-colors shadow-sm group min-h-[72px]"
                  data-testid={`card-term-${term.id}`}
                >
                  <CardHeader className="p-3 pb-2">
                    <div
                      className="flex justify-between items-start gap-2 cursor-pointer"
                      onClick={() => toggleCard(term.id)}
                    >
                      <CardTitle className="text-base font-bold text-primary group-hover:text-primary/80 transition-colors leading-snug flex-1 min-w-0">
                        {term.keyword}
                      </CardTitle>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {isAdmin ? (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleToggleVerified(term.id, term.verified);
                            }}
                            title={
                              term.verified === "Yes" ? "Mark as Unverified" : "Mark as Verified"
                            }
                            className={`h-6 w-6 flex items-center justify-center rounded transition-colors ${
                              term.verified === "Yes"
                                ? "text-teal-400 hover:text-teal-300 hover:bg-teal-500/10"
                                : "text-foreground/40 hover:text-teal-400 hover:bg-teal-500/10"
                            }`}
                          >
                            {term.verified === "Yes" ? (
                              <ShieldCheck className="w-4 h-4" />
                            ) : (
                              <ShieldOff className="w-4 h-4" />
                            )}
                          </button>
                        ) : (
                          term.globallyVerified && (
                            <BadgeCheck
                              className="w-4 h-4 text-teal-400 shrink-0"
                              aria-label="Globally verified"
                            />
                          )
                        )}
                        <VerifyButton term={term} isSignedIn={isSignedIn} />
                        {term.tier != null && (
                          <Badge
                            variant="outline"
                            className={`font-mono text-[10px] uppercase tracking-wider ${TIER_COLORS[term.tier] ?? ""}`}
                          >
                            T{term.tier}
                          </Badge>
                        )}
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleCard(term.id);
                          }}
                          aria-expanded={!!expandedCards[term.id]}
                          aria-label={
                            expandedCards[term.id] ? "Collapse definition" : "Expand definition"
                          }
                          className="h-6 w-6 flex items-center justify-center rounded text-foreground/40 hover:text-foreground hover:bg-muted/50 transition-colors shrink-0"
                        >
                          {expandedCards[term.id] ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                    {(term.elementType || term.subElement) && (
                      <div className="flex flex-wrap gap-1 pt-1">
                        {term.elementType && (
                          <Badge
                            variant="outline"
                            className="text-[10px] font-mono uppercase tracking-wider bg-background/50 border-border"
                          >
                            {term.elementType}
                          </Badge>
                        )}
                        {term.subElement && (
                          <Badge
                            variant="outline"
                            className="text-[10px] text-foreground/70 border-border"
                          >
                            {term.subElement}
                          </Badge>
                        )}
                      </div>
                    )}
                  </CardHeader>
                  {expandedCards[term.id] && (
                    <CardContent className="px-3 pt-0 pb-3">
                      <p className="text-sm text-foreground leading-relaxed">
                        {term.definition || "No definition provided."}
                      </p>
                    </CardContent>
                  )}
                </Card>
              ))}
            </div>
          )}

          {termsData && termsData.terms.length > 0 && (
            <div className="text-center text-sm text-foreground/70 pt-8 pb-4">
              Showing {termsData.terms.length} of {termsData.total.toLocaleString()} terms.
              {termsData.total > 50 && " Refine your search or filters to find specific terms."}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default TermsPage;
