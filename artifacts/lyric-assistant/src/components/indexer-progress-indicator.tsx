/**
 * IndexerProgressIndicator
 *
 * A small, unobtrusive sidebar widget that surfaces the background tag /
 * embedding indexer's progress while it catches up on stale songs.
 *
 * Behaviour:
 *   - Polls GET /api/indexer/status every 5s while there are stale songs
 *     (or a worker pass is currently running).
 *   - Stops polling once the library is fully indexed and the worker is
 *     idle — the component then renders nothing, so it costs zero pixels
 *     and zero requests in the steady state.
 *   - Designed for the sidebar footer; respects the collapsed-rail state
 *     by collapsing into a single spinner with a tooltip.
 */

import { useGetIndexerStatus, getGetIndexerStatusQueryKey } from "@workspace/api-client-react";
import { Loader2 } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

const ACTIVE_POLL_MS = 5000;
const IDLE_POLL_MS = 30000;

interface IndexerProgressIndicatorProps {
  collapsed?: boolean;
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
        if (last && (last.stale > 0 || last.running)) return ACTIVE_POLL_MS;
        return IDLE_POLL_MS;
      },
      refetchIntervalInBackground: false,
      staleTime: 0,
    },
  });

  if (!data) return null;
  const { stale, total, running } = data;

  // Hide entirely when the library is fully indexed and nothing is running —
  // there is nothing meaningful to communicate, so don't take up sidebar space.
  if (stale === 0 && !running) return null;

  const indexed = Math.max(0, total - stale);
  const percent = total > 0 ? Math.round((indexed / total) * 100) : 0;
  const label = `Indexing library: ${indexed.toLocaleString()} / ${total.toLocaleString()} songs (${percent}%)`;

  if (collapsed) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <div
            className="flex items-center justify-center w-10 h-10 mx-auto"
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
      className="px-3 py-2 mt-2 rounded-md bg-muted/40 border border-border/60"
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
