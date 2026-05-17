/**
 * Web Worker for RhymeSmith local computation.
 *
 * Accepts a RhymeWorkerRequest message, runs RhymeSmithToolkit.getToolkit()
 * on the worker thread, and posts a RhymeWorkerResponse back to the main thread.
 *
 * The rhyme engine (and its bundled phoneme dictionary) is lazy-loaded on the
 * first message, keeping it out of the main-thread startup critical path.
 */

import type { RhymeToolkitResult } from "./rhyme-engine";

export interface RhymeWorkerRequest {
  id: number;
  word: string;
  lineText: string;
  styleKeywords: string[];
}

export interface RhymeWorkerResponse {
  id: number;
  result: RhymeToolkitResult;
}

let toolkit: {
  getToolkit: (lineText: string, word: string, keys: string[]) => Promise<RhymeToolkitResult>;
} | null = null;

(self as unknown as Worker).onmessage = async (e: MessageEvent<RhymeWorkerRequest>) => {
  const { id, word, lineText, styleKeywords } = e.data;

  if (!toolkit) {
    const { RhymeSmithToolkit } = await import("./rhyme-engine");
    toolkit = new RhymeSmithToolkit();
  }

  const result = await toolkit.getToolkit(lineText, word, styleKeywords);
  (self as unknown as Worker).postMessage({ id, result } satisfies RhymeWorkerResponse);
};
