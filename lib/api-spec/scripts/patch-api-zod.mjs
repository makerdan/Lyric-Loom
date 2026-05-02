#!/usr/bin/env node
/**
 * Post-generation patch for lib/api-zod/src/generated/api.ts
 *   and lib/api-client-react/src/generated/api.schemas.ts
 *
 * orval regenerates those files from the OpenAPI spec and overwrites any manual
 * edits.  This script runs immediately after orval so that the model enum /
 * ChatRequestModel always references ALLOWED_MODELS from @workspace/shared-config
 * instead of carrying a second, hand-maintained literal array.
 *
 * Idempotent: if the import is already present the file is left untouched.
 */

import { readFileSync, writeFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));

/* ------------------------------------------------------------------ */
/* 1. Patch lib/api-zod/src/generated/api.ts                           */
/* ------------------------------------------------------------------ */

const zodTargetFile = resolve(__dirname, "../../api-zod/src/generated/api.ts");
let zodContent = readFileSync(zodTargetFile, "utf8");

if (zodContent.includes("@workspace/shared-config")) {
  console.log("patch-api-zod: api.ts already patched — skipping.");
} else {
  // 1a. Inject the import right after the existing zod import line.
  const ZOD_IMPORT = 'import * as zod from "zod";';
  if (!zodContent.includes(ZOD_IMPORT)) {
    console.error("patch-api-zod: could not find zod import in api.ts — aborting.");
    process.exit(1);
  }
  zodContent = zodContent.replace(
    ZOD_IMPORT,
    `${ZOD_IMPORT}\nimport { ALLOWED_MODELS } from "@workspace/shared-config";`,
  );

  // 1b. Replace the hardcoded multi-line model enum with ALLOWED_MODELS.
  //     Pattern matches the orval-generated block:
  //       .enum([
  //         "gpt-4o",
  //         ...more model strings...
  //       ])
  const ENUM_PATTERN = /\.enum\(\[\n(?:\s+"[^"]+",?\n)+\s+\]\)/;
  if (!ENUM_PATTERN.test(zodContent)) {
    console.error("patch-api-zod: could not find hardcoded model enum in api.ts — aborting.");
    process.exit(1);
  }
  zodContent = zodContent.replace(ENUM_PATTERN, ".enum(ALLOWED_MODELS)");

  writeFileSync(zodTargetFile, zodContent, "utf8");
  console.log("patch-api-zod: api.ts patched successfully.");
}

/* ------------------------------------------------------------------ */
/* 2. Patch lib/api-client-react/src/generated/api.schemas.ts          */
/* ------------------------------------------------------------------ */

const schemasTargetFile = resolve(
  __dirname,
  "../../api-client-react/src/generated/api.schemas.ts",
);
let schemasContent = readFileSync(schemasTargetFile, "utf8");

if (schemasContent.includes("@workspace/shared-config")) {
  console.log("patch-api-zod: api.schemas.ts already patched — skipping.");
} else {
  // 2a. Inject import at the very top (before the generated header comment).
  schemasContent =
    `import { ALLOWED_MODELS } from "@workspace/shared-config";\n` + schemasContent;

  // 2b. Replace the hardcoded ChatRequestModel type + const block.
  //     Matches:
  //       export type ChatRequestModel = (typeof ChatRequestModel)[keyof typeof ChatRequestModel];
  //
  //       export const ChatRequestModel = {
  //         "gpt-4o": "gpt-4o",
  //         ... (any number of entries)
  //       } as const;
  const CHAT_MODEL_BLOCK =
    /export type ChatRequestModel = \(typeof ChatRequestModel\)\[keyof typeof ChatRequestModel\];\n\nexport const ChatRequestModel = \{[\s\S]*?\} as const;/;

  if (!CHAT_MODEL_BLOCK.test(schemasContent)) {
    console.error(
      "patch-api-zod: could not find ChatRequestModel block in api.schemas.ts — aborting.",
    );
    process.exit(1);
  }

  const CHAT_MODEL_REPLACEMENT = `export type ChatRequestModel = (typeof ALLOWED_MODELS)[number];

export const ChatRequestModel = Object.fromEntries(
  (ALLOWED_MODELS as readonly string[]).map((m) => [m.replace(/[^a-zA-Z0-9]/g, "") || m, m]),
) as { readonly [k: string]: string };`;

  schemasContent = schemasContent.replace(CHAT_MODEL_BLOCK, CHAT_MODEL_REPLACEMENT);

  writeFileSync(schemasTargetFile, schemasContent, "utf8");
  console.log("patch-api-zod: api.schemas.ts patched successfully.");
}
