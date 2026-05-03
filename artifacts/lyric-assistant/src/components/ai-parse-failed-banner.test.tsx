import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { AiParseFailedBanner } from "./ai-parse-failed-banner";
import { AI_PARSE_FAILED_MESSAGE } from "@/lib/ai-error";

describe("AiParseFailedBanner", () => {
  it("shows the friendly fixed message (not raw detail)", () => {
    render(<AiParseFailedBanner onRetry={() => {}} />);
    expect(screen.getByText(AI_PARSE_FAILED_MESSAGE)).toBeInTheDocument();
  });

  it("calls onRetry when the Retry button is clicked", () => {
    const onRetry = vi.fn();
    render(<AiParseFailedBanner onRetry={onRetry} />);
    fireEvent.click(screen.getByRole("button", { name: /retry/i }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("uses role=alert so screen readers announce it", () => {
    render(<AiParseFailedBanner onRetry={() => {}} />);
    expect(screen.getByRole("alert")).toBeInTheDocument();
  });
});
