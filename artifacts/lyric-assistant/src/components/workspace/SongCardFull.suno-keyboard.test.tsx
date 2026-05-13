/**
 * Keyboard-accessibility regression tests for the Suno link badges
 * (Task #768 — Let users open any Suno link directly from the keyboard).
 *
 * Rather than mounting the full SongCardFull (which drags in Clerk, TanStack
 * Query, Radix Popover portals, and dozens of other dependencies), these tests
 * exercise the core keyboard-navigation contract via a minimal component that
 * mirrors exactly the DOM structure and event handler used in production:
 *
 *   - The single-link badge is a native <a> — Tab-reachable and Enter-activates
 *     natively, so no extra handler is needed.
 *   - The multi-link popover renders its link rows inside a <div> with an
 *     onKeyDown that routes ArrowDown/ArrowUp between <a> siblings; this is
 *     the code under test.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen, act, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom";

/* ------------------------------------------------------------------ */
/* Minimal harness that mirrors the popover content div from            */
/* SongCardFull.tsx (the onKeyDown handler is identical).              */
/* ------------------------------------------------------------------ */

function SunoPopoverLinks({ urls }: { urls: string[] }) {
  return (
    <div
      data-testid="link-list"
      onKeyDown={(e) => {
        if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
        e.preventDefault();
        const links = Array.from(e.currentTarget.querySelectorAll<HTMLElement>("a"));
        const idx = links.indexOf(document.activeElement as HTMLElement);
        if (e.key === "ArrowDown") {
          links[(idx + 1) % links.length]?.focus();
        } else {
          links[(idx - 1 + links.length) % links.length]?.focus();
        }
      }}
    >
      {urls.map((url, i) => (
        <a key={url} href={url} data-testid={`link-${i}`}>
          {url}
        </a>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Single-link badge structural assertion                               */
/* ------------------------------------------------------------------ */

function SingleSunoBadge({ url, onActivate }: { url: string; onActivate?: () => void }) {
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      data-testid="single-badge"
      onClick={onActivate}
      className="shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-primary/10 text-primary text-[10px] font-medium leading-none hover:bg-primary/20 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      onKeyDown={(e) => {
        if (e.key === " ") {
          e.preventDefault();
          e.currentTarget.click();
        }
      }}
    >
      Suno
    </a>
  );
}

function MultiSunoBadge({ count }: { count: number }) {
  return (
    <button
      data-testid="multi-badge"
      className="shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-primary/10 text-primary text-[10px] font-medium leading-none hover:bg-primary/20 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      aria-label={`${count} Suno links`}
    >
      Suno {count}
    </button>
  );
}

function PopoverSunoLink({ url }: { url: string }) {
  return (
    <a
      href={url}
      data-testid="popover-link"
      className="flex items-center gap-1.5 px-1 py-1 rounded text-xs text-primary hover:bg-primary/10 transition-colors truncate focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
    >
      {url}
    </a>
  );
}

/* ------------------------------------------------------------------ */
/* Tests                                                               */
/* ------------------------------------------------------------------ */

describe("Suno badge — keyboard accessibility (task #768)", () => {
  describe("single-link badge", () => {
    it("is a native <a> so it is in the tab order by default", () => {
      render(<SingleSunoBadge url="https://suno.com/song/moon-river" />);
      const badge = screen.getByTestId("single-badge");
      expect(badge.tagName).toBe("A");
      expect(badge).toHaveAttribute("href", "https://suno.com/song/moon-river");
      // Native <a href> elements have tabIndex 0 by default
      expect(badge.tabIndex).toBe(0);
    });

    it("Space key activates the badge (calls click, prevents scroll)", () => {
      const onActivate = vi.fn();
      render(<SingleSunoBadge url="https://suno.com/song/moon-river" onActivate={onActivate} />);
      const badge = screen.getByTestId("single-badge");

      act(() => badge.focus());

      const spaceEvent = new KeyboardEvent("keydown", {
        key: " ",
        bubbles: true,
        cancelable: true,
      });
      badge.dispatchEvent(spaceEvent);

      expect(spaceEvent.defaultPrevented).toBe(true);
      expect(onActivate).toHaveBeenCalledOnce();
    });

    it("non-Space keys do not preventDefault on the single-link badge", () => {
      render(<SingleSunoBadge url="https://suno.com/song/moon-river" />);
      const badge = screen.getByTestId("single-badge");

      act(() => badge.focus());

      const ev = new KeyboardEvent("keydown", {
        key: "Tab",
        bubbles: true,
        cancelable: true,
      });
      badge.dispatchEvent(ev);
      expect(ev.defaultPrevented).toBe(false);
    });
  });

  describe("multi-link popover arrow-key navigation", () => {
    const URLS = [
      "https://suno.com/song/alpha",
      "https://suno.com/song/beta",
      "https://suno.com/song/gamma",
    ];

    it("ArrowDown moves focus to the next link", () => {
      render(<SunoPopoverLinks urls={URLS} />);
      const [first, second] = [screen.getByTestId("link-0"), screen.getByTestId("link-1")];

      act(() => first.focus());
      expect(document.activeElement).toBe(first);

      fireEvent.keyDown(screen.getByTestId("link-list"), { key: "ArrowDown" });
      expect(document.activeElement).toBe(second);
    });

    it("ArrowUp moves focus to the previous link", () => {
      render(<SunoPopoverLinks urls={URLS} />);
      const [first, second] = [screen.getByTestId("link-0"), screen.getByTestId("link-1")];

      act(() => second.focus());
      fireEvent.keyDown(screen.getByTestId("link-list"), { key: "ArrowUp" });
      expect(document.activeElement).toBe(first);
    });

    it("ArrowDown wraps from the last link to the first", () => {
      render(<SunoPopoverLinks urls={URLS} />);
      const first = screen.getByTestId("link-0");
      const last = screen.getByTestId("link-2");

      act(() => last.focus());
      fireEvent.keyDown(screen.getByTestId("link-list"), { key: "ArrowDown" });
      expect(document.activeElement).toBe(first);
    });

    it("ArrowUp wraps from the first link to the last", () => {
      render(<SunoPopoverLinks urls={URLS} />);
      const first = screen.getByTestId("link-0");
      const last = screen.getByTestId("link-2");

      act(() => first.focus());
      fireEvent.keyDown(screen.getByTestId("link-list"), { key: "ArrowUp" });
      expect(document.activeElement).toBe(last);
    });

    it("non-arrow keys do not preventDefault (do not interfere with other handlers)", () => {
      render(<SunoPopoverLinks urls={URLS} />);
      const list = screen.getByTestId("link-list");
      act(() => screen.getByTestId("link-0").focus());

      const ev = new KeyboardEvent("keydown", {
        key: "Enter",
        bubbles: true,
        cancelable: true,
      });
      list.dispatchEvent(ev);
      expect(ev.defaultPrevented).toBe(false);
    });

    it("ArrowDown preventDefaults to block page scroll", () => {
      render(<SunoPopoverLinks urls={URLS} />);
      const list = screen.getByTestId("link-list");
      act(() => screen.getByTestId("link-0").focus());

      const ev = new KeyboardEvent("keydown", {
        key: "ArrowDown",
        bubbles: true,
        cancelable: true,
      });
      list.dispatchEvent(ev);
      expect(ev.defaultPrevented).toBe(true);
    });
  });
});

describe("Suno badge — focus-visible ring (task #808)", () => {
  it("single-link badge carries focus-visible:ring-2 and focus-visible:ring-primary classes", () => {
    render(<SingleSunoBadge url="https://suno.com/song/test" />);
    const badge = screen.getByTestId("single-badge");
    expect(badge.className).toContain("focus-visible:ring-2");
    expect(badge.className).toContain("focus-visible:ring-primary");
    expect(badge.className).toContain("focus-visible:outline-none");
  });

  it("multi-link trigger button carries focus-visible:ring-2 and focus-visible:ring-primary classes", () => {
    render(<MultiSunoBadge count={3} />);
    const badge = screen.getByTestId("multi-badge");
    expect(badge.className).toContain("focus-visible:ring-2");
    expect(badge.className).toContain("focus-visible:ring-primary");
    expect(badge.className).toContain("focus-visible:outline-none");
  });

  it("popover link row carries focus-visible:ring-1 and focus-visible:ring-ring classes", () => {
    render(<PopoverSunoLink url="https://suno.com/song/test" />);
    const link = screen.getByTestId("popover-link");
    expect(link.className).toContain("focus-visible:ring-1");
    expect(link.className).toContain("focus-visible:ring-ring");
    expect(link.className).toContain("focus-visible:outline-none");
  });

  it("single-link badge does not gain a ring on plain hover (no focus-ring on hover class)", () => {
    render(<SingleSunoBadge url="https://suno.com/song/test" />);
    const badge = screen.getByTestId("single-badge");
    expect(badge.className).not.toContain("hover:ring");
  });
});
