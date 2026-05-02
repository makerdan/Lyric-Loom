#!/usr/bin/env node
/**
 * Safety check: assert that lib/api-zod/src/generated/api.ts has been
 * patched by patch-api-zod.mjs and does not contain stale generated content.
 *
 * Checks:
 *   1. The file contains the @workspace/shared-config import.
 *   2. The file does NOT contain a hardcoded "gpt-4o" string literal inside
 *      a .enum([...]) block (i.e. the raw orval output is absent).
 *
 * Exit 0 = all good. Exit 1 = stale/unpatched file detected.
 */

import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const TARGET = resolve(__dirname, "../../api-zod/src/generated/api.ts");

let content;
try {
  content = readFileSync(TARGET, "utf8");
} catch {
  console.error(`check-api-patch: cannot read ${TARGET}`);
  process.exit(1);
}

const REGENERATE_MSG =
  "Run `pnpm --filter @workspace/api-spec run codegen` to regenerate + patch the file.";

let failed = false;

if (!content.includes("@workspace/shared-config")) {
  console.error(
    "check-api-patch: FAIL — api.ts is missing the @workspace/shared-config import.\n" +
      "  The file appears to be the raw orval output and has not been patched.\n" +
      `  ${REGENERATE_MSG}`,
  );
  failed = true;
}

if (content.includes('"gpt-4o"')) {
  console.error(
    'check-api-patch: FAIL — api.ts still contains a hardcoded "gpt-4o" model literal.\n' +
      "  The file appears to be the raw orval output and has not been patched.\n" +
      `  ${REGENERATE_MSG}`,
  );
  failed = true;
}

if (failed) {
  process.exit(1);
}

console.log("check-api-patch: api.ts looks good — patch is in place.");
