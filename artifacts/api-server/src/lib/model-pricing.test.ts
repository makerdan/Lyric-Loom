import { describe, it, expect } from "vitest";
import { MODEL_CATALOG } from "@workspace/shared-config";
import { LLM_MODEL, EMBEDDING_MODEL } from "../indexer/index";
import { MODEL_PRICING, computeCostUsd } from "./model-pricing";

describe("model-pricing", () => {
  it("computeCostUsd returns a number for known models", () => {
    expect(computeCostUsd("gpt-4o-mini", 1_000_000, 500_000)).toBeCloseTo(0.15 + 0.3);
    expect(computeCostUsd("text-embedding-3-small", 1_000_000, 0)).toBeCloseTo(0.02);
  });

  it("computeCostUsd returns null for unknown models", () => {
    expect(computeCostUsd("not-a-real-model", 100, 100)).toBeNull();
  });

  /**
   * Indexer model drift guard: the two models the indexer actively uses for
   * tag-extraction (LLM_MODEL) and embeddings (EMBEDDING_MODEL) must always
   * have pricing entries. If either constant is renamed or replaced without
   * updating MODEL_PRICING, this test will fail immediately.
   */
  it("indexer LLM_MODEL is present in MODEL_PRICING (drift guard)", () => {
    expect(
      LLM_MODEL in MODEL_PRICING,
      `Indexer LLM_MODEL "${LLM_MODEL}" has no entry in MODEL_PRICING — add one to model-pricing.ts`,
    ).toBe(true);
  });

  it("indexer EMBEDDING_MODEL is present in MODEL_PRICING (drift guard)", () => {
    expect(
      EMBEDDING_MODEL in MODEL_PRICING,
      `Indexer EMBEDDING_MODEL "${EMBEDDING_MODEL}" has no entry in MODEL_PRICING — add one to model-pricing.ts`,
    ).toBe(true);
  });

  /**
   * Drift guard: every model in MODEL_CATALOG must have a pricing entry.
   *
   * When you add a new model to MODEL_CATALOG, add a corresponding entry to
   * MODEL_PRICING in model-pricing.ts. This test will fail with a clear list
   * of any models that are missing so they can't silently produce null costs.
   */
  it("every MODEL_CATALOG entry has a pricing entry (drift guard)", () => {
    const missing = MODEL_CATALOG.filter((m) => !(m.id in MODEL_PRICING)).map((m) => m.id);

    expect(
      missing,
      `Models in MODEL_CATALOG with no pricing entry:\n  ${missing.join("\n  ")}`,
    ).toEqual([]);
  });
});
