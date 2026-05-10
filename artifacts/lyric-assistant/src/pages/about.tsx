import { Link } from "wouter";
import { Music, Library, BookOpen, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useUser } from "@clerk/react";

export default function AboutPage() {
  const { isSignedIn } = useUser();

  return (
    <div className="min-h-[100dvh] bg-background text-foreground flex flex-col">
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[900px] h-[500px] bg-primary/5 rounded-full blur-[150px] pointer-events-none" />

      <header className="relative z-10 flex items-center justify-between px-8 py-5 border-b border-border">
        <Link href={isSignedIn ? "/studio" : "/"} className="flex items-center gap-2 text-primary">
          <img src="/lyre-icon.png" alt="Lyric Loom" className="w-9 h-9 object-contain" />
          <span className="font-bold tracking-tight text-2xl text-transparent bg-clip-text bg-gradient-to-r from-primary to-accent">
            Lyric Loom
          </span>
        </Link>
        <div className="flex items-center gap-3">
          {isSignedIn ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                if (window.history.length > 1) {
                  window.history.back();
                } else {
                  window.location.href = "/studio";
                }
              }}
            >
              Back to Lyric Loom
            </Button>
          ) : (
            <>
              <Button variant="ghost" size="sm" asChild>
                <Link href="/sign-in">Sign in</Link>
              </Button>
              <Button size="sm" asChild>
                <Link href="/sign-up">Get started</Link>
              </Button>
            </>
          )}
        </div>
      </header>

      <main
        id="main-content"
        className="relative z-10 flex-1 max-w-3xl mx-auto w-full px-6 py-16 space-y-16"
      >
        <div className="space-y-4">
          <h1 className="text-4xl md:text-5xl font-bold tracking-tight">
            About{" "}
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-primary to-accent">
              Lyric Loom
            </span>
          </h1>
          <p className="text-lg text-muted-foreground leading-relaxed">
            Lyric Loom is an AI-powered songwriting assistant built specifically for the{" "}
            <a
              href="https://suno.com"
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary hover:underline"
            >
              Suno AI music platform
            </a>
            . It generates complete, ready-to-use song packages — full lyrics, keyword style tags,
            and Suno style descriptions — so you spend less time wrestling with prompts and more
            time creating music.
          </p>
        </div>

        <div className="space-y-4">
          <h2 className="text-2xl font-bold tracking-tight">The problem we solve</h2>
          <p className="text-muted-foreground leading-relaxed">
            Suno is a remarkable music generation tool, but getting great results requires precisely
            structured style prompts, carefully formatted lyrics, and the right combination of genre
            keywords. Most songwriters spend more time figuring out the prompt syntax than they do
            writing the actual song.
          </p>
          <p className="text-muted-foreground leading-relaxed">
            Lyric Loom handles the technical side. Describe your idea — a genre, a mood, a lyrical
            theme, or just a feeling — and the AI produces a fully structured song package you can
            paste directly into Suno and get music playing within seconds.
          </p>
        </div>

        <div className="space-y-6">
          <h2 className="text-2xl font-bold tracking-tight">What's inside</h2>
          <div className="grid gap-6">
            {[
              {
                icon: Music,
                title: "Studio Session",
                description:
                  "A conversational AI studio where you describe your song idea and receive a complete package: title, full lyrics, keyword styles, and a Suno style description — all in one go. Refine any part of it in follow-up messages.",
              },
              {
                icon: Library,
                title: "Knowledge Base",
                description:
                  "Upload your own Suno prompting guides, genre reference sheets, or any other materials. The AI incorporates your documents when generating, so every output reflects your own creative style and domain knowledge.",
              },
              {
                icon: BookOpen,
                title: "Music Terms Database",
                description:
                  "A searchable library of 5,000+ musical keywords, genres, moods, and production terms — the same vocabulary the AI draws on when crafting your Suno prompts. Browse to discover new directions for your music.",
              },
            ].map((item) => (
              <div
                key={item.title}
                className="flex gap-4 p-5 rounded-2xl bg-card/50 border border-border"
              >
                <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center shrink-0 mt-0.5">
                  <item.icon className="w-5 h-5 text-primary" />
                </div>
                <div>
                  <h3 className="font-semibold mb-1">{item.title}</h3>
                  <p className="text-sm text-muted-foreground leading-relaxed">
                    {item.description}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-4">
          <h2 className="text-2xl font-bold tracking-tight">Who built this</h2>
          <p className="text-muted-foreground leading-relaxed">
            Lyric Loom was built by a small team of musicians and developers who got hooked on Suno
            and found themselves spending too much time on prompt engineering. We built the tool we
            wished existed — and then decided to share it.
          </p>
          <p className="text-muted-foreground leading-relaxed">
            If you have questions, feedback, or just want to say hello, reach out on the{" "}
            <Link href="/contact" className="text-primary hover:underline">
              contact page
            </Link>
            .
          </p>
        </div>

        <div className="pt-4">
          <Button size="lg" className="px-8 text-base h-12 shadow-lg shadow-primary/25" asChild>
            <Link href="/sign-up">
              Start creating free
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
