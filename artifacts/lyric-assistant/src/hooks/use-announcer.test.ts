import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useAnnouncer } from "./use-announcer";

describe("useAnnouncer", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe("liveRegionProps", () => {
    it("has aria-live set to polite", () => {
      const { result } = renderHook(() => useAnnouncer());
      expect(result.current.liveRegionProps["aria-live"]).toBe("polite");
    });

    it("has aria-atomic set to true", () => {
      const { result } = renderHook(() => useAnnouncer());
      expect(result.current.liveRegionProps["aria-atomic"]).toBe(true);
    });

    it("has className set to sr-only", () => {
      const { result } = renderHook(() => useAnnouncer());
      expect(result.current.liveRegionProps.className).toBe("sr-only");
    });

    it("includes a ref object", () => {
      const { result } = renderHook(() => useAnnouncer());
      expect(result.current.liveRegionProps.ref).toBeDefined();
      expect(typeof result.current.liveRegionProps.ref).toBe("object");
    });
  });

  describe("announce()", () => {
    it("sets textContent on the live region after 500ms", () => {
      const { result } = renderHook(() => useAnnouncer());
      const div = document.createElement("div");
      result.current.liveRegionProps.ref.current = div;

      act(() => {
        result.current.announce("Hello screen reader");
      });

      expect(div.textContent).toBe("");

      act(() => {
        vi.advanceTimersByTime(499);
      });
      expect(div.textContent).toBe("");

      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(div.textContent).toBe("Hello screen reader");
    });

    it("cancels a pending timer when called again before the delay elapses", () => {
      const { result } = renderHook(() => useAnnouncer());
      const div = document.createElement("div");
      result.current.liveRegionProps.ref.current = div;

      act(() => {
        result.current.announce("first message");
      });

      act(() => {
        vi.advanceTimersByTime(300);
      });
      expect(div.textContent).toBe("");

      act(() => {
        result.current.announce("second message");
      });

      act(() => {
        vi.advanceTimersByTime(499);
      });
      expect(div.textContent).toBe("");

      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(div.textContent).toBe("second message");
    });

    it("does not set textContent when the ref is not attached", () => {
      const { result } = renderHook(() => useAnnouncer());

      act(() => {
        result.current.announce("ignored message");
      });

      act(() => {
        vi.advanceTimersByTime(500);
      });
    });
  });

  describe("cleanup on unmount", () => {
    it("clears the pending timer so textContent is never set after unmount", () => {
      const { result, unmount } = renderHook(() => useAnnouncer());
      const div = document.createElement("div");
      result.current.liveRegionProps.ref.current = div;

      act(() => {
        result.current.announce("pending message");
      });

      act(() => {
        vi.advanceTimersByTime(200);
      });
      expect(div.textContent).toBe("");

      unmount();

      act(() => {
        vi.advanceTimersByTime(500);
      });
      expect(div.textContent).toBe("");
    });
  });
});
