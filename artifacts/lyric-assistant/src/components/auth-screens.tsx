import { Loader2, WifiOff } from "lucide-react";

/* ------------------------------------------------------------------ */
/* SplashScreen — shown while Clerk is initializing                     */
/* ------------------------------------------------------------------ */

export function SplashScreen({ fading = false }: { fading?: boolean }) {
  return (
    <div
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center gap-5 bg-[hsl(240_10%_6%)] transition-opacity duration-300 ${fading ? "pointer-events-none opacity-0" : "opacity-100"}`}
      role="status"
      aria-label="Loading Lyric Loom"
      aria-hidden={fading || undefined}
    >
      <div className="relative">
        <img
          src="/lyre-icon.png"
          alt=""
          aria-hidden="true"
          className="h-16 w-16 rounded-2xl shadow-lg shadow-black/40 animate-splash-pulse"
        />
        <Loader2
          className="absolute -bottom-2 -right-2 h-5 w-5 animate-spin text-[hsl(250_100%_65%)]"
          aria-hidden="true"
        />
      </div>
      <div className="flex flex-col items-center gap-1">
        <span className="text-lg font-bold tracking-tight text-white">Lyric Loom</span>
        <span className="text-xs text-[hsl(240_5%_55%)]">Loading…</span>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* AuthErrorScreen — shown when Clerk key is missing or invalid         */
/* ------------------------------------------------------------------ */

export function AuthErrorScreen() {
  return (
    <div
      className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-5 bg-[hsl(240_10%_6%)]"
      role="alert"
    >
      <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[hsl(240_10%_12%)] ring-1 ring-[hsl(240_10%_18%)]">
        <WifiOff className="h-6 w-6 text-[hsl(240_5%_55%)]" aria-hidden="true" />
      </div>
      <div className="flex max-w-xs flex-col items-center gap-1.5 text-center">
        <span className="text-base font-semibold text-white">Unable to connect</span>
        <span className="text-sm text-[hsl(240_5%_55%)]">
          Authentication could not be configured. Please refresh the page to try again.
        </span>
      </div>
      <button
        onClick={() => window.location.reload()}
        className="rounded-lg bg-[hsl(250_100%_65%)] px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-[hsl(250_100%_55%)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(250_100%_65%)] focus-visible:ring-offset-2 focus-visible:ring-offset-[hsl(240_10%_6%)]"
      >
        Retry
      </button>
    </div>
  );
}
