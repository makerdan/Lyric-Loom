import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor, act } from "@testing-library/react";
import { lazy, Suspense } from "react";
import { Router } from "wouter";

vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    asChild: _a,
    ...props
  }: React.HTMLAttributes<HTMLButtonElement> & { asChild?: boolean }) => (
    <button {...props}>{children}</button>
  ),
}));

const FALLBACK_TEXT = "page-loading";

function withSuspense(Component: React.ComponentType) {
  return (
    <Router>
      <Suspense fallback={<div data-testid={FALLBACK_TEXT} />}>
        <Component />
      </Suspense>
    </Router>
  );
}

describe("Suspense fallback pattern", () => {
  it("shows the fallback while a lazy component is pending, then renders the component", async () => {
    let resolve!: (m: { default: React.FC }) => void;
    const pending = new Promise<{ default: React.FC }>((res) => {
      resolve = res;
    });
    const SlowComponent = lazy(() => pending);

    const { getByTestId, queryByTestId, getByText } = render(
      <Suspense fallback={<div data-testid={FALLBACK_TEXT} />}>
        <SlowComponent />
      </Suspense>,
    );

    expect(getByTestId(FALLBACK_TEXT)).toBeInTheDocument();

    await act(async () => {
      resolve({ default: () => <div>Resolved!</div> });
      await pending;
    });

    await waitFor(() => expect(queryByTestId(FALLBACK_TEXT)).not.toBeInTheDocument());
    expect(getByText("Resolved!")).toBeInTheDocument();
  });
});

describe("Lazy page routes mount under Suspense boundary", () => {
  it("LyricLensPage renders without crashing", async () => {
    const LazyLyricLensPage = lazy(() =>
      import("@/pages/lyric-lens").then((m) => ({ default: m.LyricLensPage })),
    );
    render(withSuspense(LazyLyricLensPage));
    await waitFor(() => expect(screen.getByText("Lyric Lens")).toBeInTheDocument());
  });

  it("CoverArtPage renders without crashing", async () => {
    const LazyCoverArtPage = lazy(() =>
      import("@/pages/cover-art").then((m) => ({ default: m.CoverArtPage })),
    );
    render(withSuspense(LazyCoverArtPage));
    await waitFor(() => expect(screen.getByText("Cover Art")).toBeInTheDocument());
  });

  it("NotFound renders without crashing", async () => {
    const LazyNotFound = lazy(() => import("@/pages/not-found"));
    render(withSuspense(LazyNotFound));
    await waitFor(() => expect(screen.getByText(/404/i)).toBeInTheDocument());
  });

  it("LandingPage renders without crashing", async () => {
    const LazyLandingPage = lazy(() =>
      import("@/pages/landing").then((m) => ({ default: m.LandingPage })),
    );
    render(withSuspense(LazyLandingPage));
    await waitFor(() => expect(screen.getByText(/AI-Powered Music Creation/i)).toBeInTheDocument());
  });
});
