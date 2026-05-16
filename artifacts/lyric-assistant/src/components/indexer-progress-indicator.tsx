/**
 * IndexerProgressIndicator
 *
 * A small, unobtrusive sidebar widget that surfaces the background tag /
 * embedding indexer's progress while it catches up on stale songs.
 *
 * Behaviour:
 *   - Polls GET /api/indexer/status every 2s while a worker pass is actively
 *     running, every 5s when only stale songs remain (pass not yet started),
 *     and falls back to a 30s heartbeat when fully idle.
 *   - Stops polling once the library is fully indexed and the worker is
 *     idle — the component then renders nothing, so it costs zero pixels
 *     and zero requests in the steady state.
 *   - Designed for the sidebar footer; respects the collapsed-rail state
 *     by collapsing into a single spinner with a tooltip.
 *   - Computes a rolling throughput ETA and surfaces it next to the
 *     progress bar once the estimate is stable.
 */

import { useRef, useEffect } from "react";
import { useGetIndexerStatus, getGetIndexerStatusQueryKey } from "@workspace/api-client-react";
import { Loader2 } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { computeEta, pushSample, type IndexerSample } from "@/lib/indexer-eta";
import { useCompletionHold } from "@/hooks/use-completion-hold";

/** Poll interval while a worker pass is actively running. */
const RUNNING_POLL_MS = 2000;
/** Poll interval when stale songs exist but no pass is running yet. */
const STALE_POLL_MS = 5000;
/** Slow heartbeat when the library is fully up-to-date. */
const IDLE_POLL_MS = 30000;

interface IndexerProgressIndicatorProps {
  collapsed?: boolean;
}

/**
 * Maintain a rolling sample window and derive an ETA string from it.
 * Returns null when the estimate is unavailable or too noisy to show.
 */
function useEta(stale: number, running: boolean): string | null {
  const samplesRef = useRef<IndexerSample[]>([]);

  useEffect(() => {
    samplesRef.current = pushSample(samplesRef.current, stale, running);
  }, [stale, running]);

  return computeEta(samplesRef.current);
}

export function IndexerProgressIndicator({ collapsed = false }: IndexerProgressIndicatorProps) {
  const { data } = useGetIndexerStatus({
    query: {
      queryKey: getGetIndexerStatusQueryKey(),
      // Adaptive polling: fast while there's work in flight, slower while
      // idle. We keep a slow heartbeat (rather than disabling polling
      // entirely) so the indicator wakes up automatically when the worker
      // picks up a freshly-saved stale song without a page reload.
      refetchInterval: (query) => {
        const last = query.state.data;
        if (last?.running) return RUNNING_POLL_MS;
        if (last && last.stale > 0) return STALE_POLL_MS;
        return IDLE_POLL_MS;
      },
      refetchIntervalInBackground: false,
      staleTime: 0,
    },
  });

  const stale = data?.stale ?? 0;
  const running = data?.running ?? false;
  const eta = useEta(stale, running);

  // Fully indexed and idle only when data has loaded and no stale songs remain.
  const isDone = !!data && stale === 0 && !running;
  // Hold at 100 % for 600 ms so the bar visibly reaches the end, then fade out
  // over 300 ms before unmounting.  If new work arrives the hold is cancelled.
  const { visible, fading } = useCompletionHold(isDone, 600, 300);

  if (!data) return null;
  // Unmount once the fade has finished — no sidebar space consumed in steady state.
  if (!visible) return null;

  const { total } = data;

  const indexed = Math.max(0, total - stale);
  const percent = total > 0 ? Math.round((indexed / total) * 100) : 0;
  const label = [
    `Indexing library: ${indexed.toLocaleString()} / ${total.toLocaleString()} songs (${percent}%)`,
    eta,
  ]
    .filter(Boolean)
    .join(" — ");

  if (collapsed) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <div
            className={cn(
              "flex items-center justify-center w-10 h-10 mx-auto transition-opacity duration-300",
              fading && "opacity-0",
            )}
            data-testid="indexer-progress-indicator"
            aria-label={label}
          >
            <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
          </div>
        </TooltipTrigger>
        <TooltipContent side="right">{label}</TooltipContent>
      </Tooltip>
    );
  }

  return (
    <div
      className={cn(
        "px-3 py-2 mt-2 rounded-md bg-muted/40 border border-border/60 transition-opacity duration-300",
        fading && "opacity-0",
      )}
      data-testid="indexer-progress-indicator"
      role="status"
      aria-live="polite"
      aria-label={label}
    >
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
        <span className="truncate">
          Indexing library
          <span className="ml-1 tabular-nums">
            ({indexed.toLocaleString()}/{total.toLocaleString()})
          </span>
        </span>
        {eta && (
          <span
            className="ml-auto shrink-0 tabular-nums"
            data-testid="indexer-eta"
            aria-hidden="true"
          >
            {eta}
          </span>
        )}
      </div>
      <div
        className={cn("mt-1.5 h-1 w-full rounded-full bg-border/60 overflow-hidden")}
        role="presentation"
      >
        <div
          className="h-full bg-primary transition-[width] duration-500 ease-out"
          style={{ width: `${percent}%` }}
          data-testid="indexer-progress-bar"
        />
      </div>
    </div>
  );
}
