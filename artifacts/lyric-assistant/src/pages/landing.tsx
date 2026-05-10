import { Link } from "wouter";
import { Music, Library, BookOpen, ArrowRight, FileText, Wand2, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";

export function LandingPage() {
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
            generates complete, ready-to-use song packages — lyrics, style tags, and descriptions —
            tuned specifically for the Suno AI music platform.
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
        </div>

        <div className="mt-24 max-w-4xl mx-auto w-full">
          <h2 className="text-2xl font-bold tracking-tight text-center mb-10">Features</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[
              {
                icon: Music,
                title: "Studio Session",
                description:
                  "Chat with the AI to generate song titles, full lyrics, keyword styles, and style descriptions in one go.",
              },
              {
                icon: Library,
                title: "Knowledge Base",
                description:
                  "Upload your own Suno prompting guides and reference materials to customize the AI's output.",
              },
              {
                icon: BookOpen,
                title: "Music Terms",
                description:
                  "Browse thousands of genre keywords, styles, and production terms the AI uses to craft precise prompts.",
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

        {/* How it works */}
        <div className="mt-24 max-w-3xl mx-auto w-full text-center space-y-12">
          <div className="space-y-3">
            <h2 className="text-3xl font-bold tracking-tight">How it works</h2>
            <p className="text-muted-foreground">
              From idea to Suno-ready song package in three steps.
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
                  "Lyric Loom produces a full song package: title, lyrics, keyword styles, and a Suno style description.",
              },
              {
                icon: Copy,
                step: "3",
                title: "Copy to Suno",
                description:
                  "Paste your style prompt and lyrics directly into Suno and create music immediately.",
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

          <Button size="lg" className="px-8 text-base h-12 shadow-lg shadow-primary/25" asChild>
            <Link href="/sign-up">
              Start Creating Free
              <ArrowRight className="w-4 h-4 ml-2" />
            </Link>
          </Button>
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
