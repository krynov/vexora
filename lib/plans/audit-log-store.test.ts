import type { Firestore } from "firebase-admin/firestore";
import { describe, expect, it, vi } from "vitest";
import { listPlanAuditLogs } from "./audit-log-store";

const CREATED_AT = Date.UTC(2026, 11, 20, 10, 0, 0);

function logDoc(uid: string, createdAt: number) {
  return {
    uid,
    action: "assign",
    source: "admin_plans",
    actor: "admin_api",
    note: "",
    ticketRef: null,
    eventId: null,
    before: {
      plan: "free",
      effectivePlan: "free",
      planExpiresAt: null,
      billingProvider: "none",
      expired: false,
    },
    after: { plan: "growth", planExpiresAt: createdAt + 1_000, billingProvider: "manual" },
    createdAt,
  };
}

function fakeDb(docs: Array<{ id: string; data: unknown }>) {
  const calls: { orderBy?: unknown[]; limit?: number } = {};
  const query = {
    orderBy(...args: unknown[]) {
      calls.orderBy = args;
      return query;
    },
    limit(value: number) {
      calls.limit = value;
      return query;
    },
    async get() {
      return { docs: docs.map((doc) => ({ id: doc.id, data: () => doc.data })) };
    },
  };
  return {
    calls,
    db: {
      collection(name: string) {
        expect(name).toBe("planAuditLogs");
        return query;
      },
    } as unknown as Firestore,
  };
}

describe("listPlanAuditLogs", () => {
  it("queries newest-first with the clamped limit and sorts newest-first", async () => {
    const { db, calls } = fakeDb([
      { id: "older", data: logDoc("user-older", CREATED_AT) },
      { id: "newer", data: logDoc("user-newer", CREATED_AT + 5_000) },
      { id: "broken", data: { uid: "bad/uid" } },
    ]);

    const result = await listPlanAuditLogs({ db, limit: 10 });

    expect(calls.orderBy).toEqual(["createdAt", "desc"]);
    expect(calls.limit).toBe(10);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.logs.map((log) => log.id)).toEqual(["newer", "older"]);
    }
  });

  it("returns a 503 when Firestore isn't configured", async () => {
    const result = await listPlanAuditLogs({ db: null });
    expect(result).toMatchObject({
      ok: false,
      status: 503,
      code: "plan_store_unavailable",
    });
  });

  it("returns a generic 503 when the Firestore query fails", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const db = {
      collection() {
        return {
          orderBy() {
            return this;
          },
          limit() {
            return this;
          },
          async get() {
            throw new Error("firestore exploded: internal detail");
          },
        };
      },
    } as unknown as Firestore;

    const result = await listPlanAuditLogs({ db });
    expect(result).toMatchObject({
      ok: false,
      status: 503,
      code: "audit_log_unavailable",
    });
    if (!result.ok) expect(result.error).not.toContain("firestore exploded");
    errorSpy.mockRestore();
  });
});
