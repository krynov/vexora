import { describe, expect, it, vi } from "vitest";
import type { Firestore } from "firebase-admin/firestore";
import { DAY_MS } from "./config";
import {
  applyUserPlanChange,
  computeNextPlanExpiry,
  peekUserPlan,
  readUserPlan,
} from "./user-plan";

type Data = Record<string, unknown>;

class FakeRef {
  constructor(
    private readonly db: FakeDb,
    readonly path: string,
    readonly id: string
  ) {}

  collection(name: string) {
    return this.db.collection(`${this.path}/${name}`);
  }

  async get() {
    const data = this.db.docs.get(this.path);
    return {
      exists: data !== undefined,
      data: () => (data ? JSON.parse(JSON.stringify(data)) : undefined),
    };
  }

  set(data: Data, options?: { merge?: boolean }) {
    const previous = options?.merge ? this.db.docs.get(this.path) ?? {} : {};
    this.db.docs.set(this.path, { ...previous, ...data });
  }

  delete() {
    this.db.docs.delete(this.path);
  }
}

class FakeDb {
  readonly docs = new Map<string, Data>();
  private sequence = 0;

  collection(name: string) {
    return {
      doc: (id?: string) => {
        const auto = id ?? String(++this.sequence);
        return new FakeRef(this, `${name}/${auto}`, auto);
      },
    };
  }

  async runTransaction<T>(
    callback: (transaction: {
      get: (ref: FakeRef) => ReturnType<FakeRef["get"]>;
      set: (ref: FakeRef, data: Data, options?: { merge?: boolean }) => void;
    }) => Promise<T>
  ): Promise<T> {
    return callback({
      get: (ref) => ref.get(),
      set: (ref, data, options) => ref.set(data, options),
    });
  }
}

function firestore(db: FakeDb): Firestore {
  return db as unknown as Firestore;
}

const NOW = Date.UTC(2026, 0, 1, 12, 0, 0);

describe("readUserPlan", () => {
  it("returns free when Firestore is not configured", async () => {
    const snapshot = await readUserPlan("user-1", { db: null, now: NOW });
    expect(snapshot).toMatchObject({
      uid: "user-1",
      plan: "free",
      effectivePlan: "free",
      planExpiresAt: null,
      billingProvider: "none",
      configured: false,
      expired: false,
    });
  });

  it("returns free when the user document does not exist", async () => {
    const snapshot = await readUserPlan("missing-user", {
      db: firestore(new FakeDb()),
      now: NOW,
    });
    expect(snapshot).toMatchObject({
      uid: "missing-user",
      plan: "free",
      effectivePlan: "free",
      storedPlan: "free",
      planExpiresAt: null,
      configured: true,
    });
  });

  it("returns active paid plans with their expiry and provider", async () => {
    const db = new FakeDb();
    const expiresAt = NOW + 5 * DAY_MS;
    db.docs.set("users/user-1", {
      plan: "growth",
      planExpiresAt: expiresAt,
      billingProvider: "lemonsqueezy",
    });

    const snapshot = await readUserPlan("user-1", { db: firestore(db), now: NOW });
    expect(snapshot).toMatchObject({
      uid: "user-1",
      plan: "growth",
      effectivePlan: "growth",
      storedPlan: "growth",
      planExpiresAt: expiresAt,
      billingProvider: "lemonsqueezy",
      expired: false,
      expiredPlan: null,
      configured: true,
    });
  });

  it("auto-downgrades an expired paid plan in Firestore and returns free", async () => {
    const db = new FakeDb();
    const expiresAt = NOW - 1_000;
    db.docs.set("users/user-2", {
      plan: "pro",
      planExpiresAt: expiresAt,
      billingProvider: "manual",
      displayName: "Keep me",
    });

    const snapshot = await readUserPlan("user-2", { db: firestore(db), now: NOW });
    expect(snapshot).toMatchObject({
      uid: "user-2",
      plan: "free",
      effectivePlan: "free",
      storedPlan: "free",
      planExpiresAt: null,
      billingProvider: "none",
      expired: true,
      expiredPlan: "pro",
    });

    const stored = db.docs.get("users/user-2");
    expect(stored).toMatchObject({
      plan: "free",
      planExpiresAt: null,
      billingProvider: "none",
      displayName: "Keep me",
      updatedAt: NOW,
    });
  });

  it("falls back to free for unreadable user data or a failed read", async () => {
    const db = new FakeDb();
    db.docs.set("users/user-3", { plan: "enterprise", planExpiresAt: "garbage" });
    const invalid = await readUserPlan("user-3", { db: firestore(db), now: NOW });
    expect(invalid.plan).toBe("free");

    const failing = {
      collection: () => ({
        doc: () => ({
          get: async () => {
            throw new Error("offline");
          },
        }),
      }),
    } as unknown as Firestore;
    const failed = await readUserPlan("user-4", { db: failing, now: NOW });
    expect(failed).toMatchObject({ plan: "free", configured: true });
  });
});

describe("computeNextPlanExpiry", () => {
  const existing = {
    plan: "free" as const,
    storedPlan: "free" as const,
    planExpiresAt: null,
    billingProvider: "none",
    expired: false,
    expiredPlan: null,
  };

  it("clears expiry for free plans", () => {
    expect(
      computeNextPlanExpiry(
        { plan: "free", existing, planExpiresAt: NOW + DAY_MS },
        NOW
      )
    ).toEqual({ plan: "free", planExpiresAt: null });
  });

  it("assigns 30 days by default for paid plans", () => {
    expect(computeNextPlanExpiry({ plan: "growth", existing }, NOW)).toEqual({
      plan: "growth",
      planExpiresAt: NOW + 30 * DAY_MS,
    });
  });

  it("extends from the current expiry when extending the same active plan", () => {
    const currentExpiry = NOW + 10 * DAY_MS;
    expect(
      computeNextPlanExpiry(
        {
          plan: "growth",
          existing: {
            ...existing,
            plan: "growth",
            storedPlan: "growth",
            planExpiresAt: currentExpiry,
          },
          extendDays: 15,
        },
        NOW
      )
    ).toEqual({ plan: "growth", planExpiresAt: currentExpiry + 15 * DAY_MS });
  });

  it("starts from now when switching plans or extending an expired plan", () => {
    expect(
      computeNextPlanExpiry(
        {
          plan: "pro",
          existing: {
            ...existing,
            plan: "growth",
            storedPlan: "growth",
            planExpiresAt: NOW + 10 * DAY_MS,
          },
          extendDays: 30,
        },
        NOW
      )
    ).toEqual({ plan: "pro", planExpiresAt: NOW + 30 * DAY_MS });

    expect(
      computeNextPlanExpiry(
        {
          plan: "growth",
          existing: {
            ...existing,
            plan: "growth",
            storedPlan: "growth",
            planExpiresAt: NOW - 1,
          },
          extendDays: 5,
        },
        NOW
      )
    ).toEqual({ plan: "growth", planExpiresAt: NOW + 5 * DAY_MS });
  });

  it("honours an explicit future expiry and downgrades a past expiry", () => {
    const expiry = NOW + 3 * DAY_MS;
    expect(
      computeNextPlanExpiry({ plan: "pro", existing, planExpiresAt: expiry }, NOW)
    ).toEqual({ plan: "pro", planExpiresAt: expiry });
    expect(
      computeNextPlanExpiry({ plan: "pro", existing, planExpiresAt: NOW }, NOW)
    ).toEqual({ plan: "free", planExpiresAt: null });
  });
});

describe("applyUserPlanChange", () => {
  it("assigns a manual plan and writes an audit log entry in one transaction", async () => {
    const db = new FakeDb();
    const result = await applyUserPlanChange(
      {
        uid: "user-new",
        plan: "growth",
        billingProvider: "manual",
        extendDays: 30,
        note: "Local transfer received",
        actor: "admin_api",
        source: "admin_plans",
        eventId: "event-1",
      },
      { db: firestore(db), now: NOW }
    );

    expect(result).toMatchObject({
      ok: true,
      uid: "user-new",
      action: "extend",
      plan: "growth",
      planExpiresAt: NOW + 30 * DAY_MS,
      billingProvider: "manual",
      logId: "1",
      previous: {
        plan: "free",
        effectivePlan: "free",
        planExpiresAt: null,
        billingProvider: "none",
        expired: false,
      },
    });
    expect(db.docs.get("users/user-new")).toEqual({
      plan: "growth",
      planExpiresAt: NOW + 30 * DAY_MS,
      billingProvider: "manual",
      updatedAt: NOW,
    });
    expect(db.docs.get("planAuditLogs/1")).toMatchObject({
      id: "1",
      uid: "user-new",
      action: "extend",
      source: "admin_plans",
      actor: "admin_api",
      note: "Local transfer received",
      eventId: "event-1",
      before: {
        plan: "free",
        effectivePlan: "free",
        planExpiresAt: null,
        billingProvider: "none",
        expired: false,
      },
      after: {
        plan: "growth",
        planExpiresAt: NOW + 30 * DAY_MS,
        billingProvider: "manual",
      },
      createdAt: NOW,
    });
  });

  it("preserves unrelated user fields and derives a change action", async () => {
    const db = new FakeDb();
    const currentExpiry = NOW + 7 * DAY_MS;
    db.docs.set("users/user-2", {
      plan: "growth",
      planExpiresAt: currentExpiry,
      billingProvider: "lemonsqueezy",
      email: "user@example.com",
    });

    const result = await applyUserPlanChange(
      {
        uid: "user-2",
        plan: "pro",
        planExpiresAt: NOW + 40 * DAY_MS,
        billingProvider: "manual",
      },
      { db: firestore(db), now: NOW }
    );

    expect(result).toMatchObject({
      ok: true,
      action: "change",
      plan: "pro",
      planExpiresAt: NOW + 40 * DAY_MS,
    });
    expect(db.docs.get("users/user-2")).toMatchObject({
      plan: "pro",
      planExpiresAt: NOW + 40 * DAY_MS,
      billingProvider: "manual",
      email: "user@example.com",
    });
    expect(db.docs.get("planAuditLogs/1")).toMatchObject({
      before: {
        plan: "growth",
        effectivePlan: "growth",
        planExpiresAt: currentExpiry,
        billingProvider: "lemonsqueezy",
      },
      after: {
        plan: "pro",
        planExpiresAt: NOW + 40 * DAY_MS,
        billingProvider: "manual",
      },
    });
  });

  it("extends the current paid plan from its existing expiry", async () => {
    const db = new FakeDb();
    const currentExpiry = NOW + 12 * DAY_MS;
    db.docs.set("users/user-3", {
      plan: "pro",
      planExpiresAt: currentExpiry,
      billingProvider: "lemonsqueezy",
    });

    const result = await applyUserPlanChange(
      { uid: "user-3", plan: "pro", extendDays: 30 },
      { db: firestore(db), now: NOW }
    );
    expect(result).toMatchObject({
      ok: true,
      action: "extend",
      plan: "pro",
      planExpiresAt: currentExpiry + 30 * DAY_MS,
    });
    // Defaults to "manual" for paid changes when no provider is supplied.
    expect(result.ok && result.billingProvider).toBe("manual");
  });

  it("downgrades to free with cleared expiry and no billing provider write", async () => {
    const db = new FakeDb();
    db.docs.set("users/user-4", {
      plan: "growth",
      planExpiresAt: NOW + DAY_MS,
      billingProvider: "lemonsqueezy",
    });

    const result = await applyUserPlanChange(
      { uid: "user-4", plan: "free", billingProvider: "lemonsqueezy" },
      { db: firestore(db), now: NOW }
    );
    expect(result).toMatchObject({
      ok: true,
      action: "downgrade",
      plan: "free",
      planExpiresAt: null,
      billingProvider: "none",
    });
    expect(db.docs.get("users/user-4")).toMatchObject({
      plan: "free",
      planExpiresAt: null,
      billingProvider: "none",
    });
    expect(db.docs.get("planAuditLogs/1")).toMatchObject({
      action: "downgrade",
      after: { plan: "free", planExpiresAt: null, billingProvider: "none" },
      note: "",
      eventId: null,
    });
  });

  it("rejects invalid input before touching Firestore", async () => {
    const db = firestore(new FakeDb());
    await expect(
      applyUserPlanChange({ uid: "bad/uid", plan: "growth" }, { db, now: NOW })
    ).resolves.toMatchObject({ ok: false, status: 400, code: "invalid_uid" });
    await expect(
      applyUserPlanChange({ uid: "u", plan: "enterprise" as never }, { db, now: NOW })
    ).resolves.toMatchObject({ ok: false, status: 400, code: "invalid_plan" });
    await expect(
      applyUserPlanChange({ uid: "u", plan: "growth", extendDays: 0 }, { db, now: NOW })
    ).resolves.toMatchObject({ ok: false, status: 400, code: "invalid_extend_days" });
    await expect(
      applyUserPlanChange({ uid: "u", plan: "growth", extendDays: 3_651 }, { db, now: NOW })
    ).resolves.toMatchObject({ ok: false, status: 400, code: "invalid_extend_days" });
    await expect(
      applyUserPlanChange({ uid: "u", plan: "growth", extendDays: 1.5 }, { db, now: NOW })
    ).resolves.toMatchObject({ ok: false, status: 400, code: "invalid_extend_days" });
  });

  it("returns 503 when plan storage is unavailable", async () => {
    await expect(
      applyUserPlanChange({ uid: "u", plan: "growth" }, { db: null, now: NOW })
    ).resolves.toMatchObject({ ok: false, status: 503, code: "plan_store_unavailable" });
  });

  it("returns 503 when the Firestore transaction fails", async () => {
    const failing = {
      collection: () => ({
        doc: () => ({ id: "x" }),
      }),
      runTransaction: async () => {
        throw new Error("firestore down");
      },
    } as unknown as Firestore;
    await expect(
      applyUserPlanChange({ uid: "u", plan: "growth" }, { db: failing, now: NOW })
    ).resolves.toMatchObject({ ok: false, status: 503, code: "plan_update_failed" });
  });
});

describe("peekUserPlan", () => {
  it("returns 503 plan_store_unavailable when Firestore is not configured", async () => {
    await expect(peekUserPlan("user-1", { db: null, now: NOW })).resolves.toMatchObject({
      ok: false,
      status: 503,
      code: "plan_store_unavailable",
    });
  });

  it("reports missing user documents without creating them", async () => {
    const db = new FakeDb();
    const result = await peekUserPlan("missing", { db: firestore(db), now: NOW });

    expect(result).toMatchObject({ ok: true, userExists: false });
    if (!result.ok) throw new Error("expected a successful peek");
    expect(result.normalized).toEqual({
      plan: "free",
      storedPlan: "free",
      planExpiresAt: null,
      billingProvider: "none",
      expired: false,
      expiredPlan: null,
    });
    expect(result.snapshot).toMatchObject({
      uid: "missing",
      plan: "free",
      effectivePlan: "free",
      storedPlan: "free",
      planExpiresAt: null,
      billingProvider: "none",
      expired: false,
      configured: true,
    });
    expect(db.docs.has("users/missing")).toBe(false);
  });

  it("resolves active paid plans with their expiry and provider", async () => {
    const db = new FakeDb();
    const expiresAt = NOW + 5 * DAY_MS;
    db.docs.set("users/user-1", {
      plan: "growth",
      planExpiresAt: expiresAt,
      billingProvider: "lemonsqueezy",
    });

    const result = await peekUserPlan("user-1", { db: firestore(db), now: NOW });
    expect(result).toMatchObject({ ok: true, userExists: true });
    if (!result.ok) throw new Error("expected a successful peek");
    expect(result.normalized).toEqual({
      plan: "growth",
      storedPlan: "growth",
      planExpiresAt: expiresAt,
      billingProvider: "lemonsqueezy",
      expired: false,
      expiredPlan: null,
    });
    expect(result.snapshot).toMatchObject({
      uid: "user-1",
      plan: "growth",
      effectivePlan: "growth",
      storedPlan: "growth",
      planExpiresAt: expiresAt,
      billingProvider: "lemonsqueezy",
      expired: false,
      configured: true,
    });
  });

  it("keeps the stored record when a paid plan has expired (no auto-downgrade write)", async () => {
    const db = new FakeDb();
    const expiresAt = NOW - 1_000;
    const original = {
      plan: "pro",
      planExpiresAt: expiresAt,
      billingProvider: "manual",
      displayName: "Keep me",
    };
    db.docs.set("users/user-2", { ...original });

    const result = await peekUserPlan("user-2", { db: firestore(db), now: NOW });
    expect(result).toMatchObject({ ok: true, userExists: true });
    if (!result.ok) throw new Error("expected a successful peek");
    expect(result.normalized).toEqual({
      plan: "free",
      storedPlan: "pro",
      planExpiresAt: expiresAt,
      billingProvider: "manual",
      expired: true,
      expiredPlan: "pro",
    });
    // The document is untouched, unlike readUserPlan which rewrites it.
    expect(db.docs.get("users/user-2")).toEqual(original);
    expect(db.docs.has("planAuditLogs/1")).toBe(false);

    // Reading the same account through readUserPlan still auto-downgrades it,
    // proving peekUserPlan was the read-only path.
    await readUserPlan("user-2", { db: firestore(db), now: NOW });
    expect(db.docs.get("users/user-2")).toMatchObject({
      plan: "free",
      planExpiresAt: null,
      billingProvider: "none",
    });
  });

  it("returns 503 plan_read_failed when the Firestore read throws", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const failing = {
      collection: () => ({
        doc: () => ({
          get: async () => {
            throw new Error("permission denied");
          },
        }),
      }),
    } as unknown as Firestore;

    await expect(
      peekUserPlan("user-1", { db: failing, now: NOW })
    ).resolves.toMatchObject({
      ok: false,
      status: 503,
      code: "plan_read_failed",
    });
    expect(errorSpy).toHaveBeenCalled();
    errorSpy.mockRestore();
  });
});
