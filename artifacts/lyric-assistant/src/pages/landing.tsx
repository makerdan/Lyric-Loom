import { Link } from "wouter";
import { Sparkles, Music, Library, BookOpen, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";

export function LandingPage() {
  return (
    <div className="min-h-[100dvh] bg-background text-foreground flex flex-col">
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[900px] h-[500px] bg-primary/5 rounded-full blur-[150px] pointer-events-none" />
      <div className="absolute top-0 right-0 w-[400px] h-[400px] bg-accent/5 rounded-full blur-[120px] pointer-events-none" />

      <header className="relative z-10 flex items-center justify-between px-8 py-5 border-b border-border/50">
        <div className="flex items-center gap-2 text-primary">
          <img src="/lyre-icon.png" alt="Lyric Loom" className="w-7 h-7 object-contain" />
          <span className="font-bold tracking-tight text-xl">Lyric Loom</span>
        </div>
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" asChild>
            <Link href="/sign-in">Sign In</Link>
          </Button>
          <Button size="sm" asChild>
            <Link href="/sign-up">Get Started</Link>
          </Button>
        </div>
      </header>

      <main className="relative z-10 flex-1 flex flex-col items-center justify-center px-6 py-20 text-center">
        <div className="max-w-3xl mx-auto space-y-8">
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-primary/10 border border-primary/20 text-primary text-sm font-medium">
            <Sparkles className="w-4 h-4" />
            AI-Powered Music Creation
          </div>

          <h1 className="text-5xl md:text-7xl font-bold tracking-tight leading-tight">
            Write songs that{" "}
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-primary to-accent">
              sound perfect
            </span>{" "}
            on Suno
          </h1>

          <p className="text-xl text-muted-foreground max-w-2xl mx-auto leading-relaxed">
            Lyric Loom generates complete, ready-to-use song packages — lyrics, style tags, and
            descriptions — tuned specifically for the Suno AI music platform.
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
      </main>

      <footer className="relative z-10 border-t border-border/50 py-6 px-8 text-center text-sm text-muted-foreground">
        © {new Date().getFullYear()} Lyric Loom. Powered by AI.
      </footer>
    </div>
  );
}
