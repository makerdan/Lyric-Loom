import { logger } from "./logger";

export type BreakerState = "closed" | "open" | "half-open";

export interface BreakerOptions {
  failureThreshold: number;
  cooldownMs: number;
  now: () => number;
}

interface ProviderState {
  failures: number;
  state: BreakerState;
  openedAt: number | null;
}

const DEFAULT_OPTS: BreakerOptions = {
  failureThreshold: 5,
  cooldownMs: 60_000,
  now: () => Date.now(),
};

const states = new Map<string, ProviderState>();
let opts: BreakerOptions = { ...DEFAULT_OPTS };

function get(provider: string): ProviderState {
  let s = states.get(provider);
  if (!s) {
    s = { failures: 0, state: "closed", openedAt: null };
    states.set(provider, s);
  }
  return s;
}

function transition(provider: string, s: ProviderState, next: BreakerState): void {
  if (s.state === next) return;
  const prev = s.state;
  s.state = next;
  logger.warn(
    { provider, prevState: prev, newState: next, failures: s.failures },
    "ai-circuit-breaker: state transition",
  );
}

export function configureBreaker(overrides: Partial<BreakerOptions>): void {
  opts = { ...opts, ...overrides };
}

export function resetBreaker(provider?: string): void {
  if (provider) {
    states.delete(provider);
  } else {
    states.clear();
  }
}

/**
 * Returns true if the breaker for `provider` will currently allow a request.
 * Side-effect: when an open breaker has elapsed its cooldown, transitions to
 * half-open so the caller can probe the provider with a single test request.
 */
export function canAttempt(provider: string): boolean {
  const s = get(provider);
  if (s.state === "closed" || s.state === "half-open") return true;
  // open
  if (s.openedAt !== null && opts.now() - s.openedAt >= opts.cooldownMs) {
    transition(provider, s, "half-open");
    return true;
  }
  return false;
}

export function recordSuccess(provider: string): void {
  const s = get(provider);
  if (s.failures !== 0 || s.state !== "closed") {
    s.failures = 0;
    s.openedAt = null;
    transition(provider, s, "closed");
  }
}

export function recordFailure(provider: string): void {
  const s = get(provider);
  s.failures += 1;
  if (s.state === "half-open") {
    // Probe failed — re-open immediately.
    s.openedAt = opts.now();
    transition(provider, s, "open");
    return;
  }
  if (s.failures >= opts.failureThreshold && s.state === "closed") {
    s.openedAt = opts.now();
    transition(provider, s, "open");
  }
}

export function getState(provider: string): BreakerState {
  return get(provider).state;
}
