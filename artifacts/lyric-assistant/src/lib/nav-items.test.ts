import { describe, it, expect } from "vitest";
import { navItems } from "./nav-items";
import { SIDEBAR_NAV_ROUTE_PATHS } from "./app-routes";

/**
 * These tests enforce that the sidebar nav list (nav-items.ts) and the
 * canonical route registry (app-routes.ts) stay in sync.
 *
 * SIDEBAR_NAV_ROUTE_PATHS is the same array that App.tsx imports for its
 * <Route> declarations, so this is a genuine cross-check against the live
 * router — not a manually maintained duplicate.
 *
 * Failure modes caught:
 *  • Route added to ROUTES / SIDEBAR_NAV_ROUTE_PATHS in app-routes.ts but
 *    not to navItems → "every registered route has a nav item" fails.
 *  • Nav item added to navItems without a corresponding app-routes entry
 *    → "no phantom nav items" fails.
 */

describe("navItems ↔ app routes sync", () => {
  const navHrefs = new Set(navItems.map((item) => item.href));
  const registeredRoutes = new Set<string>(SIDEBAR_NAV_ROUTE_PATHS);

  // ── Direction 1: every registered nav route has a nav entry ──────────────

  it("every route in SIDEBAR_NAV_ROUTE_PATHS has a matching navItems entry", () => {
    const missing: string[] = [];

    for (const route of registeredRoutes) {
      if (!navHrefs.has(route)) {
        missing.push(route);
      }
    }

    expect(
      missing,
      `Routes in SIDEBAR_NAV_ROUTE_PATHS but missing from navItems: ${missing.join(", ")}`,
    ).toHaveLength(0);
  });

  // ── Direction 2: no nav item points to an unregistered route ─────────────

  it("every navItems href is present in SIDEBAR_NAV_ROUTE_PATHS", () => {
    const phantom: string[] = [];

    for (const href of navHrefs) {
      if (!registeredRoutes.has(href)) {
        phantom.push(href);
      }
    }

    expect(
      phantom,
      `Nav items whose href is not in SIDEBAR_NAV_ROUTE_PATHS (missing route registration): ${phantom.join(", ")}`,
    ).toHaveLength(0);
  });

  // ── Counts agree ─────────────────────────────────────────────────────────

  it("navItems and SIDEBAR_NAV_ROUTE_PATHS have the same number of entries", () => {
    expect(
      navItems.length,
      `navItems has ${navItems.length} entries but SIDEBAR_NAV_ROUTE_PATHS has ${SIDEBAR_NAV_ROUTE_PATHS.length}`,
    ).toBe(SIDEBAR_NAV_ROUTE_PATHS.length);
  });

  // ── Structural integrity checks ───────────────────────────────────────────

  it("every navItems entry has a non-empty label", () => {
    const unlabelled = navItems.filter((item) => !item.label.trim());
    expect(
      unlabelled.map((i) => i.href),
      "Nav items with empty labels",
    ).toHaveLength(0);
  });

  it("every navItems href starts with /", () => {
    const bad = navItems.filter((item) => !item.href.startsWith("/"));
    expect(
      bad.map((i) => i.href),
      "Nav hrefs that do not start with /",
    ).toHaveLength(0);
  });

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
