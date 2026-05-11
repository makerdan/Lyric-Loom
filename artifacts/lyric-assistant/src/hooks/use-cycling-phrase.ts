import { useState, useEffect, useRef } from "react";

export interface CyclingPhrase {
  phrase: string;
  visible: boolean;
}

const FADE_MS = 200;

export function useCyclingPhrase(
  phrases: string[],
  intervalMs: number,
  active: boolean,
): CyclingPhrase {
  const [index, setIndex] = useState(0);
  const [visible, setVisible] = useState(true);
  const indexRef = useRef(0);
  const swapRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!active) {
      if (swapRef.current !== null) {
        clearTimeout(swapRef.current);
        swapRef.current = null;
      }
      indexRef.current = 0;
      setIndex(0);
      setVisible(true);
      return;
    }

    const timer = setInterval(() => {
      setVisible(false);
      swapRef.current = setTimeout(() => {
        swapRef.current = null;
        indexRef.current = (indexRef.current + 1) % phrases.length;
        setIndex(indexRef.current);
        setVisible(true);
      }, FADE_MS);
    }, intervalMs);

    return () => {
      clearInterval(timer);
      if (swapRef.current !== null) {
        clearTimeout(swapRef.current);
        swapRef.current = null;
      }
    };
  }, [active, intervalMs, phrases.length]);

  return { phrase: phrases[index] ?? phrases[0] ?? "", visible };
}
