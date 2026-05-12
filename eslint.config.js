import tsPlugin from "@typescript-eslint/eslint-plugin";
import tsParser from "@typescript-eslint/parser";
import reactHooksPlugin from "eslint-plugin-react-hooks";
import { requireTreeitemStopPropagation } from "./tools/eslint-rules/require-treeitem-stop-propagation.mjs";
import { requireCallCountBeforeCalledWith } from "./tools/eslint-rules/require-call-count-before-called-with.mjs";
import { noViWaitForInComponentTests } from "./tools/eslint-rules/no-vi-wait-for-in-component-tests.mjs";

export default [
  {
    ignores: [
      "**/node_modules/**",
      "**/dist/**",
      "**/.cache/**",
      "**/build/**",
      "lib/api-client-react/src/generated/**",
      "lib/api-zod/src/generated/**",
      "lib/integrations/**",
      "lib/integrations-openai-ai-server/**",
      "lib/integrations-openai-ai-react/**",
      ".local/**",
      "artifacts/mockup-sandbox/**",
      "**/*.config.js",
      "**/*.config.ts",
      "**/vite.config.*",
      "**/build.mjs",
    ],
  },
  {
    files: ["**/*.ts", "**/*.tsx"],
    languageOptions: {
      parser: tsParser,
      parserOptions: {
        ecmaVersion: "latest",
        sourceType: "module",
      },
    },
    plugins: {
      "@typescript-eslint": tsPlugin,
      "react-hooks": reactHooksPlugin,
      "local-rules": {
        rules: {
          "require-treeitem-stop-propagation": requireTreeitemStopPropagation,
          "require-call-count-before-called-with": requireCallCountBeforeCalledWith,
          "no-vi-wait-for-in-component-tests": noViWaitForInComponentTests,
        },
      },
    },
    rules: {
      ...tsPlugin.configs.recommended.rules,
      ...reactHooksPlugin.configs.recommended.rules,
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
      "@typescript-eslint/no-explicit-any": "error",
      "no-console": "error",
      // Prevent the event-bubbling class of bug where a nested treeitem's
      // onKeyDown handler forgets stopPropagation, causing the parent
      // treeitem's handler to fire as well (see FolderTree.tsx incident).
      "local-rules/require-treeitem-stop-propagation": "error",
      // Prevent expect(spy).toHaveBeenCalledWith(...) from silently passing
      // when the spy was never called. Require a call-count assertion
      // (toHaveBeenCalledOnce, toHaveBeenCalledTimes, not.toHaveBeenCalled)
      // to precede every toHaveBeenCalledWith for the same spy within the
      // same it() block. Only applies inside it()/test() callback bodies.
      "local-rules/require-call-count-before-called-with": "error",
    },
  },
  // Ban vi.waitFor() in React component tests (*.test.tsx). vi.waitFor is not
  // act()-aware and silently allows React state updates to happen outside act(),
  // producing warnings that accumulate across the suite and mask real failures.
  // Use waitFor from @testing-library/react instead.
  {
    files: ["**/*.test.tsx"],
    rules: {
      "local-rules/no-vi-wait-for-in-component-tests": "error",
    },
  },
  // model-probe is a CLI script — console output is intentional
  {
    files: ["artifacts/model-probe/**/*.ts"],
    rules: {
      "no-console": "off",
    },
  },
  // seed scripts are CLI tools — console output is intentional
  {
    files: ["**/scripts/seed_terms.ts", "**/scripts/seed*.ts", "**/scripts/seed*.mjs"],
    rules: {
      "no-console": "off",
    },
  },
  // backfill scripts are CLI tools — console output is intentional
  {
    files: ["**/scripts/backfill*.ts", "**/scripts/backfill*.mjs"],
    rules: {
      "no-console": "off",
    },
  },
  // scripts/src — operational CLI tools run outside the server; console output is intentional
  {
    files: ["scripts/src/**/*.ts"],
    rules: {
      "no-console": "off",
    },
  },
  // migrations file is a low-level infrastructure utility; warn-level logging
  // to stderr is appropriate and there is no injected logger available here.
  {
    files: ["lib/db/src/migrations.ts"],
    rules: {
      "no-console": ["error", { allow: ["warn"] }],
    },
  },
];
