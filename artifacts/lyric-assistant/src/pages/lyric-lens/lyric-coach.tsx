import { useState, useEffect, useCallback, useMemo } from "react";
import { Link } from "wouter";
import { useAnnouncer } from "@/hooks/use-announcer";
import {
  useListSongs,
  useListRecentSongs,
  useGetSong,
  getGetSongQueryKey,
} from "@workspace/api-client-react";
import type { SavedSong } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import {
  GraduationCap,
  Sparkles,
  Check,
  CheckCircle2,
  X,
  Loader2,
  Pencil,
  RefreshCw,
  BookmarkPlus,
  BookOpen,
  Trash2,
  AlertCircle,
  ArrowRight,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { throwForAiResponse, isQuotaExceededError } from "@/lib/ai-error";
import type { QuotaExceededDetail } from "@/lib/ai-error";
import { useRateLimit } from "@/contexts/RateLimitContext";

interface ScoredTerm {
  id: number;
  keyword: string;
  tier: number | null;
  elementType: string | null;
  subElement: string | null;
  score: number;
}

interface AnalyzedBracket {
  bracketIndex: number;
  originalText: string;
  position: number;
  suggestions: ScoredTerm[];
}

interface BracketState extends AnalyzedBracket {
  localText: string;
  aiSuggested: string | null;
  isModified: boolean;
  isSaved: boolean;
  isLoadingAI: boolean;
  isSavingOne: boolean;
}

interface BracketTemplate {
  id: number;
  name: string;
  content: string;
  createdAt: string;
}

const TIER_CHIP_CLASS: Record<number, string> = {
  1: "bg-primary/10 text-primary border-primary/20",
  2: "bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-400/20",
  3: "bg-destructive/10 text-destructive border-destructive/20",
  4: "bg-muted text-foreground/70 border-foreground/15",
};

function termChipClass(tier: number | null) {
  return tier != null ? (TIER_CHIP_CLASS[tier] ?? TIER_CHIP_CLASS[4]) : TIER_CHIP_CLASS[4];
}

function SkeletonCards() {
  return (
    <div className="px-6 py-5 space-y-4">
      {[1, 2, 3].map((i) => (
        <div key={i} className="border border-border rounded-lg p-4 animate-pulse">
          <div className="h-4 bg-muted rounded w-1/3 mb-3" />
          <div className="h-10 bg-muted rounded mb-3" />
          <div className="flex flex-wrap gap-2">
            {[1, 2, 3, 4].map((j) => (
              <div
                key={j}
                className="h-6 bg-muted rounded-full"
                style={{ width: `${50 + j * 15}px` }}
              />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function SaveTemplateForm({
  initialName,
  isSaving,
  onSave,
  onCancel,
}: {
  initialName: string;
  isSaving: boolean;
  onSave: (name: string) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(initialName);

  return (
    <div className="flex items-center gap-2 mt-2 pt-2 border-t border-border">
      <input
        autoFocus
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") onSave(name);
          if (e.key === "Escape") onCancel();
        }}
        maxLength={100}
        placeholder="Template name…"
        className="flex-1 rounded-md border border-border bg-background px-2.5 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-primary/30"
      />
      <button
        onClick={() => onSave(name)}
        disabled={!name.trim() || isSaving}
        className="inline-flex items-center gap-1 rounded-md bg-primary text-primary-foreground px-2.5 py-1 text-xs font-medium hover:bg-primary/90 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
      >
        {isSaving ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />}
        Save
      </button>
      <button
        onClick={onCancel}
        className="p-1 rounded hover:bg-muted transition-colors text-muted-foreground"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

function BracketCard({
  state,
  quotaExceeded,
  onTextChange,
  onAppendTerm,
  onAIRewrite,
  onAcceptSuggestion,
  onDismissSuggestion,
  onApplyOne,
  onSaveTemplate,
}: {
  state: BracketState;
  quotaExceeded?: boolean;
  onTextChange: (bracketIndex: number, text: string) => void;
  onAppendTerm: (bracketIndex: number, term: string) => void;
  onAIRewrite: (bracket: BracketState) => void;
  onAcceptSuggestion: (bracketIndex: number) => void;
  onDismissSuggestion: (bracketIndex: number) => void;
  onApplyOne: (bracketIndex: number) => void;
  onSaveTemplate: (bracketIndex: number, name: string, content: string) => Promise<void>;
}) {
  const [showSaveForm, setShowSaveForm] = useState(false);
  const [isSavingTemplate, setIsSavingTemplate] = useState(false);

  const preview =
    state.originalText.length > 42 ? `${state.originalText.slice(0, 42)}…` : state.originalText;

  const defaultName =
    state.localText.length > 60 ? `${state.localText.slice(0, 60)}…` : state.localText;

  const handleSaveTemplate = async (name: string) => {
    if (!name.trim()) return;
    setIsSavingTemplate(true);
    try {
      await onSaveTemplate(state.bracketIndex, name.trim(), state.localText);
      setShowSaveForm(false);
    } finally {
      setIsSavingTemplate(false);
    }
  };

  return (
    <div
      className={cn(
        "border rounded-lg overflow-hidden transition-colors",
        state.isSaved && !state.isModified
          ? "border-green-400/30 bg-green-500/5"
          : "border-border bg-card",
      )}
    >
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-border bg-muted/30">
        <div className="flex items-center gap-2 min-w-0">
          <Pencil className="h-3 w-3 text-muted-foreground shrink-0" />
          <span className="text-xs font-medium text-muted-foreground shrink-0">
            Bracket {state.bracketIndex + 1}
          </span>
          <span className="text-xs text-foreground/60 truncate">— {preview}</span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {state.isSaved && !state.isModified && (
            <span className="inline-flex items-center gap-1 text-[10px] font-medium text-green-600 dark:text-green-400">
              <CheckCircle2 className="h-3 w-3" />
              Saved
            </span>
          )}
          {state.isModified && (
            <span className="inline-flex items-center gap-1 text-[10px] font-medium text-amber-600 dark:text-amber-400">
              <Pencil className="h-3 w-3" />
              Modified
            </span>
          )}
        </div>
      </div>

      <div className="px-4 py-3 space-y-3">
        <textarea
          value={state.localText}
          onChange={(e) => onTextChange(state.bracketIndex, e.target.value)}
          rows={2}
          spellCheck={false}
          className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-primary/30 resize-none"
          placeholder="Bracket content…"
        />

        {state.aiSuggested && (
          <div className="flex items-center gap-2 rounded-md border border-primary/20 bg-primary/5 px-3 py-2">
            <Sparkles className="h-3.5 w-3.5 text-primary shrink-0" />
            <span className="text-xs text-foreground flex-1 font-mono leading-relaxed">
              {state.aiSuggested}
            </span>
            <button
              onClick={() => onAcceptSuggestion(state.bracketIndex)}
              title="Accept AI suggestion"
              className="p-1 rounded hover:bg-primary/10 transition-colors text-primary shrink-0"
            >
              <Check className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={() => onDismissSuggestion(state.bracketIndex)}
              title="Dismiss suggestion"
              className="p-1 rounded hover:bg-muted transition-colors text-muted-foreground shrink-0"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {state.suggestions.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {state.suggestions.slice(0, 12).map((term) => (
              <button
                key={term.id}
                onClick={() => onAppendTerm(state.bracketIndex, term.keyword)}
                title={`Append "${term.keyword}" to this bracket`}
                className={cn(
                  "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium transition-all",
                  "hover:brightness-95 dark:hover:brightness-110 active:scale-95",
                  termChipClass(term.tier),
                )}
              >
                {term.keyword}
                {term.subElement && (
                  <span className="opacity-50 text-[9px]">· {term.subElement}</span>
                )}
              </button>
            ))}
          </div>
        )}

        {state.suggestions.length === 0 && !state.isLoadingAI && (
          <p className="text-xs text-muted-foreground italic">
            No term suggestions for this bracket — try editing the text or using AI Rewrite.
          </p>
        )}

        <div className="flex items-center justify-between pt-0.5">
          <button
            onClick={() => onAIRewrite(state)}
            disabled={state.isLoadingAI || quotaExceeded}
            title={
              quotaExceeded ? "Monthly rewrite limit reached — upgrade to get more" : undefined
            }
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-2.5 py-1.5 text-xs text-muted-foreground hover:text-foreground hover:bg-muted transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {state.isLoadingAI ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <Sparkles className="h-3 w-3" />
            )}
            AI Rewrite
          </button>

          <div className="flex items-center gap-1.5">
            {state.isSaved && !state.isModified && !showSaveForm && (
              <button
                onClick={() => setShowSaveForm(true)}
                title="Save this bracket text as a reusable template"
                className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-2.5 py-1.5 text-xs text-muted-foreground hover:text-primary hover:bg-primary/5 hover:border-primary/20 transition-colors"
              >
                <BookmarkPlus className="h-3 w-3" />
                Save as template
              </button>
            )}

            <button
              onClick={() => onApplyOne(state.bracketIndex)}
              disabled={!state.isModified || state.isSavingOne}
              className="inline-flex items-center gap-1.5 rounded-md bg-primary text-primary-foreground px-3 py-1.5 text-xs font-medium hover:bg-primary/90 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {state.isSavingOne ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <Check className="h-3 w-3" />
              )}
              Apply
            </button>
          </div>
        </div>

        {showSaveForm && (
          <SaveTemplateForm
            initialName={defaultName}
            isSaving={isSavingTemplate}
            onSave={handleSaveTemplate}
            onCancel={() => setShowSaveForm(false)}
          />
        )}
      </div>
    </div>
  );
}

function TemplateSidebar({
  templates,
  brackets,
  onApply,
  onDelete,
  onRename,
  onClose,
}: {
  templates: BracketTemplate[];
  brackets: BracketState[];
  onApply: (bracketIndex: number, content: string) => void;
  onDelete: (id: number) => void;
  onRename: (id: number, name: string) => Promise<void>;
  onClose: () => void;
}) {
  const [applyTarget, setApplyTarget] = useState<Record<number, string>>({});
  const [renamingId, setRenamingId] = useState<number | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [isRenaming, setIsRenaming] = useState(false);

  const getTarget = (templateId: number) => {
    if (applyTarget[templateId] !== undefined) return applyTarget[templateId];
    if (brackets.length === 1) return String(brackets[0].bracketIndex);
    return "";
  };

  const startRename = (tmpl: BracketTemplate) => {
    setRenamingId(tmpl.id);
    setRenameValue(tmpl.name);
  };

  const commitRename = async (id: number) => {
    const trimmed = renameValue.trim();
    if (!trimmed) {
      setRenamingId(null);
      return;
    }
    setIsRenaming(true);
    try {
      await onRename(id, trimmed);
    } finally {
      setIsRenaming(false);
      setRenamingId(null);
    }
  };

  const handleRenameKeyDown = (e: React.KeyboardEvent, id: number) => {
    if (e.key === "Enter") {
      e.preventDefault();
      void commitRename(id);
    } else if (e.key === "Escape") {
      setRenamingId(null);
    }
  };

  return (
    <div className="w-60 xl:w-72 border-l border-border flex flex-col overflow-hidden shrink-0 bg-card">
      <div className="px-3 py-2.5 border-b border-border flex items-center justify-between shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <BookOpen className="h-3.5 w-3.5 text-primary shrink-0" />
          <span className="text-sm font-medium truncate">Templates</span>
          {templates.length > 0 && (
            <span className="text-xs text-muted-foreground shrink-0">({templates.length})</span>
          )}
        </div>
        <button
          onClick={onClose}
          title="Close templates panel"
          className="p-1 rounded hover:bg-muted transition-colors text-muted-foreground hover:text-foreground shrink-0"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto">
        {templates.length === 0 ? (
          <div className="px-3 py-8 text-center">
            <BookOpen className="h-6 w-6 text-muted-foreground/30 mx-auto mb-2" />
            <p className="text-xs text-muted-foreground">No templates saved yet.</p>
            <p className="text-xs text-muted-foreground/70 mt-1 leading-relaxed">
              Apply a bracket edit and click{" "}
              <span className="font-medium">Save&nbsp;as&nbsp;template</span>.
            </p>
          </div>
        ) : (
          <div className="py-1 space-y-0">
            {templates.map((tmpl) => {
              const target = getTarget(tmpl.id);
              const isEditingThis = renamingId === tmpl.id;
              return (
                <div
                  key={tmpl.id}
                  className="px-3 py-2.5 border-b border-border/50 last:border-b-0"
                >
                  <div className="flex items-start justify-between gap-1 mb-1.5">
                    {isEditingThis ? (
                      <input
                        autoFocus
                        value={renameValue}
                        onChange={(e) => setRenameValue(e.target.value)}
                        onBlur={() => void commitRename(tmpl.id)}
                        onKeyDown={(e) => handleRenameKeyDown(e, tmpl.id)}
                        disabled={isRenaming}
                        maxLength={100}
                        className="flex-1 min-w-0 rounded border border-primary/40 bg-background text-xs px-1.5 py-0.5 text-foreground focus:outline-none focus:ring-1 focus:ring-primary/40"
                        aria-label="Rename template"
                      />
                    ) : (
                      <span className="text-xs font-medium text-foreground leading-tight flex-1 min-w-0 break-words">
                        {tmpl.name}
                      </span>
                    )}
                    <div className="flex items-center gap-0.5 shrink-0 mt-0.5">
                      {!isEditingThis && (
                        <button
                          onClick={() => startRename(tmpl)}
                          title="Rename template"
                          className="p-0.5 rounded text-muted-foreground hover:text-foreground transition-colors"
                        >
                          <Pencil className="h-3 w-3" />
                        </button>
                      )}
                      <button
                        onClick={() => onDelete(tmpl.id)}
                        title="Delete template"
                        className="p-0.5 rounded text-muted-foreground hover:text-destructive transition-colors"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>

                  <p className="text-[10px] text-muted-foreground font-mono leading-snug mb-2 line-clamp-2">
                    {tmpl.content}
                  </p>

                  <div className="flex items-center gap-1.5">
                    {brackets.length > 1 && (
                      <select
                        value={target}
                        onChange={(e) =>
                          setApplyTarget((prev) => ({ ...prev, [tmpl.id]: e.target.value }))
                        }
                        className="flex-1 rounded border border-border bg-background text-[11px] px-1.5 py-1 text-foreground focus:outline-none focus:ring-1 focus:ring-primary/30"
                      >
                        <option value="">Pick bracket…</option>
                        {brackets.map((b) => (
                          <option key={b.bracketIndex} value={String(b.bracketIndex)}>
                            Bracket {b.bracketIndex + 1}
                          </option>
                        ))}
                      </select>
                    )}
                    <button
                      onClick={() => {
                        const idx = parseInt(target, 10);
                        if (!Number.isFinite(idx)) return;
                        onApply(idx, tmpl.content);
                      }}
                      disabled={target === "" || brackets.length === 0}
                      title="Load template into selected bracket"
                      className={cn(
                        "inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium transition-colors",
                        "border-primary/30 bg-primary/5 text-primary hover:bg-primary/10",
                        "disabled:opacity-40 disabled:cursor-not-allowed",
                        brackets.length === 1 && "flex-1 justify-center",
                      )}
                    >
                      <Check className="h-3 w-3" />
                      Use
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export default function LyricCoachPage() {
  const { data: recentSongs } = useListRecentSongs();
  const { data: allSongsData } = useListSongs({ limit: 200 });
  const allSongs = useMemo(() => allSongsData?.items ?? [], [allSongsData]);
  const { toast } = useToast();
  const rateLimit = useRateLimit();
  const queryClient = useQueryClient();
  const { announce, announceImmediate, liveRegionProps } = useAnnouncer();

  const [selectedSongId, setSelectedSongId] = useState<number | null>(null);
  const { data: selectedSong } = useGetSong(selectedSongId ?? 0, {
    query: {
      queryKey: getGetSongQueryKey(selectedSongId ?? 0),
      enabled: selectedSongId != null,
      staleTime: 30_000,
    },
  });
  const [bracketStates, setBracketStates] = useState<BracketState[]>([]);
  const [isLoadingAnalysis, setIsLoadingAnalysis] = useState(false);
  const [isSavingAll, setIsSavingAll] = useState(false);
  const [fetchKey, setFetchKey] = useState(0);

  const [templates, setTemplates] = useState<BracketTemplate[]>([]);
  const [templateSidebarOpen, setTemplateSidebarOpen] = useState(false);

  const [quotaExceededDetail, setQuotaExceededDetail] = useState<Pick<
    QuotaExceededDetail,
    "limit"
  > | null>(null);

  useEffect(() => {
    if (selectedSongId == null && recentSongs && recentSongs.length > 0) {
      setSelectedSongId(recentSongs[0].id);
    }
  }, [recentSongs, selectedSongId]);

  useEffect(() => {
    if (selectedSongId != null) {
      setBracketStates([]);
      setQuotaExceededDetail(null);
      setFetchKey((k) => k + 1);
    }
  }, [selectedSongId]);

  // Load user's saved templates once on mount.
  useEffect(() => {
    fetch("/api/lyric-coach/templates")
      .then((r) => r.json())
      .then((data: { templates: BracketTemplate[] }) => {
        if (Array.isArray(data.templates)) setTemplates(data.templates);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!selectedSong) return;
    let cancelled = false;
    setIsLoadingAnalysis(true);

    (async () => {
      try {
        const resp = await fetch("/api/lyric-coach/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ songId: selectedSong.id }),
        });
        if (!resp.ok) await throwForAiResponse(resp, "Analysis failed");
        const data = (await resp.json()) as { brackets: AnalyzedBracket[] };
        if (!cancelled) {
          const brackets = data.brackets ?? [];
          setBracketStates(
            brackets.map((b) => ({
              ...b,
              localText: b.originalText,
              aiSuggested: null,
              isModified: false,
              isSaved: false,
              isLoadingAI: false,
              isSavingOne: false,
            })),
          );
          if (brackets.length > 0) {
            announce(
              brackets.length === 1 ? "1 bracket found" : `${brackets.length} brackets found`,
            );
          } else {
            announceImmediate("No brackets found");
          }
        }
      } catch (e) {
        if (cancelled) return;
        setBracketStates([]);
        if (isQuotaExceededError(e)) {
          setQuotaExceededDetail({ limit: e.detail.limit });
        } else {
          const rate = rateLimit.tripFromError(e);
          if (rate) {
            toast({
              title: "Rate limited",
              description: `Too many AI requests — retry in ${rate.retryAfterSeconds}s.`,
              variant: "destructive",
            });
          } else {
            toast({
              title: "Couldn't analyze brackets",
              description: "Something went wrong fetching bracket suggestions.",
              variant: "destructive",
            });
          }
        }
      } finally {
        if (!cancelled) setIsLoadingAnalysis(false);
      }
    })();

    return () => {
      cancelled = true;
    };
    // fetchKey triggers re-analysis; selectedSong.lyrics intentionally omitted
    // to avoid re-running after apply (positions are still valid for remaining edits)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedSong?.id, fetchKey]);

  const handleSongChange = useCallback(
    (songId: string) => {
      const n = Number(songId);
      if (Number.isFinite(n) && allSongs.some((s) => s.id === n)) {
        setSelectedSongId(n);
        setBracketStates([]);
      }
    },
    [allSongs],
  );

  const handleTextChange = useCallback((bracketIndex: number, text: string) => {
    setBracketStates((prev) =>
      prev.map((b) =>
        b.bracketIndex === bracketIndex
          ? { ...b, localText: text, isModified: text !== b.originalText, isSaved: false }
          : b,
      ),
    );
  }, []);

  const handleAppendTerm = useCallback((bracketIndex: number, term: string) => {
    setBracketStates((prev) =>
      prev.map((b) => {
        if (b.bracketIndex !== bracketIndex) return b;
        const current = b.localText.trim();
        const newText = current ? `${current}, ${term}` : term;
        return { ...b, localText: newText, isModified: newText !== b.originalText, isSaved: false };
      }),
    );
  }, []);

  const handleAIRewrite = useCallback(
    async (bracket: BracketState) => {
      if (!selectedSong) return;
      setBracketStates((prev) =>
        prev.map((b) =>
          b.bracketIndex === bracket.bracketIndex ? { ...b, isLoadingAI: true } : b,
        ),
      );

      const lyrics = selectedSong.lyrics;
      const bracketLen = bracket.originalText.length + 2;
      const contextBefore = lyrics.slice(Math.max(0, bracket.position - 300), bracket.position);
      const afterStart = bracket.position + bracketLen;
      const contextAfter = lyrics.slice(afterStart, afterStart + 300);

      try {
        const resp = await fetch("/api/lyric-coach/rewrite-bracket", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            songId: selectedSong.id,
            bracketText: bracket.localText,
            contextBefore,
            contextAfter,
            keywordStyles: selectedSong.keywordStyles,
          }),
        });
        if (!resp.ok) await throwForAiResponse(resp, "Rewrite failed");
        const data = (await resp.json()) as { rewritten: string };
        setBracketStates((prev) =>
          prev.map((b) =>
            b.bracketIndex === bracket.bracketIndex
              ? { ...b, aiSuggested: data.rewritten, isLoadingAI: false }
              : b,
          ),
        );
      } catch (e) {
        setBracketStates((prev) =>
          prev.map((b) =>
            b.bracketIndex === bracket.bracketIndex ? { ...b, isLoadingAI: false } : b,
          ),
        );
        if (isQuotaExceededError(e)) {
          setQuotaExceededDetail({ limit: e.detail.limit });
        } else {
          const rate = rateLimit.tripFromError(e);
          if (rate) {
            toast({
              title: "Rate limited",
              description: `Too many AI requests — retry in ${rate.retryAfterSeconds}s.`,
              variant: "destructive",
            });
          } else {
            toast({
              title: "Rewrite failed",
              description: "Couldn't generate a rewrite. Please try again.",
              variant: "destructive",
            });
          }
        }
      }
    },
    [selectedSong, rateLimit, toast],
  );

  const handleAcceptSuggestion = useCallback((bracketIndex: number) => {
    setBracketStates((prev) =>
      prev.map((b) => {
        if (b.bracketIndex !== bracketIndex || !b.aiSuggested) return b;
        return {
          ...b,
          localText: b.aiSuggested,
          aiSuggested: null,
          isModified: b.aiSuggested !== b.originalText,
          isSaved: false,
        };
      }),
    );
  }, []);

  const handleDismissSuggestion = useCallback((bracketIndex: number) => {
    setBracketStates((prev) =>
      prev.map((b) => (b.bracketIndex === bracketIndex ? { ...b, aiSuggested: null } : b)),
    );
  }, []);

  const handleApplyOne = useCallback(
    async (bracketIndex: number) => {
      if (!selectedSong) return;
      const bracket = bracketStates.find((b) => b.bracketIndex === bracketIndex);
      if (!bracket || !bracket.isModified) return;

      setBracketStates((prev) =>
        prev.map((b) => (b.bracketIndex === bracketIndex ? { ...b, isSavingOne: true } : b)),
      );

      try {
        const resp = await fetch("/api/lyric-coach/apply", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            songId: selectedSong.id,
            edits: [{ bracketIndex, newText: bracket.localText }],
          }),
        });
        if (!resp.ok) throw new Error("Apply failed");
        const data = (await resp.json()) as { lyrics: string };

        queryClient.setQueryData<SavedSong>(getGetSongQueryKey(selectedSong.id), (prev) =>
          prev ? { ...prev, lyrics: data.lyrics } : prev,
        );

        setBracketStates((prev) => {
          const edited = prev.find((b) => b.bracketIndex === bracketIndex);
          if (!edited) return prev;
          const delta = edited.localText.length - edited.originalText.length;
          return prev.map((b) => {
            if (b.bracketIndex === bracketIndex) {
              return {
                ...b,
                originalText: b.localText,
                isModified: false,
                isSaved: true,
                isSavingOne: false,
              };
            }
            return b.position > edited.position ? { ...b, position: b.position + delta } : b;
          });
        });
        toast({ title: "Bracket updated" });
      } catch {
        setBracketStates((prev) =>
          prev.map((b) => (b.bracketIndex === bracketIndex ? { ...b, isSavingOne: false } : b)),
        );
        toast({ title: "Failed to save", variant: "destructive" });
      }
    },
    [selectedSong, bracketStates, queryClient, toast],
  );

  const handleApplyAll = useCallback(async () => {
    if (!selectedSong) return;
    const modified = bracketStates.filter((b) => b.isModified);
    if (modified.length === 0) return;

    setIsSavingAll(true);
    try {
      const resp = await fetch("/api/lyric-coach/apply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          songId: selectedSong.id,
          edits: modified.map((b) => ({ bracketIndex: b.bracketIndex, newText: b.localText })),
        }),
      });
      if (!resp.ok) throw new Error("Apply failed");
      const data = (await resp.json()) as { lyrics: string };

      queryClient.setQueryData<SavedSong>(getGetSongQueryKey(selectedSong.id), (prev) =>
        prev ? { ...prev, lyrics: data.lyrics } : prev,
      );

      setBracketStates((prev) => {
        // Recompute positions: sort edits by ascending position, then accumulate
        // char-offset deltas so brackets after each edit stay accurate.
        const editedSorted = [...prev]
          .filter((b) => b.isModified)
          .sort((a, b) => a.position - b.position);

        const result = [...prev];
        let accumulated = 0;
        for (const edited of editedSorted) {
          const delta = edited.localText.length - edited.originalText.length;
          for (let i = 0; i < result.length; i++) {
            if (result[i].position > edited.position + accumulated) {
              result[i] = { ...result[i], position: result[i].position + delta };
            }
          }
          accumulated += delta;
        }
        return result.map((b) =>
          b.isModified ? { ...b, originalText: b.localText, isModified: false, isSaved: true } : b,
        );
      });
      toast({
        title: `${modified.length} bracket${modified.length > 1 ? "s" : ""} updated`,
      });
    } catch {
      toast({ title: "Failed to save changes", variant: "destructive" });
    } finally {
      setIsSavingAll(false);
    }
  }, [selectedSong, bracketStates, queryClient, toast]);

  const handleSaveTemplate = useCallback(
    async (_bracketIndex: number, name: string, content: string) => {
      const resp = await fetch("/api/lyric-coach/templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, content }),
      });
      if (!resp.ok) {
        toast({ title: "Failed to save template", variant: "destructive" });
        throw new Error("Save failed");
      }
      const data = (await resp.json()) as { template: BracketTemplate };
      setTemplates((prev) => [data.template, ...prev]);
      setTemplateSidebarOpen(true);
      toast({ title: "Template saved", description: `"${name}" added to your templates.` });
    },
    [toast],
  );

  const handleDeleteTemplate = useCallback(
    async (id: number) => {
      const resp = await fetch(`/api/lyric-coach/templates/${id}`, { method: "DELETE" });
      if (!resp.ok) {
        toast({ title: "Failed to delete template", variant: "destructive" });
        return;
      }
      setTemplates((prev) => prev.filter((t) => t.id !== id));
      toast({ title: "Template deleted" });
    },
    [toast],
  );

  const handleRenameTemplate = useCallback(
    async (id: number, name: string) => {
      const resp = await fetch(`/api/lyric-coach/templates/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      if (!resp.ok) {
        toast({ title: "Failed to rename template", variant: "destructive" });
        return;
      }
      const data = (await resp.json()) as { template: BracketTemplate };
      setTemplates((prev) => prev.map((t) => (t.id === id ? data.template : t)));
      toast({ title: "Template renamed", description: `Renamed to "${name}".` });
    },
    [toast],
  );

  const handleApplyTemplate = useCallback(
    (bracketIndex: number, content: string) => {
      handleTextChange(bracketIndex, content);
      toast({
        title: "Template loaded",
        description: "Edit and apply the bracket to save the change.",
      });
    },
    [handleTextChange, toast],
  );

  const modifiedCount = bracketStates.filter((b) => b.isModified).length;
  // showEmpty is suppressed when quotaExceededDetail is set: the quota nudge
  // must be visible even when bracketStates is empty (analyze 402 on mount).
  const showEmpty =
    !isLoadingAnalysis &&
    bracketStates.length === 0 &&
    selectedSong != null &&
    !quotaExceededDetail;

  return (
    <div className="flex flex-col h-full overflow-hidden bg-background">
      <div {...liveRegionProps} data-testid="lyric-coach-live-region" />
      <div className="border-b border-border bg-card px-6 py-4 shrink-0">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-3 min-w-0">
            <GraduationCap className="h-5 w-5 text-primary shrink-0" />
            <div className="min-w-0">
              <h1 className="text-lg font-semibold truncate">Lyric Coach</h1>
              <p className="text-xs text-muted-foreground">
                Refine bracket instructions using Musical Terms and AI suggestions
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {selectedSong && !isLoadingAnalysis && (
              <button
                onClick={() => setFetchKey((k) => k + 1)}
                title="Re-analyze brackets"
                className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-2.5 py-1.5 text-xs text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
              >
                <RefreshCw className="h-3 w-3" />
                Re-analyze
              </button>
            )}

            <button
              onClick={() => setTemplateSidebarOpen((prev) => !prev)}
              title={templateSidebarOpen ? "Close templates panel" : "Open templates panel"}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs transition-colors",
                templateSidebarOpen
                  ? "border-primary/30 bg-primary/10 text-primary"
                  : "border-border bg-background text-muted-foreground hover:text-foreground hover:bg-muted",
              )}
            >
              <BookOpen className="h-3.5 w-3.5" />
              Templates
              {templates.length > 0 && <span className="font-medium">{templates.length}</span>}
            </button>

            {modifiedCount > 0 && (
              <button
                onClick={handleApplyAll}
                disabled={isSavingAll}
                className="inline-flex items-center gap-1.5 rounded-md bg-primary text-primary-foreground px-3 py-1.5 text-xs font-medium hover:bg-primary/90 transition-colors disabled:opacity-60"
              >
                {isSavingAll ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Check className="h-3.5 w-3.5" />
                )}
                Apply All ({modifiedCount})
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
      </div>

      <div className="flex-1 flex overflow-hidden">
        <div className="flex-1 overflow-y-auto">
          {!selectedSong && !recentSongs ? (
            <div className="flex items-center justify-center h-full">
              <div className="text-center max-w-xs">
                <GraduationCap className="h-10 w-10 text-muted-foreground/30 mx-auto mb-3" />
                <p className="text-muted-foreground text-sm">
                  Select a song to start coaching its bracket instructions.
                </p>
              </div>
            </div>
          ) : isLoadingAnalysis ? (
            <SkeletonCards />
          ) : showEmpty ? (
            <div className="flex items-center justify-center h-full">
              <div className="text-center max-w-xs py-16">
                <GraduationCap className="h-10 w-10 text-muted-foreground/30 mx-auto mb-3" />
                <p className="text-muted-foreground text-sm font-medium">
                  No bracket instructions found
                </p>
                <p className="text-muted-foreground/70 text-xs mt-2 leading-relaxed">
                  Add bracket instructions like{" "}
                  <code className="bg-muted px-1 py-0.5 rounded text-[10px]">[Verse]</code> or{" "}
                  <code className="bg-muted px-1 py-0.5 rounded text-[10px]">
                    [hard rock guitar]
                  </code>{" "}
                  to your song lyrics to use Lyric Coach.
                </p>
              </div>
            </div>
          ) : (
            <div className="px-6 py-5 space-y-4">
              {quotaExceededDetail && (
                <div
                  role="alert"
                  data-testid="lyric-coach-quota-nudge"
                  className="flex items-start gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3"
                >
                  <AlertCircle
                    className="h-4 w-4 shrink-0 mt-0.5 text-amber-500 dark:text-amber-400"
                    aria-hidden="true"
                  />
                  <div className="flex-1 space-y-1 min-w-0">
                    <p className="text-sm font-medium text-amber-700 dark:text-amber-300">
                      Monthly rewrite limit reached
                    </p>
                    <p className="text-xs text-amber-700/80 dark:text-amber-400/80 leading-relaxed">
                      {quotaExceededDetail.limit != null
                        ? `You've used all ${quotaExceededDetail.limit} AI rewrites included in your plan this month.`
                        : "You've used all AI rewrites included in your plan this month."}{" "}
                      Upgrade to unlock more.
                    </p>
                    <Link
                      href="/pricing"
                      className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 dark:text-amber-300 underline underline-offset-2 hover:text-amber-900 dark:hover:text-amber-200 transition-colors"
                    >
                      View pricing
                      <ArrowRight className="h-3 w-3" aria-hidden="true" />
                    </Link>
                  </div>
                  <button
                    type="button"
                    onClick={() => setQuotaExceededDetail(null)}
                    aria-label="Dismiss rewrite limit notice"
                    className="shrink-0 text-amber-500/60 hover:text-amber-600 dark:hover:text-amber-300 transition-colors"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              )}
              {bracketStates.length > 0 && (
                <p className="text-xs text-muted-foreground">
                  {bracketStates.length} bracket{bracketStates.length !== 1 ? "s" : ""} found —
                  click chips to append terms, or use AI Rewrite to get a full suggestion.
                </p>
              )}
              {bracketStates.map((state) => (
                <BracketCard
                  key={state.bracketIndex}
                  state={state}
                  quotaExceeded={quotaExceededDetail !== null}
                  onTextChange={handleTextChange}
                  onAppendTerm={handleAppendTerm}
                  onAIRewrite={handleAIRewrite}
                  onAcceptSuggestion={handleAcceptSuggestion}
                  onDismissSuggestion={handleDismissSuggestion}
                  onApplyOne={handleApplyOne}
                  onSaveTemplate={handleSaveTemplate}
                />
              ))}
            </div>
          )}
        </div>

        {templateSidebarOpen && (
          <TemplateSidebar
            templates={templates}
            brackets={bracketStates}
            onApply={handleApplyTemplate}
            onDelete={handleDeleteTemplate}
            onRename={handleRenameTemplate}
            onClose={() => setTemplateSidebarOpen(false)}
          />
        )}
      </div>
    </div>
  );
}
