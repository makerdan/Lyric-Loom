/**
 * Self-tests for the no-vi-wait-for-in-component-tests ESLint rule.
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
import { noViWaitForInComponentTests } from "./no-vi-wait-for-in-component-tests.mjs";

const ruleTester = new RuleTester({
  languageOptions: {
    parser: tsParser,
    parserOptions: {
      ecmaVersion: "latest",
      sourceType: "module",
    },
  },
});

describe("no-vi-wait-for-in-component-tests", () => {
  // ── Valid cases ──────────────────────────────────────────────────────────

  test("valid: RTL waitFor is allowed", () => {
    ruleTester.run("no-vi-wait-for-in-component-tests", noViWaitForInComponentTests, {
      valid: [
        {
          name: "RTL waitFor (bare identifier)",
          code: `
            import { waitFor } from "@testing-library/react";
            test("foo", async () => {
              await waitFor(() => expect(el).toBeInTheDocument());
            });
          `,
        },
      ],
      invalid: [],
    });
  });

  test("valid: vi.fn() and other vi methods are allowed", () => {
    ruleTester.run("no-vi-wait-for-in-component-tests", noViWaitForInComponentTests, {
      valid: [
        {
          name: "vi.fn is not waitFor",
          code: `
            test("foo", () => {
              const mock = vi.fn();
            });
          `,
        },
        {
          name: "vi.useFakeTimers is not waitFor",
          code: `
            beforeEach(() => {
              vi.useFakeTimers();
            });
          `,
        },
        {
          name: "vi.mocked is not waitFor",
          code: `
            test("foo", () => {
              const m = vi.mocked(someFn);
            });
          `,
        },
      ],
      invalid: [],
    });
  });

  test("valid: standalone waitFor identifier (not vi.waitFor) is allowed", () => {
    ruleTester.run("no-vi-wait-for-in-component-tests", noViWaitForInComponentTests, {
      valid: [
        {
          name: "bare waitFor call",
          code: `
            test("foo", async () => {
              await waitFor(() => expect(el).toBeTruthy());
            });
          `,
        },
      ],
      invalid: [],
    });
  });

  test("valid: someOtherObj.waitFor is not flagged", () => {
    ruleTester.run("no-vi-wait-for-in-component-tests", noViWaitForInComponentTests, {
      valid: [
        {
          name: "different object.waitFor",
          code: `
            test("foo", async () => {
              await page.waitFor(100);
            });
          `,
        },
      ],
      invalid: [],
    });
  });

  // ── Invalid cases ────────────────────────────────────────────────────────

  test("invalid: vi.waitFor(...) inside a test body", () => {
    ruleTester.run("no-vi-wait-for-in-component-tests", noViWaitForInComponentTests, {
      valid: [],
      invalid: [
        {
          name: "vi.waitFor in test body",
          code: `
            test("renders", async () => {
              await vi.waitFor(() => expect(screen.getByText("hello")).toBeInTheDocument());
            });
          `,
          errors: [{ messageId: "noViWaitFor" }],
        },
      ],
    });
  });

  test("invalid: await vi.waitFor(...) at module level", () => {
    ruleTester.run("no-vi-wait-for-in-component-tests", noViWaitForInComponentTests, {
      valid: [],
      invalid: [
        {
          name: "vi.waitFor at module level",
          code: `await vi.waitFor(() => {});`,
          errors: [{ messageId: "noViWaitFor" }],
        },
      ],
    });
  });

  test("invalid: vi.waitFor nested inside another callback", () => {
    ruleTester.run("no-vi-wait-for-in-component-tests", noViWaitForInComponentTests, {
      valid: [],
      invalid: [
        {
          name: "vi.waitFor nested in act()",
          code: `
            test("nested", async () => {
              await act(async () => {
                await vi.waitFor(() => expect(el).toBeTruthy());
              });
            });
          `,
          errors: [{ messageId: "noViWaitFor" }],
        },
      ],
    });
  });

  test("invalid: multiple vi.waitFor calls produce multiple errors", () => {
    ruleTester.run("no-vi-wait-for-in-component-tests", noViWaitForInComponentTests, {
      valid: [],
      invalid: [
        {
          name: "two vi.waitFor calls in one test",
          code: `
            test("multi", async () => {
              await vi.waitFor(() => expect(a).toBeTruthy());
              await vi.waitFor(() => expect(b).toBeTruthy());
            });
          `,
          errors: [{ messageId: "noViWaitFor" }, { messageId: "noViWaitFor" }],
        },
      ],
    });
  });
});
