import type { Request, Response, NextFunction } from "express";
import { getAuth } from "@clerk/express";
import { ipKeyGenerator } from "express-rate-limit";
import { sanitizeUserInput } from "../lib/sanitize-input";
import { logger } from "../lib/logger";

const WINDOW_MS = 60_000;
const HIT_THRESHOLD = 5;
const OFFENDER_DELAY_MS = 500;
const MAX_NODES = 50_000;
const MAX_TRACKED_KEYS = 5000;

type Timestamps = number[];
const hitsByKey = new Map<string, Timestamps>();
const delayedUntil = new Map<string, number>();

function rememberInBoundedMap<V>(map: Map<string, V>, key: string, value: V): void {
  if (!map.has(key) && map.size >= MAX_TRACKED_KEYS) {
    const oldest = map.keys().next().value;
    if (oldest !== undefined) map.delete(oldest);
  }
  map.set(key, value);
}

function recordHit(key: string, now: number): number {
  let arr = hitsByKey.get(key);
  if (!arr) {
    arr = [];
    rememberInBoundedMap(hitsByKey, key, arr);
  }
  const cutoff = now - WINDOW_MS;
  while (arr.length > 0 && arr[0]! < cutoff) arr.shift();
  arr.push(now);
  return arr.length;
}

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
 * Skipped for non-object bodies (e.g. the Stripe raw-body webhook,
 * multipart uploads handled separately by Multer).
 */
export function sanitizeBody(req: Request, res: Response, next: NextFunction): void {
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

  let shouldDelay = false;
  const delayedExpiry = delayedUntil.get(key);
  if (delayedExpiry !== undefined) {
    if (delayedExpiry > now) shouldDelay = true;
    else delayedUntil.delete(key);
  }

  if (hits > 0) {
    const total = recordHit(key, now);
    if (total >= HIT_THRESHOLD) {
      if (total === HIT_THRESHOLD) {
        logger.warn(
          { offenderKey: key, hits: total, windowMs: WINDOW_MS, requestId },
          "sanitize-body: repeat injection offender flagged",
        );
      }
      rememberInBoundedMap(delayedUntil, key, now + WINDOW_MS);
      shouldDelay = true;
    }
  }

  if (shouldDelay && process.env.NODE_ENV !== "test") {
    setTimeout(() => next(), OFFENDER_DELAY_MS);
    return;
  }

  next();
}

/** Test-only: reset the in-memory offender state between cases. */
export function __resetSanitizeBodyState(): void {
  hitsByKey.clear();
  delayedUntil.clear();
}

export const __SANITIZE_BODY_INTERNALS = {
  WINDOW_MS,
  HIT_THRESHOLD,
  OFFENDER_DELAY_MS,
  MAX_NODES,
  MAX_TRACKED_KEYS,
};
