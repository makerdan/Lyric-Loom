import { describe, it, expect } from "vitest";
import {
  AI_PARSE_FAILED_CODE,
  AI_PARSE_FAILED_MESSAGE,
  AiParseFailedError,
  isAiParseFailedError,
  throwForAiResponse,
} from "./ai-error";

function makeRes(status: number, body: unknown): Response {
  return new Response(typeof body === "string" ? body : JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("isAiParseFailedError", () => {
  it("returns true for AiParseFailedError instances", () => {
    expect(isAiParseFailedError(new AiParseFailedError())).toBe(true);
  });

  it("returns true for plain objects with the parse_failed code", () => {
    expect(isAiParseFailedError({ code: AI_PARSE_FAILED_CODE })).toBe(true);
  });

  it("returns false for arbitrary errors", () => {
    expect(isAiParseFailedError(new Error("boom"))).toBe(false);
    expect(isAiParseFailedError(null)).toBe(false);
    expect(isAiParseFailedError("ai_parse_failed")).toBe(false);
  });
});

describe("throwForAiResponse", () => {
  it("throws AiParseFailedError on 502 ai_parse_failed", async () => {
    const res = makeRes(502, { error: "ai_parse_failed", detail: "fence stuff" });
    await expect(throwForAiResponse(res)).rejects.toMatchObject({
      code: AI_PARSE_FAILED_CODE,
      message: AI_PARSE_FAILED_MESSAGE,
    });
  });

  it("does NOT throw AiParseFailedError when error code differs", async () => {
    const res = makeRes(502, { error: "upstream_unreachable" });
    let caught: unknown;
    try {
      await throwForAiResponse(res);
    } catch (e) {
      caught = e;
    }
    expect(isAiParseFailedError(caught)).toBe(false);
    expect(caught).toBeInstanceOf(Error);
    expect((caught as Error).message).toBe("upstream_unreachable");
  });

  it("does NOT treat 500 with ai_parse_failed body as parse-failed (status must be 502)", async () => {
    const res = makeRes(500, { error: "ai_parse_failed" });
    let caught: unknown;
    try {
      await throwForAiResponse(res);
    } catch (e) {
      caught = e;
    }
    expect(isAiParseFailedError(caught)).toBe(false);
  });

  it("falls back to a generic error with status when body is not JSON", async () => {
    const res = makeRes(500, "not-json-at-all");
    await expect(throwForAiResponse(res, "Boom")).rejects.toThrow(/Boom \(500\)/);
  });

  it("never includes the raw `detail` string in the user-facing message", async () => {
    const res = makeRes(502, {
      error: "ai_parse_failed",
      detail: "Unexpected token < at position 17 in JSON",
    });
    let caught: unknown;
    try {
      await throwForAiResponse(res);
    } catch (e) {
      caught = e;
    }
    expect((caught as Error).message).toBe(AI_PARSE_FAILED_MESSAGE);
    expect((caught as Error).message).not.toContain("Unexpected token");
  });
});
