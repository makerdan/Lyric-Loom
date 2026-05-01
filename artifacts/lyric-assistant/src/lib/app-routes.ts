/**
 * Single source of truth for every protected route path in the application.
 *
 * App.tsx imports ROUTES and uses these values directly in its <Route path>
 * declarations, so this file IS the authoritative route registry — not a
 * secondary copy.
 *
 * Adding a new page:
 *   1. Add the path to ROUTES below
 *   2. Add a <Route path={ROUTES.YOUR_ROUTE}> in App.tsx
 *   3. If it appears in the sidebar, add it to SIDEBAR_NAV_ROUTE_PATHS and
 *      add an entry to navItems in nav-items.ts
 *
 * nav-items.test.ts cross-checks SIDEBAR_NAV_ROUTE_PATHS against navItems
 * and will fail loudly if the two fall out of sync.
 */

export const ROUTES = {
  STUDIO: "/studio",
  WORKSPACE: "/workspace",
  LYRIC_LENS: "/lyric-lens",
  RHYMESMITH: "/lyric-lens/rhymesmith",
  VARIANT_FORGE: "/lyric-lens/variant-forge",
  OVERVIEW: "/lyric-lens/overview",
  COVER_ART: "/cover-art",
  KNOWLEDGE: "/knowledge",
  TERMS: "/terms",
  SETTINGS: "/settings",
} as const;

/** Routes that must have a corresponding sidebar nav entry in navItems. */
export const SIDEBAR_NAV_ROUTE_PATHS = [
  ROUTES.STUDIO,
  ROUTES.WORKSPACE,
  ROUTES.LYRIC_LENS,
  ROUTES.RHYMESMITH,
  ROUTES.VARIANT_FORGE,
  ROUTES.OVERVIEW,
  ROUTES.COVER_ART,
  ROUTES.KNOWLEDGE,
  ROUTES.TERMS,
] as const;

/** Protected routes intentionally absent from the sidebar nav. */
export const UTILITY_ROUTE_PATHS = [ROUTES.SETTINGS] as const;
