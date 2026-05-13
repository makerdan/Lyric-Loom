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

export function isQuotaExceededError(err: unknown): err is QuotaExceededError {
  return (
    err instanceof QuotaExceededError ||
    (typeof err === "object" &&
      err !== null &&
      "code" in err &&
      (err as { code?: unknown }).code === "quota_exceeded")
  );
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
