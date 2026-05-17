import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { Alert, AlertTitle, AlertDescription } from "./alert";

/**
 * Regression guard for task #882: AlertTitle and AlertDescription must always
 * carry `select-text` so users can copy error details out of alert banners.
 */
describe("Alert — select-text regression (task #882)", () => {
  it("AlertTitle renders with select-text class", () => {
    const { getByText } = render(
      <Alert>
        <AlertTitle>Something went wrong</AlertTitle>
      </Alert>,
    );
    expect(getByText("Something went wrong").className).toContain("select-text");
  });

  it("AlertTitle does not have select-none class", () => {
    const { getByText } = render(
      <Alert>
        <AlertTitle>Something went wrong</AlertTitle>
      </Alert>,
    );
    expect(getByText("Something went wrong").className).not.toContain("select-none");
  });

  it("AlertDescription renders with select-text class", () => {
    const { getByText } = render(
      <Alert>
        <AlertDescription>Please copy this text for support.</AlertDescription>
      </Alert>,
    );
    expect(getByText("Please copy this text for support.").className).toContain("select-text");
  });

  it("AlertDescription does not have select-none class", () => {
    const { getByText } = render(
      <Alert>
        <AlertDescription>Please copy this text for support.</AlertDescription>
      </Alert>,
    );
    expect(getByText("Please copy this text for support.").className).not.toContain("select-none");
  });
});
