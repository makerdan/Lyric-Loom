/**
 * Helpers for recognising the structured `502 ai_parse_failed` contract
 * the API server returns when an AI response can't be parsed as JSON.
 *
 * The server-side contract is:
 *   HTTP 502 { error: "ai_parse_failed", detail: string }
 *
 * The raw `detail` string is intentionally not surfaced to end users — it
 * contains internal parser context — so callers should display
 * `AI_PARSE_FAILED_MESSAGE` instead.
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

/**
 * Inspect a non-OK fetch Response and throw `AiParseFailedError` when the
 * server returned the structured ai_parse_failed contract. Otherwise throw
 * a generic Error with the server-provided message (or a fallback).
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
  let body: { error?: unknown } = {};
  try {
    body = (await res.json()) as { error?: unknown };
  } catch {
    // ignore — fall through with empty body
  }
  if (res.status === 502 && body.error === AI_PARSE_FAILED_CODE) {
    throw new AiParseFailedError();
  }
  const msg =
    typeof body.error === "string" && body.error ? body.error : `${fallback} (${res.status})`;
  throw new Error(msg);
}
