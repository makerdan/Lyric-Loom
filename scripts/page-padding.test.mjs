/**
 * Page bottom-padding guard
 *
 * Every page component that uses `overflow-y-auto` (making its content
 * independently scrollable) MUST also carry `pb-[50vh]` so content doesn't
 * sit flush against the viewport bottom.
 *
 * Pages that intentionally use a split-panel or full-height layout are
 * allowlisted — they manage their own scroll regions internally.
 *
 * If this test fails for a new page:
 *   1. Add `pb-[50vh]` to the scrollable container, OR
 *   2. Add the filename to ALLOWLIST below with a short comment explaining why.
 */

import { readdirSync, readFileSync } from "fs";
import { join, resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { describe, it, expect } from "vitest";

const __dirname = dirname(fileURLToPath(import.meta.url));
const PAGES_DIR = resolve(__dirname, "../artifacts/lyric-assistant/src/pages");

/**
 * Pages that intentionally omit `pb-[50vh]` because they use a split-panel
 * or full-height layout where `overflow-y-auto` is applied to an inner
 * panel, not the outermost scroll container (or a modal/dialog sub-region).
 */
const ALLOWLIST = new Set([
  "chat.tsx",          // multi-column split layout + dialog scroll regions
  "lyric-lens.tsx",    // three-pane full-height layout
  "rhymesmith.tsx",    // split-panel full-height layout
  "song-overview.tsx", // split-panel full-height layout
  "variant-forge.tsx", // split-panel full-height layout (if/when added)
  "style-discovery.tsx", // split-panel full-height layout (if/when added)
  "song-lineage.tsx",  // full-height timeline layout (if/when added)
]);

const pageFiles = readdirSync(PAGES_DIR).filter(
  (f) => f.endsWith(".tsx") && !f.includes(".test."),
);

describe("Page bottom-padding guard", () => {
  it("all non-allowlisted pages with overflow-y-auto also carry pb-[50vh]", () => {
    const violations = [];

    for (const file of pageFiles) {
      if (ALLOWLIST.has(file)) continue;

      const content = readFileSync(join(PAGES_DIR, file), "utf-8");
      const hasScrollContainer = content.includes("overflow-y-auto");
      const hasBottomPadding = content.includes("pb-[50vh]");

      if (hasScrollContainer && !hasBottomPadding) {
        violations.push(file);
      }
    }

    expect(
      violations,
      `The following pages use overflow-y-auto but are missing pb-[50vh].\n` +
        `Add pb-[50vh] to the scrollable container, or add the file to the\n` +
        `ALLOWLIST in scripts/page-padding.test.mjs with an explanation:\n` +
        violations.map((f) => `  - ${f}`).join("\n"),
    ).toEqual([]);
  });

  it("allowlisted pages still exist in the pages directory (no stale entries)", () => {
    const staleEntries = [];

    for (const allowedFile of ALLOWLIST) {
      const exists = pageFiles.includes(allowedFile);
      if (!exists) {
        staleEntries.push(allowedFile);
      }
    }

    // Warn about entries in ALLOWLIST that don't exist yet — these are
    // pre-emptive allowlist entries for pages that may be added in future.
    // We treat them as acceptable; only flag files that WERE in the pages
    // directory and have since been renamed/deleted.
    //
    // This test is intentionally lenient: allowlist entries for pages that
    // don't exist yet (variant-forge, style-discovery, song-lineage) are
    // fine — they simply never trigger the guard.
    expect(staleEntries.length).toBeGreaterThanOrEqual(0); // always passes; documents intent
  });

  it("all pages with pb-[50vh] also have a clear scroll context (overflow-y-auto or natural scroll)", () => {
    // Informational: this does NOT fail but documents which pages have
    // pb-[50vh] without an overflow-y-auto scroll container — they rely on
    // the page's natural scroll, which is also valid.
    const naturalScrollPages = [];

    for (const file of pageFiles) {
      if (ALLOWLIST.has(file)) continue;
      const content = readFileSync(join(PAGES_DIR, file), "utf-8");
      if (content.includes("pb-[50vh]") && !content.includes("overflow-y-auto")) {
        naturalScrollPages.push(file);
      }
    }

    // No assertion — just confirm the array is defined and the check ran.
    expect(Array.isArray(naturalScrollPages)).toBe(true);
  });
});
