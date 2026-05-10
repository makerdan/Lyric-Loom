// Per-section dirty state isolation tests for the Settings page.
//
// Regression guard for Task #516 (per-section dirty state) — verifies that:
//   1. All 7 Save buttons start disabled (nothing is dirty).
//   2. Editing a field in one section enables ONLY that section's Save button.
//   3. Unrelated sections remain clean (Save button disabled).
//   4. Saving one section clears only its own dirty flag; other dirty sections
//      remain enabled.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act, waitFor } from "@testing-library/react";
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
// Module mocks  (must be declared before any import of the module under test)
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
  shortcutOverrides: null,
};

vi.mock("@workspace/api-client-react", () => ({
  useGetSettings: () => ({ data: BASE_SETTINGS, isLoading: false }),
  useUpdateSettings: () => ({ mutate: mockMutate, isPending: false }),
  getGetSettingsQueryKey: () => ["settings"],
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

// Stub BillingTab — it has its own network calls we don't need here.
vi.mock("@/components/billing-tab", () => ({
  BillingTab: () => null,
}));

// ---------------------------------------------------------------------------
// Import after mocks are set up
// ---------------------------------------------------------------------------
import { SettingsPage } from "./settings";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Returns all "Save Changes" buttons in DOM order.
 *  Order matches the sections: Profile[0] Appearance[1] AI[2] Studio[3]
 *  Accessibility[4] Keyboard[5] Suno[6]
 */
function getSaveButtons() {
  return screen.getAllByRole("button", { name: /save changes/i });
}

const SECTION_COUNT = 7;
const IDX = {
  PROFILE: 0,
  APPEARANCE: 1,
  AI: 2,
  STUDIO: 3,
  ACCESSIBILITY: 4,
  KEYBOARD: 5,
  SUNO: 6,
} as const;

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

beforeEach(() => {
  mockMutate.mockReset();
  mockToast.mockReset();
  mockInvalidate.mockReset();
});

describe("Settings page — dirty state isolation", () => {
  it("renders exactly 7 Save buttons and all start disabled", () => {
    render(<SettingsPage />);
    const buttons = getSaveButtons();
    expect(buttons).toHaveLength(SECTION_COUNT);
    buttons.forEach((btn, idx) => {
      expect(btn, `Save button [${idx}] should start disabled`).toBeDisabled();
    });
  });

  it("editing Display Name enables only the Profile Save button", () => {
    render(<SettingsPage />);

    const nameInput = screen.getByLabelText(/display name/i);
    fireEvent.change(nameInput, { target: { value: "New Name" } });

    const buttons = getSaveButtons();

    expect(buttons[IDX.PROFILE]).toBeEnabled();

    [IDX.APPEARANCE, IDX.AI, IDX.STUDIO, IDX.ACCESSIBILITY, IDX.KEYBOARD, IDX.SUNO].forEach(
      (idx) => {
        expect(buttons[idx], `Save button [${idx}] should remain disabled`).toBeDisabled();
      },
    );
  });

  it("editing the Suno Profile URL enables only the Suno Save button", () => {
    render(<SettingsPage />);

    const sunoInput = screen.getByPlaceholderText(/https:\/\/suno\.com\/@username/i);
    fireEvent.change(sunoInput, { target: { value: "https://suno.com/@test" } });

    const buttons = getSaveButtons();

    expect(buttons[IDX.SUNO]).toBeEnabled();

    [IDX.PROFILE, IDX.APPEARANCE, IDX.AI, IDX.STUDIO, IDX.ACCESSIBILITY, IDX.KEYBOARD].forEach(
      (idx) => {
        expect(buttons[idx], `Save button [${idx}] should remain disabled`).toBeDisabled();
      },
    );
  });

  it("saving Profile clears only Profile dirty flag while Suno remains dirty", async () => {
    // Mock mutate to immediately call onSuccess so dirty state is cleared.
    mockMutate.mockImplementation(
      (_payload: unknown, cbs?: { onSuccess?: () => void; onError?: (e: Error) => void }) => {
        cbs?.onSuccess?.();
      },
    );

    render(<SettingsPage />);

    // Make both Profile and Suno dirty.
    fireEvent.change(screen.getByLabelText(/display name/i), { target: { value: "Changed" } });
    fireEvent.change(screen.getByPlaceholderText(/https:\/\/suno\.com\/@username/i), {
      target: { value: "https://suno.com/@changed" },
    });

    // Both should be enabled now.
    let buttons = getSaveButtons();
    expect(buttons[IDX.PROFILE]).toBeEnabled();
    expect(buttons[IDX.SUNO]).toBeEnabled();

    // Save only the Profile section.
    await act(async () => {
      fireEvent.click(buttons[IDX.PROFILE]);
    });

    // After saving Profile, Profile Save should be disabled again.
    await waitFor(() => {
      buttons = getSaveButtons();
      expect(buttons[IDX.PROFILE]).toBeDisabled();
    });

    // Suno Save must still be enabled — it was not saved.
    expect(buttons[IDX.SUNO]).toBeEnabled();

    // Unrelated sections must still be clean (disabled).
    [IDX.APPEARANCE, IDX.AI, IDX.STUDIO, IDX.ACCESSIBILITY, IDX.KEYBOARD].forEach((idx) => {
      expect(buttons[idx], `Save button [${idx}] should remain disabled`).toBeDisabled();
    });

    // Only one mutate call (for Profile save).
    expect(mockMutate).toHaveBeenCalledTimes(1);
    // Toast fired for the successful save.
    expect(mockToast).toHaveBeenCalledOnce();
    expect(mockToast).toHaveBeenCalledWith(expect.objectContaining({ title: "Settings saved" }));
  });

  it("two independent sections can be made dirty and saved separately without bleeding", async () => {
    mockMutate.mockImplementation((_payload: unknown, cbs?: { onSuccess?: () => void }) =>
      cbs?.onSuccess?.(),
    );

    render(<SettingsPage />);

    // Make Profile and Suno dirty.
    fireEvent.change(screen.getByLabelText(/display name/i), { target: { value: "A" } });
    fireEvent.change(screen.getByPlaceholderText(/https:\/\/suno\.com\/@username/i), {
      target: { value: "https://suno.com/@a" },
    });

    // Save Suno first.
    await act(async () => {
      fireEvent.click(getSaveButtons()[IDX.SUNO]);
    });

    await waitFor(() => expect(getSaveButtons()[IDX.SUNO]).toBeDisabled());
    // Profile must still be dirty.
    expect(getSaveButtons()[IDX.PROFILE]).toBeEnabled();

    // Now save Profile.
    await act(async () => {
      fireEvent.click(getSaveButtons()[IDX.PROFILE]);
    });

    await waitFor(() => expect(getSaveButtons()[IDX.PROFILE]).toBeDisabled());

    // Both are now clean; mutate was called twice.
    expect(mockMutate).toHaveBeenCalledTimes(2);
    expect(mockToast).toHaveBeenCalledTimes(2);
  });
});
