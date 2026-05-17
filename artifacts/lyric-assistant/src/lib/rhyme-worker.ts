/**
 * Web Worker for RhymeSmith local computation.
 *
 * Accepts a RhymeWorkerRequest message, runs RhymeSmithToolkit.getToolkit()
 * on the worker thread, and posts a RhymeWorkerResponse back to the main thread.
 *
 * The rhyme engine (scoring pipeline, genre vocab) is lazy-loaded on the first
 * message, keeping it out of the main-thread startup critical path.
 * Phoneme lookups are performed server-side via /api/local-rhymes — no
 * phoneme dictionary is bundled in this worker.
 */

import type { RhymeToolkitResult } from "./rhyme-engine";
import type { Genre } from "./genre-vocab-index";

export interface RhymeWorkerRequest {
  id: number;
  word: string;
  lineText: string;
  styleKeywords: string[];
  genreOverride?: Genre[];
}

export interface RhymeWorkerResponse {
  id: number;
  result: RhymeToolkitResult;
}

let toolkit: {
  getToolkit: (
    lineText: string,
    word: string,
    keys: string[],
    genreOverride?: Genre[],
  ) => Promise<RhymeToolkitResult>;
} | null = null;

(self as unknown as Worker).onmessage = async (e: MessageEvent<RhymeWorkerRequest>) => {
  const { id, word, lineText, styleKeywords, genreOverride } = e.data;

  if (!toolkit) {
    const { RhymeSmithToolkit } = await import("./rhyme-engine");
    toolkit = new RhymeSmithToolkit();
  }

  const result = await toolkit.getToolkit(lineText, word, styleKeywords, genreOverride);
  (self as unknown as Worker).postMessage({ id, result } satisfies RhymeWorkerResponse);
};
