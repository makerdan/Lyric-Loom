/**
 * Self-tests for the require-call-count-before-called-with ESLint rule.
 *
 * Uses ESLint's RuleTester (flat-config variant) so fixtures are real source
 * strings parsed with @typescript-eslint/parser. RuleTester.run() throws on
 * any assertion failure, which causes the enclosing Vitest test to fail.
 *
 * Valid   → no errors expected.
 * Invalid → the specific messageId is expected.
 */

import { RuleTester } from "eslint";
import tsParser from "@typescript-eslint/parser";
import { describe, test } from "vitest";
import { requireCallCountBeforeCalledWith } from "./require-call-count-before-called-with.mjs";

const ruleTester = new RuleTester({
  languageOptions: {
    parser: tsParser,
    parserOptions: {
      ecmaVersion: "latest",
      sourceType: "module",
    },
  },
});

describe("require-call-count-before-called-with", () => {
  // ── Valid cases ─────────────────────────────────────────────────────────

  test("valid: toHaveBeenCalledOnce immediately before toHaveBeenCalledWith", () => {
    ruleTester.run("require-call-count-before-called-with", requireCallCountBeforeCalledWith, {
      valid: [
        {
          name: "toHaveBeenCalledOnce before toHaveBeenCalledWith",
          code: `
            it("test", () => {
              expect(mockFn).toHaveBeenCalledOnce();
              expect(mockFn).toHaveBeenCalledWith("arg");
            });
          `,
        },
      ],
      invalid: [],
    });
  });

  test("valid: toHaveBeenCalledTimes before toHaveBeenCalledWith", () => {
    ruleTester.run("require-call-count-before-called-with", requireCallCountBeforeCalledWith, {
      valid: [
        {
          name: "toHaveBeenCalledTimes before toHaveBeenCalledWith",
          code: `
            it("test", () => {
              expect(mockFn).toHaveBeenCalledTimes(1);
              expect(mockFn).toHaveBeenCalledWith("arg");
            });
          `,
        },
      ],
      invalid: [],
    });
  });

  test("valid: not.toHaveBeenCalled before toHaveBeenCalledWith for a different spy", () => {
    ruleTester.run("require-call-count-before-called-with", requireCallCountBeforeCalledWith, {
      valid: [
        {
          name: "call-count guard for spy A, toHaveBeenCalledWith for spy A — with other spy B having not.toHaveBeenCalled",
          code: `
            it("test", () => {
              expect(spyA).toHaveBeenCalledOnce();
              expect(spyA).toHaveBeenCalledWith("x");
              expect(spyB).not.toHaveBeenCalled();
            });
          `,
        },
      ],
      invalid: [],
    });
  });

  test("valid: call-count guard anywhere before calledWith in the same block", () => {
    ruleTester.run("require-call-count-before-called-with", requireCallCountBeforeCalledWith, {
      valid: [
        {
          name: "other assertions between guard and calledWith are allowed",
          code: `
            it("test", async () => {
              const res = await supertest(app).post("/endpoint").send({});
              expect(res.status).toBe(200);
              expect(mockFn).toHaveBeenCalledOnce();
              expect(res.body).toMatchObject({ ok: true });
              expect(mockFn).toHaveBeenCalledWith({ key: "value" });
            });
          `,
        },
      ],
      invalid: [],
    });
  });

  test("valid: toHaveBeenCalledWith outside an it() block is not flagged", () => {
    ruleTester.run("require-call-count-before-called-with", requireCallCountBeforeCalledWith, {
      valid: [
        {
          name: "module-level expect not inside it() — not flagged",
          code: `
            expect(mockFn).toHaveBeenCalledWith("arg");
          `,
        },
      ],
      invalid: [],
    });
  });

  test("valid: toHaveBeenCalledWith inside beforeEach is not flagged", () => {
    ruleTester.run("require-call-count-before-called-with", requireCallCountBeforeCalledWith, {
      valid: [
        {
          name: "beforeEach is not an it() block — not flagged",
          code: `
            beforeEach(() => {
              expect(mockFn).toHaveBeenCalledWith("arg");
            });
          `,
        },
      ],
      invalid: [],
    });
  });

  test("valid: toHaveBeenCalledWith nested inside a waitFor callback is not flagged", () => {
    ruleTester.run("require-call-count-before-called-with", requireCallCountBeforeCalledWith, {
      valid: [
        {
          name: "waitFor callback is a function boundary — not a direct it() statement",
          code: `
            it("test", async () => {
              await waitFor(() => {
                expect(mockFn).toHaveBeenCalledWith("arg");
              });
            });
          `,
        },
      ],
      invalid: [],
    });
  });

  test("valid: toHaveBeenCalledWith nested inside an act callback is not flagged", () => {
    ruleTester.run("require-call-count-before-called-with", requireCallCountBeforeCalledWith, {
      valid: [
        {
          name: "act callback is a function boundary — not a direct it() statement",
          code: `
            it("test", async () => {
              await act(async () => {
                expect(mockFn).toHaveBeenCalledWith("arg");
              });
            });
          `,
        },
      ],
      invalid: [],
    });
  });

  test("valid: vi.mocked() spy with call-count guard using identical expression", () => {
    ruleTester.run("require-call-count-before-called-with", requireCallCountBeforeCalledWith, {
      valid: [
        {
          name: "vi.mocked(fn) spy matched by source text",
          code: `
            it("test", () => {
              expect(vi.mocked(refundFn)).toHaveBeenCalledOnce();
              expect(vi.mocked(refundFn)).toHaveBeenCalledWith(req, { reason: "ai_unavailable" });
            });
          `,
        },
      ],
      invalid: [],
    });
  });

  test("valid: multiple spies each with their own call-count guard", () => {
    ruleTester.run("require-call-count-before-called-with", requireCallCountBeforeCalledWith, {
      valid: [
        {
          name: "each spy has its own preceding guard",
          code: `
            it("test", () => {
              expect(spyA).toHaveBeenCalledOnce();
              expect(spyA).toHaveBeenCalledWith("a");
              expect(spyB).toHaveBeenCalledTimes(2);
              expect(spyB).toHaveBeenCalledWith("b");
            });
          `,
        },
      ],
      invalid: [],
    });
  });

  // ── Invalid cases ────────────────────────────────────────────────────────

  test("invalid: toHaveBeenCalledWith with no call-count guard", () => {
    ruleTester.run("require-call-count-before-called-with", requireCallCountBeforeCalledWith, {
      valid: [],
      invalid: [
        {
          name: "bare toHaveBeenCalledWith with no guard",
          code: `
            it("test", () => {
              expect(mockFn).toHaveBeenCalledWith("arg");
            });
          `,
          errors: [{ messageId: "missingCallCount" }],
        },
      ],
    });
  });

  test("invalid: call-count guard comes AFTER toHaveBeenCalledWith (wrong order)", () => {
    ruleTester.run("require-call-count-before-called-with", requireCallCountBeforeCalledWith, {
      valid: [],
      invalid: [
        {
          name: "guard after calledWith is not a valid preceding guard",
          code: `
            it("test", () => {
              expect(mockFn).toHaveBeenCalledWith("arg");
              expect(mockFn).toHaveBeenCalledOnce();
            });
          `,
          errors: [{ messageId: "missingCallCount" }],
        },
      ],
    });
  });

  test("invalid: call-count guard for a DIFFERENT spy does not satisfy the rule", () => {
    ruleTester.run("require-call-count-before-called-with", requireCallCountBeforeCalledWith, {
      valid: [],
      invalid: [
        {
          name: "guard for spyA does not cover spyB",
          code: `
            it("test", () => {
              expect(spyA).toHaveBeenCalledOnce();
              expect(spyB).toHaveBeenCalledWith("arg");
            });
          `,
          errors: [{ messageId: "missingCallCount" }],
        },
      ],
    });
  });

  test("invalid: vi.mocked() spy with no call-count guard", () => {
    ruleTester.run("require-call-count-before-called-with", requireCallCountBeforeCalledWith, {
      valid: [],
      invalid: [
        {
          name: "vi.mocked() spy without guard",
          code: `
            it("test", () => {
              expect(vi.mocked(refundFn)).toHaveBeenCalledWith(req, { reason: "timeout" });
            });
          `,
          errors: [{ messageId: "missingCallCount" }],
        },
      ],
    });
  });

  test("invalid: toHaveBeenCalledWith inside async it() with no guard", () => {
    ruleTester.run("require-call-count-before-called-with", requireCallCountBeforeCalledWith, {
      valid: [],
      invalid: [
        {
          name: "async it() callback with no guard",
          code: `
            it("test", async () => {
              const res = await supertest(app).post("/").send({});
              expect(mockFn).toHaveBeenCalledWith({ key: "value" });
            });
          `,
          errors: [{ messageId: "missingCallCount" }],
        },
      ],
    });
  });
});
