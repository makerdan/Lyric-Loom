import { describe, it, expect } from "vitest";
import { navItems } from "./nav-items";
import { SIDEBAR_NAV_ROUTES } from "./app-routes";

/**
 * These tests enforce that the sidebar nav list (nav-items.ts) and the
 * canonical route set (app-routes.ts) stay in sync with each other.
 *
 * If a new route is added to App.tsx and registered in SIDEBAR_NAV_ROUTES
 * but not in navItems, the "every registered route has a nav item" test fails.
 *
 * If a nav item is added to navItems without a matching entry in
 * SIDEBAR_NAV_ROUTES, the "no phantom nav items" test fails, signalling that
 * App.tsx likely doesn't have a <Route> for that path.
 */

describe("navItems ↔ app routes sync", () => {
  const navHrefs = new Set(navItems.map((item) => item.href));

  // ── Direction 1: every registered route has a nav entry ──────────────────

  it("every route in SIDEBAR_NAV_ROUTES has a matching navItems entry", () => {
    const missing: string[] = [];

    for (const route of SIDEBAR_NAV_ROUTES) {
      if (!navHrefs.has(route)) {
        missing.push(route);
      }
    }

    expect(
      missing,
      `Routes registered in SIDEBAR_NAV_ROUTES but missing from navItems: ${missing.join(", ")}`,
    ).toHaveLength(0);
  });

  // ── Direction 2: no nav item points to an unregistered route ─────────────

  it("every navItems href is registered in SIDEBAR_NAV_ROUTES", () => {
    const phantom: string[] = [];

    for (const href of navHrefs) {
      if (!SIDEBAR_NAV_ROUTES.has(href)) {
        phantom.push(href);
      }
    }

    expect(
      phantom,
      `Nav items pointing to unregistered routes (missing from SIDEBAR_NAV_ROUTES): ${phantom.join(", ")}`,
    ).toHaveLength(0);
  });

  // ── Counts agree ─────────────────────────────────────────────────────────

  it("navItems and SIDEBAR_NAV_ROUTES have the same number of entries", () => {
    expect(
      navItems.length,
      `navItems has ${navItems.length} entries but SIDEBAR_NAV_ROUTES has ${SIDEBAR_NAV_ROUTES.size}`,
    ).toBe(SIDEBAR_NAV_ROUTES.size);
  });

  // ── Every nav item has a non-empty label ─────────────────────────────────

  it("every navItems entry has a non-empty label", () => {
    const unlabelled = navItems.filter((item) => !item.label.trim());
    expect(
      unlabelled.map((i) => i.href),
      "Nav items with empty labels",
    ).toHaveLength(0);
  });

  // ── Every nav item href starts with "/" ───────────────────────────────────

  it("every navItems href starts with /", () => {
    const bad = navItems.filter((item) => !item.href.startsWith("/"));
    expect(
      bad.map((i) => i.href),
      "Nav hrefs that do not start with /",
    ).toHaveLength(0);
  });

  // ── Child routes have their parent in navItems ────────────────────────────

  it("every child route's parent href is also present in navItems", () => {
    const orphans: string[] = [];

    for (const item of navItems) {
      const parts = item.href.split("/").filter(Boolean);
      if (parts.length < 2) continue;

      const parentHref = "/" + parts.slice(0, -1).join("/");
      if (!navHrefs.has(parentHref)) {
        orphans.push(item.href);
      }
    }

    expect(
      orphans,
      `Child nav items whose parent href is not in navItems: ${orphans.join(", ")}`,
    ).toHaveLength(0);
  });

  // ── No duplicate hrefs ────────────────────────────────────────────────────

  it("navItems contains no duplicate hrefs", () => {
    const seen = new Set<string>();
    const duplicates: string[] = [];

    for (const item of navItems) {
      if (seen.has(item.href)) {
        duplicates.push(item.href);
      }
      seen.add(item.href);
    }

    expect(duplicates, `Duplicate hrefs in navItems: ${duplicates.join(", ")}`).toHaveLength(0);
  });
});
