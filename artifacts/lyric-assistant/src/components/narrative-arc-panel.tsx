import { useState } from "react";
import { Loader2, Sparkles, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ArcSection, NarrativeRole } from "@/lib/song-overview";

const ALL_ROLES: NarrativeRole[] = [
  "Setup",
  "Development",
  "Emotional Peak",
  "Perspective Shift",
  "Resolution",
  "Outro",
  "Contrast",
];

const ROLE_COLORS: Record<NarrativeRole, string> = {
  Setup: "bg-blue-500/15 text-blue-400 border-blue-400/30",
  Development: "bg-violet-500/15 text-violet-400 border-violet-400/30",
  "Emotional Peak": "bg-rose-500/15 text-rose-400 border-rose-400/30",
  "Perspective Shift": "bg-amber-500/15 text-amber-400 border-amber-400/30",
  Resolution: "bg-emerald-500/15 text-emerald-400 border-emerald-400/30",
  Outro: "bg-muted/40 text-muted-foreground border-border/50",
  Contrast: "bg-orange-500/15 text-orange-400 border-orange-400/30",
};

const SOURCE_ICON: Record<string, React.ReactNode> = {
  ai: <Sparkles className="w-2.5 h-2.5 opacity-60" />,
  user: <span className="text-[8px] opacity-50">✎</span>,
};

interface NarrativeArcPanelProps {
  sections: ArcSection[];
  loading: boolean;
  error: string | null;
  onRoleChange: (sectionId: string, role: NarrativeRole) => void;
}

export function NarrativeArcPanel({
  sections,
  loading,
  error,
  onRoleChange,
}: NarrativeArcPanelProps) {
  const [openDropdown, setOpenDropdown] = useState<string | null>(null);

  if (sections.length === 0) {
    return (
      <div className="flex items-center justify-center h-24 text-sm text-muted-foreground/50">
        No sections detected — make sure your lyrics use <code className="mx-1 text-xs">[Section]</code> headers.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {error && (
        <div className="text-[11px] text-amber-400/80 bg-amber-500/10 border border-amber-400/20 rounded-md px-3 py-1.5">
          AI analysis failed — showing algorithmic roles. {error}
        </div>
      )}

      {/* Flow line */}
      <div className="relative">
        {/* Connecting gradient line */}
        <div className="absolute top-7 left-0 right-0 h-px bg-gradient-to-r from-blue-500/20 via-rose-500/30 to-emerald-500/20 pointer-events-none" />

        <div className="flex gap-3 overflow-x-auto pb-1 relative">
          {sections.map((section, i) => {
            const colorClass = ROLE_COLORS[section.role];
            const isOpen = openDropdown === section.sectionId;

            return (
              <div
                key={section.sectionId}
                className="flex-shrink-0 w-44 flex flex-col gap-1.5"
              >
                {/* Step number + connector dot */}
                <div className="flex items-center gap-1.5 h-7">
                  <span className="w-5 h-5 rounded-full bg-muted/40 border border-border/50 flex items-center justify-center text-[9px] text-muted-foreground/60 font-bold shrink-0 relative z-10">
                    {i + 1}
                  </span>
                  <span className="text-[11px] font-semibold text-foreground/80 truncate">
                    {section.sectionLabel}
                  </span>
                </div>

                {/* Role badge — clickable to open dropdown */}
                <div className="relative">
                  <button
                    className={`w-full flex items-center justify-between gap-1 px-2 py-1 rounded-md border text-[11px] font-semibold transition-colors ${colorClass} hover:opacity-80`}
                    onClick={() => setOpenDropdown(isOpen ? null : section.sectionId)}
                    title="Click to change role"
                  >
                    <span className="flex items-center gap-1 truncate">
                      {SOURCE_ICON[section.source]}
                      {section.role}
                    </span>
                    <ChevronDown className="w-2.5 h-2.5 shrink-0 opacity-60" />
                  </button>

                  {isOpen && (
                    <div className="absolute top-full left-0 right-0 z-20 mt-1 bg-popover border border-border rounded-md shadow-xl overflow-hidden">
                      {ALL_ROLES.map((role) => (
                        <button
                          key={role}
                          className={`w-full text-left px-3 py-1.5 text-[11px] hover:bg-muted/50 transition-colors ${section.role === role ? "font-semibold text-foreground" : "text-muted-foreground"}`}
                          onClick={() => {
                            onRoleChange(section.sectionId, role);
                            setOpenDropdown(null);
                          }}
                        >
                          {role}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Rationale */}
                <p
                  className={`text-[10px] text-muted-foreground/60 leading-relaxed italic ${loading && section.source === "algorithmic" ? "animate-pulse" : ""}`}
                >
                  {loading && section.source === "algorithmic"
                    ? "Analysing…"
                    : section.rationale}
                </p>

                {/* Line count */}
                <span className="text-[10px] text-muted-foreground/40">
                  {section.lineCount} line{section.lineCount === 1 ? "" : "s"}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {loading && (
        <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground/60">
          <Loader2 className="w-3 h-3 animate-spin" />
          AI is reading your song…
        </div>
      )}
    </div>
  );
}
