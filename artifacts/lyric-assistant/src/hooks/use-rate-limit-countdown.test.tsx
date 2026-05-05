import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useRateLimitCountdown } from "./use-rate-limit-countdown";
import { RateLimitedError } from "@/lib/rate-limit-error";

describe("useRateLimitCountdown", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("starts at 0 and is not limited initially", () => {
    const { result } = renderHook(() => useRateLimitCountdown());
    expect(result.current.remaining).toBe(0);
    expect(result.current.isLimited).toBe(false);
  });

  it("ticks down to zero and clears the limited state", () => {
    const { result } = renderHook(() => useRateLimitCountdown());
    act(() => {
      result.current.start(3, 20);
    });
    expect(result.current.remaining).toBe(3);
    expect(result.current.isLimited).toBe(true);
    expect(result.current.limit).toBe(20);

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(result.current.remaining).toBe(2);

    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(result.current.remaining).toBe(0);
    expect(result.current.isLimited).toBe(false);
  });

  it("trips from a RateLimitedError and exposes the parsed seconds", () => {
    const { result } = renderHook(() => useRateLimitCountdown());
    let parsed: RateLimitedError | null = null;
    act(() => {
      parsed = result.current.tripFromError(new RateLimitedError(5, 20));
    });
    expect(parsed).toBeInstanceOf(RateLimitedError);
    expect(result.current.remaining).toBe(5);
    expect(result.current.isLimited).toBe(true);
  });

  it("trips from an ApiError-shaped 429 with body data", () => {
    const { result } = renderHook(() => useRateLimitCountdown());
    act(() => {
      result.current.tripFromError({ status: 429, data: { retryAfterSeconds: 7, limit: 20 } });
    });
    expect(result.current.remaining).toBe(7);
    expect(result.current.limit).toBe(20);
  });

  it("returns null and does not trip on non-rate-limit errors", () => {
    const { result } = renderHook(() => useRateLimitCountdown());
    let parsed: RateLimitedError | null = null;
    act(() => {
      parsed = result.current.tripFromError(new Error("boom"));
    });
    expect(parsed).toBeNull();
    expect(result.current.isLimited).toBe(false);
  });

  it("reset() stops the countdown immediately", () => {
    const { result } = renderHook(() => useRateLimitCountdown());
    act(() => {
      result.current.start(10);
    });
    expect(result.current.isLimited).toBe(true);
    act(() => {
      result.current.reset();
    });
    expect(result.current.remaining).toBe(0);
    expect(result.current.isLimited).toBe(false);
  });

  it("starts with remainingRequests and requestLimit undefined", () => {
    const { result } = renderHook(() => useRateLimitCountdown());
    expect(result.current.remainingRequests).toBeUndefined();
    expect(result.current.requestLimit).toBeUndefined();
  });

  it("updateFromHeaders sets remainingRequests and requestLimit", () => {
    const { result } = renderHook(() => useRateLimitCountdown());
    act(() => {
      result.current.updateFromHeaders(6, 20);
    });
    expect(result.current.remainingRequests).toBe(6);
    expect(result.current.requestLimit).toBe(20);
  });

  it("updateFromHeaders updates on subsequent calls", () => {
    const { result } = renderHook(() => useRateLimitCountdown());
    act(() => {
      result.current.updateFromHeaders(10, 20);
    });
    expect(result.current.remainingRequests).toBe(10);
    act(() => {
      result.current.updateFromHeaders(3, 20);
    });
    expect(result.current.remainingRequests).toBe(3);
    expect(result.current.requestLimit).toBe(20);
  });
});
