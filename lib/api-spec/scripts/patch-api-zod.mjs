#!/usr/bin/env node
/**
 * Post-generation patch for lib/api-zod/src/generated/api.ts
 *
 * orval regenerates that file from the OpenAPI spec and overwrites any manual
 * edits.  This script runs immediately after orval so that the model enum
 * always references ALLOWED_MODELS from @workspace/shared-config instead of
 * carrying a second, hand-maintained literal array.
 *
 * Idempotent: if the import is already present the file is left untouched.
 */

import { readFileSync, writeFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const targetFile = resolve(__dirname, "../../api-zod/src/generated/api.ts");

let content = readFileSync(targetFile, "utf8");

if (content.includes("@workspace/shared-config")) {
  console.log("patch-api-zod: already patched — skipping.");
  process.exit(0);
}

// 1. Inject the import right after the existing zod import line.
const ZOD_IMPORT = 'import * as zod from "zod";';
if (!content.includes(ZOD_IMPORT)) {
  console.error("patch-api-zod: could not find zod import — aborting.");
  process.exit(1);
}
content = content.replace(
  ZOD_IMPORT,
  `${ZOD_IMPORT}\nimport { ALLOWED_MODELS } from "@workspace/shared-config";`,
);

// 2. Replace the hardcoded multi-line model enum with ALLOWED_MODELS.
//    Pattern matches the orval-generated block:
//      .enum([
//        "gpt-4o",
//        ...more model strings...
//      ])
const ENUM_PATTERN = /\.enum\(\[\n(?:\s+"[^"]+",?\n)+\s+\]\)/;
if (!ENUM_PATTERN.test(content)) {
  console.error(
    "patch-api-zod: could not find hardcoded model enum — aborting.",
  );
  process.exit(1);
}
content = content.replace(ENUM_PATTERN, ".enum(ALLOWED_MODELS)");

writeFileSync(targetFile, content, "utf8");
console.log("patch-api-zod: patched successfully.");
