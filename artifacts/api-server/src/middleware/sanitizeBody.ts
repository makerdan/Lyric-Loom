import type { Request, Response, NextFunction } from "express";
import { getAuth } from "@clerk/express";
import { ipKeyGenerator } from "express-rate-limit";
import { pool } from "@workspace/db";
import { sanitizeUserInput } from "../lib/sanitize-input";
import { logger } from "../lib/logger";

const WINDOW_MS = 60_000;
const HIT_THRESHOLD = 5;
const OFFENDER_DELAY_MS = 500;
const MAX_NODES = 50_000;
const MAX_TRACKED_KEYS = 5000;

// ---------------------------------------------------------------------------
// Store abstraction
// ---------------------------------------------------------------------------

/**
 * Backing store for injection-offender counters.
 *
 * Two implementations are provided:
 *   - InMemoryOffenderStore  — used in tests; per-process, instant.
 *   - PostgresOffenderStore  — used in production; shared across all workers
 *     so a multi-process cluster counts hits correctly.
 */
export interface InjectionOffenderStore {
  /**
   * Record one hit for `key` at time `now` (ms). Returns the total number of
   * hits inside the sliding window (now - WINDOW_MS, now] after recording
   * this one — matching the semantics of the original timestamp-array
   * implementation.
   */
  recordHit(key: string, now: number): Promise<number>;

  /** Returns the timestamp (ms) at which the delay for `key` expires, or 0. */
  getDelayedUntil(key: string): Promise<number>;

  /** Persist a delay expiry timestamp for `key`. */
  setDelayedUntil(key: string, until: number): Promise<void>;

  /** Remove a delay entry that has already expired. */
  clearDelayedUntil(key: string): Promise<void>;

  /** Reset all state — intended for test tear-down only. */
  reset(): Promise<void>;
}

// ---------------------------------------------------------------------------
// In-memory implementation (tests)
// ---------------------------------------------------------------------------

type Timestamps = number[];

class InMemoryOffenderStore implements InjectionOffenderStore {
  private hitsByKey = new Map<string, Timestamps>();
  private delayedUntil = new Map<string, number>();

  private rememberBounded<V>(map: Map<string, V>, key: string, value: V): void {
    if (!map.has(key) && map.size >= MAX_TRACKED_KEYS) {
      const oldest = map.keys().next().value;
      if (oldest !== undefined) map.delete(oldest);
    }
    map.set(key, value);
  }

  async recordHit(key: string, now: number): Promise<number> {
    let arr = this.hitsByKey.get(key);
    if (!arr) {
      arr = [];
      this.rememberBounded(this.hitsByKey, key, arr);
    }
    const cutoff = now - WINDOW_MS;
    while (arr.length > 0 && arr[0]! < cutoff) arr.shift();
    arr.push(now);
    return arr.length;
  }

  async getDelayedUntil(key: string): Promise<number> {
    return this.delayedUntil.get(key) ?? 0;
  }

  async setDelayedUntil(key: string, until: number): Promise<void> {
    this.rememberBounded(this.delayedUntil, key, until);
  }

  async clearDelayedUntil(key: string): Promise<void> {
    this.delayedUntil.delete(key);
  }

  async reset(): Promise<void> {
    this.hitsByKey.clear();
    this.delayedUntil.clear();
  }
}

// ---------------------------------------------------------------------------
// PostgreSQL implementation (production)
// ---------------------------------------------------------------------------

/**
 * Sliding-window hit counter backed by PostgreSQL.
 *
 * `injection_hits` stores one row per injection hit (key + timestamp).
 * On each call to `recordHit`:
 *   1. Expired hits for this key (older than WINDOW_MS) are pruned — keeping
 *      the table compact and the count bounded.
 *   2. The new hit is appended.
 *   3. All remaining rows for the key are counted (they are all within the
 *      window because step 1 just pruned expired ones).
 *
 * This faithfully mirrors the original timestamp-array sliding window:
 * hits older than WINDOW_MS never count toward the threshold.
 *
 * `injection_offenders` stores the delay expiry timestamp once a key has
 * crossed HIT_THRESHOLD and is being throttled.
 */
class PostgresOffenderStore implements InjectionOffenderStore {
  async recordHit(key: string, now: number): Promise<number> {
    const cutoff = now - WINDOW_MS;

    // 1. Prune expired hits for this key (bounded by the window).
    // Use strict `<` (hit_time_ms < cutoff) so a hit at exactly `now - WINDOW_MS`
    // is still counted — matching the in-memory timestamp-array semantics.
    await pool.query("DELETE FROM injection_hits WHERE key = $1 AND hit_time_ms < $2", [
      key,
      String(cutoff),
    ]);

    // 2. Append the new hit.
    await pool.query("INSERT INTO injection_hits (key, hit_time_ms) VALUES ($1, $2)", [
      key,
      String(now),
    ]);

    // 3. Count all remaining hits for this key (all within the window after step 1).
    const { rows } = await pool.query<{ cnt: string }>(
      "SELECT COUNT(*) AS cnt FROM injection_hits WHERE key = $1",
      [key],
    );
    return Number(rows[0]!.cnt);
  }

  async getDelayedUntil(key: string): Promise<number> {
    const { rows } = await pool.query<{ delayed_until_ms: string }>(
      "SELECT delayed_until_ms FROM injection_offenders WHERE key = $1",
      [key],
    );
    return rows.length > 0 ? Number(rows[0]!.delayed_until_ms) : 0;
  }

  async setDelayedUntil(key: string, until: number): Promise<void> {
    await pool.query(
      `INSERT INTO injection_offenders (key, delayed_until_ms)
       VALUES ($1, $2)
       ON CONFLICT (key) DO UPDATE SET delayed_until_ms = $2`,
      [key, String(until)],
    );
  }

  async clearDelayedUntil(key: string): Promise<void> {
    await pool.query("UPDATE injection_offenders SET delayed_until_ms = 0 WHERE key = $1", [key]);
  }

  async reset(): Promise<void> {
    await pool.query("DELETE FROM injection_hits");
    await pool.query("DELETE FROM injection_offenders");
  }
}

// ---------------------------------------------------------------------------
// Active store — swappable for testing
// ---------------------------------------------------------------------------

let activeStore: InjectionOffenderStore =
  process.env.NODE_ENV === "test" ? new InMemoryOffenderStore() : new PostgresOffenderStore();

/** Test-only: inject a custom store (e.g. a shared in-memory store that
 *  simulates multiple processes pointing at the same backing store). */
export function __setInjectionOffenderStore(store: InjectionOffenderStore): void {
  activeStore = store;
}

/** Test-only: reset whichever store is currently active. */
export async function __resetSanitizeBodyState(): Promise<void> {
  await activeStore.reset();
}

/** Test-only: restore the default in-memory store (undo __setInjectionOffenderStore). */
export function __restoreDefaultInjectionOffenderStore(): void {
  activeStore = new InMemoryOffenderStore();
}

// ---------------------------------------------------------------------------
// Body walker
// ---------------------------------------------------------------------------

function offenderKey(req: Request): string {
  try {
    const auth = getAuth(req);
    if (auth?.userId) return `u:${auth.userId}`;
  } catch {
    // clerkMiddleware may not have run on this branch; fall through to IP.
  }
  const ip = req.ip ?? req.socket.remoteAddress ?? "unknown";
  return `ip:${ipKeyGenerator(ip)}`;
}

type SanitizeResult = { value: unknown; hits: number };

type WalkContext = {
  requestId: string | undefined;
  seen: WeakSet<object>;
  visited: number;
};

function walk(node: unknown, ctx: WalkContext): SanitizeResult {
  if (ctx.visited >= MAX_NODES) return { value: node, hits: 0 };
  ctx.visited += 1;

  if (typeof node === "string") {
    const sanitized = sanitizeUserInput(node, { requestId: ctx.requestId });
    // sanitizeUserInput always begins with NFKC, so a no-op leaves the
    // output equal to the NFKC form of the input. Anything else means a
    // pattern (regex or base64) actually stripped content.
    const hit = sanitized !== node.normalize("NFKC");
    return { value: sanitized, hits: hit ? 1 : 0 };
  }

  if (Array.isArray(node)) {
    if (ctx.seen.has(node)) return { value: node, hits: 0 };
    ctx.seen.add(node);
    let hits = 0;
    const out = new Array(node.length);
    for (let i = 0; i < node.length; i++) {
      const r = walk(node[i], ctx);
      out[i] = r.value;
      hits += r.hits;
    }
    return { value: out, hits };
  }

  if (node && typeof node === "object") {
    // Skip platform/binary objects we don't want to copy or traverse.
    if (Buffer.isBuffer(node)) return { value: node, hits: 0 };
    if (ctx.seen.has(node as object)) return { value: node, hits: 0 };
    ctx.seen.add(node as object);
    let hits = 0;
    const src = node as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(src)) {
      const r = walk(src[key], ctx);
      out[key] = r.value;
      hits += r.hits;
    }
    return { value: out, hits };
  }

  return { value: node, hits: 0 };
}

// ---------------------------------------------------------------------------
// Middleware
// ---------------------------------------------------------------------------

/**
 * Boundary middleware: walks `req.body` recursively and runs every string
 * field through `sanitizeUserInput`. Routes no longer need to remember to
 * call the sanitiser themselves.
 *
 * Repeat-offender tracking: if the same user (or IP, when unauthenticated)
 * trips the injection filter more than HIT_THRESHOLD times in WINDOW_MS,
 * subsequent requests from that key are delayed by OFFENDER_DELAY_MS to
 * slow down probing without blocking legitimate traffic.
 *
 * Hit counts are stored in PostgreSQL (`injection_hits`) using a per-hit
 * timestamp row, implementing the same sliding-window semantics as the
 * original in-memory timestamp-array approach.  Every worker in a
 * multi-process deployment sees the same accumulated total — a caller
 * cannot bypass the threshold by spreading requests across cluster workers.
 *
 * Skipped for non-object bodies (e.g. the Stripe raw-body webhook,
 * multipart uploads handled separately by Multer).
 */
export function sanitizeBody(req: Request, res: Response, next: NextFunction): void {
  _sanitizeBody(req, res, next).catch(next);
}

async function _sanitizeBody(req: Request, res: Response, next: NextFunction): Promise<void> {
  const body = req.body;
  if (!body || typeof body !== "object" || Buffer.isBuffer(body)) {
    next();
    return;
  }

  const requestId =
    typeof (req as Request & { id?: unknown }).id === "string"
      ? ((req as Request & { id?: string }).id as string)
      : undefined;

  const { value, hits } = walk(body, {
    requestId,
    seen: new WeakSet(),
    visited: 0,
  });
  req.body = value;

  const now = Date.now();
  const key = offenderKey(req);
  const store = activeStore;

  let shouldDelay = false;
  const delayedExpiry = await store.getDelayedUntil(key);
  if (delayedExpiry > 0) {
    if (delayedExpiry > now) {
      shouldDelay = true;
    } else {
      await store.clearDelayedUntil(key);
    }
  }

  if (hits > 0) {
    const total = await store.recordHit(key, now);
    if (total >= HIT_THRESHOLD) {
      if (total === HIT_THRESHOLD) {
        logger.warn(
          { offenderKey: key, hits: total, windowMs: WINDOW_MS, requestId },
          "sanitize-body: repeat injection offender flagged",
        );
      }
      await store.setDelayedUntil(key, now + WINDOW_MS);
      shouldDelay = true;
    }
  }

  if (shouldDelay && process.env.NODE_ENV !== "test") {
    setTimeout(() => next(), OFFENDER_DELAY_MS);
    return;
  }

  next();
}

export const __SANITIZE_BODY_INTERNALS = {
  WINDOW_MS,
  HIT_THRESHOLD,
  OFFENDER_DELAY_MS,
  MAX_NODES,
  MAX_TRACKED_KEYS,
};
