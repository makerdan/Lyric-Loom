/**
 * Tests for the Stage-5 indexer worker (`runIndexerPass`).
 *
 * These tests exercise the worker's polling/fallback/alert logic in
 * isolation by injecting mocked `findStaleSongs`, `batchIndexSongs`, and
 * `indexSong` deps. They do not require a database — the underlying
 * indexer module is never invoked.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("../lib/logger", () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

import { logger } from "../lib/logger";
import {
  runIndexerPass,
  startTagIndexerWorker,
  isIndexerPassRunning,
  STUCK_SONG_THRESHOLD,
  type IndexerPassDeps,
} from "./worker";

function makeDeps(overrides: Partial<IndexerPassDeps> = {}): {
  deps: IndexerPassDeps;
  findStaleSongs: ReturnType<typeof vi.fn>;
  batchIndexSongs: ReturnType<typeof vi.fn>;
  indexSong: ReturnType<typeof vi.fn>;
  onStuckSong: ReturnType<typeof vi.fn>;
  failureCounts: Map<number, number>;
  alertedSongs: Set<number>;
} {
  const findStaleSongs = vi.fn(async () => [] as number[]);
  const batchIndexSongs = vi.fn(async () => {});
  const indexSong = vi.fn(async () => {});
  const onStuckSong = vi.fn();
  const failureCounts = new Map<number, number>();
  const alertedSongs = new Set<number>();
  const deps: IndexerPassDeps = {
    findStaleSongs,
    batchIndexSongs,
    indexSong,
    failureCounts,
    alertedSongs,
    onStuckSong,
    ...overrides,
  };
  return {
    deps,
    findStaleSongs,
    batchIndexSongs,
    indexSong,
    onStuckSong,
    failureCounts,
    alertedSongs,
  };
}

describe("runIndexerPass — happy paths", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("is a no-op when there are no stale songs", async () => {
    const { deps, findStaleSongs, batchIndexSongs, indexSong } = makeDeps();
    await runIndexerPass(deps);
    expect(findStaleSongs).toHaveBeenCalledTimes(1);
    expect(batchIndexSongs).not.toHaveBeenCalled();
    expect(indexSong).not.toHaveBeenCalled();
  });

  it("calls batchIndexSongs with the full stale list when songs are returned", async () => {
    const { deps, batchIndexSongs, indexSong } = makeDeps({
      findStaleSongs: vi.fn(async () => [10, 20, 30]),
    });
    await runIndexerPass(deps);
    expect(batchIndexSongs).toHaveBeenCalledOnce();
    expect(batchIndexSongs).toHaveBeenCalledWith([10, 20, 30], "platform");
    expect(indexSong).not.toHaveBeenCalled();
  });

  it("returns gracefully (no crash) when findStaleSongs throws", async () => {
    const { deps, batchIndexSongs } = makeDeps({
      findStaleSongs: vi.fn(async () => {
        throw new Error("db down");
      }),
    });
    await expect(runIndexerPass(deps)).resolves.toBeUndefined();
    expect(batchIndexSongs).not.toHaveBeenCalled();
  });
});

describe("runIndexerPass — batch failure / per-song fallback", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("falls back to per-song indexing when the batch throws", async () => {
    const { deps, indexSong } = makeDeps({
      findStaleSongs: vi.fn(async () => [1, 2, 3]),
      batchIndexSongs: vi.fn(async () => {
        throw new Error("batch failed");
      }),
    });
    await runIndexerPass(deps);
    expect(indexSong).toHaveBeenCalledTimes(3);
    expect(indexSong).toHaveBeenNthCalledWith(1, 1, "platform");
    expect(indexSong).toHaveBeenNthCalledWith(2, 2, "platform");
    expect(indexSong).toHaveBeenNthCalledWith(3, 3, "platform");
  });

  it("continues iterating when individual per-song indexing throws", async () => {
    const indexSong = vi
      .fn<(id: number, billedTo: "platform" | "byok") => Promise<void>>()
      .mockImplementation(async (id) => {
        if (id === 2) throw new Error(`song ${id} broke`);
      });
    const { deps } = makeDeps({
      findStaleSongs: vi.fn(async () => [1, 2, 3]),
      batchIndexSongs: vi.fn(async () => {
        throw new Error("batch failed");
      }),
      indexSong,
    });
    await runIndexerPass(deps);
    // All three songs were attempted despite the middle one throwing.
    expect(indexSong).toHaveBeenCalledTimes(3);
  });
});

describe("runIndexerPass — stuck-song detection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("does not alert on a single failure", async () => {
    const { deps, onStuckSong, failureCounts } = makeDeps({
      findStaleSongs: vi.fn(async () => [42]),
      batchIndexSongs: vi.fn(async () => {
        throw new Error("batch failed");
      }),
      indexSong: vi.fn(async () => {
        throw new Error("still failing");
      }),
    });
    await runIndexerPass(deps);
    expect(onStuckSong).not.toHaveBeenCalled();
    expect(failureCounts.get(42)).toBe(1);
  });

  it(`alerts when a song crosses STUCK_SONG_THRESHOLD (=${STUCK_SONG_THRESHOLD}) consecutive failures`, async () => {
    const { deps, onStuckSong, failureCounts } = makeDeps({
      findStaleSongs: vi.fn(async () => [42]),
      batchIndexSongs: vi.fn(async () => {
        throw new Error("batch failed");
      }),
      indexSong: vi.fn(async () => {
        throw new Error("still failing");
      }),
    });

    for (let i = 0; i < STUCK_SONG_THRESHOLD; i++) {
      await runIndexerPass(deps);
    }

    expect(onStuckSong).toHaveBeenCalledTimes(1);
    expect(onStuckSong).toHaveBeenCalledWith(42, STUCK_SONG_THRESHOLD);
    expect(failureCounts.get(42)).toBe(STUCK_SONG_THRESHOLD);
  });

  it("clears the failure count once a song indexes successfully", async () => {
    const indexSong = vi
      .fn<(id: number, billedTo: "platform" | "byok") => Promise<void>>()
      .mockRejectedValueOnce(new Error("fail 1"))
      .mockRejectedValueOnce(new Error("fail 2"))
      .mockResolvedValueOnce(undefined); // third pass succeeds

    const { deps, onStuckSong, failureCounts } = makeDeps({
      findStaleSongs: vi.fn(async () => [42]),
      batchIndexSongs: vi.fn(async () => {
        throw new Error("batch failed");
      }),
      indexSong,
    });

    await runIndexerPass(deps);
    expect(failureCounts.get(42)).toBe(1);
    await runIndexerPass(deps);
    expect(failureCounts.get(42)).toBe(2);
    await runIndexerPass(deps);
    // Third pass succeeded — counter cleared, no stuck alert fired.
    expect(failureCounts.has(42)).toBe(false);
    expect(onStuckSong).not.toHaveBeenCalled();
  });

  it("prunes failure-count entries for songs that fall out of the stale set", async () => {
    const failureCounts = new Map<number, number>([[99, 2]]);
    const { deps } = makeDeps({
      findStaleSongs: vi.fn(async () => [1]),
      batchIndexSongs: vi.fn(async () => {}),
      failureCounts,
    });
    await runIndexerPass(deps);
    expect(failureCounts.has(99)).toBe(false);
    // Song 1 was indexed cleanly so it has no entry either.
    expect(failureCounts.has(1)).toBe(false);
  });

  it("keeps a song's failure history when no songs are stale this pass", async () => {
    const failureCounts = new Map<number, number>([[42, 2]]);
    const { deps } = makeDeps({
      findStaleSongs: vi.fn(async () => []),
      failureCounts,
    });
    await runIndexerPass(deps);
    // Empty stale list shouldn't reset prior failure context.
    expect(failureCounts.get(42)).toBe(2);
  });

  it("re-alerts after a song recovers and then re-enters a stuck episode", async () => {
    // Sequence:
    //   pass 1..3: fail x3 (alert fires once)
    //   pass 4:    success (counters AND alertedSongs cleared)
    //   pass 5..7: fail x3 (alert must fire AGAIN)
    let mode: "fail" | "ok" = "fail";
    const indexSong = vi
      .fn<(id: number, billedTo: "platform" | "byok") => Promise<void>>()
      .mockImplementation(async () => {
        if (mode === "fail") throw new Error("still broken");
      });
    const { deps, onStuckSong, alertedSongs, failureCounts } = makeDeps({
      findStaleSongs: vi.fn(async () => [42]),
      batchIndexSongs: vi.fn(async () => {
        throw new Error("batch failed");
      }),
      indexSong,
    });

    for (let i = 0; i < STUCK_SONG_THRESHOLD; i++) await runIndexerPass(deps);
    expect(onStuckSong).toHaveBeenCalledTimes(1);
    expect(alertedSongs.has(42)).toBe(true);

    mode = "ok";
    await runIndexerPass(deps);
    // Recovery clears both trackers so the next stuck episode can alert.
    expect(failureCounts.has(42)).toBe(false);
    expect(alertedSongs.has(42)).toBe(false);

    mode = "fail";
    for (let i = 0; i < STUCK_SONG_THRESHOLD; i++) await runIndexerPass(deps);
    expect(onStuckSong).toHaveBeenCalledTimes(2);
    expect(onStuckSong).toHaveBeenLastCalledWith(42, STUCK_SONG_THRESHOLD);
  });

  it("prunes alertedSongs entries for songs that fall out of the stale set", async () => {
    const failureCounts = new Map<number, number>([[99, 5]]);
    const alertedSongs = new Set<number>([99]);
    const { deps } = makeDeps({
      findStaleSongs: vi.fn(async () => [1]),
      batchIndexSongs: vi.fn(async () => {}),
      failureCounts,
      alertedSongs,
    });
    await runIndexerPass(deps);
    expect(alertedSongs.has(99)).toBe(false);
    expect(failureCounts.has(99)).toBe(false);
  });
});

describe("isIndexerPassRunning — in-flight tracking", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("reports false when no pass is in flight", () => {
    expect(isIndexerPassRunning()).toBe(false);
  });

  it("reports true while a pass is running and false after it resolves", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => {
      release = r;
    });
    const { deps } = makeDeps({
      findStaleSongs: vi.fn(async () => {
        await gate;
        return [];
      }),
    });

    const pending = runIndexerPass(deps);
    // microtask flush so the in-flight counter has incremented before we assert
    await Promise.resolve();
    expect(isIndexerPassRunning()).toBe(true);

    release();
    await pending;
    expect(isIndexerPassRunning()).toBe(false);
  });

  it("stays true while overlapping passes are in flight (counter, not boolean)", async () => {
    // Reproduces the scheduler-overlap race: pass A finishes first while
    // pass B is still working — running must remain true until B finishes.
    let releaseA!: () => void;
    let releaseB!: () => void;
    const gateA = new Promise<void>((r) => {
      releaseA = r;
    });
    const gateB = new Promise<void>((r) => {
      releaseB = r;
    });

    const depsA = makeDeps({
      findStaleSongs: vi.fn(async () => {
        await gateA;
        return [];
      }),
    }).deps;
    const depsB = makeDeps({
      findStaleSongs: vi.fn(async () => {
        await gateB;
        return [];
      }),
    }).deps;

    const pendingA = runIndexerPass(depsA);
    const pendingB = runIndexerPass(depsB);
    await Promise.resolve();
    expect(isIndexerPassRunning()).toBe(true);

    // Finish A first — running must still be true because B is in flight.
    releaseA();
    await pendingA;
    expect(isIndexerPassRunning()).toBe(true);

    // Finish B — now running should flip back to false.
    releaseB();
    await pendingB;
    expect(isIndexerPassRunning()).toBe(false);
  });

  it("decrements the counter even when the pass throws", async () => {
    const { deps } = makeDeps({
      findStaleSongs: vi.fn(async () => {
        throw new Error("db down");
      }),
    });
    // The pass swallows query errors internally and returns normally,
    // but in either case the in-flight counter must reset to 0.
    await runIndexerPass(deps);
    expect(isIndexerPassRunning()).toBe(false);
  });
});

describe("startTagIndexerWorker — single-flight scheduler", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("skips a second tick when the first pass is still in flight", async () => {
    // Gate the fake pass so it stays in flight across two timer ticks.
    let release!: () => void;
    const gate = new Promise<void>((r) => {
      release = r;
    });

    const runPass = vi.fn(async () => {
      await gate;
    });

    startTagIndexerWorker(runPass);

    // Fire tick 1 — pass starts.
    await vi.advanceTimersByTimeAsync(10_000);
    expect(runPass).toHaveBeenCalledTimes(1);

    // Fire tick 2 — pass is still in flight; should be skipped.
    await vi.advanceTimersByTimeAsync(10_000);
    expect(runPass).toHaveBeenCalledTimes(1);

    // Unblock the pass so its promise chain settles before afterEach tears down
    // fake timers. Do NOT run all timers here — the setInterval would loop forever.
    release();
    await Promise.resolve();
    await Promise.resolve();
  });

  it("resumes scheduling once the in-flight pass finishes", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => {
      release = r;
    });

    let callCount = 0;
    const runPass = vi.fn(async () => {
      if (callCount === 0) await gate;
      callCount += 1;
    });

    startTagIndexerWorker(runPass);

    // Tick 1 starts (and blocks on gate).
    await vi.advanceTimersByTimeAsync(10_000);
    expect(runPass).toHaveBeenCalledTimes(1);

    // Tick 2 skipped — pass still in flight.
    await vi.advanceTimersByTimeAsync(10_000);
    expect(runPass).toHaveBeenCalledTimes(1);

    // Unblock the first pass.
    release();
    // Allow the promise chain (.finally) to settle.
    await Promise.resolve();
    await Promise.resolve();

    // Tick 3 — pass has finished, a new one should start.
    await vi.advanceTimersByTimeAsync(10_000);
    expect(runPass).toHaveBeenCalledTimes(2);
  });

  it("emits a warn log with elapsedMs when a tick is skipped", async () => {
    // Gate the pass so it stays in flight across two timer ticks.
    let release!: () => void;
    const gate = new Promise<void>((r) => {
      release = r;
    });

    const runPass = vi.fn(async () => {
      await gate;
    });

    startTagIndexerWorker(runPass);

    // Tick 1 — pass starts, blocking on gate.
    await vi.advanceTimersByTimeAsync(10_000);
    expect(runPass).toHaveBeenCalledTimes(1);

    // Tick 2 — pass is still in flight; the scheduler must emit a warn.
    await vi.advanceTimersByTimeAsync(10_000);

    const warnMock = logger.warn as ReturnType<typeof vi.fn>;
    expect(warnMock).toHaveBeenCalledOnce();

    // The first argument is the structured metadata object.
    const [meta, msg] = warnMock.mock.calls[0] as [{ elapsedMs: number | null }, string];
    expect(typeof meta.elapsedMs).toBe("number");
    // elapsedMs should reflect the ~10 000 ms the fake clock advanced.
    expect(meta.elapsedMs).toBeGreaterThanOrEqual(10_000);
    expect(msg).toMatch(/skipping tick/);
    expect(msg).toMatch(/in flight/);

    // Unblock so the promise chain settles cleanly before afterEach.
    release();
    await Promise.resolve();
    await Promise.resolve();
  });
});
