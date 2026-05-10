import { useState } from "react";
import { Link } from "wouter";
import {
  Music,
  Library,
  BookOpen,
  ArrowRight,
  FileText,
  Wand2,
  Copy,
  FolderOpen,
  Lightbulb,
  GitBranch,
  Bot,
  ScanSearch,
  Download,
  ChevronDown,
  Key,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const FAQ_ITEMS = [
  {
    q: "Do I need a Suno account to use Lyric Loom?",
    a: "No. Lyric Loom is a full songwriting workspace. You can write, store, and version-control your lyrics without ever using Suno. Suno export is an optional final step when you want to turn your lyrics into music.",
  },
  {
    q: "Is this just ChatGPT with a pretty interface?",
    a: "No. The AI is trained specifically on songwriting and Suno's prompt format. It understands Suno style tags, section markers, syllable flow, and Suno's quirks. A general-purpose AI assistant doesn't know any of that.",
  },
  {
    q: "What is the Help AI and how is it different from the Studio?",
    a: "The Studio generates songs — you describe an idea and it returns lyrics, keyword styles, and a style description. The Help AI is a separate trained assistant that answers questions about using the app, Suno prompting techniques, and songwriting craft.",
  },
  {
    q: "What's included in the free plan?",
    a: "The free plan lets you write and save songs, use the Studio, browse the Music Terms database, and access the Help AI. See the pricing page for what's unlocked on paid tiers.",
  },
  {
    q: 'What does "Bring Your Own Key" (BYOK) mean?',
    a: "You can connect your own OpenAI, Anthropic, or other AI provider key. When you do, you use your own AI credits and qualify for a discounted subscription price — up to $8/mo off on the Pro plan.",
  },
  {
    q: "How does version control work?",
    a: 'Every song can have multiple branches — for example "Main," "Alt Chorus," or "Darker Version." Each branch stores a full snapshot history so you can restore any earlier draft at any time. Nothing is ever overwritten.',
  },
  {
    q: "What are keyword styles and style descriptions?",
    a: 'These are Suno-specific output fields. Keyword styles go into Suno\'s Style box (e.g., "dark folk, fingerpicked guitar, breathy vocals"). The style description is a longer natural-language prompt. Lyric Loom generates both automatically alongside the lyrics.',
  },
  {
    q: "Can I upload my own reference material?",
    a: "Yes. The Knowledge Base lets you upload your own Suno prompting guides, genre reference sheets, or personal writing notes. The AI draws on these documents to tailor its output to your style and preferences.",
  },
  {
    q: "Does Lyric Loom save my work automatically?",
    a: "Yes. Studio sessions autosave as you work. You can also create named snapshots at any point for a clean restore point, and use branches to keep alternate versions of any song.",
  },
  {
    q: "Is Lyric Loom only for Suno creators?",
    a: "No. It's built for any songwriter who wants AI help writing lyrics, organizing their catalog, and refining their craft. Suno export is there when you want it — but the workspace stands on its own as a lyric writing and storage tool.",
  },
];

const WORKSPACE_FEATURES = [
  {
    icon: FolderOpen,
    title: "Lyrics storage & organization",
    description:
      "Every song you write is saved and searchable. Organize your catalog into folders so your lyrics are always findable, not buried in chat history.",
  },
  {
    icon: Lightbulb,
    title: "Idea capture with autosave",
    description:
      "Studio sessions save as you go. Start a rough idea, close the tab, come back later — your work is right where you left it.",
  },
  {
    icon: GitBranch,
    title: "Branching lyric version control",
    description:
      "Keep every variation of a song. Create branches for alternate choruses or darker moods, and restore any snapshot with one click.",
  },
  {
    icon: Bot,
    title: "Trained Help AI",
    description:
      "A songwriting assistant that knows Lyric Loom and Suno inside out. Ask it about prompting techniques, app features, or songwriting craft.",
  },
  {
    icon: ScanSearch,
    title: "Lyric Lens analysis tools",
    description:
      "Deconstruct any song's structure, generate rhyme alternatives with RhymeSmith, or spin up variants of any line with Variant Forge.",
  },
  {
    icon: Download,
    title: "Suno-ready export",
    description:
      "Every generated song comes with lyrics, Suno keyword styles, and a style description — structured and ready to paste directly into Suno.",
  },
];

function FaqItem({
  q,
  a,
  open,
  onToggle,
}: {
  q: string;
  a: string;
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="border-b border-border last:border-0">
      <button
        type="button"
        onClick={onToggle}
        className="w-full flex items-center justify-between gap-4 py-5 text-left text-sm font-medium hover:text-primary transition-colors"
        aria-expanded={open}
      >
        <span>{q}</span>
        <ChevronDown
          className={cn(
            "w-4 h-4 shrink-0 text-muted-foreground transition-transform duration-200",
            open && "rotate-180",
          )}
        />
      </button>
      {open && <p className="pb-5 text-sm text-muted-foreground leading-relaxed">{a}</p>}
    </div>
  );
}

export function LandingPage() {
  const [openFaq, setOpenFaq] = useState<number | null>(null);

  return (
    <div className="min-h-[100dvh] bg-background text-foreground flex flex-col">
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[900px] h-[500px] bg-primary/5 rounded-full blur-[150px] pointer-events-none" />
      <div className="absolute top-0 right-0 w-[400px] h-[400px] bg-accent/5 rounded-full blur-[120px] pointer-events-none" />

      <header className="relative z-10 flex items-center justify-between px-8 py-5 border-b border-border">
        <div className="flex items-center gap-2 text-primary">
          <img src="/lyre-icon.png" alt="Lyric Loom" className="w-10 h-10 object-contain" />
          <span className="font-bold tracking-tight text-[2.5rem] text-transparent bg-clip-text bg-gradient-to-r from-primary to-accent">
            Lyric Loom
          </span>
        </div>
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" className="text-[1.125rem] h-auto px-4 py-2" asChild>
            <Link href="/pricing">Pricing</Link>
          </Button>
          <Button variant="ghost" size="sm" className="text-[1.125rem] h-auto px-4 py-2" asChild>
            <Link href="/sign-in">Sign In</Link>
          </Button>
          <Button size="sm" className="text-[1.125rem] h-auto px-4 py-2" asChild>
            <Link href="/sign-up">Get Started</Link>
          </Button>
        </div>
      </header>

      <main
        id="main-content"
        className="relative z-10 flex-1 flex flex-col items-center justify-center px-6 py-20 text-center"
      >
        {/* Hero */}
        <div className="max-w-3xl mx-auto space-y-8">
          <div className="flex justify-center mb-[-5rem] -mt-24">
            <img
              src="/lyre-icon.png"
              alt="Lyric Loom"
              className="w-[40rem] h-[40rem] object-contain select-none"
              style={{ filter: "drop-shadow(0 0 80px rgba(139, 92, 246, 0.55))" }}
            />
          </div>

          <h1 className="relative z-10 text-5xl md:text-7xl font-bold tracking-tight leading-tight">
            Write songs that{" "}
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-primary to-accent">
              sound perfect
            </span>{" "}
            on Suno
          </h1>

          <p className="text-xl text-muted-foreground max-w-2xl mx-auto leading-relaxed">
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-primary to-accent font-semibold">
              Lyric Loom
            </span>{" "}
            is an AI lyric writer and songwriting workspace — write and store lyrics, keep every
            version, then export complete Suno-ready packages with style tags and prompts in
            seconds.
          </p>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
            <Button size="lg" className="px-8 text-base h-12 shadow-lg shadow-primary/25" asChild>
              <Link href="/sign-up">
                Start Creating Free
                <ArrowRight className="w-4 h-4 ml-2" />
              </Link>
            </Button>
            <Button size="lg" variant="outline" className="px-8 text-base h-12" asChild>
              <Link href="/sign-in">Sign In</Link>
            </Button>
          </div>

          {/* BYOK hook */}
          <p className="text-xs text-muted-foreground flex items-center justify-center gap-1.5">
            <Key className="w-3.5 h-3.5 shrink-0" />
            Have your own OpenAI or Anthropic key?{" "}
            <Link href="/pricing" className="text-primary hover:underline">
              Save up to $8/mo on paid plans.
            </Link>
          </p>
        </div>

        {/* Feature cards */}
        <div className="mt-24 max-w-4xl mx-auto w-full">
          <h2 className="text-2xl font-bold tracking-tight text-center mb-3">
            Your AI lyric writer, trained for Suno
          </h2>
          <p className="text-muted-foreground text-center mb-10 max-w-xl mx-auto">
            Every output is structured for the Suno AI music platform — not generic AI copy.
          </p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[
              {
                icon: Music,
                title: "Studio Session",
                description:
                  "Describe your song idea and get a complete, Suno-ready package — title, full lyrics, keyword styles, and a style description — all in one conversation. Refine any part with follow-ups.",
              },
              {
                icon: Library,
                title: "Knowledge Base",
                description:
                  "Teach the AI your personal style by uploading your own Suno guides, genre references, or writing notes. Every generated song reflects your materials, not just generic defaults.",
              },
              {
                icon: BookOpen,
                title: "Music Terms",
                description:
                  "5,000+ genre keywords, moods, and production terms ready to search. Precise Suno style tags start here — browse to find the exact vocabulary that shapes your sound.",
              },
            ].map((feature) => (
              <div
                key={feature.title}
                className="p-6 rounded-2xl bg-card/50 border border-border hover:border-primary/30 transition-colors text-left"
              >
                <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center mb-4">
                  <feature.icon className="w-5 h-5 text-primary" />
                </div>
                <h3 className="font-semibold text-lg mb-2">{feature.title}</h3>
                <p className="text-muted-foreground text-sm leading-relaxed">
                  {feature.description}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* Full songwriter's workspace */}
        <div className="mt-24 max-w-4xl mx-auto w-full">
          <div className="text-center mb-10 space-y-3">
            <h2 className="text-3xl font-bold tracking-tight">Everything a songwriter needs</h2>
            <p className="text-muted-foreground max-w-2xl mx-auto">
              Whether you write for Suno or just want to store and refine lyrics, Lyric Loom is a
              full songwriting tool — not just a prompt generator.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 text-left">
            {WORKSPACE_FEATURES.map((item) => (
              <div
                key={item.title}
                className="flex gap-4 p-5 rounded-2xl bg-card/40 border border-border hover:border-primary/20 transition-colors"
              >
                <div className="w-9 h-9 rounded-xl bg-primary/10 flex items-center justify-center shrink-0 mt-0.5">
                  <item.icon className="w-4 h-4 text-primary" />
                </div>
                <div>
                  <h3 className="font-semibold text-sm mb-1">{item.title}</h3>
                  <p className="text-muted-foreground text-sm leading-relaxed">
                    {item.description}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* How it works */}
        <div className="mt-24 max-w-3xl mx-auto w-full text-center space-y-12">
          <div className="space-y-3">
            <h2 className="text-3xl font-bold tracking-tight">How it works</h2>
            <p className="text-muted-foreground">
              From idea to Suno lyrics and style prompt in three steps — no prompt engineering
              required.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-8">
            {[
              {
                icon: FileText,
                step: "1",
                title: "Describe",
                description:
                  "Tell the AI your vibe, genre, mood, or lyrical theme — as a sentence or a few keywords.",
              },
              {
                icon: Wand2,
                step: "2",
                title: "Generate",
                description:
                  "Get a complete AI lyric package: song title, full lyrics, Suno keyword styles, and a style description.",
              },
              {
                icon: Copy,
                step: "3",
                title: "Copy to Suno",
                description:
                  "Paste your Suno prompts and lyrics directly into Suno and create music immediately.",
              },
            ].map((s) => (
              <div key={s.step} className="flex flex-col items-center gap-4 text-center">
                <div className="relative">
                  <div className="w-12 h-12 rounded-2xl bg-primary/10 border border-primary/20 flex items-center justify-center">
                    <s.icon className="w-5 h-5 text-primary" />
                  </div>
                  <span className="absolute -top-2 -right-2 w-5 h-5 rounded-full bg-primary text-primary-foreground text-xs font-bold flex items-center justify-center">
                    {s.step}
                  </span>
                </div>
                <h3 className="font-semibold text-base">{s.title}</h3>
                <p className="text-muted-foreground text-sm leading-relaxed">{s.description}</p>
              </div>
            ))}
          </div>

          <div className="space-y-3">
            <Button size="lg" className="px-8 text-base h-12 shadow-lg shadow-primary/25" asChild>
              <Link href="/sign-up">
                Start Creating Free
                <ArrowRight className="w-4 h-4 ml-2" />
              </Link>
            </Button>
            <p className="text-xs text-muted-foreground flex items-center justify-center gap-1.5">
              <Key className="w-3.5 h-3.5 shrink-0" />
              Have your own OpenAI or Anthropic key?{" "}
              <Link href="/pricing" className="text-primary hover:underline">
                Save up to $8/mo on paid plans.
              </Link>
            </p>
          </div>
        </div>

        {/* FAQ */}
        <div className="mt-24 max-w-3xl mx-auto w-full text-left">
          <div className="text-center mb-10 space-y-2">
            <h2 className="text-3xl font-bold tracking-tight">Frequently asked questions</h2>
            <p className="text-muted-foreground">
              Everything you need to know about the AI songwriting tool.
            </p>
          </div>
          <div className="rounded-2xl bg-card/40 border border-border px-6">
            {FAQ_ITEMS.map((item, i) => (
              <FaqItem
                key={i}
                q={item.q}
                a={item.a}
                open={openFaq === i}
                onToggle={() => setOpenFaq(openFaq === i ? null : i)}
              />
            ))}
          </div>
        </div>
      </main>

      <footer className="relative z-10 border-t border-border py-6 px-8 text-sm text-muted-foreground">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <span>© {new Date().getFullYear()} Lyric Loom. Powered by AI.</span>
          <nav className="flex items-center gap-4 flex-wrap justify-center">
            <Link href="/about" className="hover:text-foreground transition-colors">
              About
            </Link>
            <Link href="/pricing" className="hover:text-foreground transition-colors">
              Pricing
            </Link>
            <Link href="/contact" className="hover:text-foreground transition-colors">
              Contact
            </Link>
            <Link href="/privacy" className="hover:text-foreground transition-colors">
              Privacy
            </Link>
            <Link href="/terms" className="hover:text-foreground transition-colors">
              Terms
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}

export default LandingPage;
