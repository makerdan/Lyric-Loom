import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import {
  checkPricingStaleness,
  startPricingStalenessScheduler,
  resetAlertState,
  PRICING_WARN_AHEAD_DAYS,
  PRICING_ALERTER_BOOT_DELAY_MS,
  PRICING_ALERTER_INTERVAL_MS,
} from "./pricing-staleness-alerter";
import { PRICING_LAST_VERIFIED, PRICING_STALENESS_DAYS } from "./model-pricing";

vi.mock("./logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

vi.mock("./spend-spike-alerter", () => ({
  getSpikeSettings: vi.fn().mockResolvedValue({
    multiplier: 3,
    recipient: "admin@example.com",
  }),
}));

vi.mock("./email", () => ({
  sendEmail: vi.fn().mockResolvedValue({ ok: true }),
}));

import { logger } from "./logger";
import { getSpikeSettings } from "./spend-spike-alerter";
import { sendEmail } from "./email";

/* ── Helpers ─────────────────────────────────────────────────────────────── */

/** Returns a Date that is `ageDays` after PRICING_LAST_VERIFIED. */
function dateAtAge(ageDays: number): Date {
  const base = Date.parse(`${PRICING_LAST_VERIFIED}T00:00:00Z`);
  return new Date(base + ageDays * 24 * 60 * 60 * 1000);
}

const WARN_THRESHOLD = PRICING_STALENESS_DAYS - PRICING_WARN_AHEAD_DAYS;

/* ── checkPricingStaleness ────────────────────────────────────────────────── */

describe("checkPricingStaleness", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetAlertState();
  });

  test("returns not-in-window when pricing is fresh (ageDays < warn threshold)", async () => {
    const result = await checkPricingStaleness(dateAtAge(WARN_THRESHOLD - 1));
    expect(result.warned).toBe(false);
    expect(result.skippedReason).toBe("not-in-window");
    expect(sendEmail).not.toHaveBeenCalled();
  });

  test("sends an alert email when ageDays >= warn threshold", async () => {
    const result = await checkPricingStaleness(dateAtAge(WARN_THRESHOLD));
    expect(result.warned).toBe(true);
    expect(result.skippedReason).toBeUndefined();
    expect(sendEmail).toHaveBeenCalledOnce();
  });

  test("email subject includes days until stale", async () => {
    await checkPricingStaleness(dateAtAge(WARN_THRESHOLD));
    const [args] = (sendEmail as ReturnType<typeof vi.fn>).mock.calls[0] as [
      { to: string; subject: string; text: string; html: string },
    ];
    expect(args.subject).toMatch(/\d+ days?/);
    expect(args.to).toBe("admin@example.com");
  });

  test("email body includes provider pricing links", async () => {
    await checkPricingStaleness(dateAtAge(WARN_THRESHOLD));
    const [args] = (sendEmail as ReturnType<typeof vi.fn>).mock.calls[0] as [
      { text: string; html: string },
    ];
    expect(args.text).toContain("poe.com/api_pricing");
    expect(args.text).toContain("platform.moonshot.cn/docs/pricing");
    expect(args.text).toContain("platform.openai.com/docs/pricing");
    expect(args.html).toContain("poe.com/api_pricing");
  });

  test("does not send a second alert for the same PRICING_LAST_VERIFIED version", async () => {
    await checkPricingStaleness(dateAtAge(WARN_THRESHOLD));
    await checkPricingStaleness(dateAtAge(WARN_THRESHOLD + 1));

    expect(sendEmail).toHaveBeenCalledOnce();
    const second = await checkPricingStaleness(dateAtAge(WARN_THRESHOLD + 2));
    expect(second.skippedReason).toBe("already-alerted");
  });

  test("resetAlertState allows a new alert to fire for the same version", async () => {
    await checkPricingStaleness(dateAtAge(WARN_THRESHOLD));
    expect(sendEmail).toHaveBeenCalledTimes(1);

    resetAlertState();
    await checkPricingStaleness(dateAtAge(WARN_THRESHOLD));
    expect(sendEmail).toHaveBeenCalledTimes(2);
  });

  test("skips email and logs a warning when no recipient is configured", async () => {
    (getSpikeSettings as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      multiplier: 3,
      recipient: "",
    });
    const result = await checkPricingStaleness(dateAtAge(WARN_THRESHOLD));
    expect(result.warned).toBe(false);
    expect(result.skippedReason).toBe("no-recipient");
    expect(sendEmail).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalled();
  });

  test("result contains correct ageDays, warnThresholdDays, and daysUntilStale", async () => {
    const ageDays = WARN_THRESHOLD + 3;
    const result = await checkPricingStaleness(dateAtAge(ageDays));
    expect(result.ageDays).toBe(ageDays);
    expect(result.warnThresholdDays).toBe(WARN_THRESHOLD);
    expect(result.daysUntilStale).toBe(PRICING_STALENESS_DAYS - ageDays);
  });

  test("logs a warn-level message when alert fires", async () => {
    await checkPricingStaleness(dateAtAge(WARN_THRESHOLD));
    expect(logger.warn).toHaveBeenCalled();
    const [, msg] = (logger.warn as ReturnType<typeof vi.fn>).mock.calls.at(-1) as [
      unknown,
      string,
    ];
    expect(msg).toMatch(/warn window reached/);
  });
});

/* ── startPricingStalenessScheduler ─────────────────────────────────────── */

describe("startPricingStalenessScheduler", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    resetAlertState();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  /** A no-op check that simulates a fresh (not-in-window) pricing table. */
  function makeNoopCheck() {
    return vi.fn().mockResolvedValue({
      ageDays: 0,
      warnThresholdDays: WARN_THRESHOLD,
      daysUntilStale: PRICING_STALENESS_DAYS,
      warned: false,
      skippedReason: "not-in-window" as const,
    });
  }

  test("logs scheduler registration on startup", () => {
    startPricingStalenessScheduler(makeNoopCheck());
    expect(logger.info).toHaveBeenCalledOnce();
    const [meta, msg] = (logger.info as ReturnType<typeof vi.fn>).mock.calls[0] as [
      { nextRunIn: string; interval: string },
      string,
    ];
    expect(meta.nextRunIn).toBe("5m");
    expect(meta.interval).toBe("24h");
    expect(msg).toMatch(/scheduler registered/);
  });

  test("does not call check immediately — waits for the boot delay", () => {
    const check = makeNoopCheck();
    startPricingStalenessScheduler(check);
    expect(check).not.toHaveBeenCalled();
  });

  test("calls check once after the boot delay fires", async () => {
    const check = makeNoopCheck();
    startPricingStalenessScheduler(check);
    await vi.advanceTimersByTimeAsync(PRICING_ALERTER_BOOT_DELAY_MS);
    expect(check).toHaveBeenCalledOnce();
  });

  test("repeats after PRICING_ALERTER_INTERVAL_MS", async () => {
    const check = makeNoopCheck();
    startPricingStalenessScheduler(check);
    await vi.advanceTimersByTimeAsync(PRICING_ALERTER_BOOT_DELAY_MS);
    expect(check).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(PRICING_ALERTER_INTERVAL_MS);
    expect(check).toHaveBeenCalledTimes(2);
  });

  test("continues scheduling even after a check throws", async () => {
    const check = vi
      .fn()
      .mockRejectedValueOnce(new Error("DB unavailable"))
      .mockResolvedValue({
        ageDays: 0,
        warnThresholdDays: WARN_THRESHOLD,
        daysUntilStale: PRICING_STALENESS_DAYS,
        warned: false,
        skippedReason: "not-in-window" as const,
      });

    startPricingStalenessScheduler(check);
    await vi.advanceTimersByTimeAsync(PRICING_ALERTER_BOOT_DELAY_MS);
    expect(logger.error).toHaveBeenCalledOnce();

    // Scheduler must still fire again after the failure.
    await vi.advanceTimersByTimeAsync(PRICING_ALERTER_INTERVAL_MS);
    expect(check).toHaveBeenCalledTimes(2);
    expect(logger.error).toHaveBeenCalledOnce(); // no second error
  });

  test("logs warn when the injected check reports warned=true", async () => {
    const check = vi.fn().mockResolvedValue({
      ageDays: WARN_THRESHOLD + 3,
      warnThresholdDays: WARN_THRESHOLD,
      daysUntilStale: PRICING_WARN_AHEAD_DAYS - 3,
      warned: true,
    });
    startPricingStalenessScheduler(check);
    await vi.advanceTimersByTimeAsync(PRICING_ALERTER_BOOT_DELAY_MS);
    expect(logger.warn).toHaveBeenCalled();
    const [, msg] = (logger.warn as ReturnType<typeof vi.fn>).mock.calls.at(-1) as [
      unknown,
      string,
    ];
    expect(msg).toMatch(/WARN sent/);
  });

  test("exports match the spike-alerter timing constants (5m boot, 24h interval)", () => {
    expect(PRICING_ALERTER_BOOT_DELAY_MS).toBe(5 * 60 * 1000);
    expect(PRICING_ALERTER_INTERVAL_MS).toBe(24 * 60 * 60 * 1000);
  });
});
