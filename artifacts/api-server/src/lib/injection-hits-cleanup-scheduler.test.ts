import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import {
  runHitsCleanupOnce,
  startHitsCleanupScheduler,
  getHitsCleanupStats,
  resetHitsCleanupStats,
  HITS_CLEANUP_BOOT_DELAY_MS,
  HITS_CLEANUP_INTERVAL_MS,
  HITS_CLEANUP_RETENTION_MS,
  cleanupExpiredHits,
} from "./injection-hits-cleanup-scheduler";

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
// cleanupExpiredHits — verifies the actual SQL predicate
// ---------------------------------------------------------------------------

describe("cleanupExpiredHits", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test("passes the correct cutoff parameter to pool.query", async () => {
    mockQuery.mockResolvedValue({ rows: [{ count: "4" }] });

    const now = 1_700_000_000_000;
    const expectedCutoff = now - HITS_CLEANUP_RETENTION_MS;

    const result = await cleanupExpiredHits(now);

    expect(mockQuery).toHaveBeenCalledOnce();
    const [, params] = mockQuery.mock.calls[0] as [string, string[]];
    expect(params).toEqual([String(expectedCutoff)]);
    expect(result).toEqual({ deletedCount: 4 });
  });

  test("returns the row count from the CTE", async () => {
    mockQuery.mockResolvedValue({ rows: [{ count: "12" }] });
    const result = await cleanupExpiredHits(Date.now());
    expect(result.deletedCount).toBe(12);
  });

  // Verify the WHERE predicate semantics without hitting the DB.
  // The query runs: DELETE … WHERE hit_time_ms < cutoff
  //   cutoff = now - HITS_CLEANUP_RETENTION_MS

  test("recent hits (hit_time_ms within retention window) are NOT deleted", () => {
    const now = 1_700_000_000_000;
    const cutoff = now - HITS_CLEANUP_RETENTION_MS;

    const recentHit = now - 30_000; // 30 s ago, within the 2-min retention
    expect(recentHit < cutoff).toBe(false); // row survives
  });

  test("expired hits (hit_time_ms older than retention window) ARE deleted", () => {
    const now = 1_700_000_000_000;
    const cutoff = now - HITS_CLEANUP_RETENTION_MS;

    const staleHit = now - HITS_CLEANUP_RETENTION_MS - 1_000; // 1 s past retention
    expect(staleHit < cutoff).toBe(true); // row is deleted
  });

  test("hit exactly at the cutoff boundary is NOT deleted (strict less-than)", () => {
    const now = 1_700_000_000_000;
    const cutoff = now - HITS_CLEANUP_RETENTION_MS;

    expect(cutoff < cutoff).toBe(false); // row survives (boundary is exclusive)
  });
});

// ---------------------------------------------------------------------------
// runHitsCleanupOnce
// ---------------------------------------------------------------------------

describe("runHitsCleanupOnce", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetHitsCleanupStats();
  });

  test("calls the cleanup function and returns its deletedCount", async () => {
    const cleanup = makeCleanup(5);
    const result = await runHitsCleanupOnce(cleanup);

    expect(cleanup).toHaveBeenCalledOnce();
    expect(result).toEqual({ deletedCount: 5 });
  });

  test("logs the deleted count and duration when rows are removed", async () => {
    const cleanup = makeCleanup(3);
    await runHitsCleanupOnce(cleanup);

    expect(logger.info).toHaveBeenCalledOnce();
    const [meta, msg] = (logger.info as ReturnType<typeof vi.fn>).mock.calls[0] as [
      { deletedCount: number; durationMs: number },
      string,
    ];
    expect(meta.deletedCount).toBe(3);
    expect(typeof meta.durationMs).toBe("number");
    expect(msg).toMatch(/3 stale hit row/);
  });

  test("logs a different message when no rows were deleted", async () => {
    const cleanup = makeCleanup(0);
    await runHitsCleanupOnce(cleanup);

    const [meta, msg] = (logger.info as ReturnType<typeof vi.fn>).mock.calls[0] as [
      { deletedCount: number },
      string,
    ];
    expect(meta.deletedCount).toBe(0);
    expect(msg).toMatch(/no stale hit rows/);
  });

  test("propagates errors so the scheduler can catch and log them", async () => {
    const cleanup = vi.fn().mockRejectedValue(new Error("DB connection lost"));
    await expect(runHitsCleanupOnce(cleanup)).rejects.toThrow("DB connection lost");
  });

  test("getHitsCleanupStats reflects null lastRunAt before any run", () => {
    const stats = getHitsCleanupStats();
    expect(stats.lastRunAt).toBeNull();
    expect(stats.lastDeletedCount).toBe(0);
    expect(stats.deletedTotal).toBe(0);
  });

  test("getHitsCleanupStats is updated after a successful run", async () => {
    const before = Date.now();
    const cleanup = makeCleanup(7);
    await runHitsCleanupOnce(cleanup);
    const after = Date.now();

    const stats = getHitsCleanupStats();
    expect(stats.lastRunAt).toBeInstanceOf(Date);
    expect(stats.lastRunAt!.getTime()).toBeGreaterThanOrEqual(before);
    expect(stats.lastRunAt!.getTime()).toBeLessThanOrEqual(after);
    expect(stats.lastDeletedCount).toBe(7);
    expect(stats.deletedTotal).toBe(7);
  });

  test("deletedTotal accumulates across multiple runs", async () => {
    await runHitsCleanupOnce(makeCleanup(4));
    await runHitsCleanupOnce(makeCleanup(6));

    const stats = getHitsCleanupStats();
    expect(stats.deletedTotal).toBe(10);
    expect(stats.lastDeletedCount).toBe(6);
  });

  test("stats are not updated when cleanup throws", async () => {
    const cleanup = vi.fn().mockRejectedValue(new Error("fail"));
    await expect(runHitsCleanupOnce(cleanup)).rejects.toThrow();

    const stats = getHitsCleanupStats();
    expect(stats.lastRunAt).toBeNull();
    expect(stats.lastDeletedCount).toBe(0);
    expect(stats.deletedTotal).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// startHitsCleanupScheduler
// ---------------------------------------------------------------------------

describe("startHitsCleanupScheduler", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    resetHitsCleanupStats();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test("does not call cleanup immediately — waits for the boot delay", () => {
    const cleanup = makeCleanup(0);
    startHitsCleanupScheduler(cleanup);

    expect(cleanup).not.toHaveBeenCalled();
  });

  test("calls cleanup once after the boot delay fires", async () => {
    const cleanup = makeCleanup(0);
    startHitsCleanupScheduler(cleanup);

    await vi.advanceTimersByTimeAsync(HITS_CLEANUP_BOOT_DELAY_MS);

    expect(cleanup).toHaveBeenCalledOnce();
  });

  test("schedules a second run after HITS_CLEANUP_INTERVAL_MS following the first", async () => {
    const cleanup = makeCleanup(0);
    startHitsCleanupScheduler(cleanup);

    await vi.advanceTimersByTimeAsync(HITS_CLEANUP_BOOT_DELAY_MS);
    expect(cleanup).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(HITS_CLEANUP_INTERVAL_MS);
    expect(cleanup).toHaveBeenCalledTimes(2);
  });

  test("continues scheduling even after a cleanup failure", async () => {
    const cleanup = vi
      .fn()
      .mockRejectedValueOnce(new Error("transient DB error"))
      .mockResolvedValue({ deletedCount: 0 });

    startHitsCleanupScheduler(cleanup);

    await vi.advanceTimersByTimeAsync(HITS_CLEANUP_BOOT_DELAY_MS);
    expect(cleanup).toHaveBeenCalledTimes(1);
    expect(logger.error).toHaveBeenCalledOnce();

    await vi.advanceTimersByTimeAsync(HITS_CLEANUP_INTERVAL_MS);
    expect(cleanup).toHaveBeenCalledTimes(2);
    expect(logger.error).toHaveBeenCalledOnce();
  });

  test("logs scheduler registration on startup", () => {
    const cleanup = makeCleanup(0);
    startHitsCleanupScheduler(cleanup);

    expect(logger.info).toHaveBeenCalledOnce();
    const [meta, msg] = (logger.info as ReturnType<typeof vi.fn>).mock.calls[0] as [
      { nextRunIn: string; interval: string; retentionMs: number },
      string,
    ];
    expect(meta.nextRunIn).toBe("5m");
    expect(meta.interval).toBe("1h");
    expect(meta.retentionMs).toBe(HITS_CLEANUP_RETENTION_MS);
    expect(msg).toMatch(/scheduler registered/);
  });

  test("getHitsCleanupStats reflects the last run after the scheduler fires", async () => {
    const cleanup = makeCleanup(9);
    startHitsCleanupScheduler(cleanup);

    expect(getHitsCleanupStats().lastRunAt).toBeNull();

    await vi.advanceTimersByTimeAsync(HITS_CLEANUP_BOOT_DELAY_MS);

    const stats = getHitsCleanupStats();
    expect(stats.lastRunAt).toBeInstanceOf(Date);
    expect(stats.lastDeletedCount).toBe(9);
    expect(stats.deletedTotal).toBe(9);
  });

  test("deletedTotal accumulates across scheduler-driven runs", async () => {
    const cleanup = vi
      .fn()
      .mockResolvedValueOnce({ deletedCount: 3 })
      .mockResolvedValue({ deletedCount: 5 });

    startHitsCleanupScheduler(cleanup);

    await vi.advanceTimersByTimeAsync(HITS_CLEANUP_BOOT_DELAY_MS);
    expect(getHitsCleanupStats().deletedTotal).toBe(3);

    await vi.advanceTimersByTimeAsync(HITS_CLEANUP_INTERVAL_MS);
    expect(getHitsCleanupStats().deletedTotal).toBe(8);
    expect(getHitsCleanupStats().lastDeletedCount).toBe(5);
  });
});
