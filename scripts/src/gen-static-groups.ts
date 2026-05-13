#!/usr/bin/env tsx
/**
 * Codegen: regenerates the STATIC_GROUPS constant inside model-selector.tsx
 * from MODEL_CATALOG in @workspace/shared-config.
 *
 * Whenever a model is added to (or removed from) MODEL_CATALOG, run:
 *   pnpm gen:static-groups
 *
 * The script splices content between the codegen markers in model-selector.tsx:
 *   // codegen:start
 *   ...generated block...
 *   // codegen:end
 *
 * The drift-guard test (model-selector.drift.test.ts) stays as a safety net
 * in CI to catch any manual edits that accidentally re-introduce drift.
 */

import { readFileSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { MODEL_CATALOG, OPENAI_SUB_GROUP, type ModelProvider } from "@workspace/shared-config";

const __dirname = dirname(fileURLToPath(import.meta.url));

// ---------------------------------------------------------------------------
// Group-label logic — uses the shared OPENAI_SUB_GROUP from @workspace/shared-config
// so this script and the runtime model-selector.tsx always stay in sync.
// ---------------------------------------------------------------------------

const PROVIDER_LABEL: Record<ModelProvider, string> = {
  openai: "OpenAI",
  moonshot: "Moonshot",
  poe: "Poe",
  anthropic: "Anthropic",
  google: "Google Gemini",
  xai: "xAI",
  mistral: "Mistral",
  deepseek: "DeepSeek",
  groq: "Groq",
  openrouter: "OpenRouter",
};

function groupLabel(provider: ModelProvider, id: string): string {
  if (provider === "openai") return OPENAI_SUB_GROUP[id] ?? "OpenAI";
  return PROVIDER_LABEL[provider] ?? provider;
}

// ---------------------------------------------------------------------------
// Build groups in MODEL_CATALOG order.
// ---------------------------------------------------------------------------

const groupMap = new Map<string, { id: string; displayName: string }[]>();
const groupOrder: string[] = [];

for (const entry of MODEL_CATALOG) {
  const label = groupLabel(entry.provider, entry.id);
  if (!groupMap.has(label)) {
    groupMap.set(label, []);
    groupOrder.push(label);
  }
  groupMap.get(label)!.push({ id: entry.id, displayName: entry.displayName });
}

// ---------------------------------------------------------------------------
// Derive a stable camelCase-safe key from a human label.
// e.g. "OpenAI — Reasoning" → "openai-reasoning"
// ---------------------------------------------------------------------------

function toKey(label: string): string {
  return label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

// ---------------------------------------------------------------------------
// Render the STATIC_GROUPS array literal.
// ---------------------------------------------------------------------------

const lines: string[] = [];
lines.push("const STATIC_GROUPS: ModelGroup[] = [");
for (const label of groupOrder) {
  const models = groupMap.get(label)!;
  lines.push(`  {`);
  lines.push(`    key: ${JSON.stringify(toKey(label))},`);
  lines.push(`    label: ${JSON.stringify(label)},`);
  lines.push(`    models: [`);
  for (const m of models) {
    lines.push(
      `      { id: ${JSON.stringify(m.id)}, displayName: ${JSON.stringify(m.displayName)} },`,
    );
  }
  lines.push(`    ],`);
  lines.push(`  },`);
}
lines.push("];");

const generated = lines.join("\n");

// ---------------------------------------------------------------------------
// Splice into model-selector.tsx between the codegen markers.
// ---------------------------------------------------------------------------

const TARGET = resolve(
  __dirname,
  "../../artifacts/lyric-assistant/src/components/model-selector.tsx",
);

const START_MARKER = "// codegen:start";
const END_MARKER = "// codegen:end";

const source = readFileSync(TARGET, "utf-8");
const startIdx = source.indexOf(START_MARKER);
const endIdx = source.indexOf(END_MARKER);

if (startIdx === -1 || endIdx === -1) {
  console.error(
    `ERROR: codegen markers not found in ${TARGET}.\n` +
      `Expected both "${START_MARKER}" and "${END_MARKER}".`,
  );
  process.exit(1);
}

const before = source.slice(0, startIdx + START_MARKER.length);
const after = source.slice(endIdx);
const updated = `${before}\n${generated}\n${after}`;

writeFileSync(TARGET, updated, "utf-8");

console.log(
  `✓  STATIC_GROUPS regenerated: ${groupOrder.length} groups, ${MODEL_CATALOG.length} models → model-selector.tsx`,
);
