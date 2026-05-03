import { createContext, useContext, type ReactNode } from "react";
import { useRateLimitCountdown, type RateLimitCountdown } from "@/hooks/use-rate-limit-countdown";

const RateLimitContext = createContext<RateLimitCountdown | null>(null);

export function RateLimitProvider({ children }: { children: ReactNode }) {
  const countdown = useRateLimitCountdown();
  return <RateLimitContext.Provider value={countdown}>{children}</RateLimitContext.Provider>;
}

/**
 * Subscribe to the app-wide AI rate-limit countdown. Any AI surface should
 * call `tripFromError(err)` in its catch block; submit buttons should
 * disable while `isLimited` is true and surface the `remaining` seconds.
 */
export function useRateLimit(): RateLimitCountdown {
  const ctx = useContext(RateLimitContext);
  if (!ctx) {
    throw new Error("useRateLimit must be used within a <RateLimitProvider>");
  }
  return ctx;
}
