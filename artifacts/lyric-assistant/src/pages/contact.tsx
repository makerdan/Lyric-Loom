import { Link } from "wouter";
import { Mail, MessageSquare, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useUser } from "@clerk/react";

export default function ContactPage() {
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
        className="relative z-10 flex-1 max-w-3xl mx-auto w-full px-6 py-16 space-y-12"
      >
        <div className="space-y-4">
          <h1 className="text-4xl md:text-5xl font-bold tracking-tight">
            Get in{" "}
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-primary to-accent">
              touch
            </span>
          </h1>
          <p className="text-lg text-muted-foreground leading-relaxed">
            Have a question, found a bug, or want to share feedback? We read every message and
            typically respond within one business day.
          </p>
        </div>

        <div className="grid gap-6">
          <div className="flex gap-4 p-6 rounded-2xl bg-card/50 border border-border">
            <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center shrink-0 mt-0.5">
              <Mail className="w-5 h-5 text-primary" />
            </div>
            <div className="space-y-1">
              <h2 className="font-semibold">Email us</h2>
              <p className="text-sm text-muted-foreground">
                For support, billing questions, or anything else:
              </p>
              <a
                href="mailto:hello@lyricloom.app"
                className="text-primary hover:underline font-medium text-sm"
              >
                hello@lyricloom.app
              </a>
            </div>
          </div>

          <div className="flex gap-4 p-6 rounded-2xl bg-card/50 border border-border">
            <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center shrink-0 mt-0.5">
              <MessageSquare className="w-5 h-5 text-primary" />
            </div>
            <div className="space-y-1">
              <h2 className="font-semibold">Privacy requests</h2>
              <p className="text-sm text-muted-foreground">
                To request deletion of your account and data, or for any privacy-related enquiry,
                email:
              </p>
              <a
                href="mailto:privacy@lyricloom.app"
                className="text-primary hover:underline font-medium text-sm"
              >
                privacy@lyricloom.app
              </a>
            </div>
          </div>
        </div>

        <div className="space-y-3 text-sm text-muted-foreground">
          <p>
            Looking for pricing information?{" "}
            <Link href="/pricing" className="text-primary hover:underline">
              View our plans
            </Link>
            .
          </p>
          <p>
            Want to understand how we handle your data?{" "}
            <Link href="/privacy" className="text-primary hover:underline">
              Read our Privacy Policy
            </Link>
            .
          </p>
          <p>
            Have a billing or subscription question?{" "}
            <Link href="/terms" className="text-primary hover:underline">
              See our Terms of Service
            </Link>
            .
          </p>
        </div>

        <div>
          <Button size="lg" className="px-8 text-base h-12 shadow-lg shadow-primary/25" asChild>
            <Link href="/sign-up">
              Try Lyric Loom free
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
