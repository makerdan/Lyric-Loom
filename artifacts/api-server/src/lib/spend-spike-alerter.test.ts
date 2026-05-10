import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import {
  checkSpendSpike,
  runSpendSpikeCheckOnce,
  startSpendSpikeAlerter,
  SPIKE_BOOT_DELAY_MS,
  SPIKE_CHECK_INTERVAL_MS,
  BASELINE_DAYS,
  DEFAULT_SPIKE_MULTIPLIER,
} from "./spend-spike-alerter";

vi.mock("./logger", () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock("./email", () => ({
  isEmailConfigured: vi.fn(() => true),
  sendEmail: vi.fn(async () => ({ ok: true })),
}));

import { logger } from "./logger";
import { sendEmail } from "./email";

// ── Query mock helpers ─────────────────────────────────────────────────────

type MockQueryFn = ReturnType<typeof vi.fn>;

/**
 * Build a mock queryFn that returns deterministic rows for each of the four
 * queries fired by checkSpendSpike (in order):
 *   1. Yesterday's tokens by model
 *   2. Baseline daily tokens
 *   3. Top songs yesterday
 *   4. Top models yesterday
 */
function makeQueryFn({
  yesterdayRows = [] as { model: string; input_tokens: string; output_tokens: string }[],
  baselineRows = [] as { day: string; day_tokens: string }[],
  topSongRows = [] as { song_id: number; total_tokens: string }[],
  topModelRows = [] as { model: string; total_tokens: string }[],
} = {}): MockQueryFn {
  return vi
    .fn()
    .mockResolvedValueOnce({ rows: yesterdayRows })
    .mockResolvedValueOnce({ rows: baselineRows })
    .mockResolvedValueOnce({ rows: topSongRows })
    .mockResolvedValueOnce({ rows: topModelRows });
}

// ── checkSpendSpike ────────────────────────────────────────────────────────

describe("checkSpendSpike", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env["SPEND_SPIKE_MULTIPLIER"];
    delete process.env["SPEND_SPIKE_ALERT_RECIPIENT"];
  });

  test("returns no spike when yesterday is below the baseline threshold", async () => {
    const baselineRows = Array.from({ length: 10 }, (_, i) => ({
      day: `2026-04-${String(i + 1).padStart(2, "0")}`,
      day_tokens: "1000",
    }));
    const queryFn = makeQueryFn({
      yesterdayRows: [{ model: "gpt-4o-mini", input_tokens: "500", output_tokens: "200" }],
      baselineRows,
    });

    const result = await checkSpendSpike(queryFn as never);

    expect(result.spikeDetected).toBe(false);
    expect(result.yesterdayTokens).toBe(700);
    // baselineTokens = 10_000 / 14 ≈ 714
    expect(result.baselineTokens).toBeCloseTo(10_000 / 14, 1);
    expect(result.ratio).toBeLessThan(result.multiplier);
  });

  test("detects a spike when yesterday far exceeds the baseline", async () => {
    const baselineRows = Array.from({ length: 14 }, (_, i) => ({
      day: `2026-04-${String(i + 1).padStart(2, "0")}`,
      day_tokens: "1000",
    }));
    const queryFn = makeQueryFn({
      yesterdayRows: [{ model: "gpt-4o-mini", input_tokens: "5000", output_tokens: "5000" }],
      baselineRows,
    });

    const result = await checkSpendSpike(queryFn as never);

    expect(result.spikeDetected).toBe(true);
    expect(result.yesterdayTokens).toBe(10_000);
    expect(result.baselineTokens).toBe(1_000); // 14_000 / 14
    expect(result.ratio).toBe(10); // 10_000 / 1_000
  });

  test("uses the default multiplier (2.0) when env var is absent", async () => {
    const baselineRows = Array.from({ length: 14 }, () => ({ day: "x", day_tokens: "1000" }));
    const queryFn = makeQueryFn({
      yesterdayRows: [{ model: "m", input_tokens: "1500", output_tokens: "1500" }],
      baselineRows,
    });
    const result = await checkSpendSpike(queryFn as never);

    expect(result.multiplier).toBe(DEFAULT_SPIKE_MULTIPLIER);
    expect(result.spikeDetected).toBe(true); // 3000 / 1000 = 3 > 2
  });

  test("respects a custom SPEND_SPIKE_MULTIPLIER env var", async () => {
    process.env["SPEND_SPIKE_MULTIPLIER"] = "5";
    const baselineRows = Array.from({ length: 14 }, () => ({ day: "x", day_tokens: "1000" }));
    const queryFn = makeQueryFn({
      yesterdayRows: [{ model: "m", input_tokens: "1500", output_tokens: "1500" }],
      baselineRows,
    });
    const result = await checkSpendSpike(queryFn as never);

    expect(result.multiplier).toBe(5);
    expect(result.spikeDetected).toBe(false); // 3000 / 1000 = 3 < 5
  });

  test("does not spike when yesterday has zero tokens (empty day)", async () => {
    const baselineRows = Array.from({ length: 14 }, () => ({ day: "x", day_tokens: "1000" }));
    const queryFn = makeQueryFn({ baselineRows });

    const result = await checkSpendSpike(queryFn as never);

    expect(result.yesterdayTokens).toBe(0);
    expect(result.spikeDetected).toBe(false);
  });

  test("does not spike (ratio=0) when baseline is zero — prevents division by zero", async () => {
    const queryFn = makeQueryFn({
      yesterdayRows: [{ model: "m", input_tokens: "9000", output_tokens: "1000" }],
    });

    const result = await checkSpendSpike(queryFn as never);

    expect(result.baselineTokens).toBe(0);
    expect(result.ratio).toBe(0);
    expect(result.spikeDetected).toBe(false);
  });

  test("includes top songs and models in the result", async () => {
    const queryFn = makeQueryFn({
      topSongRows: [
        { song_id: 42, total_tokens: "8000" },
        { song_id: 7, total_tokens: "3000" },
      ],
      topModelRows: [{ model: "gpt-4o-mini", total_tokens: "11000" }],
    });

    const result = await checkSpendSpike(queryFn as never);

    expect(result.topSongs).toEqual([
      { songId: 42, totalTokens: 8000 },
      { songId: 7, totalTokens: 3000 },
    ]);
    expect(result.topModels).toEqual([{ model: "gpt-4o-mini", totalTokens: 11000 }]);
  });

  test("handles null token columns gracefully", async () => {
    const baselineRows = Array.from({ length: 14 }, () => ({ day: "x", day_tokens: "1000" }));
    const queryFn = makeQueryFn({
      yesterdayRows: [{ model: "m", input_tokens: null as never, output_tokens: null as never }],
      baselineRows,
    });

    const result = await checkSpendSpike(queryFn as never);

    expect(result.yesterdayTokens).toBe(0);
  });
});

// ── runSpendSpikeCheckOnce ─────────────────────────────────────────────────

describe("runSpendSpikeCheckOnce", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env["SPEND_SPIKE_MULTIPLIER"];
    delete process.env["SPEND_SPIKE_ALERT_RECIPIENT"];
  });

  test("logs info (no spike) and does not send email when below threshold", async () => {
    const queryFn = makeQueryFn();
    await runSpendSpikeCheckOnce(queryFn as never);

    expect(logger.info).toHaveBeenCalledOnce();
    const [, msg] = (logger.info as ReturnType<typeof vi.fn>).mock.calls[0] as [unknown, string];
    expect(msg).toMatch(/no spike/);
    expect(sendEmail).not.toHaveBeenCalled();
  });

  test("logs a warning and sends email when spike is detected and recipient is set", async () => {
    process.env["SPEND_SPIKE_ALERT_RECIPIENT"] = "admin@example.com";
    const baselineRows = Array.from({ length: 14 }, () => ({ day: "x", day_tokens: "1000" }));
    const queryFn = makeQueryFn({
      yesterdayRows: [{ model: "gpt-4o-mini", input_tokens: "5000", output_tokens: "5000" }],
      baselineRows,
    });

    await runSpendSpikeCheckOnce(queryFn as never);

    expect(logger.warn).toHaveBeenCalled();
    const warnCalls = (logger.warn as ReturnType<typeof vi.fn>).mock.calls;
    const spikeMsg = warnCalls.find(
      ([, msg]: [unknown, string]) => typeof msg === "string" && msg.includes("SPIKE"),
    );
    expect(spikeMsg).toBeDefined();

    expect(sendEmail).toHaveBeenCalledOnce();
    const [emailParams] = (sendEmail as ReturnType<typeof vi.fn>).mock.calls[0] as [
      { to: string; subject: string; text: string; html: string },
    ];
    expect(emailParams.to).toBe("admin@example.com");
    expect(emailParams.subject).toMatch(/spike/i);
    expect(emailParams.text).toMatch(/Baseline/);
    expect(emailParams.html).toMatch(/Top songs/);
  });

  test("logs a warning but skips email when no recipient is configured", async () => {
    const baselineRows = Array.from({ length: 14 }, () => ({ day: "x", day_tokens: "1000" }));
    const queryFn = makeQueryFn({
      yesterdayRows: [{ model: "gpt-4o-mini", input_tokens: "5000", output_tokens: "5000" }],
      baselineRows,
    });

    await runSpendSpikeCheckOnce(queryFn as never);

    expect(logger.warn).toHaveBeenCalled();
    expect(sendEmail).not.toHaveBeenCalled();
  });

  test("propagates DB errors so the scheduler can catch and log them", async () => {
    const queryFn = vi.fn().mockRejectedValue(new Error("DB unavailable"));
    await expect(runSpendSpikeCheckOnce(queryFn as never)).rejects.toThrow("DB unavailable");
  });
});

// ── startSpendSpikeAlerter ─────────────────────────────────────────────────

describe("startSpendSpikeAlerter", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    delete process.env["SPEND_SPIKE_MULTIPLIER"];
    delete process.env["SPEND_SPIKE_ALERT_RECIPIENT"];
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test("does not run immediately — waits for the boot delay", () => {
    const queryFn = vi.fn();
    startSpendSpikeAlerter(queryFn as never);

    expect(queryFn).not.toHaveBeenCalled();
  });

  test("runs once after the boot delay fires", async () => {
    const queryFn = makeQueryFn();
    startSpendSpikeAlerter(queryFn as never);

    await vi.advanceTimersByTimeAsync(SPIKE_BOOT_DELAY_MS);

    expect(queryFn).toHaveBeenCalled();
  });

  test("schedules a second run after SPIKE_CHECK_INTERVAL_MS", async () => {
    let callCount = 0;
    const queryFn = vi.fn().mockImplementation(async () => {
      callCount++;
      return { rows: [] };
    });
    startSpendSpikeAlerter(queryFn as never);

    await vi.advanceTimersByTimeAsync(SPIKE_BOOT_DELAY_MS);
    const afterFirst = callCount;

    await vi.advanceTimersByTimeAsync(SPIKE_CHECK_INTERVAL_MS);
    expect(callCount).toBeGreaterThan(afterFirst);
  });

  test("continues scheduling even after a check failure", async () => {
    let calls = 0;
    const queryFn = vi.fn().mockImplementation(async () => {
      calls++;
      if (calls === 1) throw new Error("transient DB error");
      return { rows: [] };
    });
    startSpendSpikeAlerter(queryFn as never);

    await vi.advanceTimersByTimeAsync(SPIKE_BOOT_DELAY_MS);
    expect(logger.error).toHaveBeenCalledOnce();

    await vi.advanceTimersByTimeAsync(SPIKE_CHECK_INTERVAL_MS);
    expect(calls).toBeGreaterThan(1);
    expect(logger.error).toHaveBeenCalledOnce();
  });

  test("logs scheduler registration with correct timing metadata", () => {
    const queryFn = vi.fn();
    startSpendSpikeAlerter(queryFn as never);

    expect(logger.info).toHaveBeenCalledOnce();
    const [meta, msg] = (logger.info as ReturnType<typeof vi.fn>).mock.calls[0] as [
      { nextRunIn: string; interval: string; baselineDays: number },
      string,
    ];
    expect(meta.nextRunIn).toBe("5m");
    expect(meta.interval).toBe("24h");
    expect(meta.baselineDays).toBe(BASELINE_DAYS);
    expect(msg).toMatch(/scheduler registered/);
  });
});
