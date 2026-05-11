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

  useEffect(() => {
    if (!active) {
      indexRef.current = 0;
      setIndex(0);
      setVisible(true);
      return;
    }

    const timer = setInterval(() => {
      setVisible(false);
      const swap = setTimeout(() => {
        indexRef.current = (indexRef.current + 1) % phrases.length;
        setIndex(indexRef.current);
        setVisible(true);
      }, FADE_MS);
      return () => clearTimeout(swap);
    }, intervalMs);

    return () => clearInterval(timer);
  }, [active, intervalMs, phrases.length]);

  return { phrase: phrases[index] ?? phrases[0] ?? "", visible };
}
