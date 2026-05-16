import { AlertCircle, ArrowRight, X } from "lucide-react";
import { Link } from "wouter";
import type { QuotaExceededDetail } from "@/lib/ai-error";

interface QuotaExceededBannerProps {
  detail: QuotaExceededDetail;
  onDismiss?: () => void;
  /** Optional className applied to the outer wrapper. */
  className?: string;
  /** data-testid for unit tests. */
  testId?: string;
}

/**
 * Inline amber banner shown when any AI route returns HTTP 402
 * `{ code: "quota_exceeded" }`.  Displays the monthly limit count and
 * a link to /pricing so the user has a clear upgrade path.
 *
 * Mirrors the inline nudge in lyric-coach.tsx but is extracted so every
 * AI-gated feature (Rhyme Smith, Style Discovery, Evolve, Lyric Explainer,
 * Variant Forge) can reuse the same look-and-feel without duplicating JSX.
 */
export function QuotaExceededBanner({
  detail,
  onDismiss,
  className,
  testId = "quota-exceeded-banner",
}: QuotaExceededBannerProps) {
  return (
    <div
      role="alert"
      data-testid={testId}
      className={`flex items-start gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 ${className ?? ""}`}
    >
      <AlertCircle
        className="h-4 w-4 shrink-0 mt-0.5 text-amber-500 dark:text-amber-400"
        aria-hidden="true"
      />
      <div className="flex-1 space-y-1 min-w-0">
        <p className="text-sm font-medium text-amber-700 dark:text-amber-300 select-text">
          Monthly limit reached
        </p>
        <p className="text-xs text-amber-700/80 dark:text-amber-400/80 leading-relaxed select-text">
          {detail.limit != null
            ? `You've used all ${detail.limit} AI rewrites included in your plan this month.`
            : "You've used all AI rewrites included in your plan this month."}{" "}
          Upgrade to unlock more.
        </p>
        <Link
          href="/pricing"
          className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 dark:text-amber-300 underline underline-offset-2 hover:text-amber-900 dark:hover:text-amber-200 transition-colors"
        >
          View pricing
          <ArrowRight className="h-3 w-3" aria-hidden="true" />
        </Link>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss quota limit notice"
          className="shrink-0 text-amber-500/60 hover:text-amber-600 dark:hover:text-amber-300 transition-colors"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}
