import { describe, it, expect } from "vitest";
import { MODEL_CATALOG } from "@workspace/shared-config";
import { LLM_MODEL, EMBEDDING_MODEL } from "../indexer/index";
import {
  MODEL_PRICING,
  PRICING_LAST_VERIFIED,
  PRICING_STALENESS_DAYS,
  computeCostUsd,
} from "./model-pricing";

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

  /**
   * Pricing staleness guard: PRICING_LAST_VERIFIED must be within
   * PRICING_STALENESS_DAYS of today.
   *
   * When this test fails, re-verify all provider pricing pages (URLs listed
   * in the file-level comment of model-pricing.ts), update any changed rates,
   * and bump PRICING_LAST_VERIFIED to today's date.
   *
   * Poe and Moonshot rates are the most likely to drift — check those first:
   *   poe.com/api_pricing
   *   platform.moonshot.cn/docs/pricing
   */
  it(`pricing table was verified within the last ${PRICING_STALENESS_DAYS} days (staleness guard)`, () => {
    const verifiedMs = Date.parse(`${PRICING_LAST_VERIFIED}T00:00:00Z`);
    expect(
      Number.isNaN(verifiedMs),
      `PRICING_LAST_VERIFIED ("${PRICING_LAST_VERIFIED}") is not a valid ISO date`,
    ).toBe(false);

    const ageMs = Date.now() - verifiedMs;
    const ageDays = Math.floor(ageMs / (24 * 60 * 60 * 1000));

    expect(
      ageDays <= PRICING_STALENESS_DAYS,
      [
        `Pricing table is ${ageDays} days old (limit: ${PRICING_STALENESS_DAYS}).`,
        `Re-verify all provider pricing pages and bump PRICING_LAST_VERIFIED in model-pricing.ts.`,
        `Priority pages to check: poe.com/api_pricing · platform.moonshot.cn/docs/pricing`,
      ].join(" "),
    ).toBe(true);
  });
});
