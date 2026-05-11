import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import {
  runAutosaveCleanupOnce,
  startAutosaveCleanupScheduler,
  getCleanupStats,
  resetCleanupStats,
  CLEANUP_BOOT_DELAY_MS,
  CLEANUP_INTERVAL_MS,
} from "./autosave-cleanup-scheduler";

vi.mock("./logger", () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
  },
}));

import { logger } from "./logger";

describe("runAutosaveCleanupOnce", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetCleanupStats();
  });

  test("calls the cleanup function and returns its deletedCount", async () => {
    const cleanup = vi.fn().mockResolvedValue({ deletedCount: 5 });
    const result = await runAutosaveCleanupOnce(cleanup);

    expect(cleanup).toHaveBeenCalledOnce();
    expect(result).toEqual({ deletedCount: 5 });
  });

  test("logs the deleted count and duration when rows are removed", async () => {
    const cleanup = vi.fn().mockResolvedValue({ deletedCount: 3 });
    await runAutosaveCleanupOnce(cleanup);

    expect(logger.info).toHaveBeenCalledOnce();
    const [meta, msg] = (logger.info as ReturnType<typeof vi.fn>).mock.calls[0] as [
      { deletedCount: number; durationMs: number },
      string,
    ];
    expect(meta.deletedCount).toBe(3);
    expect(typeof meta.durationMs).toBe("number");
    expect(msg).toMatch(/3 orphaned row/);
  });

  test("logs a different message when no rows were deleted", async () => {
    const cleanup = vi.fn().mockResolvedValue({ deletedCount: 0 });
    await runAutosaveCleanupOnce(cleanup);

    const [meta, msg] = (logger.info as ReturnType<typeof vi.fn>).mock.calls[0] as [
      { deletedCount: number },
      string,
    ];
    expect(meta.deletedCount).toBe(0);
    expect(msg).toMatch(/no orphaned rows/);
  });

  test("propagates errors so the scheduler can catch and log them", async () => {
    const cleanup = vi.fn().mockRejectedValue(new Error("DB connection lost"));
    await expect(runAutosaveCleanupOnce(cleanup)).rejects.toThrow("DB connection lost");
  });

  test("getCleanupStats reflects null lastRunAt before any run", () => {
    const stats = getCleanupStats();
    expect(stats.lastRunAt).toBeNull();
    expect(stats.lastDeletedCount).toBe(0);
    expect(stats.deletedTotal).toBe(0);
  });

  test("getCleanupStats is updated after a successful run", async () => {
    const before = Date.now();
    const cleanup = vi.fn().mockResolvedValue({ deletedCount: 7 });
    await runAutosaveCleanupOnce(cleanup);
    const after = Date.now();

    const stats = getCleanupStats();
    expect(stats.lastRunAt).toBeInstanceOf(Date);
    expect(stats.lastRunAt!.getTime()).toBeGreaterThanOrEqual(before);
    expect(stats.lastRunAt!.getTime()).toBeLessThanOrEqual(after);
    expect(stats.lastDeletedCount).toBe(7);
    expect(stats.deletedTotal).toBe(7);
  });

  test("deletedTotal accumulates across multiple runs", async () => {
    await runAutosaveCleanupOnce(vi.fn().mockResolvedValue({ deletedCount: 4 }));
    await runAutosaveCleanupOnce(vi.fn().mockResolvedValue({ deletedCount: 6 }));

    const stats = getCleanupStats();
    expect(stats.deletedTotal).toBe(10);
    expect(stats.lastDeletedCount).toBe(6);
  });

  test("stats are not updated when cleanup throws", async () => {
    const cleanup = vi.fn().mockRejectedValue(new Error("fail"));
    await expect(runAutosaveCleanupOnce(cleanup)).rejects.toThrow();

    const stats = getCleanupStats();
    expect(stats.lastRunAt).toBeNull();
    expect(stats.lastDeletedCount).toBe(0);
    expect(stats.deletedTotal).toBe(0);
  });
});

describe("startAutosaveCleanupScheduler", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    resetCleanupStats();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test("does not call cleanup immediately — waits for the boot delay", () => {
    const cleanup = vi.fn().mockResolvedValue({ deletedCount: 0 });
    startAutosaveCleanupScheduler(cleanup);

    expect(cleanup).not.toHaveBeenCalled();
  });

  test("calls cleanup once after the boot delay fires", async () => {
    const cleanup = vi.fn().mockResolvedValue({ deletedCount: 0 });
    startAutosaveCleanupScheduler(cleanup);

    // Advance exactly to the boot delay — one pass fires, then the scheduler
    // arms the next timer (CLEANUP_INTERVAL_MS away) and stops there.
    await vi.advanceTimersByTimeAsync(CLEANUP_BOOT_DELAY_MS);

    expect(cleanup).toHaveBeenCalledOnce();
  });

  test("schedules a second run after CLEANUP_INTERVAL_MS following the first", async () => {
    const cleanup = vi.fn().mockResolvedValue({ deletedCount: 0 });
    startAutosaveCleanupScheduler(cleanup);

    // Fire the boot-delay timer and let the first pass complete.
    await vi.advanceTimersByTimeAsync(CLEANUP_BOOT_DELAY_MS);
    expect(cleanup).toHaveBeenCalledTimes(1);

    // Advance by the recurring interval to trigger the second pass.
    await vi.advanceTimersByTimeAsync(CLEANUP_INTERVAL_MS);
    expect(cleanup).toHaveBeenCalledTimes(2);
  });

  test("continues scheduling even after a cleanup failure", async () => {
    const cleanup = vi
      .fn()
      .mockRejectedValueOnce(new Error("transient DB error"))
      .mockResolvedValue({ deletedCount: 0 });

    startAutosaveCleanupScheduler(cleanup);

    // First run fails.
    await vi.advanceTimersByTimeAsync(CLEANUP_BOOT_DELAY_MS);
    expect(cleanup).toHaveBeenCalledTimes(1);
    expect(logger.error).toHaveBeenCalledOnce();

    // Scheduler should still fire again on the next interval.
    await vi.advanceTimersByTimeAsync(CLEANUP_INTERVAL_MS);
    expect(cleanup).toHaveBeenCalledTimes(2);
    // No second error log — the second call succeeded.
    expect(logger.error).toHaveBeenCalledOnce();
  });

  test("logs scheduler registration on startup", () => {
    const cleanup = vi.fn().mockResolvedValue({ deletedCount: 0 });
    startAutosaveCleanupScheduler(cleanup);

    expect(logger.info).toHaveBeenCalledOnce();
    const [meta, msg] = (logger.info as ReturnType<typeof vi.fn>).mock.calls[0] as [
      { nextRunIn: string; interval: string },
      string,
    ];
    expect(meta.nextRunIn).toBe("2m");
    expect(meta.interval).toBe("24h");
    expect(msg).toMatch(/scheduler registered/);
  });

  test("getCleanupStats reflects the last run after the scheduler fires", async () => {
    const cleanup = vi.fn().mockResolvedValue({ deletedCount: 9 });
    startAutosaveCleanupScheduler(cleanup);

    expect(getCleanupStats().lastRunAt).toBeNull();

    await vi.advanceTimersByTimeAsync(CLEANUP_BOOT_DELAY_MS);

    const stats = getCleanupStats();
    expect(stats.lastRunAt).toBeInstanceOf(Date);
    expect(stats.lastDeletedCount).toBe(9);
    expect(stats.deletedTotal).toBe(9);
  });

  test("deletedTotal accumulates across scheduler-driven runs", async () => {
    const cleanup = vi
      .fn()
      .mockResolvedValueOnce({ deletedCount: 3 })
      .mockResolvedValue({ deletedCount: 5 });

    startAutosaveCleanupScheduler(cleanup);

    await vi.advanceTimersByTimeAsync(CLEANUP_BOOT_DELAY_MS);
    expect(getCleanupStats().deletedTotal).toBe(3);

    await vi.advanceTimersByTimeAsync(CLEANUP_INTERVAL_MS);
    expect(getCleanupStats().deletedTotal).toBe(8);
    expect(getCleanupStats().lastDeletedCount).toBe(5);
  });
});
