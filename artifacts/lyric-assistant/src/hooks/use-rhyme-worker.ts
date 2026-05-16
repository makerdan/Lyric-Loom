/**
 * Hook that offloads RhymeSmith local computation to a Web Worker.
 *
 * - Creates the worker once on mount; terminates it on unmount.
 * - Falls back to a lazy-loaded main-thread toolkit if the Worker API is
 *   unavailable (SSR, test environments, restricted contexts).
 * - Each pending request is tracked by a monotonically-increasing id so
 *   out-of-order responses are delivered to the correct caller.
 * - On any worker error (onerror / onmessageerror), all in-flight Promises
 *   are resolved via the synchronous fallback so callers never hang.
 */

import { useRef, useCallback, useEffect } from "react";
import type { RhymeToolkitResult } from "@/lib/rhyme-engine";
import type { RhymeWorkerRequest, RhymeWorkerResponse } from "@/lib/rhyme-worker";

type Resolve = (result: RhymeToolkitResult) => void;
type FallbackToolkit = {
  getToolkit: (lineText: string, word: string, keys: string[]) => RhymeToolkitResult;
};

/** Lazily loads the main-thread toolkit and caches it in the provided ref. */
async function resolveViaFallback(
  fallbackRef: React.MutableRefObject<FallbackToolkit | null>,
  word: string,
  lineText: string,
  styleKeywords: string[],
): Promise<RhymeToolkitResult> {
  if (!fallbackRef.current) {
    const { RhymeSmithToolkit } = await import("@/lib/rhyme-engine");
    fallbackRef.current = new RhymeSmithToolkit();
  }
  return fallbackRef.current.getToolkit(lineText, word, styleKeywords);
}

export function useRhymeWorker() {
  const workerRef = useRef<Worker | null>(null);
  const pendingRef = useRef<Map<number, Resolve>>(new Map());
  const requestIdRef = useRef(0);
  const fallbackRef = useRef<FallbackToolkit | null>(null);

  /** Drain all pending promises through the synchronous fallback, then clear the map. */
  const drainViaPendingFallback = useCallback(
    (reqWord: string, reqLineText: string, reqStyleKeywords: string[]) => {
      const pending = pendingRef.current;
      if (pending.size === 0) return;
      // We don't know each pending call's args here, so fall back with empty
      // inputs (returns empty result sets) — callers still receive a resolved
      // Promise and localLoading clears properly. In practice at most one
      // request is in flight at a time.
      void (async () => {
        try {
          const { RhymeSmithToolkit } = await import("@/lib/rhyme-engine");
          if (!fallbackRef.current) fallbackRef.current = new RhymeSmithToolkit();
          const result = fallbackRef.current.getToolkit(reqLineText, reqWord, reqStyleKeywords);
          for (const resolve of pending.values()) resolve(result);
        } catch {
          // If even the fallback fails return an empty result so callers settle.
          const empty: RhymeToolkitResult = {
            targetWord: "",
            targetSyllables: 0,
            perfect: [],
            slant: [],
            multisyllabic: [],
            internal: [],
            assonance: [],
            consonance: [],
            rhymingSynonyms: [],
            plainSynonyms: [],
          };
          for (const resolve of pending.values()) resolve(empty);
        } finally {
          pending.clear();
        }
      })();
    },
    [],
  );

  useEffect(() => {
    if (typeof Worker === "undefined") return;
    try {
      const worker = new Worker(new URL("../lib/rhyme-worker.ts", import.meta.url), {
        type: "module",
      });

      worker.onmessage = (e: MessageEvent<RhymeWorkerResponse>) => {
        const { id, result } = e.data;
        const resolve = pendingRef.current.get(id);
        if (resolve) {
          pendingRef.current.delete(id);
          resolve(result);
        }
      };

      worker.onerror = () => {
        workerRef.current = null;
        // Drain pending requests through the main-thread fallback so callers
        // are never left hanging with localLoading=true.
        drainViaPendingFallback("", "", []);
      };

      worker.onmessageerror = () => {
        workerRef.current = null;
        drainViaPendingFallback("", "", []);
      };

      workerRef.current = worker;
    } catch {
      workerRef.current = null;
    }
    return () => {
      workerRef.current?.terminate();
      workerRef.current = null;
    };
  }, [drainViaPendingFallback]);

  const compute = useCallback(
    async (
      word: string,
      lineText: string,
      styleKeywords: string[],
    ): Promise<RhymeToolkitResult> => {
      const worker = workerRef.current;
      if (worker) {
        return new Promise<RhymeToolkitResult>((resolve) => {
          const id = ++requestIdRef.current;
          pendingRef.current.set(id, resolve);
          worker.postMessage({
            id,
            word,
            lineText,
            styleKeywords,
          } satisfies RhymeWorkerRequest);
        });
      }

      return resolveViaFallback(fallbackRef, word, lineText, styleKeywords);
    },
    [],
  );

  return { compute };
}
