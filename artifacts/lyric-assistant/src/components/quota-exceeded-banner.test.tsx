import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { Router } from "wouter";
import { QuotaExceededBanner } from "./quota-exceeded-banner";
import type { QuotaExceededDetail } from "@/lib/ai-error";

const DETAIL_WITH_LIMIT: QuotaExceededDetail = {
  code: "quota_exceeded",
  message: "Quota exceeded",
  limit: 25,
};
const DETAIL_NO_LIMIT: QuotaExceededDetail = {
  code: "quota_exceeded",
  message: "Quota exceeded",
};

function renderBanner(detail = DETAIL_WITH_LIMIT) {
  return render(
    <Router>
      <QuotaExceededBanner detail={detail} />
    </Router>,
  );
}

/**
 * Regression guard for task #882: all user-visible text in QuotaExceededBanner
 * must remain selectable (select-text) so users can copy the error context.
 */
describe("QuotaExceededBanner — select-text regression (task #882)", () => {
  it("heading paragraph has select-text class", () => {
    const { getByText } = renderBanner();
    expect(getByText("Monthly limit reached").className).toContain("select-text");
  });

  it("heading paragraph does not have select-none class", () => {
    const { getByText } = renderBanner();
    expect(getByText("Monthly limit reached").className).not.toContain("select-none");
  });

  it("body paragraph has select-text class (with limit)", () => {
    const { getByText } = renderBanner(DETAIL_WITH_LIMIT);
    const body = getByText(/You've used all 25 AI rewrites/);
    expect(body.className).toContain("select-text");
  });

  it("body paragraph does not have select-none class (with limit)", () => {
    const { getByText } = renderBanner(DETAIL_WITH_LIMIT);
    const body = getByText(/You've used all 25 AI rewrites/);
    expect(body.className).not.toContain("select-none");
  });

  it("body paragraph has select-text class (no limit)", () => {
    const { getByText } = renderBanner(DETAIL_NO_LIMIT);
    const body = getByText(/You've used all AI rewrites/);
    expect(body.className).toContain("select-text");
  });
});
