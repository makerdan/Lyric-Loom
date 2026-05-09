import { describe, test, expect } from "vitest";
import {
  computeEta,
  pushSample,
  SAMPLE_WINDOW,
  MIN_ELAPSED_MS,
  MAX_ETA_SEC,
  type IndexerSample,
} from "./indexer-eta";

// ---------------------------------------------------------------------------
// computeEta
// ---------------------------------------------------------------------------

describe("computeEta", () => {
  function samples(...pairs: [stale: number, offsetMs: number][]): IndexerSample[] {
    return pairs.map(([stale, offsetMs]) => ({ stale, at: offsetMs }));
  }

  test("returns null when fewer than 2 samples are present", () => {
    expect(computeEta([])).toBeNull();
    expect(computeEta(samples([100, 0]))).toBeNull();
  });

  test("returns null when elapsed time is below the minimum threshold", () => {
    const tooClose = samples([100, 0], [90, MIN_ELAPSED_MS - 1]);
    expect(computeEta(tooClose)).toBeNull();
  });

  test("returns null when the stale count is not decreasing", () => {
    expect(computeEta(samples([100, 0], [100, 5000]))).toBeNull();
    expect(computeEta(samples([90, 0], [100, 5000]))).toBeNull();
  });

  test("returns a formatted seconds string when ETA is under 60 s", () => {
    // 10 songs decreased in 5 s => rate = 2 songs/s; 10 stale remaining => 5 s ETA
    const s = samples([20, 0], [10, 5000]);
    expect(computeEta(s)).toBe("~5s remaining");
  });

  test("returns a formatted minutes string when ETA is 60 s or more", () => {
    // 10 songs decreased in 10 s => rate = 1 song/s; 120 stale => 120 s = 2 min
    const s = samples([130, 0], [120, 10000]);
    expect(computeEta(s)).toBe("~2 min remaining");
  });

  test("rounds the minute estimate correctly", () => {
    // 10 songs in 10 s => 1/s; 90 stale remaining => 90 s = 2 min (rounded)
    const s = samples([100, 0], [90, 10000]);
    expect(computeEta(s)).toBe("~2 min remaining");
  });

  test(`returns null when ETA exceeds MAX_ETA_SEC (${MAX_ETA_SEC} s)`, () => {
    // Rate = 1 song / 10 000 ms => 0.0001 songs/ms; 1 000 000 stale => huge ETA
    const s = samples([1_000_001, 0], [1_000_000, 10_000]);
    expect(computeEta(s)).toBeNull();
  });

  test("uses oldest and newest samples when 3 are present", () => {
    // 30 decreased over 15 s from oldest to newest => 2/s; 30 remaining => 15 s
    const three = samples([60, 0], [50, 5000], [30, 15000]);
    expect(computeEta(three)).toBe("~15s remaining");
  });
});

// ---------------------------------------------------------------------------
// pushSample
// ---------------------------------------------------------------------------

describe("pushSample", () => {
  const T = 1_000_000;

  test("appends a new sample when stale changes", () => {
    const result = pushSample([], 50, true, T);
    expect(result).toEqual([{ stale: 50, at: T }]);
  });

  test("skips the update when stale is the same as the previous sample", () => {
    const existing = [{ stale: 50, at: T }];
    const result = pushSample(existing, 50, true, T + 5000);
    expect(result).toBe(existing);
  });

  test("shifts out the oldest sample once the window is full", () => {
    const full: IndexerSample[] = [
      { stale: 100, at: T },
      { stale: 90, at: T + 5000 },
      { stale: 80, at: T + 10000 },
    ];
    const result = pushSample(full, 70, true, T + 15000);
    expect(result).toHaveLength(SAMPLE_WINDOW);
    expect(result[0].stale).toBe(90);
    expect(result[result.length - 1].stale).toBe(70);
  });

  test("clears the buffer when stale=0 and running=false (session complete)", () => {
    const existing = [
      { stale: 5, at: T },
      { stale: 2, at: T + 5000 },
    ];
    expect(pushSample(existing, 0, false, T + 10000)).toEqual([]);
  });

  test("keeps existing samples when stale=0 but running=true", () => {
    // Worker is still running a pass — do not clear history yet.
    const existing = [{ stale: 5, at: T }];
    const result = pushSample(existing, 0, true, T + 5000);
    expect(result).not.toEqual([]);
  });
});
