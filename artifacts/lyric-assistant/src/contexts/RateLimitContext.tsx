import { createContext, useContext, type ReactNode } from "react";
import { useRateLimitCountdown, type RateLimitCountdown } from "@/hooks/use-rate-limit-countdown";
import { parseRateLimitError } from "@/lib/rate-limit-error";

const RateLimitContext = createContext<RateLimitCountdown | null>(null);

export function RateLimitProvider({ children }: { children: ReactNode }) {
  const countdown = useRateLimitCountdown();
  return <RateLimitContext.Provider value={countdown}>{children}</RateLimitContext.Provider>;
}

/**
 * No-op stub used when a component is rendered without a
 * `RateLimitProvider` (typically in unit tests). Production code mounts
 * the provider in `App.tsx`, so callers always get a real countdown
 * there.
 */
const NOOP_COUNTDOWN: RateLimitCountdown = {
  remaining: 0,
  isLimited: false,
  limit: undefined,
  start: () => {},
  tripFromError: (err) => parseRateLimitError(err),
  reset: () => {},
};

/**
 * Subscribe to the app-wide AI rate-limit countdown. Any AI surface should
 * call `tripFromError(err)` in its catch block; submit buttons should
 * disable while `isLimited` is true and surface the `remaining` seconds.
 *
 * Falls back to a no-op stub when no provider is mounted so that unit
 * tests can render leaf components in isolation.
 */
export function useRateLimit(): RateLimitCountdown {
  const ctx = useContext(RateLimitContext);
  return ctx ?? NOOP_COUNTDOWN;
}
