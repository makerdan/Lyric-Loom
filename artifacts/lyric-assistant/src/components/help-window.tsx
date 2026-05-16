import React, { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { useSendHelpMessage } from "@workspace/api-client-react";
import {
  X,
  Minus,
  Maximize2,
  Minimize2,
  HelpCircle,
  MessageCircle,
  Send,
  Loader2,
  ChevronRight,
  RotateCcw,
  PlayCircle,
  Search,
  CheckCircle2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";
import { HelpCenterEngine, type HelpTab, type SectionId } from "@/lib/help-center-engine";
import {
  WALKTHROUGHS,
  KEYBOARD_SHORTCUTS,
  WELCOME_FEATURES,
  WELCOME_QUICK_START,
  ANALYSIS_DIMENSIONS,
  COHESION_DIMENSIONS,
  LYRICS_SECTION_TAGS,
  RHYME_CATEGORIES,
  SUITABILITY_DIMENSIONS,
  VARIANT_FLAVORS,
  CONNECTION_TYPES,
  STUDIO_OUTPUT_FIELDS,
  MUSIC_TERMS_TIERS,
  MUSIC_TERMS_SOURCES,
  POE_SETUP_STEPS,
  POE_SEED_PROMPT_TIPS,
  POE_TROUBLESHOOT_ITEMS,
  MOTIF_STRATEGY_TIPS,
  SINGABILITY_PRINCIPLES,
  WRITERS_BLOCK_STRATEGIES,
  GENRE_GUIDES,
  SETTINGS_AI_OPTIONS,
  SETTINGS_STUDIO_OPTIONS,
  BYOK_PROVIDERS,
  PLAN_TIERS,
  BRANCH_CONCEPTS,
  SEARCH_FEATURES,
  LYRIC_LENS_TOOLS,
  LYRIC_COACH_FEATURES,
  LYRIC_COACH_TIPS,
  COVER_ART_AI_EDITS,
  COVER_ART_GENERATE_TIPS,
  STYLE_DISCOVERY_FEATURES,
  STYLE_DISCOVERY_TIPS,
  SONG_OVERVIEW_PANELS,
  SONG_OVERVIEW_TIPS,
  SONG_LINEAGE_TIPS,
} from "@/lib/help-content";
import { useUserPreferences } from "@/contexts/UserPreferencesContext";
import {
  parseShortcutOverrides,
  resolveBinding,
  formatBindingKeys,
} from "@/lib/keyboard-shortcut-actions";
import { useLocation } from "wouter";

type WindowState = "normal" | "minimized" | "maximized";

export type HelpGeometry = {
  pos: { x: number; y: number };
  size: { w: number; h: number };
  windowState: WindowState;
};

type ChatMessage = { role: "user" | "assistant"; content: string };

const MIN_W = 400;
const MIN_H = 300;
const DEFAULT_SIZE = { w: 620, h: 640 };

const SECTIONS: { id: SectionId; label: string; group?: string }[] = [
  { id: "welcome", label: "Welcome" },
  { id: "walkthroughs", label: "Walkthroughs" },
  { id: "deconstructor", label: "Deconstructor", group: "Lyric Lens" },
  { id: "rhymesmith", label: "RhymeSmith", group: "Lyric Lens" },
  { id: "variant-forge", label: "Variant Forge", group: "Lyric Lens" },
  { id: "connection-maps", label: "Connection Maps", group: "Lyric Lens" },
  { id: "lyric-coach", label: "Lyric Coach", group: "Lyric Lens" },
  { id: "style-discovery", label: "Style Discovery", group: "Lyric Lens" },
  { id: "overview", label: "Song Overview", group: "Lyric Lens" },
  { id: "studio", label: "Studio Session" },
  { id: "mysongs", label: "Song Library" },
  { id: "song-lineage", label: "Song Lineage" },
  { id: "cover-art", label: "Cover Art" },
  { id: "knowledge", label: "Knowledge Base" },
  { id: "terms", label: "Music Terms" },
  { id: "poe-integration", label: "Poe Integration" },
  { id: "pro-tips", label: "Pro Tips & Craft" },
  { id: "shortcuts", label: "Keyboard Shortcuts" },
  { id: "settings", label: "Settings" },
];

function WalkthroughSection({
  onClose,
  engine,
  progressVersion,
  onProgressChange,
}: {
  onClose: () => void;
  engine: HelpCenterEngine;
  progressVersion: number;
  onProgressChange: () => void;
}) {
  const [, navigate] = useLocation();

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-base font-semibold text-foreground mb-1">Guided Walkthroughs</h3>
        <p className="text-sm text-muted-foreground leading-relaxed">
          Step-by-step tours of each major feature. Your progress is saved automatically between
          sessions.
        </p>
      </div>
      {WALKTHROUGHS.map((wt) => {
        const completed = engine.getWalkthroughProgress(wt.id);
        const total = wt.steps.length;
        const pct = Math.round((completed / total) * 100);
        const isDone = completed >= total;

        return (
          <div
            key={wt.id}
            className="border border-border rounded-xl overflow-hidden bg-card/50"
            data-progress-version={progressVersion}
          >
            <div className="p-4 pb-3">
              <div className="flex items-start justify-between gap-3 mb-2">
                <div>
                  <h4 className="text-sm font-semibold text-foreground">{wt.title}</h4>
                  <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
                    {wt.description}
                  </p>
                </div>
                {isDone && <CheckCircle2 className="w-4 h-4 text-primary shrink-0 mt-0.5" />}
              </div>

              <div className="flex items-center gap-2 mb-3">
                <div className="flex-1 h-1.5 bg-muted rounded-full overflow-hidden">
                  <div
                    className="h-full bg-primary rounded-full transition-all duration-300"
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <span className="text-xs text-muted-foreground shrink-0 tabular-nums">
                  {completed}/{total}
                </span>
              </div>

              <ol className="space-y-2 mb-3">
                {wt.steps.map((step, i) => {
                  const done = i < completed;
                  const active = i === completed;
                  return (
                    <li
                      key={i}
                      className={cn(
                        "flex items-start gap-2 text-xs leading-relaxed",
                        done
                          ? "text-muted-foreground/60 line-through"
                          : active
                            ? "text-foreground font-medium"
                            : "text-muted-foreground",
                      )}
                    >
                      <span
                        className={cn(
                          "flex-shrink-0 w-4 h-4 rounded-full flex items-center justify-center text-[10px] font-bold mt-0.5",
                          done
                            ? "bg-primary/20 text-primary"
                            : active
                              ? "bg-primary text-primary-foreground"
                              : "bg-muted text-muted-foreground",
                        )}
                      >
                        {done ? "✓" : i + 1}
                      </span>
                      <div>
                        <span className="font-medium">{step.title}</span>
                        {active && (
                          <p className="text-muted-foreground font-normal mt-0.5">
                            {step.description}
                          </p>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>

              <div className="flex items-center gap-2">
                {!isDone && (
                  <Button
                    size="sm"
                    className="h-7 text-xs gap-1.5 flex-1"
                    onClick={() => {
                      const currentStep = wt.steps[completed];
                      if (currentStep) {
                        engine.completeWalkthroughStep(wt.id, completed + 1);
                        onProgressChange();
                        navigate(currentStep.targetRoute);
                        // Delay close by the step-progress bar's transition
                        // duration (duration-300 = 300 ms) so the bar can
                        // animate to the new position before the window unmounts.
                        setTimeout(() => onClose(), 300);
                      }
                    }}
                  >
                    <PlayCircle className="w-3.5 h-3.5" />
                    Try It Now
                  </Button>
                )}
                {isDone && (
                  <span className="text-xs text-primary font-medium flex-1">
                    Walkthrough complete!
                  </span>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 text-xs gap-1.5 text-muted-foreground"
                  onClick={() => {
                    engine.resetWalkthrough(wt.id);
                    onProgressChange();
                  }}
                >
                  <RotateCcw className="w-3 h-3" />
                  Reset
                </Button>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function ShortcutsSection() {
  const prefs = useUserPreferences();
  const overrides = useMemo(
    () => parseShortcutOverrides(prefs.shortcutOverrides),
    [prefs.shortcutOverrides],
  );
  const [filter, setFilter] = useState("");

  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return KEYBOARD_SHORTCUTS;
    return KEYBOARD_SHORTCUTS.filter(
      (s) =>
        s.label.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q) ||
        s.keys.some((k) => k.toLowerCase().includes(q)),
    );
  }, [filter]);

  const categories = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const s of filtered) {
      if (!seen.has(s.category)) {
        seen.add(s.category);
        out.push(s.category);
      }
    }
    return out;
  }, [filtered]);

  return (
    <div className="space-y-5">
      <div>
        <h3 className="text-base font-semibold text-foreground mb-2">Keyboard Shortcuts</h3>
        <p className="text-sm text-muted-foreground leading-relaxed">
          All keyboard shortcuts available in Lyric Loom. Type to filter.
        </p>
      </div>
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
        <Input
          placeholder="Filter shortcuts…"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          className="pl-8 h-8 text-sm"
        />
      </div>
      {categories.length === 0 && (
        <p className="text-sm text-muted-foreground">No shortcuts match your search.</p>
      )}
      {categories.map((cat) => (
        <div key={cat}>
          <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
            {cat}
          </h4>
          <div className="space-y-1">
            {filtered
              .filter((s) => s.category === cat)
              .map((s, i) => {
                const effectiveKeys = s.actionId
                  ? formatBindingKeys(resolveBinding(s.actionId, overrides))
                  : s.keys;
                const isCustom = s.actionId ? !!overrides[s.actionId] : false;
                return (
                  <div
                    key={i}
                    className="flex items-center justify-between py-1.5 px-2 rounded-md hover:bg-muted/50"
                  >
                    <span className="text-sm text-foreground">{s.label}</span>
                    <div className="flex items-center gap-1">
                      {effectiveKeys.map((k, ki) => (
                        <React.Fragment key={ki}>
                          {ki > 0 && <span className="text-muted-foreground text-xs">+</span>}
                          <kbd className="px-1.5 py-0.5 bg-muted border border-border rounded text-xs font-mono">
                            {k}
                          </kbd>
                        </React.Fragment>
                      ))}
                      {isCustom && <span className="ml-1 text-xs text-primary">(custom)</span>}
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      ))}
    </div>
  );
}

function GuideContent({
  activeSection,
  onClose,
  engine,
  progressVersion,
  onProgressChange,
}: {
  activeSection: SectionId;
  onClose: () => void;
  engine: HelpCenterEngine;
  progressVersion: number;
  onProgressChange: () => void;
}) {
  if (activeSection === "welcome") {
    return (
      <div className="space-y-5">
        <div>
          <h3 className="text-base font-semibold text-foreground mb-2">Welcome to Lyric Loom</h3>
          <p className="text-sm text-muted-foreground leading-relaxed">
            Lyric Loom is an AI-powered music creation assistant built for Suno AI. Describe a vibe
            and get a complete, ready-to-use song package in seconds — title, lyrics, style
            keywords, and a style description.
          </p>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-3">Feature highlights</h4>
          <div className="space-y-3">
            {WELCOME_FEATURES.map((f) => (
              <div key={f.name} className="flex gap-3">
                <div className="w-1.5 h-1.5 rounded-full bg-primary mt-2 shrink-0" />
                <div>
                  <p className="text-sm font-medium text-foreground">{f.name}</p>
                  <p className="text-xs text-muted-foreground leading-relaxed">{f.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Quick start</h4>
          <ol className="space-y-2 text-sm text-muted-foreground list-decimal list-inside">
            {WELCOME_QUICK_START.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Keyboard shortcut</h4>
          <p className="text-sm text-muted-foreground">
            Press <kbd className="px-1 py-0.5 bg-muted rounded text-xs font-mono">Ctrl+H</kbd> from
            anywhere in the app to open or close this Help window. Press{" "}
            <kbd className="px-1 py-0.5 bg-muted rounded text-xs font-mono">Ctrl+K</kbd> to open the
            Command Palette and jump to any section or page.
          </p>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-3">Lyric Lens tools</h4>
          <div className="space-y-3">
            {LYRIC_LENS_TOOLS.map((tool) => (
              <div key={tool.name} className="flex gap-3">
                <div className="w-1.5 h-1.5 rounded-full bg-primary mt-2 shrink-0" />
                <div>
                  <p className="text-sm font-medium text-foreground">
                    {tool.name}
                    <span className="ml-1.5 text-xs text-muted-foreground font-normal">
                      ({tool.access})
                    </span>
                  </p>
                  <p className="text-xs text-muted-foreground leading-relaxed">{tool.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="bg-primary/5 border border-primary/20 rounded-lg p-3">
          <p className="text-xs text-primary font-medium mb-1">New here?</p>
          <p className="text-xs text-muted-foreground">
            Check out the <span className="text-foreground font-medium">Walkthroughs</span> section
            in this guide for step-by-step tours of every major feature.
          </p>
        </div>
      </div>
    );
  }

  if (activeSection === "walkthroughs") {
    return (
      <WalkthroughSection
        onClose={onClose}
        engine={engine}
        progressVersion={progressVersion}
        onProgressChange={onProgressChange}
      />
    );
  }

  if (activeSection === "deconstructor") {
    return (
      <div className="space-y-5">
        <div>
          <h3 className="text-base font-semibold text-foreground mb-2">Deconstructor</h3>
          <p className="text-sm text-muted-foreground leading-relaxed">
            The Deconstructor is a lyric analysis engine that examines every line through five
            distinct lenses. Paste any song lyrics, click a line, and instantly see a rich breakdown
            of its craft. Accessible via{" "}
            <span className="text-foreground font-medium">Lyric Lens</span> in the sidebar.
          </p>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Pasting lyrics</h4>
          <p className="text-sm text-muted-foreground">
            Paste lyrics into the editor on the left. Use standard section tags like{" "}
            {LYRICS_SECTION_TAGS.map((tag, i) => (
              <React.Fragment key={tag}>
                <span className="font-mono text-xs">{tag}</span>
                {i < LYRICS_SECTION_TAGS.length - 1 && ", "}
              </React.Fragment>
            ))}{" "}
            — the parser uses these to assign each line to the correct section and calculate
            section-level roles.
          </p>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">The 5D Analysis</h4>
          <p className="text-sm text-muted-foreground mb-2">
            Click any line in the parsed lyrics panel to open the 5D Analysis for that line:
          </p>
          <ul className="space-y-2 text-sm text-muted-foreground">
            {ANALYSIS_DIMENSIONS.map((d) => (
              <li key={d.term}>
                <span className="text-foreground font-medium">{d.term}</span> — {d.desc}
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Singability score</h4>
          <p className="text-sm text-muted-foreground">
            Each line gets a Singability score (0–10) based on syllable count. The ideal window is
            6–10 syllables. Lines with fewer than 6 or more than 10 syllables score progressively
            lower. The actual syllable count is shown alongside the score.
          </p>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Cohesion Score panel</h4>
          <p className="text-sm text-muted-foreground">
            The Cohesion Score for the entire song is displayed below the 5D panel. It scores across
            four dimensions (max 100 points):
          </p>
          <ul className="mt-2 space-y-1 text-sm text-muted-foreground pl-4 list-disc">
            {COHESION_DIMENSIONS.map((d) => (
              <li key={d.name}>
                <span className="text-foreground font-medium">
                  {d.name} ({d.pts} pts)
                </span>{" "}
                — {d.desc}
              </li>
            ))}
          </ul>
          <p className="text-sm text-muted-foreground mt-2">
            The panel also lists specific improvement suggestions tailored to your song&apos;s
            weaknesses.
          </p>
        </div>
        <div className="bg-primary/5 border border-primary/20 rounded-lg p-3">
          <p className="text-xs text-primary font-medium mb-1">Tip</p>
          <p className="text-xs text-muted-foreground">
            Try the Connection Maps tab to see a visual web of all the connections the Deconstructor
            found across your song.
          </p>
        </div>
      </div>
    );
  }

  if (activeSection === "rhymesmith") {
    return (
      <div className="space-y-5">
        <div>
          <h3 className="text-base font-semibold text-foreground mb-2">RhymeSmith Toolkit</h3>
          <p className="text-sm text-muted-foreground leading-relaxed">
            A specialised rhyme-finding and flow-analysis toolkit. Enter any word to get a rich
            palette of rhyme types with AI-scored suitability, plus a Singability Analyzer for any
            line. Find it under{" "}
            <span className="text-foreground font-medium">Lyric Lens → RhymeSmith Toolkit</span> in
            the sidebar.
          </p>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Rhyme categories</h4>
          <ul className="space-y-2 text-sm text-muted-foreground">
            {RHYME_CATEGORIES.map((r) => (
              <li key={r.term}>
                <span className="text-foreground font-medium">{r.term}</span> — {r.desc}
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Suitability Score</h4>
          <p className="text-sm text-muted-foreground mb-2">
            When you add a line context, each suggestion is scored across three dimensions (0–100):
          </p>
          <ul className="space-y-1 text-sm text-muted-foreground pl-4 list-disc">
            {SUITABILITY_DIMENSIONS.map((d) => (
              <li key={d.term}>
                <span className="text-foreground font-medium">{d.term}</span> — {d.desc}
              </li>
            ))}
          </ul>
          <p className="text-sm text-muted-foreground mt-2">
            The Total score is a weighted average. Sort by Total to surface the most contextually
            appropriate rhyme.
          </p>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Singability Analyzer</h4>
          <p className="text-sm text-muted-foreground">
            Paste a complete lyric line into the Singability Analyzer to get its syllable count and
            a score (0–10). The ideal range for most sections is 6–10 syllables. Scores drop as the
            count moves further from this window. Use this to detect lines that may be difficult to
            sing — then edit or shorten them.
          </p>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Sample lines</h4>
          <p className="text-sm text-muted-foreground">
            When AI enrichment is enabled, each suggestion may include a sample lyric line showing
            the word used in context. These are generated by the AI and are meant as inspiration
            rather than final copy.
          </p>
        </div>
        <div className="bg-primary/5 border border-primary/20 rounded-lg p-3">
          <p className="text-xs text-primary font-medium mb-1">Tip</p>
          <p className="text-xs text-muted-foreground">
            Paste the exact lyric line you&apos;re working on as context — even a partial line helps
            the AI score thematic fit much more accurately.
          </p>
        </div>
      </div>
    );
  }

  if (activeSection === "variant-forge") {
    return (
      <div className="space-y-5">
        <div>
          <h3 className="text-base font-semibold text-foreground mb-2">Variant Forge</h3>
          <p className="text-sm text-muted-foreground leading-relaxed">
            Variant Forge generates six creative transformations of a set of lyrics simultaneously,
            then lets you cherry-pick individual lines from any variant to build a merged, best-of
            version. Access it via{" "}
            <span className="text-foreground font-medium">Lyric Lens → Variant Forge</span>.
          </p>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">The six variant flavors</h4>
          <ul className="space-y-2 text-sm text-muted-foreground">
            {VARIANT_FLAVORS.map((v) => (
              <li key={v.name}>
                <span className="text-foreground font-medium">{v.name}</span> — {v.desc}
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Cherry-picking lines</h4>
          <p className="text-sm text-muted-foreground">
            Each variant is displayed in its own panel. Click any individual line to select it — the
            line is highlighted and added to your merge queue. You can select lines from different
            variants simultaneously to compose a hybrid version that takes the best elements from
            each transformation.
          </p>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Merging and exporting</h4>
          <p className="text-sm text-muted-foreground">
            The Merge panel collects all your selected lines in order. Review the merged lyrics,
            then export to clipboard or send directly back to Studio Session for further AI
            refinement.
          </p>
        </div>
        <div className="bg-primary/5 border border-primary/20 rounded-lg p-3">
          <p className="text-xs text-primary font-medium mb-1">Tip</p>
          <p className="text-xs text-muted-foreground">
            Use Variant Forge after you&apos;ve generated a first draft in Studio Session. Paste
            your best lyrics in, generate all six variants, and see which lines resonate — often a
            verse from &quot;More Vulnerable&quot; pairs perfectly with a chorus from &quot;More
            Anthemic.&quot;
          </p>
        </div>
      </div>
    );
  }

  if (activeSection === "connection-maps") {
    return (
      <div className="space-y-5">
        <div>
          <h3 className="text-base font-semibold text-foreground mb-2">Connection Maps</h3>
          <p className="text-sm text-muted-foreground leading-relaxed">
            Connection Maps visualise the structural fabric of a song by mapping every detected link
            between lyric lines. Each node is a line; each edge is a connection. Open it via the
            Connection Map tab inside{" "}
            <span className="text-foreground font-medium">Lyric Lens</span>.
          </p>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Connection types</h4>
          <ul className="space-y-2 text-sm text-muted-foreground">
            {CONNECTION_TYPES.map((c) => (
              <li key={c.term}>
                <span className="text-foreground font-medium">{c.term}</span> — {c.desc}
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Connection strength</h4>
          <p className="text-sm text-muted-foreground">
            Each connection is rated 1–5. Thicker edges on the map indicate stronger connections.
            Strength is calculated from factors like number of shared words, motif keyword overlap,
            and rhyme quality. A score of 5 means the connection is very strong — the lines are
            tightly bound.
          </p>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Inspecting a line</h4>
          <p className="text-sm text-muted-foreground">
            Click any node on the map to highlight all of its connections. The detail panel lists
            each connection with its type, the connected line&apos;s text, its section, and its
            strength score. Use this to identify your song&apos;s most structurally important lines
            — they&apos;ll have the most and strongest connections.
          </p>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">
            Using maps to improve songs
          </h4>
          <p className="text-sm text-muted-foreground">
            Look for lines with zero or very few connections — these are structural orphans. Revise
            them to echo a word from an earlier line, adopt the same motif cluster, or rhyme with an
            existing line. Increasing connection density raises the song&apos;s Cohesion Score.
          </p>
        </div>
        <div className="bg-primary/5 border border-primary/20 rounded-lg p-3">
          <p className="text-xs text-primary font-medium mb-1">Tip</p>
          <p className="text-xs text-muted-foreground">
            A well-crafted chorus should have high connection density — it rhymes, echoes verse
            language, and carries the song&apos;s core motif. If your chorus has weak connections,
            try reusing a key word from the verses.
          </p>
        </div>
      </div>
    );
  }

  if (activeSection === "studio") {
    return (
      <div className="space-y-5">
        <div>
          <h3 className="text-base font-semibold text-foreground mb-2">Studio Session</h3>
          <p className="text-sm text-muted-foreground leading-relaxed">
            The Studio is your main workspace for generating Suno-ready song packages. Describe what
            you want and the AI builds everything you need.
          </p>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">How to describe a vibe</h4>
          <ol className="space-y-2 text-sm text-muted-foreground list-decimal list-inside">
            <li>
              Type a description in the text box — e.g. &quot;upbeat summer road trip song with
              female vocals and synth pop energy&quot;
            </li>
            <li>
              Press <kbd className="px-1 py-0.5 bg-muted rounded text-xs font-mono">Enter</kbd> to
              generate, or{" "}
              <kbd className="px-1 py-0.5 bg-muted rounded text-xs font-mono">Shift+Enter</kbd> to
              add a new line
            </li>
            <li>The AI reads your Knowledge Base and Music Terms to craft the best output</li>
          </ol>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">The four output fields</h4>
          <ul className="space-y-3 text-sm text-muted-foreground">
            {STUDIO_OUTPUT_FIELDS.map((f) => (
              <li key={f.name}>
                <span className="text-foreground font-medium">{f.name}</span> — {f.desc}
                {f.limit && (
                  <>
                    {" "}
                    Limited to <span className="text-foreground font-medium">{f.limit}</span>.
                  </>
                )}
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">The Change toggle</h4>
          <p className="text-sm text-muted-foreground">
            Each output field has a <span className="text-foreground font-medium">Change</span>{" "}
            toggle. When on, the AI rewrites that field with the next response. When off, the field
            is locked and skipped. Use this to iterate on just the lyrics while leaving style
            keywords and description untouched.
          </p>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Versioning &amp; Branches</h4>
          <p className="text-sm text-muted-foreground mb-2">
            Studio Session supports non-destructive versioning through branches and snapshots:
          </p>
          <ul className="space-y-2 text-sm text-muted-foreground">
            {BRANCH_CONCEPTS.map((c) => (
              <li key={c.term}>
                <span className="text-foreground font-medium">{c.term}</span> — {c.desc}
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Cliché filter</h4>
          <p className="text-sm text-muted-foreground">
            After lyrics are generated, the cliché filter automatically scans for overused phrases
            and replaces them with fresher alternatives. You can turn the filter off in{" "}
            <span className="text-foreground font-medium">Settings → Studio</span>.
          </p>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Terms Debug Panel</h4>
          <p className="text-sm text-muted-foreground">
            Open the Debug Panel from the Studio toolbar to see which Music Terms the AI matched for
            your prompt. Click a chip to add or remove it from Style Keywords.
          </p>
        </div>
        <div className="bg-primary/5 border border-primary/20 rounded-lg p-3">
          <p className="text-xs text-primary font-medium mb-1">Tip</p>
          <p className="text-xs text-muted-foreground">
            The more specific your prompt, the better the result. Mention genre, mood, instruments,
            tempo, and any lyrical themes you want explored.
          </p>
        </div>
      </div>
    );
  }

  if (activeSection === "mysongs") {
    return (
      <div className="space-y-5">
        <div>
          <h3 className="text-base font-semibold text-foreground mb-2">Song Library</h3>
          <p className="text-sm text-muted-foreground leading-relaxed">
            Song Library is your personal archive of saved song packages. Every song you save from
            Studio Session appears here, and you can create songs manually from scratch.
          </p>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Saving from Studio</h4>
          <p className="text-sm text-muted-foreground">
            After generating a result you like, click{" "}
            <span className="text-foreground font-medium">Save to Song Library</span> in the Studio
            toolbar. The song is saved with its title, style keywords, lyrics, and style
            description.
          </p>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Folders</h4>
          <p className="text-sm text-muted-foreground">
            Organise your library by creating folders. Drag songs into a folder or assign a folder
            from the song&apos;s edit view. Folders appear in the left panel and can be renamed or
            deleted at any time.
          </p>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Search and find similar</h4>
          <p className="text-sm text-muted-foreground mb-2">
            The Song Library has a full hybrid search engine:
          </p>
          <ul className="space-y-2 text-sm text-muted-foreground">
            {SEARCH_FEATURES.map((f) => (
              <li key={f.name}>
                <span className="text-foreground font-medium">{f.name}</span> — {f.desc}
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Opening a song in Studio</h4>
          <p className="text-sm text-muted-foreground">
            Click a song&apos;s <span className="text-foreground font-medium">Open in Studio</span>{" "}
            button to load it back into Studio Session. If Studio has unsaved content, an overwrite
            warning appears.
          </p>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Trash</h4>
          <p className="text-sm text-muted-foreground">
            Deleting a song moves it to Trash — a soft delete. Songs can be restored from the Trash
            page at any time. Songs in Trash are permanently deleted after 30 days, or you can empty
            the trash immediately.
          </p>
        </div>
        <div className="bg-primary/5 border border-primary/20 rounded-lg p-3">
          <p className="text-xs text-primary font-medium mb-1">Keyboard shortcuts</p>
          <ul className="space-y-1 text-xs text-muted-foreground">
            <li>
              <kbd className="px-1 py-0.5 bg-muted rounded font-mono">Ctrl+S</kbd> — save edits
              while the song editor is open
            </li>
            <li>
              <kbd className="px-1 py-0.5 bg-muted rounded font-mono">Ctrl+Z</kbd> /{" "}
              <kbd className="px-1 py-0.5 bg-muted rounded font-mono">Ctrl+Shift+Z</kbd> — undo /
              redo in the lyrics field
            </li>
          </ul>
        </div>
      </div>
    );
  }

  if (activeSection === "knowledge") {
    return (
      <div className="space-y-5">
        <div>
          <h3 className="text-base font-semibold text-foreground mb-2">Knowledge Base</h3>
          <p className="text-sm text-muted-foreground leading-relaxed">
            The Knowledge Base lets you teach the AI about your Suno workflow. Upload guides, style
            references, or any prompting tips — the AI reads these every time it generates a
            response.
          </p>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Uploading a document</h4>
          <ol className="space-y-2 text-sm text-muted-foreground list-decimal list-inside">
            <li>Go to Knowledge Base in the sidebar</li>
            <li>Click the file input under &quot;Upload Reference Material&quot;</li>
            <li>
              Select a <span className="font-mono text-xs">.txt</span> or{" "}
              <span className="font-mono text-xs">.md</span> file
            </li>
            <li>The file uploads automatically and appears in the list</li>
          </ol>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Active / inactive toggle</h4>
          <p className="text-sm text-muted-foreground">
            Use the toggle in the Active column to turn a document on or off. Only{" "}
            <span className="text-foreground font-medium">active</span> documents are included when
            the AI generates. Inactive documents show with a strikethrough title.
          </p>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Built-in documents</h4>
          <p className="text-sm text-muted-foreground">
            Documents marked with a shield icon and &quot;Built-in&quot; badge are provided by Lyric
            Loom. They can be toggled but not deleted. The Built-in group is collapsible.
          </p>
        </div>
        <div className="bg-primary/5 border border-primary/20 rounded-lg p-3">
          <p className="text-xs text-primary font-medium mb-1">Tip</p>
          <p className="text-xs text-muted-foreground">
            Great things to upload: Suno prompting guides, notes about a specific artist&apos;s
            style you want to replicate, or a list of your personal genre preferences.
          </p>
        </div>
        <div className="bg-primary/5 border border-primary/20 rounded-lg p-3">
          <p className="text-xs text-primary font-medium mb-1">Keyboard shortcut</p>
          <p className="text-xs text-muted-foreground">
            Press <kbd className="px-1 py-0.5 bg-muted rounded font-mono">Ctrl+S</kbd> to open the
            file picker and upload a new document.
          </p>
        </div>
      </div>
    );
  }

  if (activeSection === "terms") {
    return (
      <div className="space-y-5">
        <div>
          <h3 className="text-base font-semibold text-foreground mb-2">Music Terms Database</h3>
          <p className="text-sm text-muted-foreground leading-relaxed">
            A searchable library of 5,386 musical keywords, genres, and styles. The AI draws from
            this vocabulary to build precise, Suno-ready style prompts.
          </p>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Search</h4>
          <p className="text-sm text-muted-foreground">
            Type any genre, mood, instrument, or descriptive word into the search box. Results
            update live — no need to press Enter. The search looks at both the keyword and its
            definition.
          </p>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Term verification</h4>
          <p className="text-sm text-muted-foreground">
            Click the checkmark icon on any term to mark it as personally verified — useful for
            flagging keywords you&apos;ve tested and confirmed work well in Suno. Admins can also
            mark terms as shared-verified, which shows them as verified for all users.
          </p>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Tier classification</h4>
          <ul className="space-y-1 text-sm text-muted-foreground pl-4 list-disc">
            {MUSIC_TERMS_TIERS.map((t) => (
              <li key={t.term}>
                <span className={`font-medium ${t.color ?? "text-foreground"}`}>{t.term}</span> —{" "}
                {t.desc}
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Source</h4>
          <ul className="space-y-1 text-sm text-muted-foreground pl-4 list-disc">
            {MUSIC_TERMS_SOURCES.map((s) => (
              <li key={s.term}>
                <span className={`font-medium ${s.color ?? "text-foreground"}`}>{s.term}</span> —{" "}
                {s.desc}
              </li>
            ))}
          </ul>
        </div>
        <div className="bg-primary/5 border border-primary/20 rounded-lg p-3">
          <p className="text-xs text-primary font-medium mb-1">Tip</p>
          <p className="text-xs text-muted-foreground">
            Start with Source: Suno Verified for reliable keywords, then widen to User Contribution
            for more creative options. Combine a T1 genre term with a T2 mood term for the strongest
            Suno style prompts.
          </p>
        </div>
        <div className="bg-primary/5 border border-primary/20 rounded-lg p-3">
          <p className="text-xs text-primary font-medium mb-1">Keyboard shortcuts</p>
          <ul className="space-y-1 text-xs text-muted-foreground">
            <li>
              <kbd className="px-1 py-0.5 bg-muted rounded font-mono">/</kbd> — jump to the search
              box from anywhere on this page
            </li>
            <li>
              <kbd className="px-1 py-0.5 bg-muted rounded font-mono">Ctrl+Z</kbd> /{" "}
              <kbd className="px-1 py-0.5 bg-muted rounded font-mono">Ctrl+Shift+Z</kbd> — undo /
              redo in the search field while it is focused
            </li>
          </ul>
        </div>
      </div>
    );
  }

  if (activeSection === "poe-integration") {
    return (
      <div className="space-y-5">
        <div>
          <h3 className="text-base font-semibold text-foreground mb-2">Poe Integration</h3>
          <p className="text-sm text-muted-foreground leading-relaxed">
            Lyric Loom can connect with Poe bots via an API key, enabling you to use specialised
            Poe-hosted AI models for song generation. This gives you access to a broader range of AI
            models beyond the built-in options.
          </p>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Setting up your API key</h4>
          <ol className="space-y-2 text-sm text-muted-foreground list-decimal list-inside">
            <li>
              Go to{" "}
              <a
                href="https://poe.com/api_key"
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary underline underline-offset-2"
              >
                poe.com/api_key
              </a>{" "}
              and generate an API key (requires a Poe account)
            </li>
            {POE_SETUP_STEPS.slice(1).map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Crafting seed prompts</h4>
          <p className="text-sm text-muted-foreground">
            When using a Poe bot, the system prompt that Lyric Loom sends is combined with your
            Knowledge Base documents. To get the best results from a specialised Poe bot:
          </p>
          <ul className="mt-2 space-y-1 text-sm text-muted-foreground pl-4 list-disc">
            {POE_SEED_PROMPT_TIPS.map((tip) => (
              <li key={tip}>{tip}</li>
            ))}
          </ul>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Troubleshooting</h4>
          <ul className="space-y-2 text-sm text-muted-foreground">
            {POE_TROUBLESHOOT_ITEMS.map((item) => (
              <li key={item.problem}>
                <span className="text-foreground font-medium">{item.problem}</span> —{" "}
                {item.solution}
              </li>
            ))}
          </ul>
        </div>
        <div className="bg-primary/5 border border-primary/20 rounded-lg p-3">
          <p className="text-xs text-primary font-medium mb-1">Tip</p>
          <p className="text-xs text-muted-foreground">
            Some Poe bots are fine-tuned on specific music styles. If you produce a lot of one
            genre, look for genre-specific Poe bots to get more on-brand output.
          </p>
        </div>
      </div>
    );
  }

  if (activeSection === "pro-tips") {
    return (
      <div className="space-y-5">
        <div>
          <h3 className="text-base font-semibold text-foreground mb-2">
            Pro Tips &amp; Craft Wisdom
          </h3>
          <p className="text-sm text-muted-foreground leading-relaxed">
            Hard-won songwriting principles to elevate your lyric craft and get better results from
            Lyric Loom.
          </p>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Motif strategies</h4>
          <p className="text-sm text-muted-foreground mb-2">
            A motif is a recurring image, word, or idea that gives a song its identity. Strong songs
            typically carry one primary motif (e.g. water, fire, light) through every section.
          </p>
          <ul className="space-y-1 text-sm text-muted-foreground pl-4 list-disc">
            {MOTIF_STRATEGY_TIPS.map((tip) => (
              <li key={tip}>{tip}</li>
            ))}
          </ul>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Singability principles</h4>
          <p className="text-sm text-muted-foreground mb-2">
            A lyric that looks good on paper may be unsingable. Keep these principles in mind:
          </p>
          <ul className="space-y-1 text-sm text-muted-foreground pl-4 list-disc">
            {SINGABILITY_PRINCIPLES.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Emotional pacing</h4>
          <p className="text-sm text-muted-foreground">
            Think of a song&apos;s emotional arc like a story: setup, escalation, peak, and release.
            A common mistake is maintaining the same emotional intensity throughout. Structure your
            generation prompts to specify the arc:
          </p>
          <p className="text-sm text-muted-foreground mt-2 italic">
            &quot;Verse 1 should feel introspective and quiet; chorus should be hopeful and
            expansive; bridge should pivot to tension before the final chorus releases.&quot;
          </p>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">
            Writer&apos;s block recovery — 4 strategies
          </h4>
          <ol className="space-y-2 text-sm text-muted-foreground list-decimal list-inside">
            {WRITERS_BLOCK_STRATEGIES.map((s) => (
              <li key={s.label}>
                <span className="font-medium text-foreground">{s.label}</span> — {s.desc}
              </li>
            ))}
          </ol>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Genre-specific guides</h4>
          <div className="space-y-4">
            {GENRE_GUIDES.map((g) => (
              <div key={g.genre} className="border border-border rounded-lg p-3">
                <h5 className="text-sm font-semibold text-foreground mb-2">{g.genre}</h5>
                <ul className="space-y-1">
                  {g.tips.map((t) => (
                    <li
                      key={t}
                      className="text-xs text-muted-foreground leading-relaxed flex gap-2"
                    >
                      <span className="text-primary shrink-0">·</span>
                      <span>{t}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (activeSection === "shortcuts") {
    return <ShortcutsSection />;
  }

  if (activeSection === "settings") {
    return (
      <div className="space-y-5">
        <div>
          <h3 className="text-base font-semibold text-foreground mb-2">Settings</h3>
          <p className="text-sm text-muted-foreground leading-relaxed">
            The Settings page lets you customize your Lyric Loom experience. If you navigate away
            with unsaved changes, a prompt will warn you before leaving.
          </p>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Profile</h4>
          <p className="text-sm text-muted-foreground">
            Update your <span className="text-foreground font-medium">display name</span>, upload a{" "}
            <span className="text-foreground font-medium">profile image</span>, and view the email
            address linked to your account.
          </p>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Appearance</h4>
          <p className="text-sm text-muted-foreground">
            Choose your preferred <span className="text-foreground font-medium">theme</span> (light,
            dark, system, Midnight, Sunset, Forest, Ocean, Arctic, Rose-Gold, Neon, Solarized,
            Mocha, or Ash) and pick an{" "}
            <span className="text-foreground font-medium">accent color</span>. Adjust font size and
            enable compact mode for tighter spacing.
          </p>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">AI &amp; Writing</h4>
          <ul className="space-y-1 text-sm text-muted-foreground pl-4 list-disc">
            {SETTINGS_AI_OPTIONS.map((opt) => (
              <li key={opt}>{opt}</li>
            ))}
          </ul>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Studio Session Behaviour</h4>
          <ul className="space-y-1 text-sm text-muted-foreground pl-4 list-disc">
            {SETTINGS_STUDIO_OPTIONS.map((opt) => (
              <li key={opt}>{opt}</li>
            ))}
          </ul>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Accessibility</h4>
          <p className="text-sm text-muted-foreground">
            Reduce motion, increase contrast, or switch to a dyslexia-friendly font from the
            Accessibility tab.
          </p>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">BYOK — Bring Your Own Key</h4>
          <p className="text-sm text-muted-foreground mb-2">
            Add your own API keys in{" "}
            <span className="text-foreground font-medium">Settings → AI &amp; Writing → BYOK</span>{" "}
            to unlock additional AI models and earn a subscription discount. Supported providers:
          </p>
          <ul className="space-y-2 text-sm text-muted-foreground">
            {BYOK_PROVIDERS.map((p) => (
              <li key={p.name}>
                <span className="text-foreground font-medium">{p.name}</span> — {p.desc}
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Subscription Plans</h4>
          <p className="text-sm text-muted-foreground mb-2">
            Lyric Loom offers three tiers. Upgrade any time in{" "}
            <span className="text-foreground font-medium">Settings → Subscription</span>.
          </p>
          <div className="space-y-3">
            {PLAN_TIERS.map((tier) => (
              <div key={tier.name} className="border border-border rounded-lg p-3">
                <h5 className="text-sm font-semibold text-foreground mb-0.5">{tier.name}</h5>
                <p className="text-xs text-muted-foreground mb-2">{tier.desc}</p>
                <ul className="space-y-0.5">
                  {tier.highlights.map((h) => (
                    <li key={h} className="text-xs text-muted-foreground flex gap-2">
                      <span className="text-primary shrink-0">·</span>
                      <span>{h}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Signing out</h4>
          <p className="text-sm text-muted-foreground">
            Click your name at the bottom of the sidebar, then choose{" "}
            <span className="text-foreground font-medium">Sign Out</span> from the menu.
          </p>
        </div>
      </div>
    );
  }

  if (activeSection === "lyric-coach") {
    return (
      <div className="space-y-5">
        <div>
          <h3 className="text-base font-semibold text-foreground mb-2">Lyric Coach</h3>
          <p className="text-sm text-muted-foreground leading-relaxed">
            Lyric Coach reads the bracket instructions in your song (e.g.{" "}
            <span className="font-mono text-xs">[upbeat pop]</span>) and surfaces ranked Music Terms
            Database keyword suggestions for each one. You can also ask the AI to rewrite any single
            bracket in context. Find it under{" "}
            <span className="text-foreground font-medium">Lyric Lens → Lyric Coach</span> in the
            sidebar.
          </p>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">How it works</h4>
          <p className="text-sm text-muted-foreground">
            Select a song from the dropdown at the top of the page. Lyric Coach scans the saved
            lyrics for bracket patterns and creates a card for each one. Each card shows the
            original bracket text, keyword chip suggestions from the Music Terms Database, and
            controls to edit, AI-rewrite, or apply the bracket.
          </p>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Features</h4>
          <ul className="space-y-2 text-sm text-muted-foreground">
            {LYRIC_COACH_FEATURES.map((f) => (
              <li key={f.term}>
                <span className="text-foreground font-medium">{f.term}</span> — {f.desc}
              </li>
            ))}
          </ul>
        </div>
        <div className="bg-primary/5 border border-primary/20 rounded-lg p-3">
          <p className="text-xs text-primary font-medium mb-1">Tips</p>
          <ul className="space-y-1">
            {LYRIC_COACH_TIPS.map((tip) => (
              <li key={tip} className="text-xs text-muted-foreground flex gap-2">
                <span className="text-primary shrink-0">·</span>
                <span>{tip}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    );
  }

  if (activeSection === "style-discovery") {
    return (
      <div className="space-y-5">
        <div>
          <h3 className="text-base font-semibold text-foreground mb-2">Style Discovery</h3>
          <p className="text-sm text-muted-foreground leading-relaxed">
            Style Discovery reverse-engineers the genre, mood, and production palette of any song.
            Paste lyrics (or open a saved song) and the tool surfaces ranked Music Terms Database
            keywords that match the style — so you can adopt a sound intentionally rather than by
            guesswork. Access it via{" "}
            <span className="text-foreground font-medium">Lyric Lens → Style Discovery</span>.
          </p>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Features</h4>
          <ul className="space-y-2 text-sm text-muted-foreground">
            {STYLE_DISCOVERY_FEATURES.map((f) => (
              <li key={f.term}>
                <span className="text-foreground font-medium">{f.term}</span> — {f.desc}
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Adding and removing terms</h4>
          <p className="text-sm text-muted-foreground">
            Click any inactive chip to add it to the song&apos;s Style Keywords immediately. Active
            (green) chips are already in your song — click one to mark it for removal, then click{" "}
            <span className="text-foreground font-medium">Apply Removals</span> to save. Changes are
            committed to the saved song in a single update.
          </p>
        </div>
        <div className="bg-primary/5 border border-primary/20 rounded-lg p-3">
          <p className="text-xs text-primary font-medium mb-1">Tips</p>
          <ul className="space-y-1">
            {STYLE_DISCOVERY_TIPS.map((tip) => (
              <li key={tip} className="text-xs text-muted-foreground flex gap-2">
                <span className="text-primary shrink-0">·</span>
                <span>{tip}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    );
  }

  if (activeSection === "overview") {
    return (
      <div className="space-y-5">
        <div>
          <h3 className="text-base font-semibold text-foreground mb-2">Song Overview</h3>
          <p className="text-sm text-muted-foreground leading-relaxed">
            Song Overview gives you a high-level craft map of any song: narrative arc, rhyme scheme,
            structural gaps, and key metrics — all in one place. Open it from any song card in your
            Song Library via the card&apos;s action menu, or navigate to{" "}
            <span className="text-foreground font-medium">Lyric Lens → Song Overview</span>.
          </p>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Panels</h4>
          <ul className="space-y-2 text-sm text-muted-foreground">
            {SONG_OVERVIEW_PANELS.map((p) => (
              <li key={p.term}>
                <span className="text-foreground font-medium">{p.term}</span> — {p.desc}
              </li>
            ))}
          </ul>
        </div>
        <div className="bg-primary/5 border border-primary/20 rounded-lg p-3">
          <p className="text-xs text-primary font-medium mb-1">Tips</p>
          <ul className="space-y-1">
            {SONG_OVERVIEW_TIPS.map((tip) => (
              <li key={tip} className="text-xs text-muted-foreground flex gap-2">
                <span className="text-primary shrink-0">·</span>
                <span>{tip}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    );
  }

  if (activeSection === "cover-art") {
    return (
      <div className="space-y-5">
        <div>
          <h3 className="text-base font-semibold text-foreground mb-2">Cover Art</h3>
          <p className="text-sm text-muted-foreground leading-relaxed">
            Cover Art lets you generate AI artwork that matches a song&apos;s mood and style, upload
            your own images, apply non-destructive edits (filters, crop, rotate, flip), and run
            server-side AI operations. Finished artwork can be attached when you publish on Suno.
            Access it via <span className="text-foreground font-medium">Cover Art</span> in the
            sidebar.
          </p>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">Tabs</h4>
          <ul className="space-y-2 text-sm text-muted-foreground">
            <li>
              <span className="text-foreground font-medium">Generate</span> — Write a visual prompt
              and choose a model and aspect ratio. Use the{" "}
              <span className="text-foreground font-medium">Lyric → Prompt</span> helper to
              auto-draft a prompt from your song&apos;s style keywords and lyrics.
            </li>
            <li>
              <span className="text-foreground font-medium">Edit</span> — Load any image from your
              library to apply brightness, contrast, saturation, hue, filter presets (B&amp;W,
              Sepia, Vivid, Noir, and more), crop, rotate, flip, and vignette controls. Export saves
              the edited image back to your library.
            </li>
            <li>
              <span className="text-foreground font-medium">My Library</span> — Browse all generated
              and uploaded images. Organise into folders, download, delete, or open in the editor.
            </li>
          </ul>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">AI edit operations</h4>
          <ul className="space-y-2 text-sm text-muted-foreground">
            {COVER_ART_AI_EDITS.map((op) => (
              <li key={op.term}>
                <span className="text-foreground font-medium">{op.term}</span> — {op.desc}
              </li>
            ))}
          </ul>
        </div>
        <div className="bg-primary/5 border border-primary/20 rounded-lg p-3">
          <p className="text-xs text-primary font-medium mb-1">Tips</p>
          <ul className="space-y-1">
            {COVER_ART_GENERATE_TIPS.map((tip) => (
              <li key={tip} className="text-xs text-muted-foreground flex gap-2">
                <span className="text-primary shrink-0">·</span>
                <span>{tip}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    );
  }

  if (activeSection === "song-lineage") {
    return (
      <div className="space-y-5">
        <div>
          <h3 className="text-base font-semibold text-foreground mb-2">Song Lineage</h3>
          <p className="text-sm text-muted-foreground leading-relaxed">
            Song Lineage is a visual picker that lists every saved song alongside its branch and
            snapshot tree. Use it when you want to browse or restore historical versions across all
            your songs without having to open each one individually. Find it under{" "}
            <span className="text-foreground font-medium">Song Lineage</span> in the sidebar.
          </p>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">How to use it</h4>
          <ol className="space-y-2 text-sm text-muted-foreground list-decimal list-inside">
            <li>Navigate to Song Lineage in the sidebar to see all your saved songs.</li>
            <li>
              Click any song card to open its full Branch &amp; Snapshot Lineage View — the same
              timeline accessible from Studio Session&apos;s branch menu.
            </li>
            <li>
              Select any snapshot in the timeline and click Restore to load that historical state
              back into Studio Session.
            </li>
          </ol>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-foreground mb-2">
            Branches and snapshots recap
          </h4>
          <ul className="space-y-2 text-sm text-muted-foreground">
            {BRANCH_CONCEPTS.map((c) => (
              <li key={c.term}>
                <span className="text-foreground font-medium">{c.term}</span> — {c.desc}
              </li>
            ))}
          </ul>
        </div>
        <div className="bg-primary/5 border border-primary/20 rounded-lg p-3">
          <p className="text-xs text-primary font-medium mb-1">Tips</p>
          <ul className="space-y-1">
            {SONG_LINEAGE_TIPS.map((tip) => (
              <li key={tip} className="text-xs text-muted-foreground flex gap-2">
                <span className="text-primary shrink-0">·</span>
                <span>{tip}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    );
  }

  return null;
}

type SectionControl = { section: SectionId; v: number; targeted: boolean };

interface HelpWindowProps {
  onClose: () => void;
  geometry: HelpGeometry;
  onGeometryChange: (geo: HelpGeometry) => void;
  sectionControl?: SectionControl;
}

type ResizeEdge = "right" | "bottom" | "bottom-right" | null;

export function HelpWindow({
  onClose,
  geometry,
  onGeometryChange,
  sectionControl,
}: HelpWindowProps) {
  const [tab, setTab] = useState<HelpTab>(() => HelpCenterEngine.getLastTab() ?? "guide");
  const [activeSection, setActiveSection] = useState<SectionId>(() => {
    return sectionControl?.section ?? HelpCenterEngine.getLastVisitedSection() ?? "welcome";
  });
  const [progressVersion, setProgressVersion] = useState(0);

  const engineRef = useRef<HelpCenterEngine>(new HelpCenterEngine(activeSection));

  useEffect(() => {
    if (sectionControl) {
      if (sectionControl.targeted) setTab("guide");
      setActiveSection(sectionControl.section);
      engineRef.current.switchSection(sectionControl.section);
    }
    // sectionControl?.v is the intentional dependency — a new version signals a section change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sectionControl?.v]);

  useEffect(() => {
    HelpCenterEngine.setLastTab(tab);
  }, [tab]);

  const [pos, setPos] = useState(geometry.pos);
  const [size, setSize] = useState(geometry.size);
  const [windowState, setWindowState] = useState<WindowState>(geometry.windowState);

  const draggingRef = useRef(false);
  const dragOffset = useRef({ x: 0, y: 0 });
  const resizingRef = useRef<ResizeEdge>(null);
  const resizeStart = useRef({ x: 0, y: 0, w: 0, h: 0, px: 0, py: 0 });

  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState("");
  const chatScrollRef = useRef<HTMLDivElement>(null);
  const sendHelpMutation = useSendHelpMessage();

  const scrollChatToBottom = useCallback(() => {
    if (chatScrollRef.current) {
      const viewport = chatScrollRef.current.querySelector("[data-radix-scroll-area-viewport]");
      if (viewport) viewport.scrollTop = viewport.scrollHeight;
    }
  }, []);

  useEffect(() => {
    scrollChatToBottom();
  }, [chatMessages, scrollChatToBottom]);

  useEffect(() => {
    onGeometryChange({ pos, size, windowState });
  }, [pos, size, windowState, onGeometryChange]);

  const handleSectionChange = (id: SectionId) => {
    setActiveSection(id);
    engineRef.current.switchSection(id);
  };

  const clampPos = useCallback(
    (x: number, y: number, w: number, h: number) => ({
      x: Math.max(0, Math.min(window.innerWidth - w, x)),
      y: Math.max(0, Math.min(window.innerHeight - h, y)),
    }),
    [],
  );

  const handleDragStart = (e: React.PointerEvent<HTMLDivElement>) => {
    if (windowState !== "normal") return;
    draggingRef.current = true;
    dragOffset.current = { x: e.clientX - pos.x, y: e.clientY - pos.y };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handleDragMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    const newPos = clampPos(
      e.clientX - dragOffset.current.x,
      e.clientY - dragOffset.current.y,
      size.w,
      size.h,
    );
    setPos(newPos);
  };

  const handleDragEnd = () => {
    draggingRef.current = false;
  };

  const handleResizeStart = (e: React.PointerEvent<HTMLDivElement>, edge: ResizeEdge) => {
    if (windowState !== "normal") return;
    e.stopPropagation();
    resizingRef.current = edge;
    resizeStart.current = {
      x: e.clientX,
      y: e.clientY,
      w: size.w,
      h: size.h,
      px: pos.x,
      py: pos.y,
    };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handleResizeMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const edge = resizingRef.current;
    if (!edge) return;
    const dx = e.clientX - resizeStart.current.x;
    const dy = e.clientY - resizeStart.current.y;
    let newW = resizeStart.current.w;
    let newH = resizeStart.current.h;
    if (edge === "right" || edge === "bottom-right")
      newW = Math.max(MIN_W, resizeStart.current.w + dx);
    if (edge === "bottom" || edge === "bottom-right")
      newH = Math.max(MIN_H, resizeStart.current.h + dy);
    const maxW = Math.max(MIN_W, window.innerWidth - resizeStart.current.px);
    const maxH = Math.max(MIN_H, window.innerHeight - resizeStart.current.py);
    setSize({ w: Math.min(newW, maxW), h: Math.min(newH, maxH) });
  };

  const handleResizeEnd = () => {
    resizingRef.current = null;
  };

  const handleChatSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = chatInput.trim();
    if (!q || sendHelpMutation.isPending) return;
    const userMsg: ChatMessage = { role: "user", content: q };
    setChatMessages((prev) => [...prev, userMsg]);
    setChatInput("");
    const historyForApi = chatMessages.map((m) => ({ role: m.role, content: m.content }));
    sendHelpMutation.mutate(
      { data: { question: q, history: historyForApi } },
      {
        onSuccess: (res) => {
          setChatMessages((prev) => [...prev, { role: "assistant", content: res.answer }]);
        },
        onError: () => {
          setChatMessages((prev) => [
            ...prev,
            { role: "assistant", content: "Sorry, I ran into an error. Please try again." },
          ]);
        },
      },
    );
  };

  const isMinimized = windowState === "minimized";
  const isMaximized = windowState === "maximized";

  const windowStyle: React.CSSProperties = isMaximized
    ? {
        position: "fixed",
        inset: 0,
        zIndex: 9999,
        width: "100vw",
        height: "100vh",
        borderRadius: 0,
      }
    : isMinimized
      ? {
          position: "fixed",
          left: pos.x,
          top: pos.y,
          zIndex: 9999,
          width: size.w,
          height: 48,
          overflow: "hidden",
        }
      : { position: "fixed", left: pos.x, top: pos.y, zIndex: 9999, width: size.w, height: size.h };

  return (
    <div
      style={windowStyle}
      className="bg-card border border-white/70 shadow-2xl rounded-xl flex flex-col overflow-hidden"
      onPointerMove={(e) => {
        handleDragMove(e);
        handleResizeMove(e);
      }}
      onPointerUp={() => {
        handleDragEnd();
        handleResizeEnd();
      }}
      onPointerCancel={() => {
        handleDragEnd();
        handleResizeEnd();
      }}
    >
      <div
        className={cn(
          "h-12 flex items-center px-4 gap-2 border-b border-border bg-card/95 shrink-0",
          windowState === "normal" && "cursor-grab active:cursor-grabbing select-none",
        )}
        onPointerDown={handleDragStart}
      >
        <HelpCircle className="w-4 h-4 text-primary shrink-0" />
        <span className="text-sm font-semibold flex-1">Lyric Loom Help</span>
        <div className="flex items-center gap-1">
          <button
            onClick={() => setWindowState((s) => (s === "minimized" ? "normal" : "minimized"))}
            className="w-6 h-6 flex items-center justify-center rounded hover:bg-muted transition-colors text-muted-foreground hover:text-foreground"
            title={isMinimized ? "Restore" : "Minimize"}
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => setWindowState((s) => (s === "maximized" ? "normal" : "maximized"))}
            className="w-6 h-6 flex items-center justify-center rounded hover:bg-muted transition-colors text-muted-foreground hover:text-foreground"
            title={isMaximized ? "Restore" : "Maximize"}
          >
            {isMaximized ? (
              <Minimize2 className="w-3.5 h-3.5" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5" />
            )}
          </button>
          <button
            onClick={onClose}
            className="w-6 h-6 flex items-center justify-center rounded hover:bg-destructive/10 transition-colors text-muted-foreground hover:text-destructive"
            title="Close"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {!isMinimized && (
        <>
          <div className="flex border-b border-border shrink-0">
            <button
              onClick={() => setTab("guide")}
              className={cn(
                "flex items-center gap-2 px-4 py-2.5 text-sm font-medium transition-colors border-b-2 -mb-px",
                tab === "guide"
                  ? "border-primary text-primary"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              <HelpCircle className="w-4 h-4" />
              Help Guide
            </button>
            <button
              onClick={() => setTab("ai")}
              className={cn(
                "flex items-center gap-2 px-4 py-2.5 text-sm font-medium transition-colors border-b-2 -mb-px",
                tab === "ai"
                  ? "border-primary text-primary"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              <MessageCircle className="w-4 h-4" />
              Ask AI
            </button>
          </div>

          {tab === "guide" && (
            <div className="flex flex-1 min-h-0">
              <nav className="w-48 border-r border-border py-3 shrink-0 overflow-y-auto">
                <div className="px-2 flex flex-col gap-0.5">
                  {SECTIONS.map((s, i) => {
                    const prevSection = SECTIONS[i - 1];
                    const showGroupLabel =
                      s.group && (!prevSection || prevSection.group !== s.group);
                    return (
                      <React.Fragment key={s.id}>
                        {showGroupLabel && (
                          <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground/60 px-3 pt-3 pb-1">
                            {s.group}
                          </p>
                        )}
                        <button
                          onClick={() => handleSectionChange(s.id)}
                          className={cn(
                            "flex items-center justify-between w-full px-3 py-1.5 rounded-md text-sm transition-colors text-left",
                            activeSection === s.id
                              ? "bg-primary/10 text-primary font-medium"
                              : "text-muted-foreground hover:bg-muted hover:text-foreground",
                          )}
                        >
                          <span className="truncate">{s.label}</span>
                          {activeSection === s.id && (
                            <ChevronRight className="w-3.5 h-3.5 shrink-0 ml-1" />
                          )}
                        </button>
                      </React.Fragment>
                    );
                  })}
                </div>
              </nav>

              <ScrollArea className="flex-1">
                <div className="p-5">
                  <GuideContent
                    activeSection={activeSection}
                    onClose={onClose}
                    engine={engineRef.current}
                    progressVersion={progressVersion}
                    onProgressChange={() => setProgressVersion((v) => v + 1)}
                  />
                </div>
              </ScrollArea>
            </div>
          )}

          {tab === "ai" && (
            <div className="flex flex-col flex-1 min-h-0">
              <ScrollArea ref={chatScrollRef} className="flex-1 px-4 py-3">
                <div className="space-y-4 pb-2">
                  {chatMessages.length === 0 && (
                    <div className="space-y-3">
                      <p className="text-sm text-muted-foreground">
                        Ask me anything about Lyric Loom or Suno music concepts.
                      </p>
                      {[
                        "How do I save a song to Song Library?",
                        "How do I change the AI model in Studio?",
                        "How do I upload a Knowledge Base document?",
                      ].map((q) => (
                        <button
                          key={q}
                          onClick={() => setChatInput(q)}
                          className="text-xs text-left w-full px-3 py-2 rounded-lg border border-border bg-muted/30 hover:bg-muted transition-colors text-muted-foreground hover:text-foreground"
                        >
                          {q}
                        </button>
                      ))}
                    </div>
                  )}
                  {chatMessages.map((msg, i) => (
                    <div
                      key={i}
                      className={cn("flex", msg.role === "user" ? "justify-end" : "justify-start")}
                    >
                      <div
                        className={cn(
                          "max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed",
                          msg.role === "user"
                            ? "bg-primary text-primary-foreground rounded-tr-sm"
                            : "bg-muted text-foreground rounded-tl-sm",
                        )}
                      >
                        {msg.content}
                      </div>
                    </div>
                  ))}
                  {sendHelpMutation.isPending && (
                    <div className="flex justify-start">
                      <div className="bg-muted rounded-2xl rounded-tl-sm px-4 py-2.5 flex items-center gap-2 text-muted-foreground text-sm">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-primary" />
                        Thinking...
                      </div>
                    </div>
                  )}
                </div>
              </ScrollArea>
              <div className="border-t border-border p-3 shrink-0">
                <form onSubmit={handleChatSubmit} className="flex gap-2">
                  <Textarea
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder="Ask a question..."
                    className="min-h-[40px] max-h-[120px] flex-1 resize-none text-sm py-2 bg-background border-border"
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        handleChatSubmit(e);
                      }
                    }}
                  />
                  <Button
                    type="submit"
                    size="icon"
                    disabled={!chatInput.trim() || sendHelpMutation.isPending}
                    className="h-10 w-10 shrink-0 self-end"
                  >
                    <Send className="w-4 h-4" />
                  </Button>
                </form>
              </div>
            </div>
          )}

          {windowState === "normal" && (
            <>
              <div
                className="absolute top-0 bottom-0 right-0 w-1.5 cursor-ew-resize hover:bg-primary/20 transition-colors"
                onPointerDown={(e) => handleResizeStart(e, "right")}
              />
              <div
                className="absolute left-0 right-0 bottom-0 h-1.5 cursor-ns-resize hover:bg-primary/20 transition-colors"
                onPointerDown={(e) => handleResizeStart(e, "bottom")}
              />
              <div
                className="absolute bottom-0 right-0 w-4 h-4 cursor-nwse-resize"
                onPointerDown={(e) => handleResizeStart(e, "bottom-right")}
                style={{ background: "transparent" }}
              >
                <svg
                  width="10"
                  height="10"
                  viewBox="0 0 10 10"
                  className="absolute bottom-1 right-1 text-muted-foreground/40"
                >
                  <path d="M0 10 L10 0 M5 10 L10 5" stroke="currentColor" strokeWidth="1.5" />
                </svg>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}

export function defaultHelpGeometry(): HelpGeometry {
  return {
    pos: { x: 20, y: Math.max(0, window.innerHeight - DEFAULT_SIZE.h - 20) },
    size: DEFAULT_SIZE,
    windowState: "normal",
  };
}
