export interface NavItem {
  href: string;
  label: string;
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
