import { AlertTriangle, Lightbulb, Network } from "lucide-react";
import { Progress } from "@/components/ui/progress";
import type { SongCohesionResult } from "@/lib/cohesion-engine";

function ScoreGauge({ score }: { score: number }) {
  const size = 60;
  const radius = (size - 8) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (score / 100) * circumference;
  const color = score >= 70 ? "#a78bfa" : score >= 40 ? "#fbbf24" : "#64748b";

  return (
    <svg width={size} height={size} className="shrink-0" aria-hidden="true">
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke="currentColor"
        strokeWidth={4}
        className="text-white/10"
      />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke={color}
        strokeWidth={4}
        strokeDasharray={circumference}
        strokeDashoffset={dashOffset}
        strokeLinecap="round"
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
        style={{ transition: "stroke-dashoffset 0.5s ease" }}
      />
      <text
        x={size / 2}
        y={size / 2}
        textAnchor="middle"
        dominantBaseline="middle"
        fontSize={size / 4.5}
        fontWeight="bold"
        fill={color}
      >
        {score}
      </text>
    </svg>
  );
}

function DimBar({ label, score, maxPoints }: { label: string; score: number; maxPoints: number }) {
  const barColor = score >= 70 ? "bg-violet-500" : score >= 40 ? "bg-amber-500" : "bg-slate-500";

  return (
    <div className="space-y-0.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] text-muted-foreground truncate flex-1">{label}</span>
        <span className="text-[10px] text-muted-foreground shrink-0">
          {score}
          <span className="text-muted-foreground/50">/{maxPoints}pt</span>
        </span>
      </div>
      <Progress value={score} className="h-1" style={{}} />
    </div>
  );
}

interface CohesionMeterProps {
  result: SongCohesionResult;
}

export function CohesionMeter({ result }: CohesionMeterProps) {
  const { score, dimensions, orphanLines, suggestions } = result;

  const scoreLabel = score >= 70 ? "Strong" : score >= 40 ? "Developing" : "Fragmented";
  const scoreLabelColor =
    score >= 70 ? "text-violet-400" : score >= 40 ? "text-amber-400" : "text-slate-400";

  return (
    <div
      className="rounded-lg border border-border/60 bg-card/40 divide-y divide-border/40"
      aria-label="Song Cohesion Meter"
    >
      {/* Header row: gauge + label + summary */}
      <div className="flex items-center gap-3 px-4 py-3">
        <ScoreGauge score={score} />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5">
            <Network className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Song Cohesion
            </span>
            <span className={`text-xs font-semibold ${scoreLabelColor}`}>{scoreLabel}</span>
          </div>
          <p className="text-[11px] text-muted-foreground/70 mt-0.5 leading-relaxed">
            Aggregate connectivity across rhyme, motif, and cross-section links.
          </p>
        </div>
      </div>

      {/* Dimension breakdown */}
      <div className="px-4 py-3 space-y-2">
        <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground/60 mb-1">
          Dimension Breakdown
        </p>
        <DimBar
          label={dimensions.connectionDensity.label}
          score={dimensions.connectionDensity.earnedPoints}
          maxPoints={dimensions.connectionDensity.maxPoints}
        />
        <DimBar
          label={dimensions.rhymeParticipation.label}
          score={dimensions.rhymeParticipation.earnedPoints}
          maxPoints={dimensions.rhymeParticipation.maxPoints}
        />
        <DimBar
          label={dimensions.motifPresence.label}
          score={dimensions.motifPresence.earnedPoints}
          maxPoints={dimensions.motifPresence.maxPoints}
        />
        <DimBar
          label={dimensions.crossSectionReach.label}
          score={dimensions.crossSectionReach.earnedPoints}
          maxPoints={dimensions.crossSectionReach.maxPoints}
        />
      </div>

      {/* Orphan lines */}
      {orphanLines.length > 0 && (
        <div className="px-4 py-3 space-y-1.5">
          <div className="flex items-center gap-1.5">
            <AlertTriangle className="w-3 h-3 text-amber-400 shrink-0" />
            <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground/60">
              Orphan Lines ({orphanLines.length})
            </p>
          </div>
          <div className="space-y-1 max-h-28 overflow-y-auto pr-1">
            {orphanLines.map((o) => (
              <div
                key={o.lineId}
                className="text-[11px] rounded bg-amber-500/8 border border-amber-500/20 px-2 py-1 flex gap-1.5 items-start"
              >
                <span className="text-amber-400/70 shrink-0 font-medium">[{o.sectionLabel}]</span>
                <span className="text-foreground/70 leading-snug">{o.text}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Smart suggestions */}
      <div className="px-4 py-3 space-y-1.5">
        <div className="flex items-center gap-1.5">
          <Lightbulb className="w-3 h-3 text-primary shrink-0" />
          <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground/60">
            Smart Suggestions
          </p>
        </div>
        <ul className="space-y-1.5">
          {suggestions.map((s, i) => (
            <li
              key={i}
              className="flex items-start gap-1.5 text-[11px] text-foreground/75 leading-relaxed"
            >
              <span className="text-primary shrink-0 mt-px">→</span>
              {s}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
