import { useState } from "react";
import { CheckCircle2, Sparkles, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { SectionType } from "@/lib/lyric-parser";
import type { MissingSectionEntry } from "@/lib/suggest-section";
import { SuggestSectionModal } from "./suggest-section-modal";

const SECTION_TYPE_COLORS: Record<string, string> = {
  intro: "bg-emerald-500/10 border-emerald-500/30 text-emerald-400",
  verse: "bg-blue-500/10 border-blue-500/30 text-blue-400",
  prechorus: "bg-amber-500/10 border-amber-500/30 text-amber-400",
  chorus: "bg-violet-500/10 border-violet-500/30 text-violet-400",
  bridge: "bg-rose-500/10 border-rose-500/30 text-rose-400",
  outro: "bg-slate-500/10 border-slate-500/30 text-slate-400",
  hook: "bg-pink-500/10 border-pink-500/30 text-pink-400",
  other: "bg-zinc-500/10 border-zinc-500/30 text-zinc-400",
};

interface StructureGapsPanelProps {
  missingSections: MissingSectionEntry[];
  lyrics: string;
  keywordStyles?: string;
  styleDescription?: string;
  songId?: string;
  getToken: () => Promise<string | null>;
  onInsert: (sectionType: SectionType, label: string, lines: string[]) => void;
}

export function StructureGapsPanel({
  missingSections,
  lyrics,
  keywordStyles = "",
  styleDescription = "",
  songId,
  getToken,
  onInsert,
}: StructureGapsPanelProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [activeEntry, setActiveEntry] = useState<MissingSectionEntry | null>(null);
  const [activeMode, setActiveMode] = useState<"quick" | "ai">("quick");

  const openModal = (entry: MissingSectionEntry, mode: "quick" | "ai") => {
    setActiveEntry(entry);
    setActiveMode(mode);
    setModalOpen(true);
  };

  if (missingSections.length === 0) {
    return (
      <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground/60">
        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
        Your song structure looks complete!
      </div>
    );
  }

  return (
    <>
      <div className="space-y-2">
        {missingSections.map((entry) => {
          const colorClass = SECTION_TYPE_COLORS[entry.type] ?? SECTION_TYPE_COLORS["other"]!;
          return (
            <div
              key={entry.type}
              className={`flex items-start gap-3 rounded-lg border p-3 ${colorClass}`}
            >
              <div className="flex-1 min-w-0">
                <p className="text-xs font-semibold leading-none mb-1">[{entry.label}]</p>
                <p className="text-[11px] text-muted-foreground/70 leading-relaxed">
                  {entry.reason}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 px-2 text-[11px] gap-1 border-border/60"
                      onClick={() => openModal(entry, "quick")}
                    >
                      <Zap className="w-3 h-3" />
                      Quick Fill
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent side="top" className="text-xs">
                    Instant template — edit before inserting
                  </TooltipContent>
                </Tooltip>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 px-2 text-[11px] gap-1 border-border/60"
                      onClick={() => openModal(entry, "ai")}
                    >
                      <Sparkles className="w-3 h-3" />
                      AI Write
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent side="top" className="text-xs">
                    AI writes lines based on your existing lyrics and style
                  </TooltipContent>
                </Tooltip>
              </div>
            </div>
          );
        })}
      </div>

      <SuggestSectionModal
        open={modalOpen}
        entry={activeEntry}
        mode={activeMode}
        lyrics={lyrics}
        keywordStyles={keywordStyles}
        styleDescription={styleDescription}
        songId={songId}
        getToken={getToken}
        onInsert={onInsert}
        onClose={() => setModalOpen(false)}
      />
    </>
  );
}
