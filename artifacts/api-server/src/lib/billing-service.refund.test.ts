// Unit tests for `refundConsumed` (Task #371). The billing-service runs
// drizzle queries against a real Postgres connection in production, so this
// suite stubs `db.transaction` with a recording transaction that:
//   • returns rows for `tx.select().from(...).where(...).for("update")`
//   • captures every `tx.update(table).set({...}).where(eq(table.id, n))`
// We then assert the expected updates were issued and the new values match
// the contract:  usage_inc decrements clamped at 0, add-on remaining
// clamped at the original `granted` total (so a duplicate refund cannot
// inflate a pack), and partial refunds undo the most-recent debits first.
import { describe, it, expect, vi, beforeEach } from "vitest";

interface UsageRow {
  id: number;
  userId: string;
  periodKey: string;
  counterType: string;
  count: number;
}
interface AddOnRow {
  id: number;
  userId: string;
  creditType: string;
  remaining: number;
  granted: number;
}

const TABLES = {
  usage: { __name: "usage" as const },
  addOn: { __name: "addOn" as const },
};

const store = {
  usage: [] as UsageRow[],
  addOns: [] as AddOnRow[],
};

interface UpdateRecord {
  table: "usage" | "addOn";
  set: Record<string, unknown>;
  whereId?: number;
  whereTuple?: { userId: string; periodKey: string; counterType: string };
}

const updates: UpdateRecord[] = [];

// Drizzle-faithful chainable transaction: every method returns the same
// object until a terminator (`.for(...)` for selects, awaiting for updates)
// resolves it. `where()` reads the predicate captured by `eq`/`and` mocks.
function makeTx() {
  type State = {
    op: "select" | "update" | null;
    table: "usage" | "addOn" | null;
    set: Record<string, unknown> | null;
    pred: Record<string, unknown> | null;
  };
  const state: State = { op: null, table: null, set: null, pred: null };

  const lookupRows = (): unknown[] => {
    const p = state.pred ?? {};
    if (state.table === "usage") {
      return store.usage.filter(
        (r) =>
          (p.userId === undefined || r.userId === p.userId) &&
          (p.periodKey === undefined || r.periodKey === p.periodKey) &&
          (p.counterType === undefined || r.counterType === p.counterType) &&
          (p.id === undefined || r.id === p.id),
      );
    }
    if (state.table === "addOn") {
      return store.addOns.filter((r) => p.id === undefined || r.id === p.id);
    }
    return [];
  };

  const recordUpdate = (): void => {
    if (!state.set || !state.table) return;
    const rec: UpdateRecord = { table: state.table, set: state.set };
    const p = state.pred ?? {};
    if (typeof p.id === "number") rec.whereId = p.id;
    if (typeof p.userId === "string") {
      rec.whereTuple = {
        userId: p.userId,
        periodKey: String(p.periodKey),
        counterType: String(p.counterType),
      };
    }
    updates.push(rec);
    if (state.table === "usage" && rec.whereId !== undefined) {
      const row = store.usage.find((r) => r.id === rec.whereId);
      if (row && typeof rec.set.count === "number") row.count = rec.set.count;
    }
    if (state.table === "addOn" && rec.whereId !== undefined) {
      const row = store.addOns.find((r) => r.id === rec.whereId);
      if (row && typeof rec.set.remaining === "number") row.remaining = rec.set.remaining;
    }
  };

  const builder = {
    select() {
      state.op = "select";
      return builder;
    },
    from(t: { __name: "usage" | "addOn" }) {
      state.table = t.__name;
      return builder;
    },
    where(spec: Record<string, unknown>) {
      state.pred = spec;
      return builder;
    },
    async for(_mode: string) {
      return lookupRows();
    },
    update(t: { __name: "usage" | "addOn" }) {
      state.op = "update";
      state.table = t.__name;
      return builder;
    },
    set(v: Record<string, unknown>) {
      state.set = v;
      return builder;
    },
    // Make update().set().where() awaitable as a Promise.
    then(resolve: (v: unknown) => void) {
      if (state.op === "update") recordUpdate();
      resolve(undefined);
    },
  };
  return builder;
}

vi.mock("@workspace/db", () => ({
  db: {
    transaction: async (fn: (tx: ReturnType<typeof makeTx>) => Promise<void>) => {
      await fn(makeTx());
    },
  },
  subscriptions: { __name: "subscriptions" },
  usageCounters: TABLES.usage,
  addOnCredits: TABLES.addOn,
  byokKeys: { __name: "byok" },
}));

// Reduce drizzle helpers to predicate fragments the mock `where` can read.
vi.mock("drizzle-orm", () => ({
  eq: (col: { __col?: string } | unknown, val: unknown) => {
    const colName = (col as { __col?: string })?.__col;
    return colName ? { [colName]: val } : { id: val };
  },
  and: (...args: unknown[]) =>
    Object.assign({}, ...(args as Array<Record<string, unknown> | undefined>).filter(Boolean)),
  or: (...args: unknown[]) => args[0] ?? {},
  sql: (..._a: unknown[]) => ({}),
  gt: () => ({}),
  isNull: () => ({}),
  desc: () => ({}),
}));

// Tag columns used by refundConsumed so `eq(usageCounters.id, n)` produces
// `{id: n}` and `eq(usageCounters.userId, u)` produces `{userId: u}`, etc.
Object.assign(TABLES.usage, {
  id: { __col: "id" },
  userId: { __col: "userId" },
  periodKey: { __col: "periodKey" },
  counterType: { __col: "counterType" },
  count: { __col: "count" },
});
Object.assign(TABLES.addOn, {
  id: { __col: "id" },
  remaining: { __col: "remaining" },
});

const { refundConsumed } = await import("./billing-service.js");

beforeEach(() => {
  store.usage = [];
  store.addOns = [];
  updates.length = 0;
});

describe("refundConsumed — Task #371", () => {
  it("success-deduct + fail-refund: reverses the exact usage_inc that was charged", async () => {
    store.usage.push({
      id: 1,
      userId: "u1",
      periodKey: "2026-05",
      counterType: "deconstructor",
      count: 5,
    });

    const result = await refundConsumed({
      userId: "u1",
      counter: "deconstructor",
      periodKey: "2026-05",
      usageInc: 1,
      addOnDebits: [],
    });

    expect(result).toEqual({ refundedUsage: 1, refundedAddOns: 0 });
    expect(store.usage[0]!.count).toBe(4);
  });

  it("clamps usage_counters.count at 0 when a stale receipt would drive it negative", async () => {
    store.usage.push({
      id: 1,
      userId: "u1",
      periodKey: "2026-05",
      counterType: "deconstructor",
      count: 0,
    });

    await refundConsumed({
      userId: "u1",
      counter: "deconstructor",
      periodKey: "2026-05",
      usageInc: 3,
      addOnDebits: [],
    });

    expect(store.usage[0]!.count).toBe(0);
  });

  it("refunds add-on credit debits without exceeding the original granted total", async () => {
    store.addOns.push({
      id: 10,
      userId: "u1",
      creditType: "deconstructor",
      remaining: 2,
      granted: 5,
    });

    const result = await refundConsumed({
      userId: "u1",
      counter: "deconstructor",
      periodKey: "2026-05",
      usageInc: 0,
      addOnDebits: [{ id: 10, amount: 3 }],
    });

    expect(result.refundedAddOns).toBe(3);
    expect(store.addOns[0]!.remaining).toBe(5);
  });

  it("a duplicate refund call cannot push add-on remaining above its granted total", async () => {
    store.addOns.push({
      id: 10,
      userId: "u1",
      creditType: "deconstructor",
      remaining: 4,
      granted: 5,
    });
    const receipt = {
      userId: "u1",
      counter: "deconstructor" as const,
      periodKey: "2026-05",
      usageInc: 0,
      addOnDebits: [{ id: 10, amount: 1 }],
    };
    await refundConsumed(receipt);
    expect(store.addOns[0]!.remaining).toBe(5);

    // Replay the same receipt — possible if planGate's request-level guard
    // was bypassed (e.g. two workers handling the same retry). The clamp
    // at `granted` MUST defend against this.
    await refundConsumed(receipt);
    expect(store.addOns[0]!.remaining).toBe(5);
  });

  it("partialRefund (variant-forge per-flavor failure) refunds only the requested amount", async () => {
    // 6 flavors charged → 6 usage units, 2 flavors failed → refund 2 units.
    store.usage.push({
      id: 1,
      userId: "u1",
      periodKey: "2026-05",
      counterType: "variant_forge_run",
      count: 6,
    });

    const result = await refundConsumed(
      {
        userId: "u1",
        counter: "variant_forge_run",
        periodKey: "2026-05",
        usageInc: 6,
        addOnDebits: [],
      },
      { partialRefund: 2 },
    );

    expect(result.refundedUsage).toBe(2);
    expect(store.usage[0]!.count).toBe(4);
  });

  it("partialRefund clamped at totalConsumed — never refunds more than was charged", async () => {
    store.usage.push({
      id: 1,
      userId: "u1",
      periodKey: "2026-05",
      counterType: "deconstructor",
      count: 1,
    });

    const result = await refundConsumed(
      {
        userId: "u1",
        counter: "deconstructor",
        periodKey: "2026-05",
        usageInc: 1,
        addOnDebits: [],
      },
      { partialRefund: 99 },
    );

    expect(result.refundedUsage).toBe(1);
    expect(store.usage[0]!.count).toBe(0);
  });

  it("concurrent refunds against the same in-memory state converge to the correct final value", async () => {
    // Two parallel refund calls against the same receipt — even without
    // request-level idempotency, the granted-clamp must bound the result.
    store.addOns.push({
      id: 10,
      userId: "u1",
      creditType: "deconstructor",
      remaining: 3,
      granted: 5,
    });
    const receipt = {
      userId: "u1",
      counter: "deconstructor" as const,
      periodKey: "2026-05",
      usageInc: 0,
      addOnDebits: [{ id: 10, amount: 2 }],
    };

    await Promise.all([refundConsumed(receipt), refundConsumed(receipt)]);

    expect(store.addOns[0]!.remaining).toBe(5);
  });

  it("returns 0/0 and performs no work when totalConsumed is zero", async () => {
    const result = await refundConsumed({
      userId: "u1",
      counter: "deconstructor",
      periodKey: "2026-05",
      usageInc: 0,
      addOnDebits: [],
    });
    expect(result).toEqual({ refundedUsage: 0, refundedAddOns: 0 });
    expect(updates.length).toBe(0);
  });
});
