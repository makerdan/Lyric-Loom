import { useState, useCallback, useEffect, useRef, useMemo } from "react";
import { useAuth } from "@clerk/react";
import { Loader2, Sparkles, ArrowLeft, Zap, RefreshCw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useUserPreferences } from "@/contexts/UserPreferencesContext";
import { AI_MODEL_FALLBACK, type EvolveModel } from "@/lib/evolve-models";
import { ModelSelector } from "@/components/model-selector";
import {
  hashLyrics,
  loadEvolveCacheWithLegacy,
  saveEvolveCache,
  clearEvolveCache,
} from "@/lib/evolve-cache";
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
import { useAnnouncer } from "@/hooks/use-announcer";
import { useCyclingPhrase } from "@/hooks/use-cycling-phrase";
import { LOADING_PHRASES } from "@/lib/loading-phrases";

export interface EvolveSuggestion {
  type: "Structure" | "Motif" | "Rhyme" | "Emotion" | "Imagery";
  title: string;
  detail: string;
}

interface EvolvePanelProps {
  lyrics: string;
  metadata: Record<string, unknown>;
  onClose: () => void;
}

const TYPE_COLORS: Record<EvolveSuggestion["type"], string> = {
  Structure: "bg-violet-500/20 text-violet-300 border-violet-500/30",
  Motif: "bg-rose-500/20 text-rose-300 border-rose-500/30",
  Rhyme: "bg-blue-500/20 text-blue-300 border-blue-500/30",
  Emotion: "bg-amber-500/20 text-amber-300 border-amber-500/30",
  Imagery: "bg-emerald-500/20 text-emerald-300 border-emerald-500/30",
};

function SuggestionCard({ suggestion, fading }: { suggestion: EvolveSuggestion; fading: boolean }) {
  return (
    <div
      className={`rounded-lg border border-border bg-card/50 p-4 space-y-2 transition-opacity duration-300 ${fading ? "opacity-0" : "opacity-100"}`}
    >
      <div className="flex items-start gap-2 flex-wrap">
        <span
          className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded border ${TYPE_COLORS[suggestion.type]}`}
        >
          {suggestion.type}
        </span>
      </div>
      <p className="text-sm font-semibold leading-snug">{suggestion.title}</p>
      <p className="text-xs text-muted-foreground leading-relaxed">{suggestion.detail}</p>
    </div>
  );
}

function SkeletonCard() {
  return (
    <div className="rounded-lg border border-border bg-card/50 p-4 space-y-2 animate-pulse">
      <div className="h-4 w-20 bg-white/10 rounded" />
      <div className="h-4 w-3/4 bg-white/10 rounded" />
      <div className="space-y-1.5">
        <div className="h-3 bg-white/10 rounded w-full" />
        <div className="h-3 bg-white/10 rounded w-5/6" />
      </div>
    </div>
  );
}

export function EvolvePanel({ lyrics, metadata, onClose }: EvolvePanelProps) {
  const { getToken } = useAuth();
  const prefs = useUserPreferences();
  const rateLimit = useRateLimit();

  const defaultModel = (prefs.defaultModel as EvolveModel | null) ?? AI_MODEL_FALLBACK;

  const lyricsHash = useMemo(() => hashLyrics(lyrics), [lyrics]);

  const [suggestions, setSuggestions] = useState<EvolveSuggestion[] | null>(() => {
    const cached = loadEvolveCacheWithLegacy(lyrics, hashLyrics(lyrics));
    return cached?.suggestions ?? null;
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [parseFailed, setParseFailed] = useState(false);
  const [quotaExceeded, setQuotaExceeded] = useState<QuotaExceededDetail | null>(null);
  const [deepLoading, setDeepLoading] = useState(false);
  const [deepError, setDeepError] = useState<string | null>(null);
  const [deepParseFailed, setDeepParseFailed] = useState(false);
  const [deepQuotaExceeded, setDeepQuotaExceeded] = useState<QuotaExceededDetail | null>(null);
  const [selectedModel, setSelectedModel] = useState<EvolveModel>(defaultModel);
  const [hasUserSelectedModel, setHasUserSelectedModel] = useState(false);
  const [fading, setFading] = useState(false);
  const [retryKey, setRetryKey] = useState(0);

  const abortRef = useRef<AbortController | null>(null);

  const { announce, liveRegionProps } = useAnnouncer();
  const { phrase: loadingPhrase, visible: loadingPhraseVisible } = useCyclingPhrase(
    LOADING_PHRASES,
    2500,
    loading,
  );
  const { phrase: deepLoadingPhrase, visible: deepLoadingPhraseVisible } = useCyclingPhrase(
    LOADING_PHRASES,
    2500,
    deepLoading,
  );

  useEffect(() => {
    if (!hasUserSelectedModel && prefs.defaultModel) {
      setSelectedModel(prefs.defaultModel as EvolveModel);
    }
  }, [prefs.defaultModel, hasUserSelectedModel]);

  useEffect(() => {
    const cached = loadEvolveCacheWithLegacy(lyrics, lyricsHash);
    if (cached && retryKey === 0) {
      setSuggestions(cached.suggestions);
      return;
    }

    const abort = new AbortController();
    abortRef.current = abort;

    setLoading(true);
    setError(null);
    setParseFailed(false);

    getToken()
      .then((token) =>
        fetch("/api/evolve", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({ lyrics, metadata, model: defaultModel }),
          signal: abort.signal,
        }),
      )
      .then(async (res) => {
        if (!res.ok) {
          await throwForAiResponse(res, "Request failed");
        }
        const rem = Number(res.headers?.get("RateLimit-Remaining"));
        const lim = Number(res.headers?.get("RateLimit-Limit"));
        if (Number.isFinite(rem) && Number.isFinite(lim) && lim > 0) {
          rateLimit.updateFromHeaders(rem, lim);
        }
        return res.json() as Promise<{ suggestions: EvolveSuggestion[] }>;
      })
      .then((data) => {
        if (!abort.signal.aborted) {
          const result = data.suggestions ?? [];
          setSuggestions(result);
          saveEvolveCache(lyricsHash, result);
          announce(
            result.length === 1
              ? "1 evolve suggestion ready"
              : `${result.length} evolve suggestions ready`,
          );
        }
      })
      .catch((err) => {
        if (!abort.signal.aborted) {
          const rate = rateLimit.tripFromError(err);
          if (rate) {
            setError(`Rate limited — retry in ${rate.retryAfterSeconds}s.`);
          } else if (isAiParseFailedError(err)) {
            setParseFailed(true);
            setError(null);
          } else if (isQuotaExceededError(err)) {
            setQuotaExceeded(extractQuotaExceededDetail(err));
            setError(null);
          } else {
            setError(err instanceof Error ? err.message : "Analysis failed. Please try again.");
          }
        }
      })
      .finally(() => {
        if (!abort.signal.aborted) {
          setLoading(false);
        }
      });

    return () => {
      abort.abort();
    };
    // retryKey forces a fresh API call; lyricsHash invalidates when lyrics change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [retryKey, lyricsHash]);

  const handleRefresh = useCallback(() => {
    clearEvolveCache(lyricsHash);
    setSuggestions(null);
    setError(null);
    setParseFailed(false);
    setQuotaExceeded(null);
    setRetryKey((k) => k + 1);
  }, [lyricsHash]);

  const runDeepPass = useCallback(async () => {
    if (!suggestions) return;
    setDeepLoading(true);
    setDeepError(null);
    setDeepParseFailed(false);
    setDeepQuotaExceeded(null);
    setFading(true);

    await new Promise((r) => setTimeout(r, 280));

    try {
      const token = await getToken();
      const res = await fetch("/api/evolve", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          lyrics,
          metadata,
          suggestions,
          model: selectedModel,
          deepPass: true,
        }),
      });
      if (!res.ok) {
        await throwForAiResponse(res, "Request failed");
      }
      const rem = Number(res.headers?.get("RateLimit-Remaining"));
      const lim = Number(res.headers?.get("RateLimit-Limit"));
      if (Number.isFinite(rem) && Number.isFinite(lim) && lim > 0) {
        rateLimit.updateFromHeaders(rem, lim);
      }
      const data = (await res.json()) as { suggestions: EvolveSuggestion[] };
      const updated = data.suggestions ?? suggestions;
      setFading(false);
      setSuggestions(updated);
      saveEvolveCache(lyricsHash, updated);
      announce(
        updated.length === 1
          ? "1 evolve suggestion ready"
          : `${updated.length} evolve suggestions ready`,
      );
    } catch (err) {
      setFading(false);
      const rate = rateLimit.tripFromError(err);
      if (rate) {
        setDeepError(`Rate limited — retry in ${rate.retryAfterSeconds}s.`);
      } else if (isAiParseFailedError(err)) {
        setDeepParseFailed(true);
      } else if (isQuotaExceededError(err)) {
        setDeepQuotaExceeded(extractQuotaExceededDetail(err));
      } else {
        setDeepError(err instanceof Error ? err.message : "Deep pass failed. Please try again.");
      }
    } finally {
      setDeepLoading(false);
    }
  }, [suggestions, getToken, lyrics, metadata, selectedModel, lyricsHash, rateLimit, announce]);

  return (
    <div className="flex flex-col h-full">
      <div {...liveRegionProps} data-testid="evolve-live-region" />
      <div className="shrink-0 flex items-center justify-between px-4 py-2.5 border-b border-border">
        <div className="flex items-center gap-2">
          <Button
            size="icon"
            variant="ghost"
            className="h-7 w-7"
            onClick={onClose}
            aria-label="Back to lyrics"
          >
            <ArrowLeft className="w-4 h-4" />
          </Button>
          <div className="flex items-center gap-1.5 text-sm font-semibold">
            <Sparkles className="w-4 h-4 text-primary" />
            Evolve Song
          </div>
          {loading && <Loader2 className="w-3.5 h-3.5 animate-spin text-muted-foreground" />}
        </div>
        {suggestions && !loading && (
          <Button
            size="icon"
            variant="ghost"
            className="h-7 w-7"
            onClick={handleRefresh}
            aria-label="Refresh suggestions"
            title="Refresh — run a new analysis"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </Button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-4 pb-[50vh] space-y-3 min-h-0">
        {loading && !suggestions && (
          <>
            <p
              role="status"
              aria-live="polite"
              aria-atomic="true"
              className="text-xs text-muted-foreground mb-3 flex items-center gap-1.5"
            >
              <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
              <span
                className={`transition-opacity duration-200 ${loadingPhraseVisible ? "opacity-100" : "opacity-0"}`}
              >
                {loadingPhrase}
              </span>
            </p>
            {Array.from({ length: 5 }).map((_, i) => (
              <SkeletonCard key={i} />
            ))}
          </>
        )}

        {parseFailed && !loading && (
          <AiParseFailedBanner
            onRetry={() => {
              setParseFailed(false);
              setSuggestions(null);
              setRetryKey((k) => k + 1);
            }}
          />
        )}

        {quotaExceeded && !loading && !parseFailed && (
          <QuotaExceededBanner
            detail={quotaExceeded}
            onDismiss={() => setQuotaExceeded(null)}
            testId="evolve-quota-nudge"
          />
        )}

        {error && !loading && !parseFailed && !quotaExceeded && (
          <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
            <div className="flex items-start gap-2">
              <span className="flex-1">{error}</span>
              <button
                type="button"
                onClick={() => setError(null)}
                aria-label="Dismiss error"
                className="shrink-0 text-destructive/50 hover:text-destructive transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <Button
              size="sm"
              variant="ghost"
              className="mt-2 h-7 text-xs w-full"
              onClick={() => {
                setError(null);
                setSuggestions(null);
                setRetryKey((k) => k + 1);
              }}
            >
              Retry
            </Button>
          </div>
        )}

        {suggestions &&
          suggestions.map((s, i) => <SuggestionCard key={i} suggestion={s} fading={fading} />)}

        {deepLoading && !fading && (
          <p
            role="status"
            aria-live="polite"
            aria-atomic="true"
            className="text-xs text-muted-foreground flex items-center gap-1.5 py-2"
          >
            <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
            <span
              className={`transition-opacity duration-200 ${deepLoadingPhraseVisible ? "opacity-100" : "opacity-0"}`}
            >
              {deepLoadingPhrase}
            </span>
          </p>
        )}
      </div>

      {suggestions && (
        <div className="shrink-0 border-t border-border px-4 py-3 space-y-3">
          {deepParseFailed && (
            <AiParseFailedBanner
              testId="ai-parse-failed-banner-deep"
              onRetry={() => {
                setDeepParseFailed(false);
                void runDeepPass();
              }}
            />
          )}
          {deepQuotaExceeded && !deepParseFailed && (
            <QuotaExceededBanner
              detail={deepQuotaExceeded}
              onDismiss={() => setDeepQuotaExceeded(null)}
              testId="evolve-deep-quota-nudge"
            />
          )}
          {deepError && !deepParseFailed && !deepQuotaExceeded && (
            <div className="flex items-center gap-2 text-xs text-destructive/80 bg-destructive/10 rounded px-2 py-1">
              <span className="flex-1">{deepError}</span>
              <button
                type="button"
                onClick={() => setDeepError(null)}
                aria-label="Dismiss error"
                className="shrink-0 text-destructive/40 hover:text-destructive/80 transition-colors"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          )}
          <div className="flex items-center gap-2 flex-wrap">
            <ModelSelector
              value={selectedModel}
              onValueChange={(v) => {
                setSelectedModel(v as EvolveModel);
                setHasUserSelectedModel(true);
              }}
              triggerClassName="h-8 text-xs flex-1 min-w-[140px]"
            />
            <Button
              size="sm"
              className="gap-1.5 h-8 text-xs shrink-0"
              onClick={runDeepPass}
              disabled={deepLoading || fading || rateLimit.isLimited}
              title={
                rateLimit.isLimited ? `Rate limited — retry in ${rateLimit.remaining}s` : undefined
              }
              aria-label={
                rateLimit.isLimited
                  ? `Rate limited, retry in ${rateLimit.remaining} seconds`
                  : undefined
              }
            >
              {deepLoading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Zap className="w-3.5 h-3.5" />
              )}
              {rateLimit.isLimited ? `Retry in ${rateLimit.remaining}s` : "Go Deeper with AI"}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
