/**
 * ETA computation for the indexer progress indicator.
 *
 * Kept separate from the React component so it can be unit-tested
 * without any DOM or hook infrastructure.
 */

/** A single throughput sample captured from an indexer-status poll. */
export interface IndexerSample {
  /** Current stale-song count at the time of the poll. */
  stale: number;
  /** Wall-clock timestamp in milliseconds (Date.now()). */
  at: number;
}

/**
 * Maximum number of samples stored in the rolling window.
 * Three samples spans roughly 10-15 s at the 5 s poll interval —
 * enough to smooth out a single slow pass without being laggy.
 */
export const SAMPLE_WINDOW = 3;

/**
 * Suppress the ETA if the oldest and newest samples are fewer than
 * this many milliseconds apart.  Avoids a flash of a wild ETA when
 * the first two samples arrive almost simultaneously.
 */
export const MIN_ELAPSED_MS = 3000;

/**
 * If the computed ETA exceeds this threshold (seconds) we consider the
 * estimate too noisy / implausible to show.
 */
export const MAX_ETA_SEC = 3600;

/**
 * Given a rolling window of samples, compute a human-readable ETA string.
 * Returns `null` when the estimate should be hidden (unknown throughput,
 * stale count not decreasing, or implausibly large value).
 *
 * @param samples - Chronologically ordered array of IndexerSample.
 */
export function computeEta(samples: IndexerSample[]): string | null {
  if (samples.length < 2) return null;

  const oldest = samples[0];
  const newest = samples[samples.length - 1];
  const elapsed = newest.at - oldest.at;

  if (elapsed < MIN_ELAPSED_MS) return null;

  const decreased = oldest.stale - newest.stale;
  if (decreased <= 0) return null;

  const ratePerMs = decreased / elapsed;
  const etaSec = Math.round(newest.stale / (ratePerMs * 1000));

  if (etaSec <= 0 || etaSec > MAX_ETA_SEC) return null;

  if (etaSec < 60) return `~${etaSec}s remaining`;
  const etaMin = Math.round(etaSec / 60);
  return `~${etaMin} min remaining`;
}

/**
 * Append a new poll result to an existing sample ring buffer.
 * Returns a new array (immutable update) with at most `SAMPLE_WINDOW` entries.
 *
 * Rules:
 *  - If the most recent sample already has the same `stale` count, skip
 *    the update (no progress was made — adding a duplicate would dilute
 *    the throughput estimate without adding information).
 *  - When `stale` reaches 0 and `running` is false, the session is over;
 *    clear the buffer so stale history from the previous run does not
 *    bleed into the next one.
 */
export function pushSample(
  samples: IndexerSample[],
  stale: number,
  running: boolean,
  now: number = Date.now(),
): IndexerSample[] {
  if (stale === 0 && !running) return [];

  const last = samples[samples.length - 1];
  if (last && last.stale === stale) return samples;

  const next = [...samples, { stale, at: now }];
  if (next.length > SAMPLE_WINDOW) next.shift();
  return next;
}
