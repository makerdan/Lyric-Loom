import { Link } from "wouter";
import { useUser } from "@clerk/react";
import { Button } from "@/components/ui/button";

const LAST_UPDATED = "May 2026";

export default function PrivacyPage() {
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

      <main id="main-content" className="relative z-10 flex-1 max-w-3xl mx-auto w-full px-6 py-16">
        <div className="space-y-10">
          <div className="space-y-2">
            <h1 className="text-4xl font-bold tracking-tight">Privacy Policy</h1>
            <p className="text-sm text-muted-foreground">Last updated: {LAST_UPDATED}</p>
          </div>

          <div className="prose prose-invert prose-sm max-w-none space-y-8 text-muted-foreground">
            <section className="space-y-3">
              <h2 className="text-lg font-semibold text-foreground">1. Overview</h2>
              <p className="leading-relaxed">
                Lyric Loom ("we", "us", or "our") operates the Lyric Loom service available at{" "}
                <a href="https://lyricloom.replit.app" className="text-primary hover:underline">
                  lyricloom.replit.app
                </a>
                . This Privacy Policy explains what personal information we collect, how we use it,
                and what rights you have over your data. By using Lyric Loom you agree to the
                practices described here.
              </p>
            </section>

            <section className="space-y-3">
              <h2 className="text-lg font-semibold text-foreground">2. Information we collect</h2>
              <p className="leading-relaxed">
                <strong className="text-foreground">Account information.</strong> When you sign up,
                authentication is handled by{" "}
                <a
                  href="https://clerk.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary hover:underline"
                >
                  Clerk
                </a>
                . Clerk collects and stores your email address, name (if provided), and any OAuth
                profile data from the provider you choose (e.g. Google). We receive a user ID and
                basic profile fields from Clerk; we do not store your password.
              </p>
              <p className="leading-relaxed">
                <strong className="text-foreground">Song and session data.</strong> The lyrics,
                style tags, titles, and other content you create in the Studio are stored in our
                database so you can access them across sessions. This includes any chat messages
                sent to the AI.
              </p>
              <p className="leading-relaxed">
                <strong className="text-foreground">Knowledge Base documents.</strong> Files you
                upload to the Knowledge Base are stored in our object storage and indexed so the AI
                can reference them during generation.
              </p>
              <p className="leading-relaxed">
                <strong className="text-foreground">API keys (optional).</strong> If you choose to
                bring your own OpenAI or Poe API key to receive the BYOK discount, your key is
                stored encrypted in our database and is used only to make AI requests on your
                behalf. We never log or share your key.
              </p>
              <p className="leading-relaxed">
                <strong className="text-foreground">Billing information.</strong> Payments are
                processed by{" "}
                <a
                  href="https://stripe.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary hover:underline"
                >
                  Stripe
                </a>
                . We store your Stripe customer ID and subscription status; we do not store credit
                card numbers.
              </p>
              <p className="leading-relaxed">
                <strong className="text-foreground">Usage data.</strong> We collect basic
                server-side logs (request timestamps, route paths, error traces) to operate, debug,
                and improve the service. These logs do not include the content of your lyrics or AI
                conversations.
              </p>
            </section>

            <section className="space-y-3">
              <h2 className="text-lg font-semibold text-foreground">
                3. How we use your information
              </h2>
              <ul className="list-disc list-inside space-y-2 leading-relaxed">
                <li>To provide and operate the Lyric Loom service.</li>
                <li>To generate AI responses based on your prompts and Knowledge Base.</li>
                <li>To process payments and manage your subscription via Stripe.</li>
                <li>To send transactional emails (e.g. subscription confirmations) via Clerk.</li>
                <li>To debug errors and improve service performance.</li>
                <li>To enforce our Terms of Service.</li>
              </ul>
              <p className="leading-relaxed">
                We do not sell your personal information to third parties. We do not use your song
                content or AI conversations to train AI models.
              </p>
            </section>

            <section className="space-y-3">
              <h2 className="text-lg font-semibold text-foreground">
                4. Data storage and security
              </h2>
              <p className="leading-relaxed">
                Your data is stored on infrastructure hosted on{" "}
                <a
                  href="https://replit.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary hover:underline"
                >
                  Replit
                </a>{" "}
                (PostgreSQL database and object storage) located in the United States. We use HTTPS
                for all data in transit and encrypt sensitive fields (such as API keys) at rest.
              </p>
              <p className="leading-relaxed">
                No method of transmission over the internet is completely secure. While we take
                reasonable measures to protect your data, we cannot guarantee absolute security.
              </p>
            </section>

            <section className="space-y-3">
              <h2 className="text-lg font-semibold text-foreground">5. Data retention</h2>
              <p className="leading-relaxed">
                We retain your account data and song content for as long as your account is active.
                If you delete your account, we will delete or anonymise your personal information
                within 30 days, except where we are required to retain certain records for legal or
                financial compliance reasons (e.g. Stripe billing records).
              </p>
            </section>

            <section className="space-y-3">
              <h2 className="text-lg font-semibold text-foreground">6. Your rights</h2>
              <p className="leading-relaxed">
                Depending on your jurisdiction you may have the right to access, correct, export, or
                delete your personal data. To exercise any of these rights, contact us at{" "}
                <a href="mailto:privacy@lyricloom.app" className="text-primary hover:underline">
                  privacy@lyricloom.app
                </a>
                . We will respond within 30 days.
              </p>
              <p className="leading-relaxed">
                You can update your email address and connected accounts at any time through your
                Clerk account settings.
              </p>
            </section>

            <section className="space-y-3">
              <h2 className="text-lg font-semibold text-foreground">7. Third-party services</h2>
              <p className="leading-relaxed">
                We use the following third-party services, each governed by their own privacy
                policy:
              </p>
              <ul className="list-disc list-inside space-y-2 leading-relaxed">
                <li>
                  <a
                    href="https://clerk.com/privacy"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-primary hover:underline"
                  >
                    Clerk
                  </a>{" "}
                  — authentication and user management
                </li>
                <li>
                  <a
                    href="https://stripe.com/privacy"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-primary hover:underline"
                  >
                    Stripe
                  </a>{" "}
                  — payment processing
                </li>
                <li>
                  <a
                    href="https://replit.com/privacy"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-primary hover:underline"
                  >
                    Replit
                  </a>{" "}
                  — hosting infrastructure
                </li>
                <li>OpenAI / Poe — AI generation (only when you supply your own API key)</li>
              </ul>
            </section>

            <section className="space-y-3">
              <h2 className="text-lg font-semibold text-foreground">8. Changes to this policy</h2>
              <p className="leading-relaxed">
                We may update this Privacy Policy from time to time. When we do, we will revise the
                "Last updated" date at the top of this page. Continued use of Lyric Loom after
                changes are posted constitutes your acceptance of the revised policy.
              </p>
            </section>

            <section className="space-y-3">
              <h2 className="text-lg font-semibold text-foreground">9. Contact</h2>
              <p className="leading-relaxed">
                For any privacy-related questions or requests, email us at{" "}
                <a href="mailto:privacy@lyricloom.app" className="text-primary hover:underline">
                  privacy@lyricloom.app
                </a>
                . For general enquiries, visit our{" "}
                <Link href="/contact" className="text-primary hover:underline">
                  contact page
                </Link>
                .
              </p>
            </section>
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
