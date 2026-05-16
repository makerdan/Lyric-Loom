/**
 * Hook that offloads RhymeSmith local computation to a Web Worker.
 *
 * - Creates the worker once on mount; terminates it on unmount.
 * - Falls back to a lazy-loaded main-thread toolkit if the Worker API is
 *   unavailable (SSR, test environments, restricted contexts).
 * - Each pending request is tracked by a monotonically-increasing id so
 *   out-of-order responses are delivered to the correct caller.
 */

import { useRef, useCallback, useEffect } from "react";
import type { RhymeToolkitResult } from "@/lib/rhyme-engine";
import type { RhymeWorkerRequest, RhymeWorkerResponse } from "@/lib/rhyme-worker";

type Resolve = (result: RhymeToolkitResult) => void;
type FallbackToolkit = {
  getToolkit: (lineText: string, word: string, keys: string[]) => RhymeToolkitResult;
};

export function useRhymeWorker() {
  const workerRef = useRef<Worker | null>(null);
  const pendingRef = useRef<Map<number, Resolve>>(new Map());
  const requestIdRef = useRef(0);
  const fallbackRef = useRef<FallbackToolkit | null>(null);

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
      };
      workerRef.current = worker;
    } catch {
      workerRef.current = null;
    }
    return () => {
      workerRef.current?.terminate();
      workerRef.current = null;
    };
  }, []);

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

      if (!fallbackRef.current) {
        const { RhymeSmithToolkit } = await import("@/lib/rhyme-engine");
        fallbackRef.current = new RhymeSmithToolkit();
      }
      return fallbackRef.current.getToolkit(lineText, word, styleKeywords);
    },
    [],
  );

  return { compute };
}
