// Regression guard for Task #515 — verifies that the "Change" and "Reset"
// buttons in the Keyboard Shortcuts settings card use variant="outline" and
// are therefore visible, not the invisible ghost variant.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom";

// ---------------------------------------------------------------------------
// Hoisted mock state
// ---------------------------------------------------------------------------
const { mockMutate, mockToast, mockInvalidate } = vi.hoisted(() => ({
  mockMutate: vi.fn(),
  mockToast: vi.fn(),
  mockInvalidate: vi.fn(),
}));

// ---------------------------------------------------------------------------
// Module mocks
// ---------------------------------------------------------------------------

vi.mock("@clerk/react", () => ({
  useUser: () => ({
    user: { fullName: "Test User", imageUrl: null },
    isLoaded: true,
  }),
  useClerk: () => ({ signOut: vi.fn(), openUserProfile: vi.fn() }),
}));

vi.mock("wouter", () => ({
  useLocation: () => ["/settings", vi.fn()],
}));

vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries: mockInvalidate }),
}));

vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: mockToast }),
}));

vi.mock("@/contexts/NavigationGuardContext", () => ({
  useNavigationGuard: () => ({ setIsDirty: vi.fn() }),
}));

vi.mock("@/components/billing-tab", () => ({
  BillingTab: () => null,
}));

// Base settings with no shortcut overrides.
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

// useGetSettings is replaced per test so we can vary shortcutOverrides.
const mockGetSettings = vi.fn(() => ({ data: BASE_SETTINGS, isLoading: false }));

vi.mock("@workspace/api-client-react", () => ({
  useGetSettings: () => mockGetSettings(),
  useUpdateSettings: () => ({ mutate: mockMutate, isPending: false }),
  getGetSettingsQueryKey: () => ["settings"],
}));

// ---------------------------------------------------------------------------
// Import after mocks
// ---------------------------------------------------------------------------
import { SettingsPage } from "./settings";

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

beforeEach(() => {
  mockMutate.mockReset();
  mockToast.mockReset();
  mockInvalidate.mockReset();
  mockGetSettings.mockReturnValue({ data: BASE_SETTINGS, isLoading: false });
});

describe("Keyboard Shortcuts settings card — button visibility (Task #515 regression)", () => {
  it("renders a 'Change' button for every remappable shortcut", () => {
    render(<SettingsPage />);

    const changeButtons = screen.getAllByRole("button", { name: /^change$/i });
    // There are 13 remappable shortcuts in KEYBOARD_SHORTCUTS (those with actionId).
    expect(changeButtons.length).toBe(13);
  });

  it("'Change' buttons use variant=outline (not ghost) and are not visually hidden", () => {
    render(<SettingsPage />);

    const changeButtons = screen.getAllByRole("button", { name: /^change$/i });

    changeButtons.forEach((btn, idx) => {
      // The ghost variant adds 'border-transparent' which makes the button
      // visually invisible. Outline variant uses a visible border instead.
      expect(btn, `Change button [${idx}] must not use the ghost variant`).not.toHaveClass(
        "border-transparent",
      );
      // Outline variant always carries a visible 'border' class.
      expect(btn, `Change button [${idx}] must have a visible border`).toHaveClass("border");
    });
  });

  it("does not show any 'Reset' button when no shortcuts have custom bindings", () => {
    render(<SettingsPage />);

    const resetButtons = screen.queryAllByRole("button", { name: /^reset$/i });
    expect(resetButtons).toHaveLength(0);
  });

  it("shows a 'Reset' button with variant=outline when a shortcut has a custom binding", () => {
    mockGetSettings.mockReturnValue({
      data: {
        ...BASE_SETTINGS,
        // Override the "Generate (AI)" shortcut (studio.generate) with a custom key.
        shortcutOverrides: JSON.stringify({
          "studio.generate": { key: "G", ctrlOrMeta: true },
        }),
      },
      isLoading: false,
    });

    render(<SettingsPage />);

    const resetButtons = screen.getAllByRole("button", { name: /^reset$/i });
    expect(resetButtons.length).toBeGreaterThanOrEqual(1);

    resetButtons.forEach((btn, idx) => {
      expect(btn, `Reset button [${idx}] must not use the ghost variant`).not.toHaveClass(
        "border-transparent",
      );
      expect(btn, `Reset button [${idx}] must have a visible border`).toHaveClass("border");
    });
  });

  it("'Change' button becomes 'Cancel' while recording a new binding", () => {
    render(<SettingsPage />);

    const [firstChangeButton] = screen.getAllByRole("button", { name: /^change$/i });
    fireEvent.click(firstChangeButton);

    // After clicking, the same button should now say "Cancel".
    expect(screen.getByRole("button", { name: /^cancel$/i })).toBeInTheDocument();
    // The recording prompt should be visible.
    expect(screen.getByText(/press keys/i)).toBeInTheDocument();
  });
});
