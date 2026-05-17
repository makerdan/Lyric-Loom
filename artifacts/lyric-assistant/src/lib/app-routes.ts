import { lazy } from "react";
import type { ComponentType } from "react";

/**
 * Single source of truth for every protected route in the application.
 *
 * App.tsx maps over PROTECTED_ROUTE_CONFIG to build its <Route> declarations,
 * so a route cannot be added to the router without also appearing here.
 *
 * Adding a new page:
 *   1. Add the path constant to ROUTES below
 *   2. Add an entry to PROTECTED_ROUTE_CONFIG (set sidebar: true if it should
 *      appear in the sidebar nav)
 *   3. If sidebar: true, also add an entry to navItems in nav-items.ts
 *
 * nav-items.test.ts cross-checks SIDEBAR_NAV_ROUTE_PATHS (derived from this
 * config) against navItems and will fail loudly if the two fall out of sync.
 */

export const ROUTES = {
  STUDIO: "/studio",
  WORKSPACE: "/workspace",
  SONG_LINEAGE: "/song-lineage/:songId",
  SONG_LINEAGE_PICKER: "/workspace/lineage",
  LYRIC_LENS: "/lyric-lens",
  RHYMESMITH: "/lyric-lens/rhymesmith",
  VARIANT_FORGE: "/lyric-lens/variant-forge",
  OVERVIEW: "/lyric-lens/overview",
  STYLE_DISCOVERY: "/lyric-lens/style-discovery",
  LYRIC_COACH: "/lyric-lens/lyric-coach",
  COVER_ART: "/cover-art",
  KNOWLEDGE: "/knowledge",
  TERMS: "/terms",
  SETTINGS: "/settings",
  PRICING: "/pricing",
  ADMIN_SEARCH_ANALYTICS: "/admin/search-analytics",
  ADMIN_CRASH_HISTORY: "/admin/crash-history",
  ADMIN_INDEXER_HEALTH: "/admin/indexer-health",
  ADMIN_AUTOSAVE_HEALTH: "/admin/autosave-health",
  ADMIN_COSTS: "/admin/costs",
  ADMIN_OFFENDER_CLEANUP_HEALTH: "/admin/offender-cleanup-health",
  ADMIN_HITS_CLEANUP_HEALTH: "/admin/hits-cleanup-health",
  ADMIN_SEARCH_EVAL: "/admin/search-eval",
  ADMIN_DASHBOARD: "/admin",
} as const;

export interface ProtectedRouteConfig {
  path: string;
  /** Lazy-loaded page component (rendered without props by ProtectedRoute). */
  component: ComponentType;
  /** True if this route should have a corresponding sidebar nav entry. */
  sidebar: boolean;
  /** True if this route should only be accessible to admin users. */
  adminOnly?: boolean;
}

/**
 * Ordered list of protected routes — order matters for wouter's Switch
 * (more specific paths must come before their parent paths).
 */
export const PROTECTED_ROUTE_CONFIG: ProtectedRouteConfig[] = [
  {
    path: ROUTES.RHYMESMITH,
    component: lazy(() => import("@/pages/rhymesmith")),
    sidebar: true,
  },
  {
    path: ROUTES.VARIANT_FORGE,
    component: lazy(() => import("@/pages/lyric-lens/variant-forge")),
    sidebar: true,
  },
  {
    path: ROUTES.OVERVIEW,
    component: lazy(() => import("@/pages/song-overview")),
    sidebar: true,
  },
  {
    path: ROUTES.STYLE_DISCOVERY,
    component: lazy(() => import("@/pages/lyric-lens/style-discovery")),
    sidebar: true,
  },
  {
    path: ROUTES.LYRIC_COACH,
    component: lazy(() => import("@/pages/lyric-lens/lyric-coach")),
    sidebar: true,
  },
  {
    path: ROUTES.LYRIC_LENS,
    component: lazy(() => import("@/pages/lyric-lens")),
    sidebar: true,
  },
  {
    path: ROUTES.STUDIO,
    component: lazy(() => import("@/pages/chat")),
    sidebar: true,
  },
  {
    path: ROUTES.WORKSPACE,
    component: lazy(() => import("@/pages/workspace")),
    sidebar: true,
  },
  {
    path: ROUTES.SONG_LINEAGE,
    component: lazy(() => import("@/pages/song-lineage")),
    sidebar: false,
  },
  {
    path: ROUTES.SONG_LINEAGE_PICKER,
    component: lazy(() => import("@/pages/song-lineage-picker")),
    sidebar: true,
  },
  {
    path: ROUTES.COVER_ART,
    component: lazy(() => import("@/pages/cover-art")),
    sidebar: true,
  },
  {
    path: ROUTES.KNOWLEDGE,
    component: lazy(() => import("@/pages/knowledge")),
    sidebar: true,
  },
  {
    path: ROUTES.TERMS,
    component: lazy(() => import("@/pages/terms")),
    sidebar: true,
  },
  {
    path: ROUTES.SETTINGS,
    component: lazy(() => import("@/pages/settings")),
    sidebar: false,
  },
  {
    path: ROUTES.ADMIN_SEARCH_ANALYTICS,
    component: lazy(() => import("@/pages/search-analytics")),
    sidebar: false,
    adminOnly: true,
  },
  {
    path: ROUTES.ADMIN_CRASH_HISTORY,
    component: lazy(() => import("@/pages/crash-history")),
    sidebar: false,
    adminOnly: true,
  },
  {
    path: ROUTES.ADMIN_INDEXER_HEALTH,
    component: lazy(() => import("@/pages/admin-indexer-health")),
    sidebar: false,
    adminOnly: true,
  },
  {
    path: ROUTES.ADMIN_AUTOSAVE_HEALTH,
    component: lazy(() => import("@/pages/admin-autosave-health")),
    sidebar: false,
    adminOnly: true,
  },
  {
    path: ROUTES.ADMIN_COSTS,
    component: lazy(() => import("@/pages/admin-costs")),
    sidebar: false,
    adminOnly: true,
  },
  {
    path: ROUTES.ADMIN_OFFENDER_CLEANUP_HEALTH,
    component: lazy(() => import("@/pages/admin-offender-cleanup-health")),
    sidebar: false,
    adminOnly: true,
  },
  {
    path: ROUTES.ADMIN_HITS_CLEANUP_HEALTH,
    component: lazy(() => import("@/pages/admin-hits-cleanup-health")),
    sidebar: false,
    adminOnly: true,
  },
  {
    path: ROUTES.ADMIN_SEARCH_EVAL,
    component: lazy(() => import("@/pages/admin-search-eval")),
    sidebar: false,
    adminOnly: true,
  },
  // ADMIN_DASHBOARD must be last among /admin/* routes — wouter matches top-to-bottom
  // and the bare /admin path must not shadow the more-specific /admin/* paths above it.
  {
    path: ROUTES.ADMIN_DASHBOARD,
    component: lazy(() => import("@/pages/admin-dashboard")),
    sidebar: true,
    adminOnly: true,
  },
];

/** Paths that must have a corresponding sidebar nav entry in navItems. */
export const SIDEBAR_NAV_ROUTE_PATHS = PROTECTED_ROUTE_CONFIG.filter((r) => r.sidebar).map(
  (r) => r.path,
);

/** Protected paths intentionally absent from the sidebar nav. */
export const UTILITY_ROUTE_PATHS = PROTECTED_ROUTE_CONFIG.filter((r) => !r.sidebar).map(
  (r) => r.path,
);
