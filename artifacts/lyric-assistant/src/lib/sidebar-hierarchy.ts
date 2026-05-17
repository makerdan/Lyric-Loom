export interface NavItem {
  href: string;
  label: string;
  exact?: boolean;
  /**
   * When true the item is treated as visually indented but independent —
   * it is never hidden by a parent's collapse toggle and its parent loses
   * its collapse chevron. Use for second-level pages that should always
   * be visible regardless of parent collapse state.
   */
  independent?: boolean;
}

/**
 * Returns true when a nav item should be considered active for the given
 * location string.
 *
 * - When `item.exact` is true the location must match `item.href` exactly.
 * - Otherwise the location only needs to start with `item.href` (prefix match),
 *   so a parent route like /lyric-lens is highlighted when viewing any of its
 *   children, unless it sets exact: true.
 */
export function isNavItemActive(item: NavItem, location: string): boolean {
  return item.exact ? location === item.href : location.startsWith(item.href);
}

/**
 * Returns true when `item` is a child of another nav item — i.e. when another
 * item's href is a strict prefix of this item's href (separated by "/").
 *
 * Example: "/lyric-lens/rhymesmith" is a child of "/lyric-lens".
 *
 * Independent items always return false — they are visually indented but are
 * not part of the collapse hierarchy.
 */
export function isChildItem(items: NavItem[], item: NavItem): boolean {
  if (item.independent) return false;
  return items.some((other) => other.href !== item.href && item.href.startsWith(other.href + "/"));
}

/**
 * Returns true when `item` has at least one non-independent child nav item.
 * Independent children do not count — their parent therefore loses its
 * collapse chevron.
 */
export function isParentItem(items: NavItem[], item: NavItem): boolean {
  if (item.independent) return false;
  return items.some(
    (other) =>
      !other.independent && other.href !== item.href && other.href.startsWith(item.href + "/"),
  );
}

/**
 * Returns the href of the direct parent of `item`, or null if it has no parent.
 * Always returns null for independent items.
 */
export function getParentHref(items: NavItem[], item: NavItem): string | null {
  if (item.independent) return null;
  const parents = items.filter(
    (other) => other.href !== item.href && item.href.startsWith(other.href + "/"),
  );
  if (parents.length === 0) return null;
  return parents.reduce((a, b) => (a.href.length > b.href.length ? a : b)).href;
}
