/**
 * Helpers for recognising structured error contracts the API server returns.
 *
 * Contracts handled:
 *   HTTP 502 { error: "ai_parse_failed", detail: string }
 *   HTTP 402 { code: "quota_exceeded", message, feature, limit?, used? }
 *
 * Raw internal fields (e.g. detail) are intentionally not surfaced to end
 * users. Callers should display the exported message constants instead.
 */

export const AI_PARSE_FAILED_CODE = "ai_parse_failed" as const;

export const AI_PARSE_FAILED_MESSAGE = "AI returned an unreadable response — try again." as const;

export class AiParseFailedError extends Error {
  readonly code = AI_PARSE_FAILED_CODE;
  constructor() {
    super(AI_PARSE_FAILED_MESSAGE);
    this.name = "AiParseFailedError";
  }
}

export function isAiParseFailedError(err: unknown): err is AiParseFailedError {
  return (
    err instanceof AiParseFailedError ||
    (typeof err === "object" &&
      err !== null &&
      "code" in err &&
      (err as { code?: unknown }).code === AI_PARSE_FAILED_CODE)
  );
}

// ── Quota-exceeded error ──────────────────────────────────────────────────

/** Shape mirroring the server-side QuotaErrorBody from shared-config. */
export interface QuotaExceededDetail {
  code: "quota_exceeded";
  message: string;
  feature?: string;
  counter?: string;
  limit?: number;
  used?: number;
}

/**
 * Thrown by `throwForAiResponse` when the server returns HTTP 402 with
 * `{ code: "quota_exceeded" }`. Carries the parsed limit/used fields so the
 * UI can render a contextual upgrade nudge.
 */
export class QuotaExceededError extends Error {
  readonly code = "quota_exceeded" as const;
  readonly detail: QuotaExceededDetail;
  constructor(detail: QuotaExceededDetail) {
    super(detail.message);
    this.name = "QuotaExceededError";
    this.detail = detail;
  }
}

export function isQuotaExceededError(err: unknown): boolean {
  if (err instanceof QuotaExceededError) return true;
  if (typeof err !== "object" || err === null) return false;
  const e = err as { code?: unknown; status?: unknown; data?: { code?: unknown } | null };
  if (e.code === "quota_exceeded") return true;
  if (
    e.status === 402 &&
    e.data != null &&
    typeof e.data === "object" &&
    (e.data as { code?: unknown }).code === "quota_exceeded"
  )
    return true;
  return false;
}

/**
 * Extract `QuotaExceededDetail` from any error that passes `isQuotaExceededError`.
 * Handles both `QuotaExceededError` instances (`.detail`) and `ApiError` shapes
 * from the generated client (`status: 402, data: { code, message, limit, ... }`).
 * Returns null when the error is not a quota error or detail cannot be parsed.
 */
export function extractQuotaExceededDetail(err: unknown): QuotaExceededDetail | null {
  if (err instanceof QuotaExceededError) return err.detail;
  if (typeof err !== "object" || err === null) return null;
  const e = err as { code?: unknown; detail?: unknown; status?: unknown; data?: unknown };
  if (e.code === "quota_exceeded" && e.detail != null && typeof e.detail === "object") {
    return e.detail as QuotaExceededDetail;
  }
  if (e.status === 402 && e.data != null && typeof e.data === "object") {
    const body = e.data as Record<string, unknown>;
    if (body.code === "quota_exceeded") {
      return {
        code: "quota_exceeded",
        message: typeof body.message === "string" ? body.message : "Monthly limit reached",
        feature: typeof body.feature === "string" ? body.feature : undefined,
        counter: typeof body.counter === "string" ? body.counter : undefined,
        limit: typeof body.limit === "number" ? body.limit : undefined,
        used: typeof body.used === "number" ? body.used : undefined,
      };
    }
  }
  return null;
}

// ── throwForAiResponse ────────────────────────────────────────────────────

/**
 * Inspect a non-OK fetch Response and throw the appropriate typed error:
 *   - 429 → RateLimitError
 *   - 402 quota_exceeded → QuotaExceededError
 *   - 502 ai_parse_failed → AiParseFailedError
 *   - anything else → generic Error
 *
 * Always throws — only call when `res.ok` is false.
 */
export async function throwForAiResponse(
  res: Response,
  fallback = "Request failed",
): Promise<never> {
  // Handle 429 rate-limit before consuming the body so the helper can also
  // read the Retry-After header from the original Response.
  if (res.status === 429) {
    const { rateLimitErrorFromResponse } = await import("./rate-limit-error");
    throw await rateLimitErrorFromResponse(res);
  }
  let body: Record<string, unknown> = {};
  try {
    body = (await res.json()) as Record<string, unknown>;
  } catch {
    // ignore — fall through with empty body
  }
  if (res.status === 402 && body.code === "quota_exceeded") {
    throw new QuotaExceededError({
      code: "quota_exceeded",
      message: typeof body.message === "string" ? body.message : "Monthly limit reached",
      feature: typeof body.feature === "string" ? body.feature : undefined,
      counter: typeof body.counter === "string" ? body.counter : undefined,
      limit: typeof body.limit === "number" ? body.limit : undefined,
      used: typeof body.used === "number" ? body.used : undefined,
    });
  }
  if (res.status === 502 && body.error === AI_PARSE_FAILED_CODE) {
    throw new AiParseFailedError();
  }
  const msg =
    typeof body.error === "string" && body.error ? body.error : `${fallback} (${res.status})`;
  throw new Error(msg);
}
