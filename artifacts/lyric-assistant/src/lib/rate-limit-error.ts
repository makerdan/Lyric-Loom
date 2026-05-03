/**
 * Helpers for recognising the structured `429 rate_limited` contract the
 * API server returns from `aiRateLimit`. Server contract:
 *
 *   HTTP 429
 *   Header: Retry-After: <seconds>
 *   Body:   { error: "rate_limited", retryAfterSeconds: number, limit: number }
 *
 * Use `parseRateLimitError(err)` from any catch block to detect a 429 from
 * either a raw `Response`-derived throw, an `ApiError` from the generated
 * client, or a `ChatStreamError` from the SSE wrapper.
 */

export const RATE_LIMITED_CODE = "rate_limited" as const;

export class RateLimitedError extends Error {
  readonly code = RATE_LIMITED_CODE;
  readonly retryAfterSeconds: number;
  readonly limit?: number;
  constructor(retryAfterSeconds: number, limit?: number) {
    super(`Rate limited — retry in ${retryAfterSeconds}s`);
    this.name = "RateLimitedError";
    this.retryAfterSeconds = retryAfterSeconds;
    this.limit = limit;
  }
}

type MaybeRateLimitBody = {
  error?: unknown;
  retryAfterSeconds?: unknown;
  limit?: unknown;
};

function bodyToError(body: MaybeRateLimitBody | null | undefined): RateLimitedError {
  const seconds =
    typeof body?.retryAfterSeconds === "number" && body.retryAfterSeconds > 0
      ? Math.ceil(body.retryAfterSeconds)
      : 60;
  const limit = typeof body?.limit === "number" ? body.limit : undefined;
  return new RateLimitedError(seconds, limit);
}

/**
 * Inspect any thrown value and return a `RateLimitedError` when it
 * represents a 429 from an AI endpoint. Returns null otherwise.
 */
export function parseRateLimitError(err: unknown): RateLimitedError | null {
  if (err instanceof RateLimitedError) return err;
  if (typeof err !== "object" || err === null) return null;

  const e = err as {
    status?: number;
    code?: unknown;
    data?: MaybeRateLimitBody | null;
    body?: MaybeRateLimitBody | null;
  };

  if (e.code === RATE_LIMITED_CODE) {
    return bodyToError((e.data ?? e.body) as MaybeRateLimitBody | null);
  }

  if (e.status === 429) {
    const body = (e.data ?? e.body) as MaybeRateLimitBody | null;
    return bodyToError(body);
  }

  return null;
}

export function isRateLimitedError(err: unknown): err is RateLimitedError {
  return parseRateLimitError(err) !== null;
}

/**
 * Build a `RateLimitedError` from a non-OK 429 fetch `Response`. Reads
 * `Retry-After` and the JSON body. Use when handling raw fetch responses.
 */
export async function rateLimitErrorFromResponse(res: Response): Promise<RateLimitedError> {
  let body: MaybeRateLimitBody = {};
  try {
    body = (await res.clone().json()) as MaybeRateLimitBody;
  } catch {
    // ignore — fall through with empty body and use Retry-After header
  }
  const headerSeconds = Number(res.headers.get("Retry-After"));
  if (!body.retryAfterSeconds && Number.isFinite(headerSeconds) && headerSeconds > 0) {
    body.retryAfterSeconds = headerSeconds;
  }
  return bodyToError(body);
}
