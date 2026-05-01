/**
 * Authoritative list of protected routes that must have a corresponding
 * sidebar nav entry in nav-items.ts.
 *
 * When adding a new page to App.tsx that should appear in the sidebar:
 *   1. Add its <Route path="..."> to App.tsx
 *   2. Add the path to this set
 *   3. Add the entry to navItems in nav-items.ts
 *
 * The nav-items.test.ts file cross-checks this set against navItems and will
 * fail loudly if the two fall out of sync.
 */
export const SIDEBAR_NAV_ROUTES = new Set<string>([
  "/studio",
  "/workspace",
  "/lyric-lens",
  "/lyric-lens/rhymesmith",
  "/lyric-lens/variant-forge",
  "/lyric-lens/overview",
  "/cover-art",
  "/knowledge",
  "/terms",
]);
