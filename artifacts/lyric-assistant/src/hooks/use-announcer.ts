import { useRef, useEffect, useCallback } from "react";

const ANNOUNCE_DELAY_MS = 500;

export function useAnnouncer() {
  const liveRegionRef = useRef<HTMLDivElement | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const announce = useCallback((message: string) => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      if (liveRegionRef.current) {
        liveRegionRef.current.textContent = message;
      }
    }, ANNOUNCE_DELAY_MS);
  }, []);

  const announceImmediate = useCallback((message: string) => {
    if (timerRef.current) clearTimeout(timerRef.current);
    if (liveRegionRef.current) {
      liveRegionRef.current.textContent = message;
    }
  }, []);

  const liveRegionProps = {
    ref: liveRegionRef,
    "aria-live": "polite" as const,
    "aria-atomic": true,
    className: "sr-only",
  };

  return { announce, announceImmediate, liveRegionProps };
}
