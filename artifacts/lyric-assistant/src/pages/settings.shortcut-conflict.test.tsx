// Integration test for task #439 — proves that the KeyboardShortcutsEditor
// surfaces an inline conflict warning when a freshly recorded combo would
// collide with another action's effective binding (default OR override),
// and that the colliding combo is *not* applied while the warning is open.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import "@testing-library/jest-dom";

const { mockMutate, mockToast, mockInvalidate, mockGetSettings } = vi.hoisted(() => ({
  mockMutate: vi.fn(),
  mockToast: vi.fn(),
  mockInvalidate: vi.fn(),
  mockGetSettings: vi.fn(),
}));

vi.mock("@clerk/react", () => ({
  useUser: () => ({ user: { fullName: "Test User", imageUrl: null }, isLoaded: true }),
  useClerk: () => ({ signOut: vi.fn(), openUserProfile: vi.fn() }),
}));
vi.mock("wouter", () => ({ useLocation: () => ["/settings", vi.fn()] }));
vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries: mockInvalidate }),
}));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: mockToast }) }));
vi.mock("@/contexts/NavigationGuardContext", () => ({
  useNavigationGuard: () => ({ setIsDirty: vi.fn() }),
}));
vi.mock("@/components/billing-tab", () => ({ BillingTab: () => null }));

const BASE_SETTINGS = {
  displayName: "Test",
  emailNotifications: false,
  profileImage: null,
  fontSize: "medium",
  theme: "system",
  colorAccent: "blue",
  customAccentHex: "#7c3aed",
  compactMode: false,
  defaultTone: ["neutral"],
  defaultGenre: ["none"],
  responseLength: "medium",
  language: "English",
  emojiInLyrics: "off",
  genreWeighting: false,
  filterCliches: true,
  sunoProfileUrl: "",
  defaultInstrumental: false,
  autoSave: true,
  showWordCount: false,
  lineNumbers: false,
  spellcheck: true,
  showExcludeStyles: false,
  lineageViewMode: "snapshot",
  reduceMotion: false,
  highContrast: false,
  dyslexiaFont: false,
  shortcutOverrides: null as string | null,
};

vi.mock("@workspace/api-client-react", () => ({
  useGetSettings: () => mockGetSettings(),
  useUpdateSettings: () => ({ mutate: mockMutate, isPending: false }),
  getGetSettingsQueryKey: () => ["settings"],
}));

import { SettingsPage } from "./settings";

beforeEach(() => {
  mockMutate.mockReset();
  mockToast.mockReset();
  mockInvalidate.mockReset();
  mockGetSettings.mockReset();
  mockGetSettings.mockReturnValue({ data: BASE_SETTINGS, isLoading: false });
});

/**
 * Find the row for a remappable shortcut by its visible label and click
 * its "Change" button. Used to start a recording session against a known
 * action without depending on row order.
 */
function rowFor(label: RegExp): HTMLElement {
  const labelEl = screen.getByText(label);
  const row = labelEl.closest("div.flex.flex-col") as HTMLElement;
  expect(row, `row for ${label} not found`).not.toBeNull();
  return row;
}

function startRecordingFor(label: RegExp) {
  const row = rowFor(label);
  // The Change button is the first button in the row's controls cluster
  // and its label flips to "Cancel" once recording starts.
  const change = Array.from(row.querySelectorAll("button")).find((b) =>
    /change/i.test(b.textContent ?? ""),
  ) as HTMLButtonElement | undefined;
  expect(change, `Change button not found in row ${label}`).toBeDefined();
  fireEvent.click(change!);
}

/** True when the row's displayed binding (kbd elements) matches the given keys. */
function rowKeys(row: HTMLElement): string[] {
  return Array.from(row.querySelectorAll("kbd")).map((k) => (k.textContent ?? "").trim());
}

describe("KeyboardShortcutsEditor — conflict warning (Task #439)", () => {
  it("blocks the save and surfaces a warning when the recorded combo collides with another action's default", () => {
    render(<SettingsPage />);

    // "Analyze selected line" is lens.analyze (default Ctrl+Enter). We
    // remap it to Ctrl+S, which conflicts with studio.save's default.
    startRecordingFor(/analyze selected line/i);
    expect(screen.getByText(/press keys/i)).toBeInTheDocument();

    act(() => {
      window.dispatchEvent(
        new KeyboardEvent("keydown", { key: "s", ctrlKey: true, bubbles: true }),
      );
    });

    // The conflict alert should appear and name the *other* action.
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent(/already used by/i);
    expect(alert).toHaveTextContent(/save song/i); // studio.save's label
    expect(alert).toHaveTextContent(/Ctrl \+ S/);

    // The override was NOT applied: the row still displays the *default*
    // Ctrl+Enter binding and there's no "(custom)" marker. This is the
    // user-visible proof that conflicting combos don't sneak through.
    const row = rowFor(/analyze selected line/i);
    expect(rowKeys(row)).toEqual(["Ctrl", "Enter"]);
    expect(row.textContent ?? "").not.toMatch(/\(custom\)/);

    // Recording closes after a conflict so the user can pick a new combo.
    expect(screen.queryByText(/press keys/i)).not.toBeInTheDocument();
  });

  it("clears the warning and applies the new combo when the user records a non-conflicting key", () => {
    render(<SettingsPage />);

    startRecordingFor(/analyze selected line/i);
    act(() => {
      window.dispatchEvent(
        new KeyboardEvent("keydown", { key: "s", ctrlKey: true, bubbles: true }),
      );
    });
    expect(screen.getByRole("alert")).toBeInTheDocument();

    // Re-record with a unique combo: Ctrl+Alt+L is unbound everywhere.
    startRecordingFor(/analyze selected line/i);
    act(() => {
      window.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "l",
          ctrlKey: true,
          altKey: true,
          bubbles: true,
        }),
      );
    });

    // Warning is gone and the row now shows the new combo with the
    // "(custom)" marker, proving the override flowed back up via onChange.
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    const row = rowFor(/analyze selected line/i);
    expect(rowKeys(row)).toEqual(["Ctrl", "Alt", "L"]);
    expect(row.textContent ?? "").toMatch(/\(custom\)/);
  });

  it("detects conflicts with another action's *override*, not just defaults", () => {
    // Pre-seed studio.generate -> Ctrl+G via the persisted overrides.
    mockGetSettings.mockReturnValue({
      data: {
        ...BASE_SETTINGS,
        shortcutOverrides: JSON.stringify({
          "studio.generate": { key: "g", ctrlOrMeta: true },
        }),
      },
      isLoading: false,
    });

    render(<SettingsPage />);

    // Now try to map studio.save -> Ctrl+G. Should collide with the
    // user's earlier remap of studio.generate, not silently overlap.
    startRecordingFor(/^save song$/i);
    act(() => {
      window.dispatchEvent(
        new KeyboardEvent("keydown", { key: "g", ctrlKey: true, bubbles: true }),
      );
    });

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent(/generate \(ai\)/i);
    expect(alert).toHaveTextContent(/Ctrl \+ G/);
  });

  it("dismiss button hides the warning without applying the conflicting combo", () => {
    render(<SettingsPage />);

    startRecordingFor(/analyze selected line/i);
    act(() => {
      window.dispatchEvent(
        new KeyboardEvent("keydown", { key: "s", ctrlKey: true, bubbles: true }),
      );
    });
    const dismiss = screen.getByRole("button", { name: /dismiss shortcut conflict warning/i });
    fireEvent.click(dismiss);

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    // The row still shows the default binding — no override slipped in.
    const row = rowFor(/analyze selected line/i);
    expect(rowKeys(row)).toEqual(["Ctrl", "Enter"]);
    expect(row.textContent ?? "").not.toMatch(/\(custom\)/);
  });
});
