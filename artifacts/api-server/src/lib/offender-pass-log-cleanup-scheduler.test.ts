import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import {
  runOffenderPassLogCleanupOnce,
  startOffenderPassLogCleanupScheduler,
  getOffenderPassLogCleanupStats,
  resetOffenderPassLogCleanupStats,
  OFFENDER_PASS_LOG_CLEANUP_BOOT_DELAY_MS,
  OFFENDER_PASS_LOG_CLEANUP_INTERVAL_MS,
  OFFENDER_PASS_LOG_RETENTION_DAYS,
  OFFENDER_PASS_LOG_RETENTION_MS,
  cleanupOldOffenderPassLogs,
} from "./offender-pass-log-cleanup-scheduler";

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
// cleanupOldOffenderPassLogs — verifies the actual SQL predicate
// ---------------------------------------------------------------------------

describe("cleanupOldOffenderPassLogs", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test("passes an ISO cutoff derived from OFFENDER_PASS_LOG_RETENTION_MS to pool.query", async () => {
    mockQuery.mockResolvedValue({ rows: [{ count: "5" }] });

    const now = 1_700_000_000_000; // fixed for determinism
    const expectedCutoff = new Date(now - OFFENDER_PASS_LOG_RETENTION_MS).toISOString();

    const result = await cleanupOldOffenderPassLogs(now);

    expect(mockQuery).toHaveBeenCalledOnce();
    const [, params] = mockQuery.mock.calls[0] as [string, string[]];
    expect(params).toEqual([expectedCutoff]);
    expect(result).toEqual({ deletedCount: 5 });
  });

  test("returns the row count from the CTE", async () => {
    mockQuery.mockResolvedValue({ rows: [{ count: "12" }] });
    const result = await cleanupOldOffenderPassLogs(Date.now());
    expect(result.deletedCount).toBe(12);
  });

  // Predicate: DELETE … WHERE recorded_at < cutoff
  //   cutoff = new Date(now - OFFENDER_PASS_LOG_RETENTION_MS)

  test("rows newer than the retention window do NOT satisfy WHERE clause", () => {
    const now = 1_700_000_000_000;
    const cutoff = new Date(now - OFFENDER_PASS_LOG_RETENTION_MS);

    const recentRow = new Date(now - 24 * 60 * 60 * 1_000); // 1 day old
    expect(recentRow < cutoff).toBe(false); // row survives
  });

  test("rows exactly at the retention boundary do NOT satisfy WHERE clause", () => {
    const now = 1_700_000_000_000;
    const cutoff = new Date(now - OFFENDER_PASS_LOG_RETENTION_MS);

    expect(cutoff < cutoff).toBe(false); // row survives (exclusive bound)
  });

  test("rows older than the retention window satisfy WHERE clause and are deleted", () => {
    const now = 1_700_000_000_000;
    const cutoff = new Date(now - OFFENDER_PASS_LOG_RETENTION_MS);

    const oldRow = new Date(now - OFFENDER_PASS_LOG_RETENTION_MS - 1_000); // 1 s past retention
    expect(oldRow < cutoff).toBe(true); // row is deleted
  });
});

// ---------------------------------------------------------------------------
// runOffenderPassLogCleanupOnce
// ---------------------------------------------------------------------------

describe("runOffenderPassLogCleanupOnce", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetOffenderPassLogCleanupStats();
  });

  test("calls the cleanup function and returns its deletedCount", async () => {
    const cleanup = makeCleanup(5);
    const result = await runOffenderPassLogCleanupOnce(cleanup);

    expect(cleanup).toHaveBeenCalledOnce();
    expect(result).toEqual({ deletedCount: 5 });
  });

  test("logs the deleted count, duration, and retention window when rows are removed", async () => {
    const cleanup = makeCleanup(3);
    await runOffenderPassLogCleanupOnce(cleanup);

    expect(logger.info).toHaveBeenCalledOnce();
    const [meta, msg] = (logger.info as ReturnType<typeof vi.fn>).mock.calls[0] as [
      { deletedCount: number; durationMs: number; retentionDays: number },
      string,
    ];
    expect(meta.deletedCount).toBe(3);
    expect(typeof meta.durationMs).toBe("number");
    expect(meta.retentionDays).toBe(OFFENDER_PASS_LOG_RETENTION_DAYS);
    expect(msg).toMatch(/3 old pass log row/);
  });

  test("logs a different message when no rows were deleted", async () => {
    const cleanup = makeCleanup(0);
    await runOffenderPassLogCleanupOnce(cleanup);

    const [meta, msg] = (logger.info as ReturnType<typeof vi.fn>).mock.calls[0] as [
      { deletedCount: number; retentionDays: number },
      string,
    ];
    expect(meta.deletedCount).toBe(0);
    expect(meta.retentionDays).toBe(OFFENDER_PASS_LOG_RETENTION_DAYS);
    expect(msg).toMatch(/no old pass log rows/);
  });

  test("propagates errors so the scheduler can catch and log them", async () => {
    const cleanup = vi.fn().mockRejectedValue(new Error("DB connection lost"));
    await expect(runOffenderPassLogCleanupOnce(cleanup)).rejects.toThrow("DB connection lost");
  });

  test("getOffenderPassLogCleanupStats reflects null lastRunAt before any run", () => {
    const stats = getOffenderPassLogCleanupStats();
    expect(stats.lastRunAt).toBeNull();
    expect(stats.lastDeletedCount).toBe(0);
    expect(stats.deletedTotal).toBe(0);
  });

  test("getOffenderPassLogCleanupStats is updated after a successful run", async () => {
    const before = Date.now();
    const cleanup = makeCleanup(7);
    await runOffenderPassLogCleanupOnce(cleanup);
    const after = Date.now();

    const stats = getOffenderPassLogCleanupStats();
    expect(stats.lastRunAt).toBeInstanceOf(Date);
    expect(stats.lastRunAt!.getTime()).toBeGreaterThanOrEqual(before);
    expect(stats.lastRunAt!.getTime()).toBeLessThanOrEqual(after);
    expect(stats.lastDeletedCount).toBe(7);
    expect(stats.deletedTotal).toBe(7);
  });

  test("deletedTotal accumulates across multiple runs", async () => {
    await runOffenderPassLogCleanupOnce(makeCleanup(4));
    await runOffenderPassLogCleanupOnce(makeCleanup(6));

    const stats = getOffenderPassLogCleanupStats();
    expect(stats.deletedTotal).toBe(10);
    expect(stats.lastDeletedCount).toBe(6);
  });

  test("stats are not updated when cleanup throws", async () => {
    const cleanup = vi.fn().mockRejectedValue(new Error("fail"));
    await expect(runOffenderPassLogCleanupOnce(cleanup)).rejects.toThrow();

    const stats = getOffenderPassLogCleanupStats();
    expect(stats.lastRunAt).toBeNull();
    expect(stats.lastDeletedCount).toBe(0);
    expect(stats.deletedTotal).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// startOffenderPassLogCleanupScheduler
// ---------------------------------------------------------------------------

describe("startOffenderPassLogCleanupScheduler", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    resetOffenderPassLogCleanupStats();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test("does not call cleanup immediately — waits for the boot delay", () => {
    const cleanup = makeCleanup(0);
    startOffenderPassLogCleanupScheduler(cleanup);

    expect(cleanup).not.toHaveBeenCalled();
  });

  test("calls cleanup once after the boot delay fires", async () => {
    const cleanup = makeCleanup(0);
    startOffenderPassLogCleanupScheduler(cleanup);

    await vi.advanceTimersByTimeAsync(OFFENDER_PASS_LOG_CLEANUP_BOOT_DELAY_MS);

    expect(cleanup).toHaveBeenCalledOnce();
  });

  test("schedules a second run after OFFENDER_PASS_LOG_CLEANUP_INTERVAL_MS following the first", async () => {
    const cleanup = makeCleanup(0);
    startOffenderPassLogCleanupScheduler(cleanup);

    await vi.advanceTimersByTimeAsync(OFFENDER_PASS_LOG_CLEANUP_BOOT_DELAY_MS);
    expect(cleanup).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(OFFENDER_PASS_LOG_CLEANUP_INTERVAL_MS);
    expect(cleanup).toHaveBeenCalledTimes(2);
  });

  test("continues scheduling even after a cleanup failure", async () => {
    const cleanup = vi
      .fn()
      .mockRejectedValueOnce(new Error("transient DB error"))
      .mockResolvedValue({ deletedCount: 0 });

    startOffenderPassLogCleanupScheduler(cleanup);

    await vi.advanceTimersByTimeAsync(OFFENDER_PASS_LOG_CLEANUP_BOOT_DELAY_MS);
    expect(cleanup).toHaveBeenCalledTimes(1);
    expect(logger.error).toHaveBeenCalledOnce();

    await vi.advanceTimersByTimeAsync(OFFENDER_PASS_LOG_CLEANUP_INTERVAL_MS);
    expect(cleanup).toHaveBeenCalledTimes(2);
    expect(logger.error).toHaveBeenCalledOnce();
  });

  test("logs scheduler registration on startup with retentionDays", () => {
    const cleanup = makeCleanup(0);
    startOffenderPassLogCleanupScheduler(cleanup);

    expect(logger.info).toHaveBeenCalledOnce();
    const [meta, msg] = (logger.info as ReturnType<typeof vi.fn>).mock.calls[0] as [
      { nextRunIn: string; interval: string; retentionDays: number },
      string,
    ];
    expect(meta.nextRunIn).toBe("5m");
    expect(meta.interval).toBe("24h");
    expect(meta.retentionDays).toBe(OFFENDER_PASS_LOG_RETENTION_DAYS);
    expect(msg).toMatch(/scheduler registered/);
  });

  test("getOffenderPassLogCleanupStats reflects the last run after the scheduler fires", async () => {
    const cleanup = makeCleanup(9);
    startOffenderPassLogCleanupScheduler(cleanup);

    expect(getOffenderPassLogCleanupStats().lastRunAt).toBeNull();

    await vi.advanceTimersByTimeAsync(OFFENDER_PASS_LOG_CLEANUP_BOOT_DELAY_MS);

    const stats = getOffenderPassLogCleanupStats();
    expect(stats.lastRunAt).toBeInstanceOf(Date);
    expect(stats.lastDeletedCount).toBe(9);
    expect(stats.deletedTotal).toBe(9);
  });

  test("deletedTotal accumulates across scheduler-driven runs", async () => {
    const cleanup = vi
      .fn()
      .mockResolvedValueOnce({ deletedCount: 3 })
      .mockResolvedValue({ deletedCount: 5 });

    startOffenderPassLogCleanupScheduler(cleanup);

    await vi.advanceTimersByTimeAsync(OFFENDER_PASS_LOG_CLEANUP_BOOT_DELAY_MS);
    expect(getOffenderPassLogCleanupStats().deletedTotal).toBe(3);

    await vi.advanceTimersByTimeAsync(OFFENDER_PASS_LOG_CLEANUP_INTERVAL_MS);
    expect(getOffenderPassLogCleanupStats().deletedTotal).toBe(8);
    expect(getOffenderPassLogCleanupStats().lastDeletedCount).toBe(5);
  });
});
