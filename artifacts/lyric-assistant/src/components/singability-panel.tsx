import type { SingabilityIssue, SingabilityReport } from "@/lib/singability-engine";

function scoreColorClass(score: number): string {
  if (score >= 85) return "text-emerald-400";
  if (score >= 70) return "text-amber-400";
  if (score >= 50) return "text-orange-400";
  return "text-rose-400";
}

function progressColorClass(score: number): string {
  if (score >= 85) return "bg-emerald-400";
  if (score >= 70) return "bg-amber-400";
  if (score >= 50) return "bg-orange-400";
  return "bg-rose-400";
}

function severityDotClass(severity: string): string {
  if (severity === "high") return "bg-rose-500";
  if (severity === "medium") return "bg-amber-400";
  return "bg-muted-foreground/40";
}

interface SingabilityPanelProps {
  report: SingabilityReport | null;
  onIssueClick: (issue: SingabilityIssue) => void;
}

export function SingabilityPanel({ report, onIssueClick }: SingabilityPanelProps) {
  if (!report) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-3 text-center px-8">
        <div className="w-14 h-14 rounded-full bg-muted/20 flex items-center justify-center">
          <span className="text-2xl font-black text-muted-foreground/20">—</span>
        </div>
        <p className="text-sm text-muted-foreground/50 max-w-[260px] leading-relaxed">
          Paste lyrics to see the Singability Index and analysis.
        </p>
      </div>
    );
  }

  const scoreColor = scoreColorClass(report.score);
  const progressColor = progressColorClass(report.score);
  const issueCount = report.issues.length;
  const clickable = report.issues.filter((i) => i.lineCharOffset !== null);

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Score header */}
      <div className="px-4 pt-4 pb-3 border-b border-border/40 shrink-0 space-y-2.5">
        <div className="flex items-end gap-3">
          <span className={`text-5xl font-black leading-none tabular-nums ${scoreColor}`}>
            {report.score}
          </span>
          <div className="pb-0.5 space-y-0.5">
            <div className="text-[10px] text-muted-foreground/40 tabular-nums">/ 100</div>
            <div className={`text-sm font-semibold ${scoreColor}`}>{report.label}</div>
          </div>
        </div>

        <div className="h-1.5 bg-muted/30 rounded-full overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-700 ${progressColor}`}
            style={{ width: `${report.score}%` }}
          />
        </div>

        <p className="text-[11px] text-muted-foreground/50">
          {issueCount === 0
            ? "No issues detected."
            : `${issueCount} issue${issueCount === 1 ? "" : "s"} found${clickable.length > 0 ? " — click any line issue to jump to it" : ""}.`}
        </p>
      </div>

      {/* Issues list */}
      <div className="flex-1 overflow-y-auto">
        {issueCount === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 py-10 px-8 text-center">
            <div className="w-8 h-8 rounded-full bg-emerald-500/10 flex items-center justify-center">
              <span className="text-emerald-400 text-base leading-none">✓</span>
            </div>
            <p className="text-sm font-medium text-emerald-400">
              Great singability profile
            </p>
            <p className="text-xs text-muted-foreground/50 leading-relaxed">
              Balanced syllables, smooth phrasing — ready to sing.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-border/30">
            {report.issues.map((issue, i) => {
              const jumpable = issue.lineCharOffset !== null;
              return (
                <li key={i}>
                  <button
                    className={`w-full text-left px-4 py-2.5 flex items-start gap-2.5 transition-colors ${
                      jumpable
                        ? "hover:bg-white/[0.03] cursor-pointer"
                        : "cursor-default"
                    }`}
                    onClick={() => jumpable && onIssueClick(issue)}
                    disabled={!jumpable}
                    title={jumpable ? "Click to jump to this line" : undefined}
                  >
                    <span
                      className={`mt-[5px] shrink-0 w-2 h-2 rounded-full ${severityDotClass(issue.severity)}`}
                      aria-hidden="true"
                    />
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-[11px] font-semibold text-foreground/80 truncate">
                        {issue.section}
                      </p>
                      <p className="text-[11px] text-muted-foreground/70 leading-relaxed">
                        {issue.detail}
                      </p>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Legend */}
      <div className="shrink-0 px-4 py-2 border-t border-border/30 flex items-center gap-3">
        {(["high", "medium", "low"] as const).map((sev) => (
          <span key={sev} className="flex items-center gap-1 text-[10px] text-muted-foreground/40">
            <span
              className={`w-1.5 h-1.5 rounded-full ${severityDotClass(sev)}`}
              aria-hidden="true"
            />
            {sev.charAt(0).toUpperCase() + sev.slice(1)}
          </span>
        ))}
        <span className="ml-auto text-[10px] text-muted-foreground/30 italic">
          Singability Engine
        </span>
      </div>
    </div>
  );
}
