/**
 * Unit tests for useCompletionHold — the finish-then-dismiss timing hook.
 *
 * State machine under test:
 *   live → (isDone=true) → holding → (holdMs elapsed) → fading → (fadeMs elapsed) → hidden
 *   Any phase → (isDone=false) → live
 *
 * All timers are faked so tests run synchronously.
 */

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { vi } from "vitest";
import { useCompletionHold } from "./use-completion-hold";

const HOLD_MS = 600;
const FADE_MS = 300;

describe("useCompletionHold", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // ── 1. Initial state ──────────────────────────────────────────────────────

  describe("initial state (isDone=false)", () => {
    it("starts in the live phase: displayDone=false, visible=true, fading=false", () => {
      const { result } = renderHook(() => useCompletionHold(false));
      expect(result.current.displayDone).toBe(false);
      expect(result.current.visible).toBe(true);
      expect(result.current.fading).toBe(false);
    });

    it("stays in live phase when time advances with isDone=false", () => {
      const { result } = renderHook(() => useCompletionHold(false));
      act(() => {
        vi.advanceTimersByTime(HOLD_MS + FADE_MS + 100);
      });
      expect(result.current.displayDone).toBe(false);
      expect(result.current.visible).toBe(true);
      expect(result.current.fading).toBe(false);
    });
  });

  // ── 2. Normal hold → fade → hidden progression ────────────────────────────

  describe("normal progression: holding → fading → hidden", () => {
    it("enters holding phase immediately when isDone becomes true", () => {
      const { result, rerender } = renderHook(({ done }) => useCompletionHold(done), {
        initialProps: { done: false },
      });

      act(() => {
        rerender({ done: true });
      });

      expect(result.current.displayDone).toBe(true);
      expect(result.current.visible).toBe(true);
      expect(result.current.fading).toBe(false);
    });

    it("stays in holding phase during the hold window (before holdMs elapses)", () => {
      const { result, rerender } = renderHook(({ done }) => useCompletionHold(done), {
        initialProps: { done: false },
      });

      act(() => {
        rerender({ done: true });
      });

      act(() => {
        vi.advanceTimersByTime(HOLD_MS - 1);
      });

      expect(result.current.displayDone).toBe(true);
      expect(result.current.fading).toBe(false);
    });

    it("transitions to fading phase after holdMs elapses", () => {
      const { result, rerender } = renderHook(({ done }) => useCompletionHold(done), {
        initialProps: { done: false },
      });

      act(() => {
        rerender({ done: true });
      });

      act(() => {
        vi.advanceTimersByTime(HOLD_MS);
      });

      expect(result.current.displayDone).toBe(true);
      expect(result.current.visible).toBe(true);
      expect(result.current.fading).toBe(true);
    });

    it("stays in fading phase during the fade window (before fadeMs elapses)", () => {
      const { result, rerender } = renderHook(({ done }) => useCompletionHold(done), {
        initialProps: { done: false },
      });

      act(() => {
        rerender({ done: true });
      });

      act(() => {
        vi.advanceTimersByTime(HOLD_MS + FADE_MS - 1);
      });

      expect(result.current.displayDone).toBe(true);
      expect(result.current.fading).toBe(true);
      expect(result.current.visible).toBe(true);
    });

    it("transitions to hidden phase after holdMs + fadeMs elapses", () => {
      const { result, rerender } = renderHook(({ done }) => useCompletionHold(done), {
        initialProps: { done: false },
      });

      act(() => {
        rerender({ done: true });
      });

      act(() => {
        vi.advanceTimersByTime(HOLD_MS + FADE_MS);
      });

      expect(result.current.displayDone).toBe(false);
      expect(result.current.visible).toBe(false);
      expect(result.current.fading).toBe(false);
    });
  });

  // ── 3. isDone reverts mid-hold ────────────────────────────────────────────

  describe("isDone reverts to false mid-hold", () => {
    it("cancels the hold timer and returns to live phase immediately", () => {
      const { result, rerender } = renderHook(({ done }) => useCompletionHold(done), {
        initialProps: { done: false },
      });

      act(() => {
        rerender({ done: true });
      });

      act(() => {
        vi.advanceTimersByTime(HOLD_MS / 2);
      });

      act(() => {
        rerender({ done: false });
      });

      expect(result.current.displayDone).toBe(false);
      expect(result.current.visible).toBe(true);
      expect(result.current.fading).toBe(false);
    });

    it("does not advance to fading phase after the original holdMs if reverted", () => {
      const { result, rerender } = renderHook(({ done }) => useCompletionHold(done), {
        initialProps: { done: false },
      });

      act(() => {
        rerender({ done: true });
      });

      act(() => {
        vi.advanceTimersByTime(HOLD_MS / 2);
      });

      act(() => {
        rerender({ done: false });
      });

      act(() => {
        vi.advanceTimersByTime(HOLD_MS + FADE_MS);
      });

      expect(result.current.fading).toBe(false);
      expect(result.current.visible).toBe(true);
    });
  });

  // ── 4. isDone reverts mid-fade ────────────────────────────────────────────

  describe("isDone reverts to false mid-fade", () => {
    it("cancels the fade timer and returns to live phase immediately", () => {
      const { result, rerender } = renderHook(({ done }) => useCompletionHold(done), {
        initialProps: { done: false },
      });

      act(() => {
        rerender({ done: true });
      });

      act(() => {
        vi.advanceTimersByTime(HOLD_MS + FADE_MS / 2);
      });

      expect(result.current.fading).toBe(true);

      act(() => {
        rerender({ done: false });
      });

      expect(result.current.displayDone).toBe(false);
      expect(result.current.visible).toBe(true);
      expect(result.current.fading).toBe(false);
    });

    it("does not reach hidden phase after the original fadeMs if reverted mid-fade", () => {
      const { result, rerender } = renderHook(({ done }) => useCompletionHold(done), {
        initialProps: { done: false },
      });

      act(() => {
        rerender({ done: true });
      });

      act(() => {
        vi.advanceTimersByTime(HOLD_MS + FADE_MS / 2);
      });

      act(() => {
        rerender({ done: false });
      });

      act(() => {
        vi.advanceTimersByTime(FADE_MS);
      });

      expect(result.current.visible).toBe(true);
      expect(result.current.fading).toBe(false);
    });
  });

  // ── 5. Mounting with isDone=true ──────────────────────────────────────────

  describe("mounting with isDone=true", () => {
    it("starts in holding phase immediately (no time elapsed)", () => {
      const { result } = renderHook(() => useCompletionHold(true));
      expect(result.current.displayDone).toBe(true);
      expect(result.current.visible).toBe(true);
      expect(result.current.fading).toBe(false);
    });

    it("advances through the full sequence when mounted with isDone=true", () => {
      const { result } = renderHook(() => useCompletionHold(true));

      act(() => {
        vi.advanceTimersByTime(HOLD_MS);
      });
      expect(result.current.fading).toBe(true);

      act(() => {
        vi.advanceTimersByTime(FADE_MS);
      });
      expect(result.current.visible).toBe(false);
    });
  });

  // ── 6. Custom timing values ───────────────────────────────────────────────

  describe("custom holdMs and fadeMs", () => {
    it("respects a custom holdMs (200ms hold, 100ms fade)", () => {
      const { result, rerender } = renderHook(
        ({ done }) => useCompletionHold(done, 200, 100),
        { initialProps: { done: false } },
      );

      act(() => {
        rerender({ done: true });
      });

      act(() => {
        vi.advanceTimersByTime(199);
      });
      expect(result.current.fading).toBe(false);

      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(result.current.fading).toBe(true);

      act(() => {
        vi.advanceTimersByTime(100);
      });
      expect(result.current.visible).toBe(false);
    });
  });
});
