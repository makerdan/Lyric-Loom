import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import React from "react";
import { isChildItem, type NavItem } from "@/lib/sidebar-hierarchy";
import { cn } from "@/lib/utils";

/* ------------------------------------------------------------------ */
/* Unit tests — isChildItem pure function                               */
/* ------------------------------------------------------------------ */

describe("isChildItem — hierarchy detection", () => {
  const items: NavItem[] = [
    { href: "/studio", label: "Studio Session" },
    { href: "/workspace", label: "Song Library" },
    { href: "/lyric-lens", label: "Lyric Lens" },
    { href: "/lyric-lens/rhymesmith", label: "RhymeSmith Toolkit" },
    { href: "/lyric-lens/variant-forge", label: "Variant Forge" },
    { href: "/cover-art", label: "Cover Art" },
    { href: "/knowledge", label: "Knowledge Base" },
    { href: "/terms", label: "Music Terms Database" },
  ];

  it("detects /lyric-lens/rhymesmith as a child of /lyric-lens", () => {
    const item = items.find((i) => i.href === "/lyric-lens/rhymesmith")!;
    expect(isChildItem(items, item)).toBe(true);
  });

  it("detects /lyric-lens/variant-forge as a child of /lyric-lens", () => {
    const item = items.find((i) => i.href === "/lyric-lens/variant-forge")!;
    expect(isChildItem(items, item)).toBe(true);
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
        return (
          <div
            key={item.href}
            data-testid={`nav-wrapper-${item.href.replace(/\//g, "-").replace(/^-/, "")}`}
            className={cn(!collapsed && child && "ml-3 border-l border-border")}
          >
            <a
              href={item.href}
              data-testid={`nav-link-${item.href.replace(/\//g, "-").replace(/^-/, "")}`}
              className={cn("flex items-center rounded-md", child ? "pl-4 pr-3 py-2" : "px-3 py-2")}
            >
              {item.label}
            </a>
          </div>
        );
      })}
    </nav>
  );
}

const FIXTURE_ITEMS: NavItem[] = [
  { href: "/studio", label: "Studio Session" },
  { href: "/lyric-lens", label: "Lyric Lens" },
  { href: "/lyric-lens/rhymesmith", label: "RhymeSmith Toolkit" },
  { href: "/lyric-lens/variant-forge", label: "Variant Forge" },
  { href: "/workspace", label: "Song Library" },
];

describe("Sidebar rendering — expanded sidebar", () => {
  it("child wrapper has ml-3 class when sidebar is expanded", () => {
    const { getByTestId } = render(<SidebarNavFixture items={FIXTURE_ITEMS} collapsed={false} />);
    const rhymesmithWrapper = getByTestId("nav-wrapper-lyric-lens-rhymesmith");
    expect(rhymesmithWrapper.className).toContain("ml-3");
  });

  it("child wrapper has border-l class when sidebar is expanded", () => {
    const { getByTestId } = render(<SidebarNavFixture items={FIXTURE_ITEMS} collapsed={false} />);
    const variantForgeWrapper = getByTestId("nav-wrapper-lyric-lens-variant-forge");
    expect(variantForgeWrapper.className).toContain("border-l");
  });

  it("child link uses pl-4 indentation when sidebar is expanded", () => {
    const { getByTestId } = render(<SidebarNavFixture items={FIXTURE_ITEMS} collapsed={false} />);
    const rhymesmithLink = getByTestId("nav-link-lyric-lens-rhymesmith");
    expect(rhymesmithLink.className).toContain("pl-4");
  });

  it("top-level wrapper does NOT have ml-3 class", () => {
    const { getByTestId } = render(<SidebarNavFixture items={FIXTURE_ITEMS} collapsed={false} />);
    const studioWrapper = getByTestId("nav-wrapper-studio");
    expect(studioWrapper.className).not.toContain("ml-3");
  });

  it("top-level wrapper does NOT have border-l class", () => {
    const { getByTestId } = render(<SidebarNavFixture items={FIXTURE_ITEMS} collapsed={false} />);
    const workspaceWrapper = getByTestId("nav-wrapper-workspace");
    expect(workspaceWrapper.className).not.toContain("border-l");
  });

  it("top-level link uses px-3 (not pl-4) indentation", () => {
    const { getByTestId } = render(<SidebarNavFixture items={FIXTURE_ITEMS} collapsed={false} />);
    const studioLink = getByTestId("nav-link-studio");
    expect(studioLink.className).toContain("px-3");
    expect(studioLink.className).not.toContain("pl-4");
  });

  it("parent item (/lyric-lens) is NOT indented even though it has children", () => {
    const { getByTestId } = render(<SidebarNavFixture items={FIXTURE_ITEMS} collapsed={false} />);
    const lyricLensWrapper = getByTestId("nav-wrapper-lyric-lens");
    expect(lyricLensWrapper.className).not.toContain("ml-3");
    expect(lyricLensWrapper.className).not.toContain("border-l");
  });

  it("both child items under /lyric-lens are indented", () => {
    const { getByTestId } = render(<SidebarNavFixture items={FIXTURE_ITEMS} collapsed={false} />);
    const rhymesmithWrapper = getByTestId("nav-wrapper-lyric-lens-rhymesmith");
    const variantForgeWrapper = getByTestId("nav-wrapper-lyric-lens-variant-forge");
    expect(rhymesmithWrapper.className).toContain("ml-3");
    expect(variantForgeWrapper.className).toContain("ml-3");
  });
});

describe("Sidebar rendering — collapsed sidebar", () => {
  it("child wrapper does NOT have ml-3 when sidebar is collapsed", () => {
    const { getByTestId } = render(<SidebarNavFixture items={FIXTURE_ITEMS} collapsed={true} />);
    const rhymesmithWrapper = getByTestId("nav-wrapper-lyric-lens-rhymesmith");
    expect(rhymesmithWrapper.className).not.toContain("ml-3");
  });

  it("child wrapper does NOT have border-l when sidebar is collapsed", () => {
    const { getByTestId } = render(<SidebarNavFixture items={FIXTURE_ITEMS} collapsed={true} />);
    const variantForgeWrapper = getByTestId("nav-wrapper-lyric-lens-variant-forge");
    expect(variantForgeWrapper.className).not.toContain("border-l");
  });
});
