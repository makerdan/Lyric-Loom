/**
 * Hook that offloads RhymeSmith local computation to a Web Worker.
 *
 * - Creates the worker once on mount; terminates it on unmount.
 * - Falls back to a lazy-loaded main-thread toolkit if the Worker API is
 *   unavailable (SSR, test environments, restricted contexts).
 * - Each pending request is tracked by a monotonically-increasing id and
 *   stores its original args so any fallback path uses the correct inputs.
 * - On any worker error (onerror / onmessageerror), ALL in-flight Promises
 *   are resolved via the main-thread toolkit with their original args —
 *   callers receive correct results and never hang with a loading spinner.
 */

import { useRef, useCallback, useEffect } from "react";
import type { RhymeToolkitResult } from "@/lib/rhyme-engine";
import type { Genre } from "@/lib/rhyme-engine";
import type { RhymeWorkerRequest, RhymeWorkerResponse } from "@/lib/rhyme-worker";

type Resolve = (result: RhymeToolkitResult) => void;

interface PendingEntry {
  resolve: Resolve;
  word: string;
  lineText: string;
  styleKeywords: string[];
  genreOverride?: Genre[];
}

type FallbackToolkit = {
  getToolkit: (
    lineText: string,
    word: string,
    keys: string[],
    genreOverride?: Genre[],
  ) => Promise<RhymeToolkitResult>;
};

/** Lazily loads the main-thread toolkit and caches it in the provided ref. */
async function loadFallback(
  fallbackRef: React.MutableRefObject<FallbackToolkit | null>,
): Promise<FallbackToolkit> {
  if (!fallbackRef.current) {
    const { RhymeSmithToolkit } = await import("@/lib/rhyme-engine");
    fallbackRef.current = new RhymeSmithToolkit();
  }
  return fallbackRef.current;
}

export function useRhymeWorker() {
  const workerRef = useRef<Worker | null>(null);
  /** Tracks in-flight requests: id → { resolve, original args } */
  const pendingRef = useRef<Map<number, PendingEntry>>(new Map());
  const requestIdRef = useRef(0);
  const fallbackRef = useRef<FallbackToolkit | null>(null);

  /**
   * Drain ALL pending promises through the synchronous fallback using the
   * original args that were stored when each request was enqueued.
   * Called when the worker errors after init.
   */
  const drainPendingViaFallback = useCallback(() => {
    const pending = pendingRef.current;
    if (pending.size === 0) return;

    const entries = [...pending.entries()];
    pending.clear();

    void (async () => {
      let toolkit: FallbackToolkit | null = null;
      try {
        toolkit = await loadFallback(fallbackRef);
      } catch {
        // If the fallback itself fails to load, resolve with empty results
        // so callers still settle and localLoading clears.
        const empty: RhymeToolkitResult = {
          targetWord: "",
          targetSyllables: 0,
          perfect: [],
          slant: [],
          multisyllabic: [],
          internal: [],
          assonance: [],
          consonance: [],
          homophones: [],
          rhymingSynonyms: [],
          plainSynonyms: [],
        };
        for (const [, entry] of entries) entry.resolve(empty);
        return;
      }

      for (const [, entry] of entries) {
        try {
          const result = await toolkit.getToolkit(
            entry.lineText,
            entry.word,
            entry.styleKeywords,
            entry.genreOverride,
          );
          entry.resolve(result);
        } catch {
          entry.resolve({
            targetWord: entry.word,
            targetSyllables: 0,
            perfect: [],
            slant: [],
            multisyllabic: [],
            internal: [],
            assonance: [],
            consonance: [],
            homophones: [],
            rhymingSynonyms: [],
            plainSynonyms: [],
          });
        }
      }
    })();
  }, []);

  useEffect(() => {
    if (typeof Worker === "undefined") return;
    try {
      const worker = new Worker(new URL("../lib/rhyme-worker.ts", import.meta.url), {
        type: "module",
      });

      worker.onmessage = (e: MessageEvent<RhymeWorkerResponse>) => {
        const { id, result } = e.data;
        const entry = pendingRef.current.get(id);
        if (entry) {
          pendingRef.current.delete(id);
          entry.resolve(result);
        }
      };

      worker.onerror = () => {
        // Disable worker so subsequent compute() calls go to main-thread.
        workerRef.current = null;
        // Drain all in-flight requests using their original args.
        drainPendingViaFallback();
      };

      worker.onmessageerror = () => {
        workerRef.current = null;
        drainPendingViaFallback();
      };

      workerRef.current = worker;
    } catch {
      workerRef.current = null;
    }
    return () => {
      workerRef.current?.terminate();
      workerRef.current = null;
    };
  }, [drainPendingViaFallback]);

  const compute = useCallback(
    async (
      word: string,
      lineText: string,
      styleKeywords: string[],
      genreOverride?: Genre[],
    ): Promise<RhymeToolkitResult> => {
      const worker = workerRef.current;
      if (worker) {
        return new Promise<RhymeToolkitResult>((resolve) => {
          const id = ++requestIdRef.current;
          pendingRef.current.set(id, { resolve, word, lineText, styleKeywords, genreOverride });
          worker.postMessage({
            id,
            word,
            lineText,
            styleKeywords,
            genreOverride,
          } satisfies RhymeWorkerRequest);
        });
      }

      // No worker available — run synchronously on the main thread.
      const toolkit = await loadFallback(fallbackRef);
      return toolkit.getToolkit(lineText, word, styleKeywords, genreOverride);
    },
    [],
  );

  return { compute };
}
