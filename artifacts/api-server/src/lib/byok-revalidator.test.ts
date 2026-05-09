/**
 * Tests for the BYOK key revalidation job (Task #445).
 *
 * Covers the four outcomes the task calls out:
 *   1. A key that passes revalidation — clears validation_error, refreshes
 *      validated_at, and does NOT email the user.
 *   2. A key that fails revalidation — writes validation_error, clears
 *      validated_at, and emails the user when transitioning from healthy
 *      to broken.
 *   3. A decryption failure — same DB shape as a hard failure, with the
 *      decrypt error written to validation_error.
 *   4. Stale-threshold filtering — keys validated within the last 24 h are
 *      skipped, only stale or never-validated keys are returned.
 *
 * Plus the explicit anti-spam guarantee: if the row's prior
 * validation_error was already set, no email is sent on a repeat failure.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

// -- Mocks ------------------------------------------------------------------
// Capture every db.update().set() and db.select() call so we can introspect
// them. The drizzle chains are intentionally minimal — we only model the
// shape used by byok-revalidator.ts.

const updateSetSpy = vi.fn();
const selectArgsSpy = vi.fn();
let selectRows: Array<Record<string, unknown>> = [];

vi.mock("@workspace/db", () => {
  const updateChain = (_table: unknown) => ({
    set: (vals: unknown) => ({
      where: (_w: unknown) => {
        updateSetSpy(vals);
        return Promise.resolve();
      },
    }),
  });
  const selectChain = (cols: unknown) => {
    selectArgsSpy(cols);
    return {
      from: (_t: unknown) => ({
        where: (_w: unknown) => Promise.resolve(selectRows),
      }),
    };
  };
  return {
    db: {
      select: selectChain,
      update: updateChain,
    },
    byokKeys: {
      id: "id",
      userId: "userId",
      provider: "provider",
      encryptedKey: "encryptedKey",
      validatedAt: "validatedAt",
      validationError: "validationError",
    },
  };
});

vi.mock("drizzle-orm", () => ({
  sql: Object.assign((..._args: unknown[]) => ({ _type: "sql" }), {
    // tagged-template usage in revalidator: sql`now()` and sql`${id} = ${id}`
    raw: (..._args: unknown[]) => ({ _type: "sql.raw" }),
  }),
  lt: vi.fn(() => ({ _type: "lt" })),
  or: vi.fn(() => ({ _type: "or" })),
  isNull: vi.fn(() => ({ _type: "isNull" })),
}));

const decryptByokKeyMock = vi.fn();
const validateByokKeyMock = vi.fn();
vi.mock("./byok-crypto", () => ({
  decryptByokKey: (...a: unknown[]) => decryptByokKeyMock(...a),
  validateByokKey: (...a: unknown[]) => validateByokKeyMock(...a),
}));

const sendByokKeyInvalidEmailMock = vi.fn();
const sendByokKeyRecoveredEmailMock = vi.fn();
vi.mock("./email", () => ({
  sendByokKeyInvalidEmail: (...a: unknown[]) => sendByokKeyInvalidEmailMock(...a),
  sendByokKeyRecoveredEmail: (...a: unknown[]) => sendByokKeyRecoveredEmailMock(...a),
}));

const getUserMock = vi.fn();
vi.mock("@clerk/express", () => ({
  clerkClient: {
    users: {
      getUser: (...a: unknown[]) => getUserMock(...a),
    },
  },
}));

vi.mock("./logger", () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

const { revalidateStoredKey } = await import("./byok-revalidator.js");

// -- Helpers ----------------------------------------------------------------

function userWithEmail(email: string) {
  return {
    id: "user-1",
    primaryEmailAddressId: "eml-1",
    emailAddresses: [{ id: "eml-1", emailAddress: email }],
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  selectRows = [];
  sendByokKeyInvalidEmailMock.mockResolvedValue({ ok: true });
  sendByokKeyRecoveredEmailMock.mockResolvedValue({ ok: true });
  getUserMock.mockResolvedValue(userWithEmail("user@example.com"));
});

// -- Tests ------------------------------------------------------------------

describe("revalidateStoredKey — happy path (key still valid)", () => {
  it("clears validation_error, refreshes validated_at, and does NOT email the user", async () => {
    decryptByokKeyMock.mockReturnValue("sk-decrypted");
    validateByokKeyMock.mockResolvedValue({ ok: true, models: ["gpt-4o"] });

    const ok = await revalidateStoredKey({
      id: 11,
      provider: "openai",
      encryptedKey: "ciphertext",
      userId: "user-1",
      prevValidationError: null,
    });

    expect(ok).toBe(true);
    expect(updateSetSpy).toHaveBeenCalledTimes(1);
    const set = updateSetSpy.mock.calls[0][0] as Record<string, unknown>;
    expect(set.validationError).toBeNull();
    expect(set.modelsAvailable).toBe(JSON.stringify(["gpt-4o"]));
    expect(sendByokKeyInvalidEmailMock).not.toHaveBeenCalled();
    expect(sendByokKeyRecoveredEmailMock).not.toHaveBeenCalled();
  });
});

describe("revalidateStoredKey — key recovered (broken → healthy)", () => {
  it("sends a recovery email when the key transitions from broken to passing", async () => {
    decryptByokKeyMock.mockReturnValue("sk-decrypted");
    validateByokKeyMock.mockResolvedValue({ ok: true, models: ["gpt-4o"] });

    const ok = await revalidateStoredKey({
      id: 44,
      provider: "openai",
      encryptedKey: "ciphertext",
      userId: "user-1",
      prevValidationError: "openai rejected the key (HTTP 401).", // was broken
    });

    expect(ok).toBe(true);
    expect(sendByokKeyInvalidEmailMock).not.toHaveBeenCalled();
    expect(sendByokKeyRecoveredEmailMock).toHaveBeenCalledOnce();
    expect(sendByokKeyRecoveredEmailMock).toHaveBeenCalledWith({
      to: "user@example.com",
      provider: "openai",
    });
  });

  it("does NOT send a recovery email when the key was already healthy (healthy → healthy)", async () => {
    decryptByokKeyMock.mockReturnValue("sk-decrypted");
    validateByokKeyMock.mockResolvedValue({ ok: true, models: ["gpt-4o"] });

    const ok = await revalidateStoredKey({
      id: 45,
      provider: "anthropic",
      encryptedKey: "ciphertext",
      userId: "user-1",
      prevValidationError: null, // was already passing
    });

    expect(ok).toBe(true);
    expect(sendByokKeyRecoveredEmailMock).not.toHaveBeenCalled();
    expect(sendByokKeyInvalidEmailMock).not.toHaveBeenCalled();
  });

  it("does NOT send a recovery email when the key remains broken (broken → broken)", async () => {
    decryptByokKeyMock.mockReturnValue("sk-decrypted");
    validateByokKeyMock.mockResolvedValue({ ok: false, reason: "still failing" });

    const ok = await revalidateStoredKey({
      id: 46,
      provider: "anthropic",
      encryptedKey: "ciphertext",
      userId: "user-1",
      prevValidationError: "old error",
    });

    expect(ok).toBe(false);
    expect(sendByokKeyRecoveredEmailMock).not.toHaveBeenCalled();
  });

  it("never throws to the caller even if the recovery email lookup blows up", async () => {
    decryptByokKeyMock.mockReturnValue("sk-decrypted");
    validateByokKeyMock.mockResolvedValue({ ok: true, models: [] });
    getUserMock.mockRejectedValue(new Error("Clerk down"));

    const ok = await revalidateStoredKey({
      id: 47,
      provider: "openai",
      encryptedKey: "ciphertext",
      userId: "user-1",
      prevValidationError: "previous error", // triggers recovery path
    });

    expect(ok).toBe(true);
    expect(sendByokKeyRecoveredEmailMock).not.toHaveBeenCalled();
  });
});

describe("revalidateStoredKey — provider rejects key (transition healthy → broken)", () => {
  it("writes validation_error, clears validated_at, and emails the user", async () => {
    decryptByokKeyMock.mockReturnValue("sk-decrypted");
    validateByokKeyMock.mockResolvedValue({
      ok: false,
      reason: "openai rejected the key (HTTP 401).",
    });

    const ok = await revalidateStoredKey({
      id: 22,
      provider: "openai",
      encryptedKey: "ciphertext",
      userId: "user-1",
      prevValidationError: null, // was healthy before
    });

    expect(ok).toBe(false);
    const set = updateSetSpy.mock.calls[0][0] as Record<string, unknown>;
    expect(set.validationError).toBe("openai rejected the key (HTTP 401).");
    expect(set.validatedAt).toBeNull();

    expect(sendByokKeyInvalidEmailMock).toHaveBeenCalledTimes(1);
    expect(sendByokKeyInvalidEmailMock).toHaveBeenCalledWith({
      to: "user@example.com",
      provider: "openai",
      reason: "openai rejected the key (HTTP 401).",
    });
  });

  it("does NOT email when the key was already broken on the previous run", async () => {
    decryptByokKeyMock.mockReturnValue("sk-decrypted");
    validateByokKeyMock.mockResolvedValue({ ok: false, reason: "still broken" });

    const ok = await revalidateStoredKey({
      id: 23,
      provider: "openai",
      encryptedKey: "ciphertext",
      userId: "user-1",
      prevValidationError: "previous failure", // already broken
    });

    expect(ok).toBe(false);
    expect(updateSetSpy).toHaveBeenCalledTimes(1); // DB still updated
    expect(sendByokKeyInvalidEmailMock).not.toHaveBeenCalled(); // but no spam
  });
});

describe("revalidateStoredKey — decryption failure", () => {
  it("writes the decrypt error to validation_error, clears validated_at, and emails on transition", async () => {
    decryptByokKeyMock.mockImplementation(() => {
      throw new Error("Bad ciphertext");
    });

    const ok = await revalidateStoredKey({
      id: 33,
      provider: "anthropic",
      encryptedKey: "junk",
      userId: "user-1",
      prevValidationError: null,
    });

    expect(ok).toBe(false);
    const set = updateSetSpy.mock.calls[0][0] as Record<string, unknown>;
    expect(set.validationError).toBe("Bad ciphertext");
    expect(set.validatedAt).toBeNull();
    // Validator must NOT be invoked when decryption failed.
    expect(validateByokKeyMock).not.toHaveBeenCalled();

    expect(sendByokKeyInvalidEmailMock).toHaveBeenCalledTimes(1);
    expect(sendByokKeyInvalidEmailMock).toHaveBeenCalledWith({
      to: "user@example.com",
      provider: "anthropic",
      reason: "Bad ciphertext",
    });
  });

  it("never throws to the caller even if email lookup blows up", async () => {
    decryptByokKeyMock.mockImplementation(() => {
      throw new Error("decrypt boom");
    });
    getUserMock.mockRejectedValue(new Error("Clerk down"));

    // Must resolve, not reject — background jobs cannot crash on email
    // failures.
    const ok = await revalidateStoredKey({
      id: 34,
      provider: "openai",
      encryptedKey: "junk",
      userId: "user-1",
      prevValidationError: null,
    });

    expect(ok).toBe(false);
    expect(updateSetSpy).toHaveBeenCalledTimes(1);
    expect(sendByokKeyInvalidEmailMock).not.toHaveBeenCalled();
  });
});

describe("runRevalidationOnce — scheduler pass", () => {
  it("selects the columns needed for the transition-aware email check (incl. prevValidationError)", async () => {
    selectRows = [];
    const { runRevalidationOnce } = await import("./byok-revalidator.js");
    await runRevalidationOnce();

    expect(selectArgsSpy).toHaveBeenCalledTimes(1);
    const cols = selectArgsSpy.mock.calls[0][0] as Record<string, unknown>;
    expect(cols).toHaveProperty("id");
    expect(cols).toHaveProperty("userId");
    expect(cols).toHaveProperty("provider");
    expect(cols).toHaveProperty("encryptedKey");
    // The critical addition for Task #445: scheduler must snapshot the
    // prior validationError so per-row revalidation can decide whether
    // it's the first failure (worth emailing) or a known-broken row.
    expect(cols).toHaveProperty("prevValidationError");
  });

  it("builds a WHERE that filters to (validatedAt IS NULL OR validatedAt < threshold)", async () => {
    selectRows = [];
    const drizzle = await import("drizzle-orm");
    (drizzle.or as ReturnType<typeof vi.fn>).mockClear();
    (drizzle.isNull as ReturnType<typeof vi.fn>).mockClear();
    (drizzle.lt as ReturnType<typeof vi.fn>).mockClear();

    const { runRevalidationOnce } = await import("./byok-revalidator.js");
    await runRevalidationOnce();

    expect(drizzle.or).toHaveBeenCalledTimes(1);
    expect(drizzle.isNull).toHaveBeenCalledTimes(1);
    expect(drizzle.lt).toHaveBeenCalledTimes(1);
    // The lt() call's second arg is the threshold Date — confirm it
    // sits roughly 24 h in the past (allow a generous window for slow
    // CI machines).
    const ltArgs = (drizzle.lt as ReturnType<typeof vi.fn>).mock.calls[0];
    const threshold = ltArgs[1] as Date;
    const ageMs = Date.now() - threshold.getTime();
    const ONE_DAY = 24 * 60 * 60 * 1000;
    expect(ageMs).toBeGreaterThanOrEqual(ONE_DAY - 5_000);
    expect(ageMs).toBeLessThanOrEqual(ONE_DAY + 5_000);
  });

  it("revalidates only the rows the SELECT returns (mixed stale/fresh handled by WHERE, not loop)", async () => {
    // The DB-side WHERE filters fresh rows out before they reach the loop.
    // We model that by returning ONLY stale rows from the mocked SELECT and
    // assert the loop processes every row it received — proving the loop
    // doesn't re-filter and that any row not present here was excluded by
    // the WHERE clause.
    selectRows = [
      {
        id: 1,
        userId: "user-1",
        provider: "openai",
        encryptedKey: "c1",
        prevValidationError: null,
      },
      {
        id: 2,
        userId: "user-2",
        provider: "anthropic",
        encryptedKey: "c2",
        prevValidationError: "already broken",
      },
    ];
    decryptByokKeyMock.mockReturnValue("sk-decrypted");
    validateByokKeyMock.mockResolvedValue({ ok: false, reason: "still-bad" });

    const { runRevalidationOnce } = await import("./byok-revalidator.js");
    await runRevalidationOnce();

    // Two rows were returned -> two markFailed updates.
    expect(updateSetSpy).toHaveBeenCalledTimes(2);
    // Only the row whose prevValidationError was empty should have
    // triggered an email; the already-broken row stays silent.
    expect(sendByokKeyInvalidEmailMock).toHaveBeenCalledTimes(1);
    expect(sendByokKeyInvalidEmailMock.mock.calls[0][0]).toMatchObject({
      provider: "openai",
    });
  }, 10_000);
});
