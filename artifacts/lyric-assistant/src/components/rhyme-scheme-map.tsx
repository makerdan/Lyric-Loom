import type { RhymeSchemeMap } from "@/lib/song-overview";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

const LETTER_COLORS: Record<number, string> = {
  0: "bg-violet-500/80 text-white border-violet-400/50",
  1: "bg-amber-500/80 text-white border-amber-400/50",
  2: "bg-teal-500/80 text-white border-teal-400/50",
  3: "bg-rose-500/80 text-white border-rose-400/50",
  4: "bg-blue-500/80 text-white border-blue-400/50",
  5: "bg-orange-500/80 text-white border-orange-400/50",
  6: "bg-emerald-500/80 text-white border-emerald-400/50",
  7: "bg-pink-500/80 text-white border-pink-400/50",
};
const GREY_CHIP = "bg-muted/60 text-muted-foreground border-border/50";

function getLastWord(text: string): string {
  const words = text.trim().split(/\s+/);
  return words[words.length - 1]?.replace(/[^a-zA-Z']/g, "") ?? "";
}

interface RhymeSchemeMapProps {
  rhymeMap: RhymeSchemeMap;
}

export function RhymeSchemeMapView({ rhymeMap }: RhymeSchemeMapProps) {
  if (rhymeMap.sections.length === 0) {
    return (
      <div className="text-sm text-muted-foreground/50 text-center py-6">
        No sections to display.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Per-section rows */}
      <div className="space-y-2">
        {rhymeMap.sections.map((section) => (
          <div key={section.sectionLabel} className="flex items-start gap-3">
            <span className="text-[10px] text-muted-foreground/50 uppercase tracking-wider w-20 shrink-0 pt-0.5 truncate">
              {section.sectionLabel}
            </span>
            <div className="flex flex-wrap gap-1 flex-1">
              {section.lines.map((line, i) => {
                const chipColor =
                  line.colorIndex === -1
                    ? GREY_CHIP
                    : (LETTER_COLORS[line.colorIndex] ?? GREY_CHIP);
                const lastWord = getLastWord(line.lineText);

                return (
                  <Tooltip key={i}>
                    <TooltipTrigger asChild>
                      <span
                        className={`inline-flex items-center justify-center w-6 h-6 rounded border text-[11px] font-bold cursor-default select-none ${chipColor}`}
                      >
                        {line.letter}
                      </span>
                    </TooltipTrigger>
                    <TooltipContent side="top" className="text-xs">
                      {lastWord ? `"…${lastWord}"` : "—"}
                    </TooltipContent>
                  </Tooltip>
                );
              })}

              <span className="text-[10px] text-muted-foreground/40 self-center ml-1 italic">
                {section.pattern}
              </span>
            </div>
          </div>
        ))}
      </div>

      {/* Letter legend */}
      <div className="flex flex-wrap gap-1.5 pt-1 border-t border-border/30">
        {Object.entries(LETTER_COLORS).map(([idx, cls]) => {
          const letter = String.fromCharCode(65 + Number(idx));
          return (
            <span
              key={idx}
              className={`inline-flex items-center justify-center w-5 h-5 rounded border text-[10px] font-bold ${cls}`}
            >
              {letter}
            </span>
          );
        })}
      </div>

      {/* Summary bar */}
      <div className="flex flex-wrap gap-2 pt-0.5">
        <span className="inline-flex items-center gap-1 text-[11px] bg-muted/30 rounded-full px-2 py-0.5 border border-border/40">
          <span className="text-muted-foreground/60">Density</span>
          <span className="font-semibold text-foreground/80">{rhymeMap.overallDensity}%</span>
        </span>
        <span className="inline-flex items-center gap-1 text-[11px] bg-muted/30 rounded-full px-2 py-0.5 border border-border/40">
          <span className="text-muted-foreground/60">Pattern</span>
          <span className="font-semibold text-foreground/80">{rhymeMap.dominantPattern}</span>
        </span>
        {rhymeMap.anomalousSection && (
          <span className="inline-flex items-center gap-1 text-[11px] bg-amber-500/10 text-amber-400 rounded-full px-2 py-0.5 border border-amber-400/20">
            {rhymeMap.anomalousSection} breaks the pattern
          </span>
        )}
      </div>
    </div>
  );
}
