/**
 * ESLint rule: no-vi-wait-for-in-component-tests
 *
 * Background / rationale
 * ----------------------
 * Vitest's `vi.waitFor` is not act()-aware. When used inside a React
 * component test (*.test.tsx), it allows React state updates to happen
 * outside `act()`, producing act() warnings that accumulate across the
 * test suite and mask real failures.
 *
 * The root cause: `vi.waitFor` polls its callback on a raw timer, so React
 * updates triggered inside it are never wrapped in `act()`. RTL's `waitFor`
 * (imported from @testing-library/react) wraps each poll in `act()`,
 * ensuring state flushes cleanly and warnings are suppressed correctly.
 *
 * What the rule checks
 * --------------------
 * Any call expression of the form `vi.waitFor(...)` is flagged.
 *
 * The rule is intentionally simple — the file-glob restriction
 * (`*.test.tsx`) in eslint.config.mjs limits it to component tests.
 * In non-TSX test files (*.test.ts) `vi.waitFor` is fine because there
 * is no React component tree involved.
 *
 * Fix
 * ---
 * Replace:
 *   await vi.waitFor(() => expect(el).toBeInTheDocument());
 * With:
 *   import { waitFor } from "@testing-library/react";
 *   await waitFor(() => expect(el).toBeInTheDocument());
 */

/** @type {import("eslint").Rule.RuleModule} */
export const noViWaitForInComponentTests = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow vi.waitFor() in React component tests (*.test.tsx). " +
        "vi.waitFor is not act()-aware and causes act() warnings when used " +
        "in component tests. Use waitFor from @testing-library/react instead.",
    },
    messages: {
      noViWaitFor:
        "Do not use vi.waitFor() in React component tests — it is not act()-aware " +
        "and silently allows React state updates to happen outside act(), producing " +
        "warnings that accumulate across the test suite. " +
        "Use waitFor from @testing-library/react instead: " +
        "import { waitFor } from \"@testing-library/react\";",
    },
    schema: [],
  },

  create(context) {
    return {
      CallExpression(node) {
        const callee = node.callee;
        if (
          callee.type === "MemberExpression" &&
          callee.object?.type === "Identifier" &&
          callee.object.name === "vi" &&
          callee.property?.type === "Identifier" &&
          callee.property.name === "waitFor"
        ) {
          context.report({ node, messageId: "noViWaitFor" });
        }
      },
    };
  },
};
