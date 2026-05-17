import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import React from "react";
import { isChildItem, isNavItemActive, type NavItem } from "@/lib/sidebar-hierarchy";
import { navItems } from "@/lib/nav-items";
import { cn } from "@/lib/utils";

/* ------------------------------------------------------------------ */
/* Unit tests — isChildItem pure function                               */
/* ------------------------------------------------------------------ */

describe("isChildItem — hierarchy detection", () => {
  const items: NavItem[] = navItems;

  it("treats /lyric-lens/rhymesmith as independent — isChildItem returns false", () => {
    const item = items.find((i) => i.href === "/lyric-lens/rhymesmith")!;
    expect(isChildItem(items, item)).toBe(false);
  });

  it("treats /lyric-lens/variant-forge as independent — isChildItem returns false", () => {
    const item = items.find((i) => i.href === "/lyric-lens/variant-forge")!;
    expect(isChildItem(items, item)).toBe(false);
  });

  it("treats /studio as a non-child (top-level)", () => {
    const item = items.find((i) => i.href === "/studio")!;
    expect(isChildItem(items, item)).toBe(false);
  });

  it("treats /workspace as a non-child (top-level)", () => {
    const item = items.find((i) => i.href === "/workspace")!;
    expect(isChildItem(items, item)).toBe(false);
  });

  it("treats /lyric-lens itself as a non-child (it is the parent)", () => {
    const item = items.find((i) => i.href === "/lyric-lens")!;
    expect(isChildItem(items, item)).toBe(false);
  });

  it("treats /cover-art as a non-child (top-level)", () => {
    const item = items.find((i) => i.href === "/cover-art")!;
    expect(isChildItem(items, item)).toBe(false);
  });

  it("treats /knowledge as a non-child (top-level)", () => {
    const item = items.find((i) => i.href === "/knowledge")!;
    expect(isChildItem(items, item)).toBe(false);
  });

  it("treats /terms as a non-child (top-level)", () => {
    const item = items.find((i) => i.href === "/terms")!;
    expect(isChildItem(items, item)).toBe(false);
  });

  it("returns false when the list has only one item (no possible parent)", () => {
    const single: NavItem[] = [{ href: "/only", label: "Only" }];
    expect(isChildItem(single, single[0])).toBe(false);
  });

  it("requires a '/' separator — /lyric-lens-extra is NOT a child of /lyric-lens", () => {
    const extended: NavItem[] = [
      { href: "/lyric-lens", label: "Lyric Lens" },
      { href: "/lyric-lens-extra", label: "Lyric Lens Extra" },
    ];
    const candidate = extended.find((i) => i.href === "/lyric-lens-extra")!;
    expect(isChildItem(extended, candidate)).toBe(false);
  });

  it("detects a child in a custom item set", () => {
    const custom: NavItem[] = [
      { href: "/parent", label: "Parent" },
      { href: "/parent/child", label: "Child" },
    ];
    const child = custom.find((i) => i.href === "/parent/child")!;
    expect(isChildItem(custom, child)).toBe(true);
  });

  it("does not count an item as its own parent (same href excluded)", () => {
    const custom: NavItem[] = [{ href: "/parent/child", label: "Item" }];
    expect(isChildItem(custom, custom[0])).toBe(false);
  });

  it("detects nested children two levels deep", () => {
    const deep: NavItem[] = [
      { href: "/a", label: "A" },
      { href: "/a/b", label: "B" },
      { href: "/a/b/c", label: "C" },
    ];
    const c = deep.find((i) => i.href === "/a/b/c")!;
    expect(isChildItem(deep, c)).toBe(true);
  });
});

/* ------------------------------------------------------------------ */
/* Rendering tests — child items get ml-3 and border-l classes         */
/* ------------------------------------------------------------------ */

/**
 * Minimal replica of the sidebar nav rendering that exercises the same
 * isChildItem + cn() logic as Layout without pulling in heavy dependencies.
 */
function SidebarNavFixture({
  items,
  collapsed = false,
}: {
  items: NavItem[];
  collapsed?: boolean;
}) {
  return (
    <nav>
      {items.map((item) => {
        const child = isChildItem(items, item);
        // Independent items are visually indented the same as children but
        // are never hidden by a parent collapse toggle.
        const indented = child || !!item.independent;
        return (
          <div
            key={item.href}
            data-testid={`nav-wrapper-${item.href.replace(/\//g, "-").replace(/^-/, "")}`}
            className={cn(!collapsed && indented && "ml-3 border-l border-border")}
          >
            <a
              href={item.href}
              data-testid={`nav-link-${item.href.replace(/\//g, "-").replace(/^-/, "")}`}
              className={cn(
                "flex items-center rounded-md",
                indented ? "pl-4 pr-3 py-2" : "px-3 py-2",
              )}
            >
              {item.label}
            </a>
          </div>
        );
      })}
    </nav>
  );
}

describe("Sidebar rendering — expanded sidebar", () => {
  it("child wrapper has ml-3 class when sidebar is expanded", () => {
    const { getByTestId } = render(<SidebarNavFixture items={navItems} collapsed={false} />);
    const rhymesmithWrapper = getByTestId("nav-wrapper-lyric-lens-rhymesmith");
    expect(rhymesmithWrapper.className).toContain("ml-3");
  });

  it("child wrapper has border-l class when sidebar is expanded", () => {
    const { getByTestId } = render(<SidebarNavFixture items={navItems} collapsed={false} />);
    const variantForgeWrapper = getByTestId("nav-wrapper-lyric-lens-variant-forge");
    expect(variantForgeWrapper.className).toContain("border-l");
  });

  it("child link uses pl-4 indentation when sidebar is expanded", () => {
    const { getByTestId } = render(<SidebarNavFixture items={navItems} collapsed={false} />);
    const rhymesmithLink = getByTestId("nav-link-lyric-lens-rhymesmith");
    expect(rhymesmithLink.className).toContain("pl-4");
  });

  it("top-level wrapper does NOT have ml-3 class", () => {
    const { getByTestId } = render(<SidebarNavFixture items={navItems} collapsed={false} />);
    const studioWrapper = getByTestId("nav-wrapper-studio");
    expect(studioWrapper.className).not.toContain("ml-3");
  });

  it("top-level wrapper does NOT have border-l class", () => {
    const { getByTestId } = render(<SidebarNavFixture items={navItems} collapsed={false} />);
    const workspaceWrapper = getByTestId("nav-wrapper-workspace");
    expect(workspaceWrapper.className).not.toContain("border-l");
  });

  it("top-level link uses px-3 (not pl-4) indentation", () => {
    const { getByTestId } = render(<SidebarNavFixture items={navItems} collapsed={false} />);
    const studioLink = getByTestId("nav-link-studio");
    expect(studioLink.className).toContain("px-3");
    expect(studioLink.className).not.toContain("pl-4");
  });

  it("parent item (/lyric-lens) is NOT indented even though it has children", () => {
    const { getByTestId } = render(<SidebarNavFixture items={navItems} collapsed={false} />);
    const lyricLensWrapper = getByTestId("nav-wrapper-lyric-lens");
    expect(lyricLensWrapper.className).not.toContain("ml-3");
    expect(lyricLensWrapper.className).not.toContain("border-l");
  });

  it("independent items under /lyric-lens are still visually indented (ml-3)", () => {
    const { getByTestId } = render(<SidebarNavFixture items={navItems} collapsed={false} />);
    const rhymesmithWrapper = getByTestId("nav-wrapper-lyric-lens-rhymesmith");
    const variantForgeWrapper = getByTestId("nav-wrapper-lyric-lens-variant-forge");
    const overviewWrapper = getByTestId("nav-wrapper-lyric-lens-overview");
    expect(rhymesmithWrapper.className).toContain("ml-3");
    expect(variantForgeWrapper.className).toContain("ml-3");
    expect(overviewWrapper.className).toContain("ml-3");
  });
});

describe("Sidebar rendering — collapsed sidebar", () => {
  it("child wrapper does NOT have ml-3 when sidebar is collapsed", () => {
    const { getByTestId } = render(<SidebarNavFixture items={navItems} collapsed={true} />);
    const rhymesmithWrapper = getByTestId("nav-wrapper-lyric-lens-rhymesmith");
    expect(rhymesmithWrapper.className).not.toContain("ml-3");
  });

  it("child wrapper does NOT have border-l when sidebar is collapsed", () => {
    const { getByTestId } = render(<SidebarNavFixture items={navItems} collapsed={true} />);
    const variantForgeWrapper = getByTestId("nav-wrapper-lyric-lens-variant-forge");
    expect(variantForgeWrapper.className).not.toContain("border-l");
  });
});

/* ------------------------------------------------------------------ */
/* Active-state highlight — isNavItemActive (used by layout.tsx)       */
/* ------------------------------------------------------------------ */

describe("isNavItemActive — exact-match items", () => {
  const studio = navItems.find((i) => i.href === "/studio")!;
  const lyricLens = navItems.find((i) => i.href === "/lyric-lens")!;

  it("/studio is active when location is exactly /studio", () => {
    expect(isNavItemActive(studio, "/studio")).toBe(true);
  });

  it("/studio is NOT active when location is /studio/session (exact match required)", () => {
    expect(isNavItemActive(studio, "/studio/session")).toBe(false);
  });

  it("/lyric-lens is active when location is exactly /lyric-lens", () => {
    expect(isNavItemActive(lyricLens, "/lyric-lens")).toBe(true);
  });

  it("/lyric-lens is NOT active when location is /lyric-lens/rhymesmith (exact match required)", () => {
    expect(isNavItemActive(lyricLens, "/lyric-lens/rhymesmith")).toBe(false);
  });

  it("/lyric-lens is NOT active when location is an unrelated page", () => {
    expect(isNavItemActive(lyricLens, "/studio")).toBe(false);
  });
});

describe("isNavItemActive — prefix-match items", () => {
  const rhymesmith = navItems.find((i) => i.href === "/lyric-lens/rhymesmith")!;
  const workspace = navItems.find((i) => i.href === "/workspace")!;
  const coverArt = navItems.find((i) => i.href === "/cover-art")!;

  it("/lyric-lens/rhymesmith is active when location matches exactly", () => {
    expect(isNavItemActive(rhymesmith, "/lyric-lens/rhymesmith")).toBe(true);
  });

  it("/lyric-lens/rhymesmith is active when location starts with its href (sub-path)", () => {
    expect(isNavItemActive(rhymesmith, "/lyric-lens/rhymesmith/details")).toBe(true);
  });

  it("/workspace is active when location starts with /workspace", () => {
    expect(isNavItemActive(workspace, "/workspace/song-123")).toBe(true);
  });

  it("/cover-art is active when location starts with /cover-art", () => {
    expect(isNavItemActive(coverArt, "/cover-art/edit")).toBe(true);
  });
});

describe("isNavItemActive — non-matching location", () => {
  const studio = navItems.find((i) => i.href === "/studio")!;
  const knowledge = navItems.find((i) => i.href === "/knowledge")!;
  const coverArt = navItems.find((i) => i.href === "/cover-art")!;
  const workspace = navItems.find((i) => i.href === "/workspace")!;
  const lyricLens = navItems.find((i) => i.href === "/lyric-lens")!;

  it("leaves all items inactive when location does not match any href", () => {
    navItems.forEach((item) => {
      expect(isNavItemActive(item, "/unknown-page")).toBe(false);
    });
  });

  it("/studio is inactive when location is /workspace", () => {
    expect(isNavItemActive(studio, "/workspace")).toBe(false);
  });

  it("/knowledge is inactive when location is /terms", () => {
    expect(isNavItemActive(knowledge, "/terms")).toBe(false);
  });

  it("only /cover-art is active when location is /cover-art", () => {
    expect(isNavItemActive(coverArt, "/cover-art")).toBe(true);
    expect(isNavItemActive(studio, "/cover-art")).toBe(false);
    expect(isNavItemActive(workspace, "/cover-art")).toBe(false);
    expect(isNavItemActive(lyricLens, "/cover-art")).toBe(false);
  });
});

describe("isNavItemActive — custom NavItem shapes", () => {
  const exactItem: NavItem = { href: "/exact-item", label: "Exact", exact: true };
  const prefixItem: NavItem = { href: "/prefix-item", label: "Prefix" };

  it("exact item is active only on exact location match", () => {
    expect(isNavItemActive(exactItem, "/exact-item")).toBe(true);
  });

  it("exact item is NOT active when location has a trailing sub-path", () => {
    expect(isNavItemActive(exactItem, "/exact-item/sub")).toBe(false);
  });

  it("prefix item is active when location equals href", () => {
    expect(isNavItemActive(prefixItem, "/prefix-item")).toBe(true);
  });

  it("prefix item is active when location starts with href", () => {
    expect(isNavItemActive(prefixItem, "/prefix-item/nested/deep")).toBe(true);
  });

  it("prefix item is NOT active when location is unrelated", () => {
    expect(isNavItemActive(prefixItem, "/other-page")).toBe(false);
  });
});
