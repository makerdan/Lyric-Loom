import {
  Microscope,
  Sparkles,
  Layers,
  Wrench,
  Network,
  Music2,
  Shuffle,
  TrendingUp,
  Activity,
  LayoutDashboard,
  Volume2,
  History,
  Library,
  Lightbulb,
  Terminal,
  FileDown,
  Palette,
  LifeBuoy,
  BarChart2,
  Zap,
} from "lucide-react";

const features = [
  {
    icon: Sparkles,
    title: "AI Song Generation",
    body: "Describe a mood, a memory, or a single raw feeling and watch LyricLens AI shape it into a complete song. Choose your genre, set the emotional temperature, and let the engine draft verses, pre-choruses, choruses, and bridges that actually sound like you — not a committee.",
  },
  {
    icon: Layers,
    title: "Section-Based Editor",
    body: "Every great song is architecture. The section-based editor lets you isolate any block — verse, chorus, bridge, hook — and rewrite, regenerate, or restructure it without touching the rest. Move sections by dragging, collapse what you don't need right now, and keep your creative headspace clean.",
  },
  {
    icon: Wrench,
    title: "Deconstructor",
    body: "Paste in any song and the Deconstructor breaks it apart at the seams. It surfaces the rhyme scheme, maps the syllable flow, tags repeated motifs, and flags the melodic anchor phrases. Use it to reverse-engineer what makes your favourite track work — then steal the formula, not the words.",
  },
  {
    icon: Network,
    title: "Connection Map",
    body: "Ideas connect in ways your conscious mind can't always trace. The Connection Map builds a living graph of every theme, image, and emotional note inside your project. Spot the through-lines, find the gaps, and discover the hidden metaphor that ties every section together.",
  },
  {
    icon: Music2,
    title: "RhymeSmith",
    body: "Far beyond a basic rhyme dictionary, RhymeSmith understands phonemic families, near-rhymes, and stress-pattern matching. Search by sound, by syllable count, or by semantic field. Whether you need a perfect end-rhyme or a subtle internal echo, RhymeSmith surfaces options that feel earned rather than convenient.",
  },
  {
    icon: Shuffle,
    title: "Variant Forge",
    body: "Never settle for the first draft. Variant Forge generates multiple takes on any single line or section at once, each pulling from a slightly different tonal angle. Compare them side-by-side, mix and match the best phrases, and build something better than any single version could have been alone.",
  },
  {
    icon: TrendingUp,
    title: "Evolve",
    body: "Feed Evolve a weak line and it pushes it forward — stronger verb choices, tighter metre, richer imagery — step by step. Each iteration explains what changed and why, so you're not just getting a better line, you're learning the craft behind it.",
  },
  {
    icon: Activity,
    title: "Flow Analysis",
    body: "Syllable counts, stress patterns, and rhythmic density visualised in real time as you write. Flow Analysis highlights where your lines breathe naturally and where they stumble. Sync your lyrics to a BPM grid to feel exactly how each phrase will land when the track is playing.",
  },
  {
    icon: LayoutDashboard,
    title: "Dashboard",
    body: "Your creative command centre. The Dashboard surfaces every active project, tracks recent edits, flags sections marked for revision, and shows your generation history at a glance. Start your session knowing exactly where you left off and what needs attention.",
  },
  {
    icon: Volume2,
    title: "Read-Aloud",
    body: "Lyrics live or die in the throat. Read-Aloud renders any section in natural-sounding speech so you can close your eyes and hear the cadence without playing an instrument. Catch the awkward consonant cluster, the line that runs too long, or the chorus that doesn't land — before you ever record.",
  },
  {
    icon: History,
    title: "Version Control",
    body: "Every meaningful edit creates a checkpoint. Roll back a single section to any prior state, compare two versions of a chorus side-by-side, or branch your song into an alternate direction without losing the original. Your creative history is safe, searchable, and always reversible.",
  },
  {
    icon: Library,
    title: "Song Library",
    body: "All your work, organised and searchable. Filter by genre, mood, completion status, or date. Tag songs for a particular project or artist pitch. The Song Library keeps your catalogue structured so the right piece surfaces the moment you need it — even years later.",
  },
  {
    icon: Lightbulb,
    title: "Suggest Section",
    body: "Stuck on what comes next? Suggest Section reads your current song structure and the emotional arc you've established, then proposes the next logical block — complete with a working draft, tonal justification, and structural notes. A collaborator that never has writer's block.",
  },
  {
    icon: Terminal,
    title: "Command Palette",
    body: "Power users move at the speed of thought. The Command Palette puts every action — generate, evolve, deconstruct, navigate, format, export — a single keystroke away. Type what you want and it happens, no menus required.",
  },
  {
    icon: FileDown,
    title: "Export & Import",
    body: "Send your finished lyrics anywhere. Export as plain text, formatted PDF, or structured JSON for DAW integration. Import existing drafts from any plain-text source and pick up right where your analogue process left off. Your work is always yours to take.",
  },
  {
    icon: Palette,
    title: "Design & Experience",
    body: "A writing environment should disappear into your process. Choose from carefully tuned colour themes, adjust typography scale, switch to a distraction-free focus mode, and configure the sidebar exactly how you like it. LyricLens adapts to the way you think, not the other way around.",
  },
  {
    icon: LifeBuoy,
    title: "Help Center",
    body: "Contextual guidance built into every corner of the app. The Help Center surfaces relevant documentation, keyboard shortcut references, and video walkthroughs exactly when you need them — without making you leave the page you're working on.",
  },
  {
    icon: BarChart2,
    title: "Stats Bar",
    body: "Real-time metrics live at the bottom of every session: word count, unique rhyme density, average syllables per line, and readability score. Glance down for an instant read on whether your current section matches the complexity target you set at the top of the session.",
  },
  {
    icon: Zap,
    title: "Poe Platform",
    body: "LyricLens AI is available as a Poe bot, bringing the full generation and editing engine directly into your existing Poe workflow. Chat your way through a draft, iterate in plain conversation, and publish finished sections back to your Song Library without ever switching tabs.",
  },
];

export function LyricLensPage() {
  return (
    <div className="flex flex-col h-full overflow-y-auto bg-background">
      <div className="max-w-5xl mx-auto w-full px-6 py-10 space-y-16">
        {/* Page header */}
        <div className="flex items-center gap-3">
          <Microscope className="w-6 h-6 text-primary flex-shrink-0" />
          <h1 className="text-3xl font-bold tracking-tight">Lyric Lens</h1>
        </div>

        {/* Hero */}
        <section className="relative rounded-2xl overflow-hidden border border-white/10 bg-white/[0.04] backdrop-blur-md p-10 md:p-14">
          <div
            className="absolute inset-0 pointer-events-none"
            style={{
              background:
                "radial-gradient(ellipse 80% 60% at 50% 0%, hsl(250 100% 65% / 0.18) 0%, transparent 70%)",
            }}
          />
          <div className="relative space-y-5 max-w-3xl">
            <p className="text-xs font-semibold uppercase tracking-widest text-primary">
              Introducing
            </p>
            <h2
              className="text-4xl md:text-5xl font-extrabold leading-tight tracking-tight"
              style={{
                background: "linear-gradient(135deg, hsl(0 0% 98%) 30%, hsl(280 100% 75%) 100%)",
                WebkitBackgroundClip: "text",
                WebkitTextFillColor: "transparent",
              }}
            >
              LyricLens AI
            </h2>
            <p className="text-muted-foreground text-lg leading-relaxed max-w-2xl">
              LyricLens AI is a studio-grade songwriting environment built for artists who refuse to
              settle. It pairs a powerful language model with deep music-theory awareness and a
              distraction-free interface — so every session moves you closer to the song you heard
              in your head, not a compromise you settled for at 2 a.m. Every feature below is
              designed around a single belief: the tool should accelerate your instincts, not
              replace them.
            </p>
          </div>
        </section>

        {/* Feature grid */}
        <section className="space-y-6">
          <h3 className="text-sm font-semibold uppercase tracking-widest text-muted-foreground">
            Everything inside
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {features.map(({ icon: Icon, title, body }) => (
              <div
                key={title}
                className="group flex flex-col gap-4 rounded-xl border border-white/10 bg-white/[0.04] backdrop-blur-sm p-6 transition-colors duration-200 hover:border-primary/40 hover:bg-white/[0.07]"
              >
                <div className="flex items-center gap-3">
                  <span className="flex items-center justify-center w-9 h-9 rounded-lg bg-primary/15 border border-primary/25 text-primary flex-shrink-0">
                    <Icon className="w-4 h-4" />
                  </span>
                  <h4 className="font-semibold text-base leading-snug">{title}</h4>
                </div>
                <p className="text-muted-foreground text-sm leading-relaxed max-w-prose">{body}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Closing tagline */}
        <section className="text-center py-16 space-y-4">
          <div className="w-16 h-px bg-gradient-to-r from-transparent via-primary/60 to-transparent mx-auto" />
          <p
            className="text-2xl md:text-3xl font-bold italic leading-snug"
            style={{
              background: "linear-gradient(135deg, hsl(250 100% 75%) 0%, hsl(280 100% 70%) 100%)",
              WebkitBackgroundClip: "text",
              WebkitTextFillColor: "transparent",
            }}
          >
            "Because great lyrics are built one brave choice at a time."
          </p>
          <div className="w-16 h-px bg-gradient-to-r from-transparent via-primary/60 to-transparent mx-auto" />
        </section>
      </div>
    </div>
  );
}

export default LyricLensPage;
