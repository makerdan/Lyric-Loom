/**
 * Self-tests for the require-treeitem-stop-propagation ESLint rule.
 *
 * Uses ESLint's RuleTester (flat-config variant) so the fixtures are real
 * source strings parsed with @typescript-eslint/parser.  RuleTester.run()
 * throws on any assertion failure, which causes the enclosing Vitest test
 * to fail — no custom matchers needed.
 *
 * Good fixtures  → no errors expected.
 * Bad fixtures   → the specific messageId is expected.
 */

import { RuleTester } from "eslint";
import tsParser from "@typescript-eslint/parser";
import { describe, test } from "vitest";
import { requireTreeitemStopPropagation } from "./require-treeitem-stop-propagation.mjs";

const ruleTester = new RuleTester({
  languageOptions: {
    parser: tsParser,
    parserOptions: {
      ecmaVersion: "latest",
      sourceType: "module",
      ecmaFeatures: { jsx: true },
    },
  },
});

describe("require-treeitem-stop-propagation", () => {
  test("valid: inline handler that calls stopPropagation in a block body", () => {
    ruleTester.run("require-treeitem-stop-propagation", requireTreeitemStopPropagation, {
      valid: [
        {
          name: "inline block body with stopPropagation",
          code: `
            const el = (
              <div
                role="treeitem"
                onKeyDown={(e) => { e.stopPropagation(); e.preventDefault(); }}
              />
            );
          `,
        },
      ],
      invalid: [],
    });
  });

  test("valid: inline arrow wrapping a named function that contains stopPropagation", () => {
    ruleTester.run("require-treeitem-stop-propagation", requireTreeitemStopPropagation, {
      valid: [
        {
          name: "arrow wrapper delegates to a function that stops propagation",
          // Mirrors the FolderTree.tsx pattern:
          //   onKeyDown={(e) => handleFolderKeyDown(e, folder, open)}
          // where handleFolderKeyDown contains e.stopPropagation().
          code: `
            const NAV = new Set(["ArrowDown"]);
            const handleFolderKeyDown = (e, folder) => {
              if (NAV.has(e.key)) e.stopPropagation();
            };
            const el = (
              <div
                role="treeitem"
                onKeyDown={(e) => handleFolderKeyDown(e, folder)}
              />
            );
          `,
        },
      ],
      invalid: [],
    });
  });

  test("valid: direct identifier reference to a function that stops propagation", () => {
    ruleTester.run("require-treeitem-stop-propagation", requireTreeitemStopPropagation, {
      valid: [
        {
          name: "direct identifier whose definition calls stopPropagation",
          code: `
            function onKey(e) { e.stopPropagation(); }
            const el = <div role="treeitem" onKeyDown={onKey} />;
          `,
        },
      ],
      invalid: [],
    });
  });

  test("valid: role is not treeitem — no check needed", () => {
    ruleTester.run("require-treeitem-stop-propagation", requireTreeitemStopPropagation, {
      valid: [
        {
          name: "role=listitem does not trigger the rule",
          code: `const el = <div role="listitem" onKeyDown={(e) => {}} />;`,
        },
        {
          name: "role=option does not trigger the rule",
          code: `const el = <div role="option" onKeyDown={(e) => {}} />;`,
        },
        {
          name: "no role attribute — not a treeitem",
          code: `const el = <div onKeyDown={(e) => {}} />;`,
        },
        {
          name: "role=treeitem with no onKeyDown — nothing to check",
          code: `const el = <div role="treeitem" onClick={() => {}} />;`,
        },
      ],
      invalid: [],
    });
  });

  test("invalid: inline handler with no stopPropagation — the known-bad fixture", () => {
    // This is the pattern that caused the song/folder event-bubbling bug:
    // a treeitem onKeyDown that handles navigation keys but never stops
    // propagation, silently allowing the event to reach the parent treeitem.
    ruleTester.run("require-treeitem-stop-propagation", requireTreeitemStopPropagation, {
      valid: [],
      invalid: [
        {
          name: "known-bad: inline handler missing stopPropagation",
          code: `
            const el = (
              <div
                role="treeitem"
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown") e.preventDefault();
                }}
              />
            );
          `,
          errors: [{ messageId: "missingStopPropagation" }],
        },
      ],
    });
  });

  test("invalid: arrow wrapper calling a named function that lacks stopPropagation", () => {
    ruleTester.run("require-treeitem-stop-propagation", requireTreeitemStopPropagation, {
      valid: [],
      invalid: [
        {
          name: "known-bad: referenced function also missing stopPropagation",
          code: `
            const handleKey = (e) => {
              if (e.key === "Enter") e.preventDefault();
            };
            const el = (
              <div role="treeitem" onKeyDown={(e) => handleKey(e)} />
            );
          `,
          errors: [{ messageId: "missingStopPropagation" }],
        },
      ],
    });
  });

  test("invalid: direct identifier reference to a function without stopPropagation", () => {
    ruleTester.run("require-treeitem-stop-propagation", requireTreeitemStopPropagation, {
      valid: [],
      invalid: [
        {
          name: "known-bad: direct identifier, function body missing stopPropagation",
          code: `
            function handleKey(e) { e.preventDefault(); }
            const el = <div role="treeitem" onKeyDown={handleKey} />;
          `,
          errors: [{ messageId: "missingStopPropagation" }],
        },
      ],
    });
  });
});
