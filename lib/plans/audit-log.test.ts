import { describe, expect, it } from "vitest";
import {
  PLAN_AUDIT_LOG_DEFAULT_LIMIT,
  PLAN_AUDIT_LOG_MAX_LIMIT,
  clampPlanAuditLogLimit,
  parsePlanAuditLog,
} from "./audit-log";

const CREATED_AT = Date.UTC(2026, 11, 20, 10, 0, 0);

const valid = {
  uid: "user-1",
  action: "extend",
  source: "admin_plans",
  actor: "admin_session",
  note: "Local transfer received",
  ticketRef: "vx-fa6d97",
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
    planExpiresAt: CREATED_AT + 86_400_000,
    billingProvider: "manual",
  },
  createdAt: CREATED_AT,
};

describe("parsePlanAuditLog", () => {
  it("parses a complete audit-log document", () => {
    expect(parsePlanAuditLog("log-1", valid)).toEqual({
      id: "log-1",
      uid: "user-1",
      action: "extend",
      source: "admin_plans",
      actor: "admin_session",
      note: "Local transfer received",
      ticketRef: "VX-FA6D97",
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
        planExpiresAt: CREATED_AT + 86_400_000,
        billingProvider: "manual",
      },
      createdAt: CREATED_AT,
    });
  });

  it("accepts Firestore-style timestamps and drops malformed ticket refs", () => {
    const parsed = parsePlanAuditLog("log-2", {
      ...valid,
      ticketRef: "not-a-ticket",
      createdAt: { toMillis: () => CREATED_AT },
    });
    expect(parsed).toMatchObject({
      id: "log-2",
      ticketRef: null,
      createdAt: CREATED_AT,
    });
  });

  it("rejects malformed documents", () => {
    expect(parsePlanAuditLog("", valid)).toBeNull();
    expect(parsePlanAuditLog("log-1", null)).toBeNull();
    expect(parsePlanAuditLog("log-1", [])).toBeNull();
    expect(parsePlanAuditLog("log-1", { ...valid, uid: "" })).toBeNull();
    expect(parsePlanAuditLog("log-1", { ...valid, uid: "bad/uid" })).toBeNull();
    expect(parsePlanAuditLog("log-1", { ...valid, createdAt: "yesterday" })).toBeNull();
    expect(parsePlanAuditLog("log-1", { ...valid, before: null })).toBeNull();
    expect(parsePlanAuditLog("log-1", { ...valid, after: "nope" })).toBeNull();
  });
});

describe("clampPlanAuditLogLimit", () => {
  it("defaults, clamps and normalises the limit", () => {
    expect(clampPlanAuditLogLimit(undefined)).toBe(PLAN_AUDIT_LOG_DEFAULT_LIMIT);
    expect(clampPlanAuditLogLimit(Number.NaN)).toBe(PLAN_AUDIT_LOG_DEFAULT_LIMIT);
    expect(clampPlanAuditLogLimit(10)).toBe(10);
    expect(clampPlanAuditLogLimit(12.9)).toBe(12);
    expect(clampPlanAuditLogLimit(0)).toBe(1);
    expect(clampPlanAuditLogLimit(10_000)).toBe(PLAN_AUDIT_LOG_MAX_LIMIT);
  });
});
