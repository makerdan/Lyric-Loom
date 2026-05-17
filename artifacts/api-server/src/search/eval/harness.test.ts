/**
 * Search-ranking evaluation harness — vitest wrapper
 *
 * Each labeled case in eval/cases.ts becomes an `it` block so that any
 * weight regression in merge.ts surfaces as a CI failure automatically.
 *
 * The harness is intentionally free of database / network dependencies:
 * all layer outputs are supplied synthetically by the eval cases.
 */

import { describe, it, expect } from "vitest";
import { merge } from "../merge";
import { EVAL_CASES } from "./cases";

describe("search ranking eval harness", () => {
  for (const tc of EVAL_CASES) {
    it(`Case ${tc.id}: ${tc.description}`, () => {
      const results = merge(tc.structured, tc.fts, tc.tag, tc.vector, tc.plan);
      const topId = results[0]?.songId ?? -1;

      expect(topId).toBe(tc.expectedTopId);
    });
  }
});
