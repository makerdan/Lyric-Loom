export interface NavItem {
  href: string;
  label: string;
  exact?: boolean;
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
 */
export function isChildItem(items: NavItem[], item: NavItem): boolean {
  return items.some((other) => other.href !== item.href && item.href.startsWith(other.href + "/"));
}

/**
 * Returns true when `item` has at least one child nav item.
 */
export function isParentItem(items: NavItem[], item: NavItem): boolean {
  return items.some((other) => other.href !== item.href && other.href.startsWith(item.href + "/"));
}

/**
 * Returns the href of the direct parent of `item`, or null if it has no parent.
 */
export function getParentHref(items: NavItem[], item: NavItem): string | null {
  const parents = items.filter(
    (other) => other.href !== item.href && item.href.startsWith(other.href + "/"),
  );
  if (parents.length === 0) return null;
  return parents.reduce((a, b) => (a.href.length > b.href.length ? a : b)).href;
}
