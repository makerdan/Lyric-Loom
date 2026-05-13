import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom";

/* ------------------------------------------------------------------ */
/* Module mocks                                                         */
/* ------------------------------------------------------------------ */

vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

vi.mock("@/contexts/RateLimitContext", () => ({
  useRateLimit: () => ({
    isLimited: false,
    remaining: null,
    updateFromHeaders: vi.fn(),
    tripFromError: vi.fn(() => null),
  }),
}));

vi.mock("wouter", () => ({
  useLocation: () => ["/lyric-lens", vi.fn()],
  Link: ({ href, children }: { href?: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

/* Import after mocks */
import { LyricExplainerPanel } from "./lyric-explainer-panel";
import type { ParsedLyrics } from "@/lib/lyric-parser";

/* ------------------------------------------------------------------ */
/* Test data                                                            */
/* ------------------------------------------------------------------ */

const MOCK_PARSED: ParsedLyrics = {
  sections: [
    {
      id: "s1",
      label: "Verse 1",
      type: "verse",
      lines: [{ id: "l1", text: "Under the silver moon", lineIndex: 0 }],
    },
  ],
  totalLines: 1,
};

const BASE_PROPS = {
  songId: 1,
  songTitle: "Delta Rain",
  parsed: MOCK_PARSED,
  explainer: null,
  generatedAt: null,
  onExplainerUpdate: vi.fn(),
  getToken: vi.fn().mockResolvedValue("test-token"),
};

const QUOTA_402_BODY = {
  code: "quota_exceeded",
  message: "Monthly explainer limit of 6 reached",
  feature: "explainer",
  limit: 6,
  used: 6,
};

/* ------------------------------------------------------------------ */
/* Tests                                                                */
/* ------------------------------------------------------------------ */

describe("LyricExplainerPanel — quota-exceeded nudge", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 402,
        json: () => Promise.resolve(QUOTA_402_BODY),
      }),
    );
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows the quota nudge when the explainer API returns 402", async () => {
    render(<LyricExplainerPanel {...BASE_PROPS} />);

    fireEvent.click(screen.getByRole("button", { name: /generate explainer/i }));

    const nudge = await screen.findByTestId("explainer-quota-nudge");
    expect(nudge).toBeInTheDocument();
  });

  it("nudge includes the limit count from the 402 body", async () => {
    render(<LyricExplainerPanel {...BASE_PROPS} />);

    fireEvent.click(screen.getByRole("button", { name: /generate explainer/i }));

    const nudge = await screen.findByTestId("explainer-quota-nudge");
    expect(nudge).toHaveTextContent("6");
  });

  it("nudge contains a /pricing link", async () => {
    render(<LyricExplainerPanel {...BASE_PROPS} />);

    fireEvent.click(screen.getByRole("button", { name: /generate explainer/i }));

    await screen.findByTestId("explainer-quota-nudge");
    const link = screen.getByRole("link", { name: /pricing/i });
    expect(link).toHaveAttribute("href", "/pricing");
  });

  it("dismissing the quota nudge hides it", async () => {
    render(<LyricExplainerPanel {...BASE_PROPS} />);

    fireEvent.click(screen.getByRole("button", { name: /generate explainer/i }));

    await screen.findByTestId("explainer-quota-nudge");
    fireEvent.click(screen.getByRole("button", { name: /dismiss quota limit notice/i }));

    expect(screen.queryByTestId("explainer-quota-nudge")).not.toBeInTheDocument();
  });
});
