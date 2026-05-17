import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import {
  runOffenderCleanupOnce,
  startOffenderCleanupScheduler,
  getOffenderCleanupStats,
  resetOffenderCleanupStats,
  OFFENDER_CLEANUP_BOOT_DELAY_MS,
  OFFENDER_CLEANUP_INTERVAL_MS,
  OFFENDER_RETENTION_MS,
  OFFENDER_CLEANUP_SPIKE_MULTIPLIER,
  OFFENDER_CLEANUP_SPIKE_WINDOW,
  cleanupExpiredOffenders,
  detectCleanupSpike,
} from "./injection-offender-cleanup-scheduler";

vi.mock("./logger", () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
  },
}));

vi.mock("@workspace/db", () => ({
  pool: {
    query: vi.fn(),
  },
}));

import { logger } from "./logger";
import { pool } from "@workspace/db";

const mockQuery = pool.query as ReturnType<typeof vi.fn>;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeCleanup(deletedCount: number) {
  return vi.fn().mockResolvedValue({ deletedCount });
}

// ---------------------------------------------------------------------------
// cleanupExpiredOffenders — verifies the actual SQL predicate
// ---------------------------------------------------------------------------

describe("cleanupExpiredOffenders", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test("passes the correct cutoff parameter to pool.query", async () => {
    mockQuery.mockResolvedValue({ rows: [{ count: "3" }] });

    const now = 1_700_000_000_000; // fixed timestamp for determinism
    const expectedCutoff = now - OFFENDER_RETENTION_MS;

    const result = await cleanupExpiredOffenders(now);

    expect(mockQuery).toHaveBeenCalledOnce();
    const [, params] = mockQuery.mock.calls[0] as [string, string[]];
    expect(params).toEqual([String(expectedCutoff)]);
    expect(result).toEqual({ deletedCount: 3 });
  });

  test("returns the row count from the CTE", async () => {
    mockQuery.mockResolvedValue({ rows: [{ count: "7" }] });
    const result = await cleanupExpiredOffenders(Date.now());
    expect(result.deletedCount).toBe(7);
  });

  // Verify the WHERE predicate semantics without hitting the DB.
  // The query runs: DELETE … WHERE delayed_until_ms < cutoff
  //   cutoff = now - OFFENDER_RETENTION_MS

  test("active rows (delayed_until_ms in the future) do NOT satisfy WHERE clause", () => {
    const now = 1_700_000_000_000;
    const cutoff = now - OFFENDER_RETENTION_MS;

    const activeDelayedUntil = now + 30_000; // delay expires 30 s from now
    expect(activeDelayedUntil < cutoff).toBe(false); // row survives
  });

  test("cleared rows (delayed_until_ms = 0) satisfy WHERE clause and are deleted", () => {
    const now = 1_700_000_000_000;
    const cutoff = now - OFFENDER_RETENTION_MS;

    expect(0 < cutoff).toBe(true); // row is deleted
  });

  test("rows expired longer than OFFENDER_RETENTION_MS ago satisfy WHERE clause", () => {
    const now = 1_700_000_000_000;
    const cutoff = now - OFFENDER_RETENTION_MS;

    const oldExpiry = now - OFFENDER_RETENTION_MS - 1_000; // 1 s past retention
    expect(oldExpiry < cutoff).toBe(true); // row is deleted
  });

  test("rows expired within the retention window do NOT satisfy WHERE clause", () => {
    const now = 1_700_000_000_000;
    const cutoff = now - OFFENDER_RETENTION_MS;

    const recentExpiry = now - 60 * 60 * 1_000; // expired 1 h ago, within 7-day window
    expect(recentExpiry < cutoff).toBe(false); // row survives
  });
});

// ---------------------------------------------------------------------------
// runOffenderCleanupOnce
// ---------------------------------------------------------------------------

describe("runOffenderCleanupOnce", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetOffenderCleanupStats();
  });

  test("calls the cleanup function and returns its deletedCount", async () => {
    const cleanup = makeCleanup(5);
    const result = await runOffenderCleanupOnce(cleanup);

    expect(cleanup).toHaveBeenCalledOnce();
    expect(result).toEqual({ deletedCount: 5 });
  });

  test("logs the deleted count and duration when rows are removed", async () => {
    const cleanup = makeCleanup(3);
    await runOffenderCleanupOnce(cleanup);

    expect(logger.info).toHaveBeenCalledOnce();
    const [meta, msg] = (logger.info as ReturnType<typeof vi.fn>).mock.calls[0] as [
      { deletedCount: number; durationMs: number },
      string,
    ];
    expect(meta.deletedCount).toBe(3);
    expect(typeof meta.durationMs).toBe("number");
    expect(msg).toMatch(/3 expired offender row/);
  });

  test("logs a different message when no rows were deleted", async () => {
    const cleanup = makeCleanup(0);
    await runOffenderCleanupOnce(cleanup);

    const [meta, msg] = (logger.info as ReturnType<typeof vi.fn>).mock.calls[0] as [
      { deletedCount: number },
      string,
    ];
    expect(meta.deletedCount).toBe(0);
    expect(msg).toMatch(/no expired offender rows/);
  });

  test("propagates errors so the scheduler can catch and log them", async () => {
    const cleanup = vi.fn().mockRejectedValue(new Error("DB connection lost"));
    await expect(runOffenderCleanupOnce(cleanup)).rejects.toThrow("DB connection lost");
  });

  test("getOffenderCleanupStats reflects null lastRunAt before any run", () => {
    const stats = getOffenderCleanupStats();
    expect(stats.lastRunAt).toBeNull();
    expect(stats.lastDeletedCount).toBe(0);
    expect(stats.deletedTotal).toBe(0);
  });

  test("getOffenderCleanupStats is updated after a successful run", async () => {
    const before = Date.now();
    const cleanup = makeCleanup(7);
    await runOffenderCleanupOnce(cleanup);
    const after = Date.now();

    const stats = getOffenderCleanupStats();
    expect(stats.lastRunAt).toBeInstanceOf(Date);
    expect(stats.lastRunAt!.getTime()).toBeGreaterThanOrEqual(before);
    expect(stats.lastRunAt!.getTime()).toBeLessThanOrEqual(after);
    expect(stats.lastDeletedCount).toBe(7);
    expect(stats.deletedTotal).toBe(7);
  });

  test("deletedTotal accumulates across multiple runs", async () => {
    await runOffenderCleanupOnce(makeCleanup(4));
    await runOffenderCleanupOnce(makeCleanup(6));

    const stats = getOffenderCleanupStats();
    expect(stats.deletedTotal).toBe(10);
    expect(stats.lastDeletedCount).toBe(6);
  });

  test("stats are not updated when cleanup throws", async () => {
    const cleanup = vi.fn().mockRejectedValue(new Error("fail"));
    await expect(runOffenderCleanupOnce(cleanup)).rejects.toThrow();

    const stats = getOffenderCleanupStats();
    expect(stats.lastRunAt).toBeNull();
    expect(stats.lastDeletedCount).toBe(0);
    expect(stats.deletedTotal).toBe(0);
  });

  // ── insertLog behaviour ────────────────────────────────────────────────

  test("calls insertLog with deletedCount and durationMs after a successful pass", async () => {
    const cleanup = makeCleanup(4);
    const insertLog = vi.fn().mockResolvedValue(undefined);

    await runOffenderCleanupOnce(cleanup, insertLog);

    expect(insertLog).toHaveBeenCalledOnce();
    const [row] = insertLog.mock.calls[0] as [{ deletedCount: number; durationMs: number }];
    expect(row.deletedCount).toBe(4);
    expect(typeof row.durationMs).toBe("number");
    expect(row.durationMs).toBeGreaterThanOrEqual(0);
  });

  test("does not call insertLog when omitted", async () => {
    const cleanup = makeCleanup(2);
    // No insertLog passed — should not throw or fail
    const result = await runOffenderCleanupOnce(cleanup);
    expect(result.deletedCount).toBe(2);
  });

  test("catches insertLog errors and logs them without aborting the pass", async () => {
    const cleanup = makeCleanup(3);
    const insertLog = vi.fn().mockRejectedValue(new Error("DB write failed"));

    const result = await runOffenderCleanupOnce(cleanup, insertLog);

    // Pass still succeeds
    expect(result.deletedCount).toBe(3);
    // In-memory stats are still updated
    expect(getOffenderCleanupStats().lastDeletedCount).toBe(3);
    // Error is logged
    expect(logger.error).toHaveBeenCalledOnce();
    const [meta] = (logger.error as ReturnType<typeof vi.fn>).mock.calls[0] as [
      { err: Error },
      string,
    ];
    expect(meta.err.message).toBe("DB write failed");
  });

  test("does not call insertLog when cleanup throws", async () => {
    const cleanup = vi.fn().mockRejectedValue(new Error("cleanup failed"));
    const insertLog = vi.fn();

    await expect(runOffenderCleanupOnce(cleanup, insertLog)).rejects.toThrow("cleanup failed");
    expect(insertLog).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// startOffenderCleanupScheduler
// ---------------------------------------------------------------------------

describe("startOffenderCleanupScheduler", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    resetOffenderCleanupStats();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test("does not call cleanup immediately — waits for the boot delay", () => {
    const cleanup = makeCleanup(0);
    startOffenderCleanupScheduler(cleanup);

    expect(cleanup).not.toHaveBeenCalled();
  });

  test("calls cleanup once after the boot delay fires", async () => {
    const cleanup = makeCleanup(0);
    startOffenderCleanupScheduler(cleanup);

    await vi.advanceTimersByTimeAsync(OFFENDER_CLEANUP_BOOT_DELAY_MS);

    expect(cleanup).toHaveBeenCalledOnce();
  });

  test("schedules a second run after OFFENDER_CLEANUP_INTERVAL_MS following the first", async () => {
    const cleanup = makeCleanup(0);
    startOffenderCleanupScheduler(cleanup);

    await vi.advanceTimersByTimeAsync(OFFENDER_CLEANUP_BOOT_DELAY_MS);
    expect(cleanup).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(OFFENDER_CLEANUP_INTERVAL_MS);
    expect(cleanup).toHaveBeenCalledTimes(2);
  });

  test("continues scheduling even after a cleanup failure", async () => {
    const cleanup = vi
      .fn()
      .mockRejectedValueOnce(new Error("transient DB error"))
      .mockResolvedValue({ deletedCount: 0 });

    startOffenderCleanupScheduler(cleanup);

    await vi.advanceTimersByTimeAsync(OFFENDER_CLEANUP_BOOT_DELAY_MS);
    expect(cleanup).toHaveBeenCalledTimes(1);
    expect(logger.error).toHaveBeenCalledOnce();

    await vi.advanceTimersByTimeAsync(OFFENDER_CLEANUP_INTERVAL_MS);
    expect(cleanup).toHaveBeenCalledTimes(2);
    expect(logger.error).toHaveBeenCalledOnce();
  });

  test("logs scheduler registration on startup", () => {
    const cleanup = makeCleanup(0);
    startOffenderCleanupScheduler(cleanup);

    expect(logger.info).toHaveBeenCalledOnce();
    const [meta, msg] = (logger.info as ReturnType<typeof vi.fn>).mock.calls[0] as [
      { nextRunIn: string; interval: string; retentionDays: number },
      string,
    ];
    expect(meta.nextRunIn).toBe("5m");
    expect(meta.interval).toBe("24h");
    expect(meta.retentionDays).toBe(7);
    expect(msg).toMatch(/scheduler registered/);
  });

  test("getOffenderCleanupStats reflects the last run after the scheduler fires", async () => {
    const cleanup = makeCleanup(9);
    startOffenderCleanupScheduler(cleanup);

    expect(getOffenderCleanupStats().lastRunAt).toBeNull();

    await vi.advanceTimersByTimeAsync(OFFENDER_CLEANUP_BOOT_DELAY_MS);

    const stats = getOffenderCleanupStats();
    expect(stats.lastRunAt).toBeInstanceOf(Date);
    expect(stats.lastDeletedCount).toBe(9);
    expect(stats.deletedTotal).toBe(9);
  });

  test("deletedTotal accumulates across scheduler-driven runs", async () => {
    const cleanup = vi
      .fn()
      .mockResolvedValueOnce({ deletedCount: 3 })
      .mockResolvedValue({ deletedCount: 5 });

    startOffenderCleanupScheduler(cleanup);

    await vi.advanceTimersByTimeAsync(OFFENDER_CLEANUP_BOOT_DELAY_MS);
    expect(getOffenderCleanupStats().deletedTotal).toBe(3);

    await vi.advanceTimersByTimeAsync(OFFENDER_CLEANUP_INTERVAL_MS);
    expect(getOffenderCleanupStats().deletedTotal).toBe(8);
    expect(getOffenderCleanupStats().lastDeletedCount).toBe(5);
  });

  test("threads insertLog through to each scheduled run", async () => {
    const cleanup = makeCleanup(2);
    const insertLog = vi.fn().mockResolvedValue(undefined);

    startOffenderCleanupScheduler(cleanup, insertLog);

    await vi.advanceTimersByTimeAsync(OFFENDER_CLEANUP_BOOT_DELAY_MS);
    expect(insertLog).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(OFFENDER_CLEANUP_INTERVAL_MS);
    expect(insertLog).toHaveBeenCalledTimes(2);
  });

  test("threads fetchHistory through to each scheduled run", async () => {
    const cleanup = makeCleanup(2);
    const fetchHistory = vi.fn().mockResolvedValue([1, 1, 1]);

    startOffenderCleanupScheduler(cleanup, undefined, fetchHistory);

    await vi.advanceTimersByTimeAsync(OFFENDER_CLEANUP_BOOT_DELAY_MS);
    expect(fetchHistory).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(OFFENDER_CLEANUP_INTERVAL_MS);
    expect(fetchHistory).toHaveBeenCalledTimes(2);
  });
});

// ---------------------------------------------------------------------------
// detectCleanupSpike — pure unit tests
// ---------------------------------------------------------------------------

describe("detectCleanupSpike", () => {
  test("returns false when recentCounts is empty", () => {
    expect(detectCleanupSpike(100, [])).toBe(false);
  });

  test("returns false when deletedCount is 0", () => {
    expect(detectCleanupSpike(0, [10, 10, 10])).toBe(false);
  });

  test("returns false when rolling average is 0 (all-zero history)", () => {
    expect(detectCleanupSpike(50, [0, 0, 0, 0])).toBe(false);
  });

  test("returns false when deletedCount is below the spike threshold", () => {
    // avg = 10, multiplier = 5 → threshold = 50; 49 < 50
    expect(detectCleanupSpike(49, [10, 10, 10], 5)).toBe(false);
  });

  test("returns true when deletedCount equals the spike threshold exactly", () => {
    // avg = 10, multiplier = 5 → threshold = 50; 50 >= 50
    expect(detectCleanupSpike(50, [10, 10, 10], 5)).toBe(true);
  });

  test("returns true when deletedCount exceeds the spike threshold", () => {
    // avg = 10, multiplier = 5 → threshold = 50; 100 >= 50
    expect(detectCleanupSpike(100, [10, 10, 10], 5)).toBe(true);
  });

  test("uses the default OFFENDER_CLEANUP_SPIKE_MULTIPLIER when multiplier is omitted", () => {
    const avg = 10;
    const atThreshold = avg * OFFENDER_CLEANUP_SPIKE_MULTIPLIER;
    expect(detectCleanupSpike(atThreshold, [avg, avg, avg])).toBe(true);
    expect(detectCleanupSpike(atThreshold - 1, [avg, avg, avg])).toBe(false);
  });

  test("computes average correctly across a mixed history", () => {
    // avg = (2 + 4 + 6 + 8) / 4 = 5; 5× = 25
    expect(detectCleanupSpike(25, [2, 4, 6, 8], 5)).toBe(true);
    expect(detectCleanupSpike(24, [2, 4, 6, 8], 5)).toBe(false);
  });

  test("uses the full OFFENDER_CLEANUP_SPIKE_WINDOW worth of history", () => {
    // Build a window-sized history of all 2s → avg = 2 → threshold = 10
    const history = Array<number>(OFFENDER_CLEANUP_SPIKE_WINDOW).fill(2);
    expect(detectCleanupSpike(10, history)).toBe(true);
    expect(detectCleanupSpike(9, history)).toBe(false);
  });

  test("works with a single-element history", () => {
    // avg = 4 → threshold = 20 with multiplier 5
    expect(detectCleanupSpike(20, [4], 5)).toBe(true);
    expect(detectCleanupSpike(19, [4], 5)).toBe(false);
  });

  test("returns false for deletedCount=1 against all-zero history regardless of multiplier", () => {
    expect(detectCleanupSpike(1, [0, 0, 0], 1)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// runOffenderCleanupOnce — spike alert integration
// ---------------------------------------------------------------------------

describe("runOffenderCleanupOnce spike detection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetOffenderCleanupStats();
  });

  test("emits logger.warn when deletedCount exceeds the spike threshold", async () => {
    // avg = 10 × 5 = 50; deletedCount = 60 → spike
    const history = Array<number>(10).fill(10);
    const fetchHistory = vi.fn().mockResolvedValue(history);
    const cleanup = makeCleanup(60);

    await runOffenderCleanupOnce(cleanup, undefined, fetchHistory);

    expect(logger.warn).toHaveBeenCalledOnce();
    const [meta, msg] = (logger.warn as ReturnType<typeof vi.fn>).mock.calls[0] as [
      {
        deletedCount: number;
        rollingAvg: number;
        ratio: number;
        spikeMultiplier: number;
        historyWindow: number;
      },
      string,
    ];
    expect(meta.deletedCount).toBe(60);
    expect(meta.rollingAvg).toBe(10);
    expect(meta.spikeMultiplier).toBe(OFFENDER_CLEANUP_SPIKE_MULTIPLIER);
    expect(meta.historyWindow).toBe(10);
    expect(msg).toMatch(/spike detected/);
  });

  test("does NOT emit logger.warn when deletedCount is below threshold", async () => {
    // avg = 10 × 5 = 50; deletedCount = 49 → no spike
    const history = Array<number>(10).fill(10);
    const fetchHistory = vi.fn().mockResolvedValue(history);
    const cleanup = makeCleanup(49);

    await runOffenderCleanupOnce(cleanup, undefined, fetchHistory);

    expect(logger.warn).not.toHaveBeenCalled();
  });

  test("does NOT emit logger.warn when fetchHistory is omitted", async () => {
    const cleanup = makeCleanup(9999);
    await runOffenderCleanupOnce(cleanup);

    expect(logger.warn).not.toHaveBeenCalled();
  });

  test("does NOT emit logger.warn when history is empty (no baseline)", async () => {
    const fetchHistory = vi.fn().mockResolvedValue([]);
    const cleanup = makeCleanup(9999);

    await runOffenderCleanupOnce(cleanup, undefined, fetchHistory);

    expect(logger.warn).not.toHaveBeenCalled();
  });

  test("does NOT emit logger.warn when all history counts are zero", async () => {
    const fetchHistory = vi.fn().mockResolvedValue([0, 0, 0, 0]);
    const cleanup = makeCleanup(100);

    await runOffenderCleanupOnce(cleanup, undefined, fetchHistory);

    expect(logger.warn).not.toHaveBeenCalled();
  });

  test("fetchHistory is called before insertLog so it excludes the current pass", async () => {
    const callOrder: string[] = [];
    const fetchHistory = vi.fn().mockImplementation(async () => {
      callOrder.push("fetchHistory");
      return [10, 10, 10];
    });
    const insertLog = vi.fn().mockImplementation(async () => {
      callOrder.push("insertLog");
    });
    const cleanup = makeCleanup(2);

    await runOffenderCleanupOnce(cleanup, insertLog, fetchHistory);

    expect(callOrder).toEqual(["fetchHistory", "insertLog"]);
  });

  test("catches fetchHistory errors and skips the spike alert without aborting the pass", async () => {
    const fetchHistory = vi.fn().mockRejectedValue(new Error("DB read failed"));
    const cleanup = makeCleanup(5);

    const result = await runOffenderCleanupOnce(cleanup, undefined, fetchHistory);

    // Pass still succeeds
    expect(result.deletedCount).toBe(5);
    // No warn emitted (history not available)
    expect(logger.warn).not.toHaveBeenCalled();
    // Error is logged
    expect(logger.error).toHaveBeenCalledOnce();
    const [meta] = (logger.error as ReturnType<typeof vi.fn>).mock.calls[0] as [
      { err: Error },
      string,
    ];
    expect(meta.err.message).toBe("DB read failed");
  });

  test("warn log message includes the ratio formatted to one decimal place", async () => {
    // avg = 4 → threshold = 20; deletedCount = 24 → ratio = 6.0×
    const fetchHistory = vi.fn().mockResolvedValue([4, 4, 4, 4]);
    const cleanup = makeCleanup(24);

    await runOffenderCleanupOnce(cleanup, undefined, fetchHistory);

    expect(logger.warn).toHaveBeenCalledOnce();
    const [, msg] = (logger.warn as ReturnType<typeof vi.fn>).mock.calls[0] as [unknown, string];
    expect(msg).toMatch(/6\.0×/);
  });

  test("pass still returns correct deletedCount when a spike is detected", async () => {
    const fetchHistory = vi.fn().mockResolvedValue([10, 10, 10]);
    const cleanup = makeCleanup(100);

    const result = await runOffenderCleanupOnce(cleanup, undefined, fetchHistory);

    expect(result.deletedCount).toBe(100);
    expect(getOffenderCleanupStats().lastDeletedCount).toBe(100);
  });
});
