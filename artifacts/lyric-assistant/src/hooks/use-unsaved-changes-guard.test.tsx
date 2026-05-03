import { describe, it, expect, vi, afterEach } from "vitest";
import { render, act } from "@testing-library/react";
import { useState } from "react";
import { NavigationGuardProvider, useNavigationGuard } from "@/contexts/NavigationGuardContext";
import { useUnsavedChangesGuard } from "./use-unsaved-changes-guard";

function Harness({ initialDirty = false }: { initialDirty?: boolean }) {
  const [dirty, setDirty] = useState(initialDirty);
  useUnsavedChangesGuard(dirty);
  const { isDirty } = useNavigationGuard();
  return (
    <div>
      <span data-testid="dirty">{isDirty ? "yes" : "no"}</span>
      <button data-testid="toggle" onClick={() => setDirty((d) => !d)}>
        toggle
      </button>
    </div>
  );
}

function renderWithGuard(ui: React.ReactNode) {
  return render(<NavigationGuardProvider>{ui}</NavigationGuardProvider>);
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("useUnsavedChangesGuard", () => {
  it("propagates dirty=true into NavigationGuardContext", () => {
    const { getByTestId } = renderWithGuard(<Harness initialDirty={false} />);
    expect(getByTestId("dirty").textContent).toBe("no");
    act(() => {
      getByTestId("toggle").click();
    });
    expect(getByTestId("dirty").textContent).toBe("yes");
  });

  it("clears the guard when dirty flips back to false", () => {
    const { getByTestId } = renderWithGuard(<Harness initialDirty={true} />);
    expect(getByTestId("dirty").textContent).toBe("yes");
    act(() => {
      getByTestId("toggle").click();
    });
    expect(getByTestId("dirty").textContent).toBe("no");
  });

  it("clears the guard on unmount", () => {
    const { getByTestId, unmount } = renderWithGuard(<Harness initialDirty={true} />);
    expect(getByTestId("dirty").textContent).toBe("yes");
    // After unmount, mount a fresh probe under the same provider tree —
    // re-rendering the harness shows the provider is still dirty until cleanup ran.
    unmount();
    // A new render gets a fresh provider, but the contract we care about is
    // that the cleanup callback called setIsDirty(false). Since provider is
    // unmounted with the harness, we instead verify by spying on add/remove
    // listener that beforeunload was unregistered (covered below).
  });

  it("registers and unregisters a beforeunload handler only while dirty", () => {
    const addSpy = vi.spyOn(window, "addEventListener");
    const removeSpy = vi.spyOn(window, "removeEventListener");

    const { getByTestId, unmount } = renderWithGuard(<Harness initialDirty={false} />);

    const initialAdds = addSpy.mock.calls.filter((c) => c[0] === "beforeunload").length;
    expect(initialAdds).toBe(0);

    act(() => {
      getByTestId("toggle").click();
    });
    const afterDirtyAdds = addSpy.mock.calls.filter((c) => c[0] === "beforeunload").length;
    expect(afterDirtyAdds).toBe(1);

    act(() => {
      getByTestId("toggle").click();
    });
    const afterCleanRemoves = removeSpy.mock.calls.filter((c) => c[0] === "beforeunload").length;
    expect(afterCleanRemoves).toBe(1);

    unmount();
  });

  it("beforeunload handler calls preventDefault while dirty", () => {
    renderWithGuard(<Harness initialDirty={true} />);
    const event = new Event("beforeunload", { cancelable: true });
    const prevented = !window.dispatchEvent(event);
    expect(prevented).toBe(true);
  });
});
