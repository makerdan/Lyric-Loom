/**
 * Drift guard: every model in MODEL_CATALOG must have an entry in STATIC_GROUPS.
 *
 * Why: STATIC_GROUPS is the fallback picker UI shown while server data is loading
 * or unavailable. If a model is added to MODEL_CATALOG on the server but omitted
 * from STATIC_GROUPS, users will see the raw model id (e.g. "gpt-5-turbo") in the
 * picker instead of a human-readable name until server data arrives.
 *
 * When this test fails: run the codegen script to regenerate STATIC_GROUPS:
 *
 *   pnpm gen:static-groups
 *
 * The script reads MODEL_CATALOG from @workspace/shared-config and rewrites the
 * STATIC_GROUPS block in src/lib/static-model-data.ts automatically. If the new model belongs
 * to a new OpenAI sub-group, also update OPENAI_SUB_GROUP in
 * lib/shared-config/src/index.ts before running the script.
 */

import { describe, it, expect } from "vitest";
import { MODEL_CATALOG } from "@workspace/shared-config";
import { STATIC_DISPLAY_NAMES } from "@/lib/static-model-data";

describe("STATIC_GROUPS drift guard", () => {
  it("every MODEL_CATALOG entry has a display name in STATIC_GROUPS", () => {
    const missing = MODEL_CATALOG.filter((m) => !STATIC_DISPLAY_NAMES.has(m.id));
    expect(
      missing,
      `Models in MODEL_CATALOG missing from STATIC_GROUPS:\n  ${missing.map((m) => `${m.id} (${m.displayName})`).join("\n  ")}\n\nFix: add each missing model to the appropriate group in src/lib/static-model-data.ts.`,
    ).toHaveLength(0);
  });

  it("every STATIC_GROUPS entry exists in MODEL_CATALOG (no stale entries)", () => {
    const catalogIds = new Set(MODEL_CATALOG.map((m) => m.id));
    const stale: string[] = [];
    for (const [id] of STATIC_DISPLAY_NAMES) {
      if (!catalogIds.has(id)) stale.push(id);
    }
    expect(
      stale,
      `STATIC_GROUPS has entries not in MODEL_CATALOG (stale):\n  ${stale.join("\n  ")}\n\nFix: remove stale entries from STATIC_GROUPS in src/lib/static-model-data.ts.`,
    ).toHaveLength(0);
  });

  it("display names in STATIC_GROUPS match MODEL_CATALOG (no label drift)", () => {
    const mismatched: string[] = [];
    for (const m of MODEL_CATALOG) {
      const staticName = STATIC_DISPLAY_NAMES.get(m.id);
      if (staticName !== undefined && staticName !== m.displayName) {
        mismatched.push(`${m.id}: catalog="${m.displayName}" static="${staticName}"`);
      }
    }
    expect(
      mismatched,
      `Display name mismatches between MODEL_CATALOG and STATIC_GROUPS:\n  ${mismatched.join("\n  ")}\n\nFix: align displayName values in STATIC_GROUPS with MODEL_CATALOG (src/lib/static-model-data.ts).`,
    ).toHaveLength(0);
  });
});
