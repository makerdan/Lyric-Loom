/**
 * Unit tests for the useRhymeWorker hook.
 *
 * Focuses on the critical degradation paths:
 * - Worker unavailable (typeof Worker === "undefined") → main-thread fallback
 * - Worker init failure (constructor throws) → main-thread fallback
 * - Worker async error (onerror fires after init) → pending promises drain via fallback
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useRhymeWorker } from "./use-rhyme-worker";
import type { RhymeToolkitResult } from "@/lib/rhyme-engine";

/* ------------------------------------------------------------------ */
/* Shared mock result                                                    */
/* ------------------------------------------------------------------ */

const MOCK_RESULT: RhymeToolkitResult = {
  targetWord: "moon",
  targetSyllables: 1,
  perfect: [
    {
      word: "moon",
      syllables: 1,
      suitability: { syllableMatch: 3, thematicFit: 2, emotionalTone: 2, total: 7 },
    },
  ],
  slant: [],
  multisyllabic: [],
  internal: [],
  assonance: [],
  consonance: [],
  homophones: [],
  rhymingSynonyms: [],
  plainSynonyms: [],
};

/* ------------------------------------------------------------------ */
/* Mock rhyme-engine                                                     */
/* ------------------------------------------------------------------ */

const mockGetToolkit = vi.fn().mockReturnValue(MOCK_RESULT);

vi.mock("@/lib/rhyme-engine", () => ({
  RhymeSmithToolkit: vi.fn().mockImplementation(() => ({
    getToolkit: mockGetToolkit,
  })),
}));

/* ------------------------------------------------------------------ */
/* Helpers                                                               */
/* ------------------------------------------------------------------ */

/** Minimal Worker stub that captures handlers without doing any work. */
function makeSilentWorkerClass() {
  return vi.fn().mockImplementation(() => ({
    postMessage: vi.fn(),
    terminate: vi.fn(),
    onmessage: null as ((e: MessageEvent) => void) | null,
    onerror: null as ((e: ErrorEvent) => void) | null,
    onmessageerror: null as ((e: MessageEvent) => void) | null,
  }));
}

/* ------------------------------------------------------------------ */
/* Tests                                                                 */
/* ------------------------------------------------------------------ */

describe("useRhymeWorker — fallback when Worker is unavailable", () => {
  let originalWorker: typeof Worker | undefined;

  beforeEach(() => {
    vi.clearAllMocks();
    originalWorker = (globalThis as Record<string, unknown>).Worker as typeof Worker | undefined;
    delete (globalThis as Record<string, unknown>).Worker;
  });

  afterEach(() => {
    if (originalWorker !== undefined) {
      (globalThis as Record<string, unknown>).Worker = originalWorker;
    }
  });

  it("resolves compute() via main-thread fallback when Worker global is absent", async () => {
    const { result } = renderHook(() => useRhymeWorker());

    let resolved: RhymeToolkitResult | undefined;
    await act(async () => {
      resolved = await result.current.compute("moon", "under the moon", []);
    });

    expect(resolved).toEqual(MOCK_RESULT);
    expect(mockGetToolkit).toHaveBeenCalledOnce();
    expect(mockGetToolkit).toHaveBeenCalledWith("under the moon", "moon", [], undefined);
  });
});

describe("useRhymeWorker — fallback when Worker constructor throws", () => {
  let originalWorker: typeof Worker | undefined;

  beforeEach(() => {
    vi.clearAllMocks();
    originalWorker = (globalThis as Record<string, unknown>).Worker as typeof Worker | undefined;
    (globalThis as Record<string, unknown>).Worker = vi.fn().mockImplementation(() => {
      throw new Error("Worker not supported in this context");
    });
  });

  afterEach(() => {
    (globalThis as Record<string, unknown>).Worker = originalWorker;
  });

  it("resolves compute() via main-thread fallback when constructor throws", async () => {
    const { result } = renderHook(() => useRhymeWorker());

    let resolved: RhymeToolkitResult | undefined;
    await act(async () => {
      resolved = await result.current.compute("moon", "under the moon", []);
    });

    expect(resolved).toEqual(MOCK_RESULT);
    expect(mockGetToolkit).toHaveBeenCalledOnce();
    expect(mockGetToolkit).toHaveBeenCalledWith("under the moon", "moon", [], undefined);
  });
});

describe("useRhymeWorker — worker onerror drains pending promises", () => {
  let originalWorker: typeof Worker | undefined;
  let capturedInstance: ReturnType<ReturnType<typeof makeSilentWorkerClass>>;

  beforeEach(() => {
    vi.clearAllMocks();
    originalWorker = (globalThis as Record<string, unknown>).Worker as typeof Worker | undefined;

    const SilentWorker = makeSilentWorkerClass();
    // Capture the constructed instance so tests can trigger onerror directly.
    (globalThis as Record<string, unknown>).Worker = vi
      .fn()
      .mockImplementation((...args: unknown[]) => {
        capturedInstance = new (SilentWorker as ReturnType<typeof makeSilentWorkerClass>)(...args);
        return capturedInstance;
      });
  });

  afterEach(() => {
    (globalThis as Record<string, unknown>).Worker = originalWorker;
  });

  it("resolves pending promises via fallback with the original request args when onerror fires", async () => {
    const { result } = renderHook(() => useRhymeWorker());

    // Allow useEffect to run (worker creation).
    await act(async () => {});

    // Start a compute — it posts to the silent worker (no response will come).
    const computePromise = result.current.compute("moon", "under the moon", ["dark"]);

    // Simulate worker error firing asynchronously.
    await act(async () => {
      capturedInstance.onerror?.(new ErrorEvent("error"));
      // Drain microtasks so the async fallback resolves.
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    const resolved = await computePromise;
    // Promise resolved (not hung) and fallback was invoked with ORIGINAL args —
    // the critical graceful-degradation guarantee: no empty/incorrect results.
    expect(resolved).toBeDefined();
    expect(Array.isArray(resolved.perfect)).toBe(true);
    expect(mockGetToolkit).toHaveBeenCalledOnce();
    expect(mockGetToolkit).toHaveBeenCalledWith("under the moon", "moon", ["dark"], undefined);
  });
});
