import { useCallback, useMemo, useState } from "react";
import {
  Loader2,
  RefreshCw,
  BookOpen,
  ChevronRight,
  AlertTriangle,
  ExternalLink,
  X,
} from "lucide-react";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import type { ParsedLyrics } from "@/lib/lyric-parser";
import { songFingerprint, sectionFingerprint } from "@/lib/explainer-fingerprints";
import {
  isQuotaExceededError,
  extractQuotaExceededDetail,
  throwForAiResponse,
  type QuotaExceededDetail,
} from "@/lib/ai-error";
import { QuotaExceededBanner } from "@/components/quota-exceeded-banner";
import { useRateLimit } from "@/contexts/RateLimitContext";

export interface ExplainerSectionEntry {
  text: string;
  fingerprint: string;
}

export interface ExplainerLineEntry {
  paraphrase: string;
  quote: string;
}

export interface SongExplainer {
  songSummary: string;
  songFingerprint: string;
  sections: Record<string, ExplainerSectionEntry>;
  lines: Record<string, ExplainerLineEntry>;
  modelUsed?: string;
}

interface LyricExplainerPanelProps {
  songId: number | null;
  songTitle: string;
  parsed: ParsedLyrics;
  explainer: SongExplainer | null;
  generatedAt: string | null;
  onExplainerUpdate: (next: SongExplainer | null, generatedAt: string | null) => void;
  getToken: () => Promise<string | null>;
}

interface ExplainerResponse {
  explainer: SongExplainer;
  generatedAt: string;
}

function formatRelativeTime(iso: string | null): string | null {
  if (!iso) return null;
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return null;
  const diffSec = Math.round((Date.now() - then) / 1000);
  if (diffSec < 60) return "just now";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

export function LyricExplainerPanel({
  songId,
  songTitle,
  parsed,
  explainer,
  generatedAt,
  onExplainerUpdate,
  getToken,
}: LyricExplainerPanelProps) {
  const { toast } = useToast();
  const [, navigate] = useLocation();
  const rateLimit = useRateLimit();

  const [busy, setBusy] = useState<"all" | string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [quotaExceeded, setQuotaExceeded] = useState<QuotaExceededDetail | null>(null);
  const [openSections, setOpenSections] = useState<Set<string>>(() => new Set());
  // Per-section toggle for the third zoom level (line-by-line).
  const [openLines, setOpenLines] = useState<Set<string>>(() => new Set());

  const currentSongFp = useMemo(() => songFingerprint(parsed.sections), [parsed.sections]);
  const currentSectionFps = useMemo(() => {
    const m = new Map<string, string>();
    for (const s of parsed.sections) m.set(s.id, sectionFingerprint(s));
    return m;
  }, [parsed.sections]);

  const songStale = !!explainer && explainer.songFingerprint !== currentSongFp;

  const sectionStale = useCallback(
    (sectionId: string): boolean => {
      if (!explainer) return false;
      const stored = explainer.sections[sectionId];
      if (!stored) return false;
      const cur = currentSectionFps.get(sectionId);
      return cur !== undefined && stored.fingerprint !== cur;
    },
    [explainer, currentSectionFps],
  );

  const callExplainer = useCallback(
    async (mode: "full" | { sectionId: string }): Promise<ExplainerResponse | null> => {
      if (songId == null) {
        toast({
          title: "Save your song first",
          description:
            "The explainer is stored on the saved song. Save it from the Studio, then come back.",
          variant: "destructive",
        });
        return null;
      }
      setErr(null);
      setQuotaExceeded(null);
      setBusy(mode === "full" ? "all" : mode.sectionId);
      try {
        const token = await getToken();
        const url = mode === "full" ? "/api/overview/explainer" : "/api/overview/explainer/section";
        const body: Record<string, unknown> = {
          songId,
          songTitle,
          sections: parsed.sections.map((s) => ({
            id: s.id,
            label: s.label,
            lines: s.lines.map((l) => ({ id: l.id, text: l.text })),
          })),
        };
        if (mode !== "full") body.sectionId = mode.sectionId;

        const resp = await fetch(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify(body),
        });
        if (!resp.ok) {
          await throwForAiResponse(resp, "Request failed");
        }
        const data = (await resp.json()) as ExplainerResponse;
        return data;
      } catch (e) {
        const rate = rateLimit.tripFromError(e);
        if (rate) {
          const message = `Rate limited — retry in ${rate.retryAfterSeconds}s.`;
          setErr(message);
          toast({
            title: "Rate limited",
            description: message,
            variant: "destructive",
          });
        } else if (isQuotaExceededError(e)) {
          setQuotaExceeded(extractQuotaExceededDetail(e));
          setErr(null);
        } else {
          const message = e instanceof Error ? e.message : "Unknown error";
          setErr(message);
          toast({
            title: "Explainer generation failed",
            description: message,
            variant: "destructive",
          });
        }
        return null;
      } finally {
        setBusy(null);
      }
    },
    [songId, songTitle, parsed.sections, getToken, toast, rateLimit],
  );

  const handleGenerateAll = useCallback(async () => {
    const result = await callExplainer("full");
    if (result) {
      onExplainerUpdate(result.explainer, result.generatedAt);
      // The endpoint already persists, but useListSongs cache won't auto-invalidate.
      // We rely on parent passing the new value through props.
      toast({
        title: "Explainer ready",
        description: "Whole-song summary, section paragraphs and line paraphrases generated.",
      });
    }
  }, [callExplainer, onExplainerUpdate, toast]);

  const handleRegenerateSection = useCallback(
    async (sectionId: string) => {
      const result = await callExplainer({ sectionId });
      if (result) {
        onExplainerUpdate(result.explainer, result.generatedAt);
      }
    },
    [callExplainer, onExplainerUpdate],
  );

  const toggleSection = useCallback((sectionId: string) => {
    setOpenSections((prev) => {
      const next = new Set(prev);
      if (next.has(sectionId)) next.delete(sectionId);
      else next.add(sectionId);
      return next;
    });
  }, []);

  const toggleLines = useCallback((sectionId: string) => {
    setOpenLines((prev) => {
      const next = new Set(prev);
      if (next.has(sectionId)) next.delete(sectionId);
      else next.add(sectionId);
      return next;
    });
  }, []);

  const handleOpenInLens = useCallback(() => {
    navigate("/lyric-lens");
  }, [navigate]);

  const generatedRel = useMemo(() => formatRelativeTime(generatedAt), [generatedAt]);
  const allBusy = busy === "all";

  /* -------------------- Empty state -------------------- */
  if (!explainer) {
    return (
      <section className="rounded-xl border border-border bg-card/30 p-4 space-y-3">
        <div className="flex items-center gap-2">
          <BookOpen className="w-3.5 h-3.5 text-muted-foreground/60 shrink-0" />
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground/70">
            In Plain English
          </h2>
        </div>
        <div className="text-center py-6 space-y-3">
          <p className="text-sm text-muted-foreground/70">
            Get a plain-English explainer at three zoom levels — whole song, each section, and every
            single line.
          </p>
          {songId == null && (
            <p className="text-xs text-amber-400/80">
              Save the song first so the explainer can be stored alongside it.
            </p>
          )}
          <Button
            size="sm"
            variant="outline"
            className="gap-1.5 mx-auto"
            onClick={() => void handleGenerateAll()}
            disabled={allBusy || songId == null || rateLimit.isLimited}
            title={
              rateLimit.isLimited ? `Rate limited — retry in ${rateLimit.remaining}s` : undefined
            }
          >
            {allBusy ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <BookOpen className="w-3.5 h-3.5" />
            )}
            {rateLimit.isLimited ? `Retry in ${rateLimit.remaining}s` : "Generate explainer"}
          </Button>
          {quotaExceeded && (
            <QuotaExceededBanner
              detail={quotaExceeded}
              onDismiss={() => setQuotaExceeded(null)}
              testId="explainer-quota-nudge"
            />
          )}
          {err && !quotaExceeded && (
            <div className="flex items-center gap-2 flex-wrap">
              <p className="text-xs text-destructive/80 flex-1">{err}</p>
              <Button
                size="sm"
                variant="outline"
                className="h-7 gap-1 text-xs"
                onClick={() => void handleGenerateAll()}
                disabled={allBusy || songId == null || rateLimit.isLimited}
                title={
                  rateLimit.isLimited
                    ? `Rate limited — retry in ${rateLimit.remaining}s`
                    : undefined
                }
              >
                {allBusy ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <RefreshCw className="w-3 h-3" />
                )}
                {rateLimit.isLimited ? `Retry in ${rateLimit.remaining}s` : "Retry"}
              </Button>
              <button
                type="button"
                onClick={() => setErr(null)}
                aria-label="Dismiss error"
                className="shrink-0 text-destructive/40 hover:text-destructive/80 transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </section>
    );
  }

  /* -------------------- Populated -------------------- */
  return (
    <section className="rounded-xl border border-border bg-card/30 p-4 space-y-3">
      <div className="flex items-center gap-2 flex-wrap">
        <BookOpen className="w-3.5 h-3.5 text-muted-foreground/60 shrink-0" />
        <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground/70">
          In Plain English
        </h2>
        {generatedRel && (
          <span className="text-[10px] text-muted-foreground/50 italic">
            updated {generatedRel}
          </span>
        )}
        <Button
          size="sm"
          variant="ghost"
          className="ml-auto h-7 gap-1 text-[11px] text-muted-foreground/70 hover:text-foreground"
          onClick={() => void handleGenerateAll()}
          disabled={allBusy || rateLimit.isLimited}
          title={
            rateLimit.isLimited
              ? `Rate limited — retry in ${rateLimit.remaining}s`
              : "Regenerate the entire explainer from scratch"
          }
        >
          {allBusy ? (
            <Loader2 className="w-3 h-3 animate-spin" />
          ) : (
            <RefreshCw className="w-3 h-3" />
          )}
          {rateLimit.isLimited ? `Retry in ${rateLimit.remaining}s` : "Regenerate"}
        </Button>
      </div>

      {songStale && (
        <div className="flex items-start gap-2 text-[11px] rounded-md border border-amber-500/40 bg-amber-500/10 text-amber-200 px-2.5 py-1.5">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-px" />
          <span>
            Section structure has changed since this explainer was generated. Regenerate to refresh
            the whole-song summary.
          </span>
        </div>
      )}

      {/* ── Whole song summary ── */}
      <div
        className={`rounded-lg border p-3 space-y-1.5 ${
          songStale ? "border-amber-500/30 bg-amber-500/5" : "border-border bg-card/40"
        }`}
      >
        <div className="text-[10px] uppercase tracking-wider text-muted-foreground/60">
          Whole song
        </div>
        <p className="text-sm leading-relaxed text-foreground/90">{explainer.songSummary}</p>
      </div>

      {/* ── Per-section paragraphs ── */}
      <div className="space-y-1.5">
        <div className="text-[10px] uppercase tracking-wider text-muted-foreground/60 px-1">
          Section by section
        </div>
        {parsed.sections.map((s) => {
          const stored = explainer.sections[s.id];
          const isOpen = openSections.has(s.id);
          const isStale = sectionStale(s.id);
          const sectionBusy = busy === s.id;
          return (
            <div
              key={s.id}
              className={`rounded-lg border ${
                isStale ? "border-amber-500/30 bg-amber-500/5" : "border-border bg-card/30"
              }`}
            >
              <button
                type="button"
                onClick={() => toggleSection(s.id)}
                className="w-full flex items-center gap-2 px-3 py-2 text-left hover:bg-white/5 rounded-lg transition-colors"
                aria-expanded={isOpen}
              >
                <ChevronRight
                  className={`w-3.5 h-3.5 shrink-0 text-muted-foreground/60 transition-transform ${
                    isOpen ? "rotate-90" : ""
                  }`}
                />
                <span className="text-xs font-semibold text-foreground/90">{s.label}</span>
                {isStale && (
                  <span
                    className="text-[10px] text-amber-300/80"
                    title="Lines changed since generation"
                  >
                    stale
                  </span>
                )}
                {!stored && (
                  <span className="text-[10px] text-muted-foreground/50 italic">
                    no summary yet
                  </span>
                )}
                <span className="ml-auto text-[10px] text-muted-foreground/40">
                  {s.lines.length} lines
                </span>
              </button>
              {isOpen && (
                <div className="px-3 pb-3 pt-1 space-y-2 border-t border-border">
                  {stored ? (
                    <p className="text-sm leading-relaxed text-foreground/85">{stored.text}</p>
                  ) : (
                    <p className="text-xs text-muted-foreground/60 italic">
                      No paragraph generated for this section yet.
                    </p>
                  )}

                  {/* ── Third zoom level: line by line ── */}
                  {(() => {
                    const isLinesOpen = openLines.has(s.id);
                    const hasAnyLineParaphrase = s.lines.some(
                      (l) => explainer.lines[l.id]?.paraphrase,
                    );
                    return (
                      <div className="rounded-md border border-border bg-card/40">
                        <button
                          type="button"
                          onClick={() => toggleLines(s.id)}
                          className="w-full flex items-center gap-1.5 px-2.5 py-1.5 text-left hover:bg-white/5 rounded-md transition-colors"
                          aria-expanded={isLinesOpen}
                        >
                          <ChevronRight
                            className={`w-3 h-3 shrink-0 text-muted-foreground/50 transition-transform ${
                              isLinesOpen ? "rotate-90" : ""
                            }`}
                          />
                          <span className="text-[10px] uppercase tracking-wider text-muted-foreground/60">
                            Line by line
                          </span>
                          {!hasAnyLineParaphrase && (
                            <span className="text-[10px] text-muted-foreground/40 italic">
                              none yet
                            </span>
                          )}
                          <span className="ml-auto text-[10px] text-muted-foreground/40">
                            {s.lines.length}
                          </span>
                        </button>
                        {isLinesOpen && (
                          <ul className="px-2.5 pb-2 pt-0.5 space-y-1.5 border-t border-border">
                            {s.lines.map((line) => {
                              const lineEntry = explainer.lines[line.id];
                              const lineStale =
                                lineEntry !== undefined && lineEntry.quote !== line.text;
                              return (
                                <li key={line.id} className="space-y-0.5 py-1">
                                  <div className="text-[11px] text-foreground/70 italic">
                                    “{line.text}”
                                  </div>
                                  {lineEntry?.paraphrase ? (
                                    <div
                                      className={`text-[11px] leading-relaxed ${
                                        lineStale ? "text-amber-300/80" : "text-muted-foreground"
                                      }`}
                                    >
                                      → {lineEntry.paraphrase}
                                      {lineStale && (
                                        <span
                                          className="ml-1.5 text-[9px] uppercase tracking-wider"
                                          title="The line text changed since this paraphrase was generated"
                                        >
                                          stale
                                        </span>
                                      )}
                                    </div>
                                  ) : (
                                    <div className="text-[11px] text-muted-foreground/50 italic">
                                      → no paraphrase yet
                                    </div>
                                  )}
                                </li>
                              );
                            })}
                          </ul>
                        )}
                      </div>
                    );
                  })()}

                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 gap-1 text-[11px] text-muted-foreground/70 hover:text-foreground"
                    onClick={() => void handleRegenerateSection(s.id)}
                    disabled={sectionBusy || allBusy || rateLimit.isLimited}
                    title={
                      rateLimit.isLimited
                        ? `Rate limited — retry in ${rateLimit.remaining}s`
                        : undefined
                    }
                  >
                    {sectionBusy ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <RefreshCw className="w-3 h-3" />
                    )}
                    {rateLimit.isLimited
                      ? `Retry in ${rateLimit.remaining}s`
                      : "Refresh this section"}
                  </Button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <Button
        size="sm"
        variant="ghost"
        className="h-7 gap-1 text-[11px] text-muted-foreground/70 hover:text-foreground"
        onClick={handleOpenInLens}
      >
        <ExternalLink className="w-3 h-3" />
        Show line-by-line on Lyric Lens
      </Button>

      {quotaExceeded && (
        <QuotaExceededBanner
          detail={quotaExceeded}
          onDismiss={() => setQuotaExceeded(null)}
          testId="explainer-quota-nudge"
        />
      )}
      {err && !quotaExceeded && (
        <div className="flex items-center gap-2 flex-wrap">
          <p className="text-xs text-destructive/80 flex-1">{err}</p>
          <Button
            size="sm"
            variant="outline"
            className="h-7 gap-1 text-xs"
            onClick={() => void handleGenerateAll()}
            disabled={allBusy || songId == null || rateLimit.isLimited}
            title={
              rateLimit.isLimited ? `Rate limited — retry in ${rateLimit.remaining}s` : undefined
            }
          >
            {allBusy ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <RefreshCw className="w-3 h-3" />
            )}
            Retry
          </Button>
          <button
            type="button"
            onClick={() => setErr(null)}
            aria-label="Dismiss error"
            className="shrink-0 text-destructive/40 hover:text-destructive/80 transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </section>
  );
}
