import { useState, useCallback, useEffect } from "react";
import { Loader2, RefreshCw, Plus, Trash2, Sparkles } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { SectionType } from "@/lib/lyric-parser";
import type { MissingSectionEntry } from "@/lib/suggest-section";
import { throwForAiResponse } from "@/lib/ai-error";
import { useRateLimit } from "@/contexts/RateLimitContext";
import { useToast } from "@/hooks/use-toast";

export interface SuggestSectionModalProps {
  open: boolean;
  entry: MissingSectionEntry | null;
  mode: "quick" | "ai";
  lyrics: string;
  keywordStyles?: string;
  styleDescription?: string;
  songId?: string;
  getToken: () => Promise<string | null>;
  onInsert: (sectionType: SectionType, label: string, lines: string[]) => void;
  onClose: () => void;
}

async function fetchAiLines(
  entry: MissingSectionEntry,
  lyrics: string,
  keywordStyles: string,
  styleDescription: string,
  getToken: () => Promise<string | null>,
  songId?: string,
): Promise<{ label: string; lines: string[] }> {
  const token = await getToken();
  const resp = await fetch("/api/overview/suggest-section", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({
      sectionType: entry.type,
      ...(songId ? { songId } : { lyrics, keywordStyles, styleDescription }),
    }),
  });
  if (!resp.ok) {
    await throwForAiResponse(resp, "Request failed");
  }
  return resp.json() as Promise<{ label: string; lines: string[] }>;
}

export function SuggestSectionModal({
  open,
  entry,
  mode,
  lyrics,
  keywordStyles = "",
  styleDescription = "",
  songId,
  getToken,
  onInsert,
  onClose,
}: SuggestSectionModalProps) {
  const [lines, setLines] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rateLimit = useRateLimit();
  const { toast } = useToast();

  const doGenerate = useCallback(
    async (currentMode: "quick" | "ai", currentEntry: MissingSectionEntry) => {
      if (currentMode === "quick") {
        setLines([...currentEntry.templateLines]);
        setLoading(false);
        return;
      }
      setLoading(true);
      setError(null);
      try {
        const result = await fetchAiLines(
          currentEntry,
          lyrics,
          keywordStyles,
          styleDescription,
          getToken,
          songId,
        );
        setLines(result.lines);
      } catch (e) {
        const rate = rateLimit.tripFromError(e);
        if (rate) {
          setError(`Rate limited — retry in ${rate.retryAfterSeconds}s.`);
          toast({
            title: "Rate limited",
            description: `Too many AI requests — retry in ${rate.retryAfterSeconds}s.`,
            variant: "destructive",
          });
        } else {
          setError("AI generation failed — showing template instead.");
        }
        setLines([...currentEntry.templateLines]);
      } finally {
        setLoading(false);
      }
    },
    [lyrics, keywordStyles, styleDescription, getToken, songId, rateLimit, toast],
  );

  useEffect(() => {
    if (open && entry) {
      setLines([]);
      setError(null);
      setLoading(mode === "ai");
      void doGenerate(mode, entry);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, entry?.type, mode]);

  if (!entry) return null;

  const handleLineChange = (idx: number, value: string) => {
    setLines((prev) => prev.map((l, i) => (i === idx ? value : l)));
  };

  const handleAddLine = () => {
    setLines((prev) => [...prev, ""]);
  };

  const handleRemoveLine = (idx: number) => {
    setLines((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleRegenerate = () => {
    void doGenerate(mode, entry);
  };

  const handleInsert = () => {
    const validLines = lines.filter((l) => l.trim().length > 0);
    if (validLines.length === 0) return;
    onInsert(entry.type, entry.label, validLines);
    onClose();
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v) onClose();
      }}
    >
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {mode === "ai" ? (
              <Sparkles className="w-4 h-4 text-primary" />
            ) : (
              <Plus className="w-4 h-4 text-emerald-400" />
            )}
            {mode === "ai" ? "AI Write" : "Quick Fill"} — [{entry.label}]
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-3 py-2">
          {error && (
            <p className="text-xs text-amber-400 bg-amber-500/10 border border-amber-400/20 rounded px-3 py-1.5">
              {error}
            </p>
          )}

          {loading ? (
            <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
              <Loader2 className="w-4 h-4 animate-spin" />
              {mode === "ai" ? "Writing with AI…" : "Generating template…"}
            </div>
          ) : (
            <div className="space-y-2">
              <p className="text-xs text-muted-foreground/60">
                Edit lines individually, then click "Insert into song" to add them at the right
                position.
              </p>
              {lines.map((line, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <span className="text-[10px] text-muted-foreground/40 w-4 shrink-0 text-right tabular-nums">
                    {idx + 1}
                  </span>
                  <Input
                    value={line}
                    onChange={(e) => handleLineChange(idx, e.target.value)}
                    className="flex-1 text-sm font-mono h-8"
                    placeholder="Lyric line…"
                  />
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 shrink-0 text-muted-foreground/50 hover:text-destructive"
                    onClick={() => handleRemoveLine(idx)}
                    aria-label="Remove line"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </Button>
                </div>
              ))}
              <Button
                variant="ghost"
                size="sm"
                className="gap-1.5 text-xs text-muted-foreground/60 hover:text-foreground"
                onClick={handleAddLine}
              >
                <Plus className="w-3 h-3" />
                Add line
              </Button>
            </div>
          )}
        </div>

        <DialogFooter className="gap-2">
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5"
            onClick={handleRegenerate}
            disabled={loading || rateLimit.isLimited}
            title={
              rateLimit.isLimited ? `Rate limited — retry in ${rateLimit.remaining}s` : undefined
            }
          >
            <RefreshCw className="w-3.5 h-3.5" />
            {rateLimit.isLimited ? `Retry in ${rateLimit.remaining}s` : "Regenerate"}
          </Button>
          <Button
            size="sm"
            className="gap-1.5"
            onClick={handleInsert}
            disabled={loading || lines.filter((l) => l.trim()).length === 0}
          >
            <Plus className="w-3.5 h-3.5" />
            Insert into song
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
