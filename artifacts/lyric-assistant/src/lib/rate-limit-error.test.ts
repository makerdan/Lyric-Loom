import { describe, it, expect } from "vitest";
import {
  RateLimitedError,
  isRateLimitedError,
  parseRateLimitError,
  rateLimitErrorFromResponse,
} from "./rate-limit-error";

describe("parseRateLimitError", () => {
  it("returns the error itself when given a RateLimitedError", () => {
    const err = new RateLimitedError(15, 20);
    const parsed = parseRateLimitError(err);
    expect(parsed).toBe(err);
    expect(isRateLimitedError(err)).toBe(true);
  });

  it("parses an ApiError-shaped object with status 429 and data body", () => {
    const apiErr = {
      status: 429,
      data: { retryAfterSeconds: 12, limit: 20, error: "rate_limited" },
    };
    const parsed = parseRateLimitError(apiErr);
    expect(parsed).not.toBeNull();
    expect(parsed!.retryAfterSeconds).toBe(12);
    expect(parsed!.limit).toBe(20);
  });

  it("falls back to 60s when body is missing retryAfterSeconds", () => {
    const parsed = parseRateLimitError({ status: 429, data: {} });
    expect(parsed).not.toBeNull();
    expect(parsed!.retryAfterSeconds).toBe(60);
    expect(parsed!.limit).toBeUndefined();
  });

  it("returns null for unrelated errors", () => {
    expect(parseRateLimitError(new Error("nope"))).toBeNull();
    expect(parseRateLimitError({ status: 500 })).toBeNull();
    expect(parseRateLimitError(null)).toBeNull();
    expect(parseRateLimitError("string")).toBeNull();
  });
});

describe("rateLimitErrorFromResponse", () => {
  it("reads retryAfterSeconds and limit from JSON body", async () => {
    const res = new Response(JSON.stringify({ retryAfterSeconds: 23, limit: 20 }), {
      status: 429,
      headers: { "Content-Type": "application/json", "Retry-After": "23" },
    });
    const err = await rateLimitErrorFromResponse(res);
    expect(err.retryAfterSeconds).toBe(23);
    expect(err.limit).toBe(20);
  });

  it("falls back to Retry-After header when body lacks retryAfterSeconds", async () => {
    const res = new Response("{}", {
      status: 429,
      headers: { "Content-Type": "application/json", "Retry-After": "9" },
    });
    const err = await rateLimitErrorFromResponse(res);
    expect(err.retryAfterSeconds).toBe(9);
  });

  it("defaults to 60s when neither body nor header is parseable", async () => {
    const res = new Response("not json", { status: 429 });
    const err = await rateLimitErrorFromResponse(res);
    expect(err.retryAfterSeconds).toBe(60);
  });
});
