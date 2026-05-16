/**
 * Unit tests for classify() — Stage-6 query classifier.
 *
 * Tests thirteen verbatim queries from the Stage-6 self-interview plus
 * compositional and edge-case queries; each test asserts the full QueryPlan.
 *
 * classify() is pure and synchronous — no mocking required.
 * Resolved vocabulary tags are passed directly via the second argument.
 */

import { describe, it, expect } from "vitest";
import { classify, computeResidual, type QueryPlan } from "./classify";

// ── Helpers ───────────────────────────────────────────────────────────────────

function expectFilterOnly(plan: QueryPlan) {
  expect(plan.filterOnly).toBe(true);
  expect(plan.useFts).toBe(false);
  expect(plan.useVector).toBe(false);
  expect(plan.useTag).toBe(false);
  expect(plan.quotedPhrases).toEqual([]);
  expect(plan.tags).toEqual([]);
  expect(plan.residual).toBe("");
}

// ── Verbatim queries (1–10) ───────────────────────────────────────────────────

describe("classify — verbatim queries", () => {
  // 1. is:starred
  it("1. is:starred — filter only, isStarred set", () => {
    const plan = classify("is:starred");
    expect(plan.filters.isStarred).toBe(true);
    expect(plan.filters.isExported).toBeUndefined();
    expect(plan.filters.isUnfinished).toBeUndefined();
    expect(plan.filters.isTrash).toBeUndefined();
    expectFilterOnly(plan);
  });

  // 2. is:exported
  it("2. is:exported — filter only, isExported set", () => {
    const plan = classify("is:exported");
    expect(plan.filters.isExported).toBe(true);
    expect(plan.filters.isStarred).toBeUndefined();
    expectFilterOnly(plan);
  });

  // 3. is:unfinished
  it("3. is:unfinished — filter only, isUnfinished set", () => {
    const plan = classify("is:unfinished");
    expect(plan.filters.isUnfinished).toBe(true);
    expectFilterOnly(plan);
  });

  // 4. is:trash
  it("4. is:trash — filter only, isTrash set", () => {
    const plan = classify("is:trash");
    expect(plan.filters.isTrash).toBe(true);
    expectFilterOnly(plan);
  });

  // 5. folder:demos
  it("5. folder:demos — filter only, folderName set", () => {
    const plan = classify("folder:demos");
    expect(plan.filters.folderName).toBe("demos");
    expectFilterOnly(plan);
  });

  // 6. model:gpt-4o
  it("6. model:gpt-4o — filter only, model set", () => {
    const plan = classify("model:gpt-4o");
    expect(plan.filters.model).toBe("gpt-4o");
    expectFilterOnly(plan);
  });

  // 7. after:2024-06-01
  it("7. after:2024-06-01 — filter only, after date set", () => {
    const plan = classify("after:2024-06-01");
    expect(plan.filters.after).toEqual(new Date("2024-06-01T00:00:00Z"));
    expectFilterOnly(plan);
  });

  // 8. "neon rain" — quoted phrase, FTS enabled, no vector (no free-text residual)
  it('8. "neon rain" — quoted phrase, useFts true, useVector false', () => {
    const plan = classify('"neon rain"');
    expect(plan.quotedPhrases).toEqual(["neon rain"]);
    expect(plan.residual).toBe("");
    expect(plan.tags).toEqual([]);
    expect(plan.filters).toEqual({});
    expect(plan.filterOnly).toBe(false);
    expect(plan.useFts).toBe(true);
    expect(plan.useVector).toBe(false);
    expect(plan.useTag).toBe(false);
  });

  // 9. upbeat country road trip — free-text with pre-resolved tags
  it("9. upbeat country road trip — freetext, useFts + useVector + useTag", () => {
    const plan = classify("upbeat country road trip", ["country"]);
    expect(plan.residual).toBe("upbeat country road trip");
    expect(plan.quotedPhrases).toEqual([]);
    expect(plan.tags).toEqual(["country"]);
    expect(plan.filters).toEqual({});
    expect(plan.filterOnly).toBe(false);
    expect(plan.useFts).toBe(true);
    expect(plan.useVector).toBe(true);
    expect(plan.useTag).toBe(true);
  });

  // 10. last:30d
  it("10. last:30d — filter only, last period set", () => {
    const plan = classify("last:30d");
    expect(plan.filters.last).toBe("30d");
    expectFilterOnly(plan);
  });
});

// ── Compositional queries (11–13) ─────────────────────────────────────────────

describe("classify — compositional queries", () => {
  // 11. folder:"Summer Project" is:starred
  it('11. folder:"Summer Project" is:starred — both filters, filterOnly', () => {
    const plan = classify('folder:"Summer Project" is:starred');
    expect(plan.filters.folderName).toBe("Summer Project");
    expect(plan.filters.isStarred).toBe(true);
    expect(plan.quotedPhrases).toEqual([]);
    expect(plan.residual).toBe("");
    expect(plan.tags).toEqual([]);
    expectFilterOnly(plan);
  });

  // 12. after:2024-01-01 late night driving in the rain
  it("12. after:2024-01-01 late night driving in the rain — date filter + freetext", () => {
    const plan = classify("after:2024-01-01 late night driving in the rain");
    expect(plan.filters.after).toEqual(new Date("2024-01-01T00:00:00Z"));
    expect(plan.residual).toBe("late night driving in the rain");
    expect(plan.quotedPhrases).toEqual([]);
    expect(plan.tags).toEqual([]);
    expect(plan.filterOnly).toBe(false);
    expect(plan.useFts).toBe(true);
    expect(plan.useVector).toBe(true);
    expect(plan.useTag).toBe(false);
  });

  // 13. "neon rain" is:starred
  it('13. "neon rain" is:starred — starred filter + quoted phrase', () => {
    const plan = classify('"neon rain" is:starred');
    expect(plan.filters.isStarred).toBe(true);
    expect(plan.quotedPhrases).toEqual(["neon rain"]);
    expect(plan.residual).toBe("");
    expect(plan.tags).toEqual([]);
    expect(plan.filterOnly).toBe(false);
    expect(plan.useFts).toBe(true);
    expect(plan.useVector).toBe(false);
    expect(plan.useTag).toBe(false);
  });
});

// ── computeResidual ───────────────────────────────────────────────────────────

describe("computeResidual — strips filter/quote tokens before tag resolution", () => {
  it("filter-only query produces empty residual", () => {
    expect(computeResidual("folder:demos is:starred")).toBe("");
  });

  it("quoted-folder filter-only produces empty residual", () => {
    expect(computeResidual('folder:"Summer Project" is:starred')).toBe("");
  });

  it("date filter + freetext — residual is only the freetext", () => {
    expect(computeResidual("after:2024-01-01 late night driving in the rain")).toBe(
      "late night driving in the rain",
    );
  });

  it("quoted phrase is stripped from residual", () => {
    expect(computeResidual('"neon rain" is:starred')).toBe("");
  });

  it("pure freetext is returned unchanged", () => {
    expect(computeResidual("upbeat country road trip")).toBe("upbeat country road trip");
  });

  it("empty string returns empty string", () => {
    expect(computeResidual("")).toBe("");
  });
});

// ── Edge cases ────────────────────────────────────────────────────────────────

describe("classify — edge cases", () => {
  it("empty query → filterOnly with empty filters", () => {
    const plan = classify("");
    expect(plan.filters).toEqual({});
    expect(plan.filterOnly).toBe(true);
    expect(plan.residual).toBe("");
  });

  it("before: filter is extracted correctly", () => {
    const plan = classify("before:2025-12-31");
    expect(plan.filters.before).toEqual(new Date("2025-12-31T00:00:00Z"));
    expectFilterOnly(plan);
  });

  it("multiple is: tokens accumulate", () => {
    const plan = classify("is:starred is:exported");
    expect(plan.filters.isStarred).toBe(true);
    expect(plan.filters.isExported).toBe(true);
    expectFilterOnly(plan);
  });

  it("filter tokens + free-text residual produces non-filterOnly plan", () => {
    const plan = classify("is:starred neon rain");
    expect(plan.filters.isStarred).toBe(true);
    expect(plan.residual).toBe("neon rain");
    expect(plan.filterOnly).toBe(false);
    expect(plan.useFts).toBe(true);
    expect(plan.useVector).toBe(true);
  });

  it("pre-resolved tags with no residual sets useTag but not useVector", () => {
    const plan = classify("is:starred", ["hip-hop"]);
    expect(plan.filters.isStarred).toBe(true);
    expect(plan.tags).toEqual(["hip-hop"]);
    expect(plan.useTag).toBe(true);
    expect(plan.useVector).toBe(false);
    expect(plan.useFts).toBe(false);
    expect(plan.filterOnly).toBe(false);
  });
});

// ── is:idea / is:song filter tokens ───────────────────────────────────────────

describe("classify — is:idea and is:song filter tokens", () => {
  it("is:idea alone — filterOnly, isIdea set", () => {
    const plan = classify("is:idea");
    expect(plan.filters.isIdea).toBe(true);
    expect(plan.filters.isSong).toBeUndefined();
    expectFilterOnly(plan);
  });

  it("is:song alone — filterOnly, isSong set", () => {
    const plan = classify("is:song");
    expect(plan.filters.isSong).toBe(true);
    expect(plan.filters.isIdea).toBeUndefined();
    expectFilterOnly(plan);
  });

  it("is:idea is:song combined — both set, filterOnly", () => {
    const plan = classify("is:idea is:song");
    expect(plan.filters.isIdea).toBe(true);
    expect(plan.filters.isSong).toBe(true);
    expectFilterOnly(plan);
  });

  it("is:idea is:starred — both filters, filterOnly", () => {
    const plan = classify("is:idea is:starred");
    expect(plan.filters.isIdea).toBe(true);
    expect(plan.filters.isStarred).toBe(true);
    expectFilterOnly(plan);
  });

  it("is:song after:2024-01-01 — isSong + date filter, filterOnly", () => {
    const plan = classify("is:song after:2024-01-01");
    expect(plan.filters.isSong).toBe(true);
    expect(plan.filters.after).toEqual(new Date("2024-01-01T00:00:00Z"));
    expectFilterOnly(plan);
  });

  it("is:idea with freetext residual — isIdea set, useFts + useVector", () => {
    const plan = classify("is:idea summer vibes");
    expect(plan.filters.isIdea).toBe(true);
    expect(plan.residual).toBe("summer vibes");
    expect(plan.filterOnly).toBe(false);
    expect(plan.useFts).toBe(true);
    expect(plan.useVector).toBe(true);
  });

  it("is:song with freetext residual — isSong set, useFts + useVector", () => {
    const plan = classify("is:song neon rain");
    expect(plan.filters.isSong).toBe(true);
    expect(plan.residual).toBe("neon rain");
    expect(plan.filterOnly).toBe(false);
    expect(plan.useFts).toBe(true);
    expect(plan.useVector).toBe(true);
  });
});

// ── computeResidual additions for is:idea / is:song ──────────────────────────

describe("computeResidual — is:idea and is:song stripped", () => {
  it("is:idea alone produces empty residual", () => {
    expect(computeResidual("is:idea")).toBe("");
  });

  it("is:song alone produces empty residual", () => {
    expect(computeResidual("is:song")).toBe("");
  });

  it("is:idea is:song combined — empty residual", () => {
    expect(computeResidual("is:idea is:song")).toBe("");
  });

  it("is:idea + freetext — residual is only the freetext", () => {
    expect(computeResidual("is:idea summer vibes")).toBe("summer vibes");
  });

  it("is:song + date filter — empty residual", () => {
    expect(computeResidual("is:song after:2024-01-01")).toBe("");
  });
});
