import { useState, useEffect, useRef } from "react";

export function useCyclingPhrase(phrases: string[], intervalMs: number, active: boolean): string {
  const [index, setIndex] = useState(0);
  const indexRef = useRef(0);

  useEffect(() => {
    if (!active) {
      indexRef.current = 0;
      setIndex(0);
      return;
    }

    const timer = setInterval(() => {
      indexRef.current = (indexRef.current + 1) % phrases.length;
      setIndex(indexRef.current);
    }, intervalMs);

    return () => clearInterval(timer);
  }, [active, intervalMs, phrases.length]);

  return phrases[index] ?? phrases[0] ?? "";
}
