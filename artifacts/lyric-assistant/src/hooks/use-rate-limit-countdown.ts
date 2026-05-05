import { useCallback, useEffect, useRef, useState } from "react";
import { parseRateLimitError, RateLimitedError } from "@/lib/rate-limit-error";

export type RateLimitCountdown = {
  /** Seconds remaining before requests can be retried. 0 when not limited. */
  remaining: number;
  /** True while `remaining > 0`. */
  isLimited: boolean;
  /** Configured request cap reported by the server, if any. */
  limit: number | undefined;
  /** Remaining AI requests in the current rate-limit window, from RateLimit-Remaining headers. */
  remainingRequests: number | undefined;
  /** Total AI request cap in the current rate-limit window, from RateLimit-Limit headers. */
  requestLimit: number | undefined;
  /** Start the countdown from `seconds`. */
  start: (seconds: number, limit?: number) => void;
  /** Update the per-window request quota from the server's RateLimit-* response headers.
   *  Call this after any successful AI response. */
  updateFromHeaders: (remaining: number, limit: number) => void;
  /** Inspect a thrown value and start the countdown if it is a 429.
   *  Returns the parsed `RateLimitedError`, or null if not rate-limited. */
  tripFromError: (err: unknown) => RateLimitedError | null;
  /** Stop the countdown immediately. */
  reset: () => void;
};

/**
 * Local 1Hz countdown driven by AI rate-limit responses. Used at the
 * provider level by `RateLimitProvider` and via `useRateLimit()` from any
 * AI surface. See `lib/rate-limit-error.ts` for the server contract.
 */
export function useRateLimitCountdown(): RateLimitCountdown {
  const [remaining, setRemaining] = useState(0);
  const [limit, setLimit] = useState<number | undefined>(undefined);
  const [remainingRequests, setRemainingRequests] = useState<number | undefined>(undefined);
  const [requestLimit, setRequestLimit] = useState<number | undefined>(undefined);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const deadlineRef = useRef<number>(0);

  const stop = useCallback(() => {
    if (intervalRef.current !== null) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  }, []);

  const tick = useCallback(() => {
    const seconds = Math.max(0, Math.ceil((deadlineRef.current - Date.now()) / 1000));
    setRemaining(seconds);
    if (seconds <= 0) stop();
  }, [stop]);

  const start = useCallback(
    (seconds: number, lim?: number) => {
      const safe = Math.max(1, Math.ceil(seconds));
      // If a longer countdown is already running, keep the longer one.
      const existingRemaining = Math.max(0, Math.ceil((deadlineRef.current - Date.now()) / 1000));
      if (existingRemaining >= safe && intervalRef.current !== null) {
        if (lim !== undefined) setLimit(lim);
        return;
      }
      deadlineRef.current = Date.now() + safe * 1000;
      setRemaining(safe);
      if (lim !== undefined) setLimit(lim);
      stop();
      intervalRef.current = setInterval(tick, 1000);
    },
    [stop, tick],
  );

  const updateFromHeaders = useCallback((remaining: number, limit: number) => {
    setRemainingRequests(remaining);
    setRequestLimit(limit);
  }, []);

  const tripFromError = useCallback(
    (err: unknown): RateLimitedError | null => {
      const rate = parseRateLimitError(err);
      if (rate) start(rate.retryAfterSeconds, rate.limit);
      return rate;
    },
    [start],
  );

  const reset = useCallback(() => {
    deadlineRef.current = 0;
    setRemaining(0);
    setLimit(undefined);
    stop();
  }, [stop]);

  useEffect(() => stop, [stop]);

  return {
    remaining,
    isLimited: remaining > 0,
    limit,
    remainingRequests,
    requestLimit,
    start,
    updateFromHeaders,
    tripFromError,
    reset,
  };
}
