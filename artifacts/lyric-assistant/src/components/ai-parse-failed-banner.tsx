import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AI_PARSE_FAILED_MESSAGE } from "@/lib/ai-error";

interface AiParseFailedBannerProps {
  onRetry: () => void;
  /** Optional className applied to the outer wrapper. */
  className?: string;
  /** Optional `data-testid` for unit tests. */
  testId?: string;
}

/**
 * Inline banner shown when an AI route returns the structured
 * `502 ai_parse_failed` response. Displays a friendly fixed message
 * (never the raw server `detail` string) and a one-click retry.
 */
export function AiParseFailedBanner({
  onRetry,
  className,
  testId = "ai-parse-failed-banner",
}: AiParseFailedBannerProps) {
  return (
    <div
      data-testid={testId}
      role="alert"
      className={`rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2.5 text-sm text-amber-200 space-y-2 ${className ?? ""}`}
    >
      <div className="flex items-start gap-2">
        <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
        <p className="leading-snug">{AI_PARSE_FAILED_MESSAGE}</p>
      </div>
      <Button
        size="sm"
        variant="outline"
        className="h-7 text-xs w-full border-amber-500/40 hover:bg-amber-500/20"
        onClick={onRetry}
      >
        Retry
      </Button>
    </div>
  );
}
