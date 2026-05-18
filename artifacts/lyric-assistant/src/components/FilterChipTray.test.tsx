/**
 * Tests for FilterChipTray and its helper utilities.
 *
 * Covered behaviours:
 *  1. All FILTER_CHIPS render with their correct labels.
 *  2. Clicking an inactive chip appends its token to the query.
 *  3. Clicking an active chip removes its token from the query.
 *  4. hasFilterToken — present / absent / partial-word edge cases.
 *  5. toggleFilterToken — add / remove round-trip, whitespace normalisation.
 */

import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { FILTER_CHIPS, FilterChipTray, hasFilterToken, toggleFilterToken } from "./FilterChipTray";

/* ------------------------------------------------------------------ */
/* hasFilterToken                                                       */
/* ------------------------------------------------------------------ */

describe("hasFilterToken", () => {
  it("returns true when the token is the entire query", () => {
    expect(hasFilterToken("is:song", "is:song")).toBe(true);
  });

  it("returns true when the token appears among other tokens", () => {
    expect(hasFilterToken("is:song is:starred", "is:starred")).toBe(true);
  });

  it("returns false when the query is empty", () => {
    expect(hasFilterToken("", "is:song")).toBe(false);
  });

  it("returns false when the token is absent", () => {
    expect(hasFilterToken("is:idea last:7d", "is:starred")).toBe(false);
  });

  it("returns false for a partial token match (is:song does not match is:songs)", () => {
    expect(hasFilterToken("is:songs", "is:song")).toBe(false);
  });

  it("returns false when the token is a substring of a word (not space-delimited)", () => {
    expect(hasFilterToken("xis:song", "is:song")).toBe(false);
  });

  it("handles extra whitespace in the query correctly", () => {
    expect(hasFilterToken("is:idea  is:song", "is:song")).toBe(true);
  });
});

/* ------------------------------------------------------------------ */
/* toggleFilterToken                                                    */
/* ------------------------------------------------------------------ */

describe("toggleFilterToken", () => {
  it("adds the token when not present in an empty query", () => {
    expect(toggleFilterToken("", "is:song")).toBe("is:song");
  });

  it("adds the token when not present alongside other tokens", () => {
    expect(toggleFilterToken("is:idea", "is:starred")).toBe("is:idea is:starred");
  });

  it("removes the token when it is the only token", () => {
    expect(toggleFilterToken("is:song", "is:song")).toBe("");
  });

  it("removes the token from the middle of multiple tokens", () => {
    expect(toggleFilterToken("is:idea is:song is:starred", "is:song")).toBe("is:idea is:starred");
  });

  it("removes the token from the start of multiple tokens", () => {
    expect(toggleFilterToken("is:song is:starred", "is:song")).toBe("is:starred");
  });

  it("removes the token from the end of multiple tokens", () => {
    expect(toggleFilterToken("is:idea is:song", "is:song")).toBe("is:idea");
  });

  it("round-trips: add then remove returns the original query", () => {
    const original = "is:idea last:7d";
    const withToken = toggleFilterToken(original, "is:starred");
    expect(toggleFilterToken(withToken, "is:starred")).toBe(original);
  });

  it("strips leading/trailing whitespace from the result", () => {
    const result = toggleFilterToken("  is:song  ", "is:song");
    expect(result.trim()).toBe(result);
  });
});

/* ------------------------------------------------------------------ */
/* FilterChipTray component                                            */
/* ------------------------------------------------------------------ */

describe("FilterChipTray", () => {
  it("renders a button for every entry in FILTER_CHIPS", () => {
    render(<FilterChipTray query="" onQueryChange={vi.fn()} />);
    for (const { label } of FILTER_CHIPS) {
      expect(screen.getByRole("button", { name: new RegExp(label, "i") })).toBeInTheDocument();
    }
  });

  it("renders all chip labels correctly", () => {
    render(<FilterChipTray query="" onQueryChange={vi.fn()} />);
    expect(screen.getByRole("button", { name: /ideas/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /songs/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /starred/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /unfinished/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /last 7 days/i })).toBeInTheDocument();
  });

  it("clicking an inactive chip calls onQueryChange which appends the token", () => {
    const onQueryChange = vi.fn();
    render(<FilterChipTray query="" onQueryChange={onQueryChange} />);

    fireEvent.mouseDown(screen.getByRole("button", { name: /ideas/i }));

    expect(onQueryChange).toHaveBeenCalledTimes(1);
    const updater = onQueryChange.mock.calls[0][0] as (prev: string) => string;
    expect(updater("")).toBe("is:idea");
  });

  it("clicking an active chip calls onQueryChange which removes the token", () => {
    const onQueryChange = vi.fn();
    render(<FilterChipTray query="is:idea" onQueryChange={onQueryChange} />);

    fireEvent.mouseDown(screen.getByRole("button", { name: /ideas/i }));

    expect(onQueryChange).toHaveBeenCalledTimes(1);
    const updater = onQueryChange.mock.calls[0][0] as (prev: string) => string;
    expect(updater("is:idea")).toBe("");
  });

  it("active chip for is:song token when query contains it", () => {
    const onQueryChange = vi.fn();
    render(<FilterChipTray query="is:song" onQueryChange={onQueryChange} />);

    const songButton = screen.getByRole("button", { name: /songs/i });
    expect(songButton.className).toContain("bg-primary");
  });

  it("inactive chip does not have active styling", () => {
    const onQueryChange = vi.fn();
    render(<FilterChipTray query="" onQueryChange={onQueryChange} />);

    const ideaButton = screen.getByRole("button", { name: /ideas/i });
    expect(ideaButton.className).not.toContain("bg-primary");
  });

  it("multiple chips can be active simultaneously", () => {
    render(<FilterChipTray query="is:idea is:starred" onQueryChange={vi.fn()} />);

    const ideaBtn = screen.getByRole("button", { name: /ideas/i });
    const starredBtn = screen.getByRole("button", { name: /starred/i });
    const songsBtn = screen.getByRole("button", { name: /songs/i });

    expect(ideaBtn.className).toContain("bg-primary");
    expect(starredBtn.className).toContain("bg-primary");
    expect(songsBtn.className).not.toContain("bg-primary");
  });

  it("accepts an optional className and forwards it to the wrapper", () => {
    const { container } = render(
      <FilterChipTray query="" onQueryChange={vi.fn()} className="custom-class" />,
    );
    expect(container.firstChild).toHaveClass("custom-class");
  });

  it("does not call onQueryChange when no chip is interacted with", () => {
    const onQueryChange = vi.fn();
    render(<FilterChipTray query="" onQueryChange={onQueryChange} />);
    expect(onQueryChange).not.toHaveBeenCalled();
  });
});
