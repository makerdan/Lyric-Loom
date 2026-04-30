import { useState, useEffect } from "react";
import { useLocation } from "wouter";
import { Microscope, Music2, ArrowLeft, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";

const LENS_LOAD_KEY = "lyric-loom-lens-load";

type LensPayload = {
  id: number;
  songTitle: string;
  keywordStyles: string;
  styleDescription: string;
  lyrics: string;
  notes: string;
  excludeStyles: string;
};

function ReadBlock({ label, value }: { label: string; value: string }) {
  if (!value.trim()) return null;
  return (
    <div className="space-y-1.5">
      <p className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground/60">
        {label}
      </p>
      <pre className="whitespace-pre-wrap font-mono text-sm text-foreground/90 bg-muted/30 rounded-lg px-4 py-3 border border-border/50 leading-relaxed">
        {value}
      </pre>
    </div>
  );
}

export function LyricLensPage() {
  const [song, setSong] = useState<LensPayload | null>(null);
  const [, navigate] = useLocation();

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(LENS_LOAD_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as LensPayload;
        setSong(parsed);
      }
    } catch {}
  }, []);

  const previewTitle = song?.songTitle.split("\n")[0] || "Untitled";

  return (
    <div className="flex flex-col h-full overflow-y-auto bg-background">
      <div className="max-w-3xl mx-auto w-full px-6 py-10 space-y-8">
        {/* Header */}
        <div className="flex items-center gap-3">
          <Microscope className="w-6 h-6 text-primary flex-shrink-0" />
          <h1 className="text-3xl font-bold tracking-tight">Lyric Lens</h1>
        </div>

        {song ? (
          <>
            {/* Song identity bar */}
            <div className="flex items-center justify-between gap-4 rounded-xl border border-border bg-muted/20 px-4 py-3">
              <div className="flex items-center gap-2 min-w-0">
                <Music2 className="w-4 h-4 text-primary shrink-0" />
                <span className="font-semibold text-sm truncate">{previewTitle}</span>
              </div>
              <Button
                variant="ghost"
                size="sm"
                className="text-xs text-muted-foreground gap-1.5 shrink-0"
                onClick={() => navigate("/workspace")}
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Song Library
              </Button>
            </div>

            {/* Song fields */}
            <div className="space-y-5">
              <ReadBlock label="Song Title" value={song.songTitle} />
              <ReadBlock label="Style — Keywords" value={song.keywordStyles} />
              <ReadBlock label="Style — Description" value={song.styleDescription} />
              <ReadBlock label="Exclude Styles" value={song.excludeStyles} />
              <ReadBlock label="Lyrics" value={song.lyrics} />
              <ReadBlock label="Notes" value={song.notes} />
            </div>
          </>
        ) : (
          /* Empty state */
          <div className="flex flex-col items-center justify-center py-24 gap-4 text-center">
            <div className="w-12 h-12 rounded-full bg-muted/40 flex items-center justify-center">
              <FileText className="w-5 h-5 text-muted-foreground/50" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-medium text-foreground/60">No song loaded</p>
              <p className="text-xs text-muted-foreground/50 max-w-xs">
                Open the action menu on any song in the{" "}
                <button
                  className="underline hover:text-foreground/70 transition-colors"
                  onClick={() => navigate("/workspace")}
                >
                  Song Library
                </button>{" "}
                and choose &ldquo;Analyze in Lyric Lens&rdquo;.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default LyricLensPage;
