import { describe, expect, it } from "vitest";
import type { PlanAuditLog } from "./audit-log";
import {
  EMPTY_AUDIT_FILTERS,
  auditLogFilterOptions,
  countActiveAuditFilters,
  filterPlanAuditLogs,
  hasActiveAuditFilters,
  normaliseAuditDay,
  normaliseAuditLogFilters,
  type AuditLogFilters,
} from "./audit-filters";

type LogOverrides = {
  id?: string;
  uid?: string;
  action?: string;
  source?: string;
  actor?: string;
  note?: string;
  ticketRef?: string | null;
  eventId?: string | null;
  createdAt?: number;
  before?: Partial<PlanAuditLog["before"]>;
  after?: Partial<PlanAuditLog["after"]>;
};

function makeLog(overrides: LogOverrides = {}): PlanAuditLog {
  const { before, after, ...rest } = overrides;
  return {
    id: "log-1",
    uid: "user-alpha",
    action: "assign",
    source: "admin_plans",
    actor: "admin_session",
    note: "Bank transfer confirmed",
    ticketRef: "VX-ABC123",
    eventId: null,
    ...rest,
    before: {
      plan: "free",
      effectivePlan: "free",
      planExpiresAt: null,
      billingProvider: "none",
      expired: false,
      ...before,
    },
    after: {
      plan: "growth",
      planExpiresAt: Date.UTC(2026, 11, 31),
      billingProvider: "manual",
      ...after,
    },
    createdAt: rest.createdAt ?? Date.UTC(2026, 11, 20, 10, 0, 0),
  };
}

// Deliberately kept in this order so filter results prove order preservation.
const LOGS: PlanAuditLog[] = [
  makeLog(), // 2026-12-20, assign Standard, user-alpha, admin_plans
  makeLog({
    id: "log-2",
    uid: "user-beta",
    action: "webhook",
    source: "lemonsqueezy_webhook",
    actor: "lemonsqueezy",
    note: "order_123 paid",
    ticketRef: null,
    eventId: "evt-9",
    before: {
      plan: "growth",
      effectivePlan: "growth",
      planExpiresAt: Date.UTC(2026, 11, 25),
      billingProvider: "manual",
    },
    after: {
      plan: "pro",
      billingProvider: "lemonsqueezy",
    },
    createdAt: Date.UTC(2026, 11, 22, 23, 30, 0),
  }),
  makeLog({
    id: "log-3",
    uid: "user-gamma",
    action: "downgrade",
    source: "webhook_reconcile",
    actor: "system",
    note: "",
    ticketRef: null,
    before: {
      plan: "pro",
      effectivePlan: "pro",
      planExpiresAt: Date.UTC(2026, 11, 24),
      billingProvider: "lemonsqueezy",
    },
    after: { plan: "free", planExpiresAt: null, billingProvider: "none" },
    createdAt: Date.UTC(2026, 11, 25, 0, 0, 0),
  }),
  makeLog({
    id: "log-4",
    uid: "user-delta",
    action: "assign",
    source: "admin_plans",
    actor: "admin_api",
    note: "Manual grant",
    ticketRef: null,
    before: {
      plan: "pro",
      effectivePlan: "free",
      planExpiresAt: Date.UTC(2026, 11, 19),
      billingProvider: "lemonsqueezy",
      expired: true,
    },
    after: {
      plan: "growth",
      billingProvider: "manual",
    },
    createdAt: Date.UTC(2026, 11, 21, 0, 0, 0),
  }),
];

function ids(logs: PlanAuditLog[]): string[] {
  return logs.map((log) => log.id);
}

describe("normaliseAuditDay", () => {
  it("accepts real UTC calendar days in YYYY-MM-DD form", () => {
    expect(normaliseAuditDay("2026-12-26")).toBe("2026-12-26");
    expect(normaliseAuditDay(" 2026-12-26 ")).toBe("2026-12-26");
    expect(normaliseAuditDay("2024-02-29")).toBe("2024-02-29");
  });

  it.each([
    "2026-2-6",
    "2026-02-30",
    "2026-13-01",
    "2026-00-10",
    "2026-12-26T00:00:00Z",
    "not-a-day",
    "",
    "   ",
    20261226,
    null,
    undefined,
  ])("rejects %j", (value) => {
    expect(normaliseAuditDay(value)).toBe("");
  });
});

describe("normaliseAuditLogFilters", () => {
  it("normalises casing, whitespace and invalid values", () => {
    expect(
      normaliseAuditLogFilters({
        query: "  bank  ",
        action: " ASSIGN ",
        plan: " PRO ",
        source: " LemonSqueezy_Webhook ",
        from: "2026-12-20",
        to: "2026-02-30",
      })
    ).toEqual({
      query: "bank",
      action: "assign",
      plan: "pro",
      source: "lemonsqueezy_webhook",
      from: "2026-12-20",
      to: "",
    });
  });

  it("rejects unknown plans and truncates over-long text", () => {
    const normalised = normaliseAuditLogFilters({
      query: "q".repeat(250),
      action: "A".repeat(60),
      plan: "enterprise",
      source: "S".repeat(120),
      from: 123,
      to: null,
      extra: "ignored",
    } as unknown as Partial<Record<keyof AuditLogFilters, unknown>>);

    expect(normalised.plan).toBe("");
    expect(normalised.query).toHaveLength(200);
    expect(normalised.action).toHaveLength(40);
    expect(normalised.action).toBe("a".repeat(40));
    expect(normalised.source).toHaveLength(80);
    expect(normalised.from).toBe("");
    expect(normalised.to).toBe("");
    expect(normalised).not.toHaveProperty("extra");
  });

  it("returns the empty filters for null, undefined and non-objects", () => {
    expect(normaliseAuditLogFilters(null)).toEqual(EMPTY_AUDIT_FILTERS);
    expect(normaliseAuditLogFilters(undefined)).toEqual(EMPTY_AUDIT_FILTERS);
    expect(normaliseAuditLogFilters("nope" as never)).toEqual(EMPTY_AUDIT_FILTERS);
  });
});

describe("active filter counts", () => {
  it("reports no active filters for empty or whitespace-only input", () => {
    expect(hasActiveAuditFilters(EMPTY_AUDIT_FILTERS)).toBe(false);
    expect(countActiveAuditFilters(EMPTY_AUDIT_FILTERS)).toBe(0);
    expect(
      countActiveAuditFilters({
        ...EMPTY_AUDIT_FILTERS,
        query: "   ",
        from: "2026-02-30",
      })
    ).toBe(0);
  });

  it("counts each individual control", () => {
    expect(
      countActiveAuditFilters({ ...EMPTY_AUDIT_FILTERS, query: "x" })
    ).toBe(1);
    expect(
      countActiveAuditFilters({ ...EMPTY_AUDIT_FILTERS, action: "assign" })
    ).toBe(1);
    expect(
      countActiveAuditFilters({ ...EMPTY_AUDIT_FILTERS, plan: "growth" })
    ).toBe(1);
    expect(
      countActiveAuditFilters({ ...EMPTY_AUDIT_FILTERS, source: "admin_plans" })
    ).toBe(1);
    expect(
      countActiveAuditFilters({ ...EMPTY_AUDIT_FILTERS, from: "2026-12-20" })
    ).toBe(1);
    expect(countActiveAuditFilters({ ...EMPTY_AUDIT_FILTERS, to: "2026-12-20" })).toBe(1);

    const all: AuditLogFilters = {
      query: "bank",
      action: "assign",
      plan: "growth",
      source: "admin_plans",
      from: "2026-12-20",
      to: "2026-12-21",
    };
    expect(countActiveAuditFilters(all)).toBe(6);
    expect(hasActiveAuditFilters(all)).toBe(true);
  });
});

describe("filterPlanAuditLogs", () => {
  it("returns a copy of every log when no filters are active", () => {
    const result = filterPlanAuditLogs(LOGS, EMPTY_AUDIT_FILTERS);
    expect(result).toEqual(LOGS);
    expect(result).not.toBe(LOGS);
    expect(result[0]).toBe(LOGS[0]);

    expect(filterPlanAuditLogs(LOGS, null)).toEqual(LOGS);
    expect(filterPlanAuditLogs(LOGS, undefined)).toEqual(LOGS);
    expect(
      filterPlanAuditLogs(LOGS, { ...EMPTY_AUDIT_FILTERS, plan: "enterprise" as never })
    ).toEqual(LOGS);
  });

  it("matches free-text tokens across ids, users, actions, sources, actors, notes and refs", () => {
    expect(ids(filterPlanAuditLogs(LOGS, { query: "bank" }))).toEqual(["log-1"]);
    expect(ids(filterPlanAuditLogs(LOGS, { query: "ALPHA" }))).toEqual(["log-1"]);
    expect(ids(filterPlanAuditLogs(LOGS, { query: "vx-abc123" }))).toEqual(["log-1"]);
    expect(ids(filterPlanAuditLogs(LOGS, { query: "log-3" }))).toEqual(["log-3"]);
    expect(ids(filterPlanAuditLogs(LOGS, { query: "lemonsqueezy" }))).toEqual([
      "log-2",
      "log-3",
      "log-4",
    ]);
    expect(ids(filterPlanAuditLogs(LOGS, { query: "evt-9" }))).toEqual(["log-2"]);
    expect(ids(filterPlanAuditLogs(LOGS, { query: "system" }))).toEqual(["log-3"]);
    expect(ids(filterPlanAuditLogs(LOGS, { query: "webhook_reconcile" }))).toEqual([
      "log-3",
    ]);
  });

  it("requires every whitespace-separated token to match", () => {
    expect(ids(filterPlanAuditLogs(LOGS, { query: "BANK transfer" }))).toEqual([
      "log-1",
    ]);
    expect(ids(filterPlanAuditLogs(LOGS, { query: "manual admin" }))).toEqual([
      "log-1",
      "log-4",
    ]);
    expect(ids(filterPlanAuditLogs(LOGS, { query: "bank manual" }))).toEqual([
      "log-1",
    ]);
    expect(filterPlanAuditLogs(LOGS, { query: "bank lemonsqueezy" })).toEqual([]);
    expect(filterPlanAuditLogs(LOGS, { query: "nothing-matches" })).toEqual([]);
  });

  it("filters by exact action and source, ignoring case", () => {
    expect(ids(filterPlanAuditLogs(LOGS, { action: "assign" }))).toEqual([
      "log-1",
      "log-4",
    ]);
    expect(ids(filterPlanAuditLogs(LOGS, { action: " ASSIGN " }))).toEqual([
      "log-1",
      "log-4",
    ]);
    expect(ids(filterPlanAuditLogs(LOGS, { action: "webhook" }))).toEqual(["log-2"]);
    expect(filterPlanAuditLogs(LOGS, { action: "ass" })).toEqual([]);

    expect(ids(filterPlanAuditLogs(LOGS, { source: "admin_plans" }))).toEqual([
      "log-1",
      "log-4",
    ]);
    expect(
      ids(filterPlanAuditLogs(LOGS, { source: " LEMONSQUEEZY_WEBHOOK " }))
    ).toEqual(["log-2"]);
    expect(filterPlanAuditLogs(LOGS, { source: "lemon" })).toEqual([]);
  });

  it("matches a plan in the after plan, stored before plan or effective before plan", () => {
    expect(ids(filterPlanAuditLogs(LOGS, { plan: "pro" }))).toEqual([
      "log-2",
      "log-3",
      "log-4",
    ]);
    expect(ids(filterPlanAuditLogs(LOGS, { plan: "growth" }))).toEqual([
      "log-1",
      "log-2",
      "log-4",
    ]);
    expect(ids(filterPlanAuditLogs(LOGS, { plan: "free" }))).toEqual([
      "log-1",
      "log-3",
      "log-4",
    ]);
  });

  it("filters inclusively by UTC calendar day", () => {
    expect(ids(filterPlanAuditLogs(LOGS, { from: "2026-12-22" }))).toEqual([
      "log-2",
      "log-3",
    ]);
    expect(ids(filterPlanAuditLogs(LOGS, { to: "2026-12-21" }))).toEqual([
      "log-1",
      "log-4",
    ]);
    expect(
      ids(
        filterPlanAuditLogs(LOGS, { from: "2026-12-21", to: "2026-12-22" })
      )
    ).toEqual(["log-2", "log-4"]);
    expect(
      filterPlanAuditLogs(LOGS, { from: "2026-12-25", to: "2026-12-20" })
    ).toEqual([]);
    expect(
      ids(
        filterPlanAuditLogs(LOGS, { from: "2026-12-20", to: "2026-12-20" })
      )
    ).toEqual(["log-1"]);
  });

  it("combines filters with AND semantics and preserves order", () => {
    expect(
      ids(filterPlanAuditLogs(LOGS, { action: "assign", plan: "pro" }))
    ).toEqual(["log-4"]);
    expect(
      ids(
        filterPlanAuditLogs(LOGS, {
          query: "manual",
          plan: "growth",
          source: "admin_plans",
        })
      )
    ).toEqual(["log-1", "log-4"]);
    expect(
      ids(
        filterPlanAuditLogs(LOGS, {
          from: "2026-12-21",
          to: "2026-12-23",
          action: "webhook",
          query: "order_123",
        })
      )
    ).toEqual(["log-2"]);
  });

  it("does not mutate the input logs", () => {
    const snapshot = JSON.stringify(LOGS);
    filterPlanAuditLogs(LOGS, { query: "bank", plan: "growth" });
    expect(JSON.stringify(LOGS)).toBe(snapshot);
  });
});

describe("auditLogFilterOptions", () => {
  it("lists distinct lower-case actions and sources in sorted order", () => {
    const withVariants = [
      ...LOGS,
      makeLog({ id: "log-5", action: "Assign", source: " Admin_Plans " }),
      makeLog({ id: "log-6", action: "  ", source: "" }),
    ];
    expect(auditLogFilterOptions(LOGS)).toEqual({
      actions: ["assign", "downgrade", "webhook"],
      sources: ["admin_plans", "lemonsqueezy_webhook", "webhook_reconcile"],
    });
    expect(auditLogFilterOptions(withVariants)).toEqual(auditLogFilterOptions(LOGS));
    expect(auditLogFilterOptions([])).toEqual({ actions: [], sources: [] });
  });
});
