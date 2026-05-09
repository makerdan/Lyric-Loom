/**
 * Tests for IndexerProgressIndicator.
 *
 * The api-client-react hook is mocked so we can drive the component through
 * its three meaningful states without spinning up a query client / fetch:
 *   1. Idle (stale=0, running=false)         → renders nothing
 *   2. Indexing in progress                  → renders progress bar + label
 *   3. Idle but a worker pass is running     → still renders (running=true)
 *
 * We also assert the collapsed-rail variant renders the spinner with an
 * accessible label, since the sidebar footer uses it in collapsed mode.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";

const mockUseGetIndexerStatus = vi.fn();

vi.mock("@workspace/api-client-react", () => ({
  useGetIndexerStatus: (...args: unknown[]) => mockUseGetIndexerStatus(...args),
  getGetIndexerStatusQueryKey: () => ["/api/indexer/status"],
}));

import { IndexerProgressIndicator } from "./indexer-progress-indicator";
import { TooltipProvider } from "@/components/ui/tooltip";

function renderWithTooltip(ui: React.ReactElement) {
  return render(<TooltipProvider>{ui}</TooltipProvider>);
}

describe("IndexerProgressIndicator", () => {
  beforeEach(() => {
    mockUseGetIndexerStatus.mockReset();
  });

  it("renders nothing while data is loading", () => {
    mockUseGetIndexerStatus.mockReturnValue({ data: undefined });
    const { container } = renderWithTooltip(<IndexerProgressIndicator />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders nothing when the library is fully indexed and worker is idle", () => {
    mockUseGetIndexerStatus.mockReturnValue({
      data: { stale: 0, total: 100, running: false },
    });
    const { container } = renderWithTooltip(<IndexerProgressIndicator />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders the progress bar with indexed/total counts when songs are stale", () => {
    mockUseGetIndexerStatus.mockReturnValue({
      data: { stale: 25, total: 100, running: true },
    });
    renderWithTooltip(<IndexerProgressIndicator />);

    const widget = screen.getByTestId("indexer-progress-indicator");
    expect(widget).toBeInTheDocument();
    // 100 - 25 = 75 indexed
    expect(widget).toHaveTextContent("75/100");

    const bar = screen.getByTestId("indexer-progress-bar");
    expect(bar).toHaveStyle({ width: "75%" });
  });

  it("still renders when a worker pass is running but no songs are stale yet", () => {
    mockUseGetIndexerStatus.mockReturnValue({
      data: { stale: 0, total: 50, running: true },
    });
    renderWithTooltip(<IndexerProgressIndicator />);
    // running=true keeps the indicator visible even with stale=0 so the
    // user sees that work is happening at the start of a pass.
    expect(screen.getByTestId("indexer-progress-indicator")).toBeInTheDocument();
  });

  it("computes 0% (and avoids divide-by-zero) when total is 0", () => {
    mockUseGetIndexerStatus.mockReturnValue({
      data: { stale: 0, total: 0, running: true },
    });
    renderWithTooltip(<IndexerProgressIndicator />);
    const bar = screen.getByTestId("indexer-progress-bar");
    expect(bar).toHaveStyle({ width: "0%" });
  });

  it("renders the collapsed spinner variant with an accessible label", () => {
    mockUseGetIndexerStatus.mockReturnValue({
      data: { stale: 10, total: 40, running: true },
    });
    renderWithTooltip(<IndexerProgressIndicator collapsed />);
    const widget = screen.getByTestId("indexer-progress-indicator");
    // Indexed = 30, percent = 75 — should appear in the aria-label.
    expect(widget).toHaveAttribute("aria-label", expect.stringContaining("30"));
    expect(widget).toHaveAttribute("aria-label", expect.stringContaining("40"));
    expect(widget).toHaveAttribute("aria-label", expect.stringContaining("75%"));
  });
});
