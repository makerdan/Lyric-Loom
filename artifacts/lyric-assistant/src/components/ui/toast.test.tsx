import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { ToastProvider, ToastTitle, ToastDescription } from "./toast";

/**
 * Regression guard for task #882: ToastTitle and ToastDescription must always
 * carry `select-text` so users can copy error messages from toasts.
 */
describe("Toast — select-text regression (task #882)", () => {
  it("ToastTitle renders with select-text class", () => {
    const { getByText } = render(
      <ToastProvider>
        <ToastTitle>An error occurred</ToastTitle>
      </ToastProvider>,
    );
    const el = getByText("An error occurred");
    expect(el.className).toContain("select-text");
  });

  it("ToastTitle does not have select-none class", () => {
    const { getByText } = render(
      <ToastProvider>
        <ToastTitle>An error occurred</ToastTitle>
      </ToastProvider>,
    );
    expect(getByText("An error occurred").className).not.toContain("select-none");
  });

  it("ToastDescription renders with select-text class", () => {
    const { getByText } = render(
      <ToastProvider>
        <ToastDescription>Something went wrong. Copy this message for support.</ToastDescription>
      </ToastProvider>,
    );
    const el = getByText("Something went wrong. Copy this message for support.");
    expect(el.className).toContain("select-text");
  });

  it("ToastDescription does not have select-none class", () => {
    const { getByText } = render(
      <ToastProvider>
        <ToastDescription>Something went wrong. Copy this message for support.</ToastDescription>
      </ToastProvider>,
    );
    expect(
      getByText("Something went wrong. Copy this message for support.").className,
    ).not.toContain("select-none");
  });
});
