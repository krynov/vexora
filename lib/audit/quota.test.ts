import { describe, expect, it } from "vitest";
import { DAY_MS } from "@/lib/plans/config";
import {
  AUDIT_QUOTA_LIMIT,
  AUDIT_QUOTA_WINDOW_MS,
  auditQuotaErrorBody,
  auditQuotaHeaders,
  consumeAuditQuota,
  formatQuotaWait,
  peekAuditQuota,
  quotaDayKey,
  quotaKey,
  quotaWindow,
  type AuditQuota,
} from "./quota";

function unique(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

describe("audit quota", () => {
  it("defaults to two free scans per UTC day", () => {
    expect(AUDIT_QUOTA_LIMIT).toBe(2);
    expect(AUDIT_QUOTA_WINDOW_MS).toBe(24 * 60 * 60 * 1_000);
    expect(AUDIT_QUOTA_WINDOW_MS).toBe(DAY_MS);
  });

  it("keys the quota by immutable user id and UTC day", () => {
    expect(quotaKey("abc123")).toBe("audit:quota:abc123");
    const now = Date.UTC(2026, 11, 26, 23, 59, 0);
    expect(quotaDayKey("abc123", now)).toBe("audit:quota:abc123:2026-12-26");
  });

  it("computes a UTC-midnight reset window", () => {
    const now = Date.UTC(2026, 11, 26, 23, 30, 0);
    const window = quotaWindow(now);
    expect(window.dayKey).toBe("2026-12-26");
    const nextMidnight = Date.UTC(2026, 11, 27, 0, 0, 0);
    expect(window.resetAtMs).toBe(nextMidnight);
    expect(window.resetAt).toBe(Math.ceil(nextMidnight / 1_000));
    expect(window.retryAfter).toBe(30 * 60);
  });

  const allowedQuota: AuditQuota = {
    allowed: true,
    plan: "growth",
    limit: 5,
    remaining: 3,
    used: 2,
    retryAfter: 0,
    resetAt: 1_800_000_000,
  };

  it("returns quota headers without Retry-After when a scan is allowed", () => {
    expect(auditQuotaHeaders(allowedQuota)).toEqual({
      "X-Audit-Quota-Limit": "5",
      "X-Audit-Quota-Remaining": "3",
    });
  });

  it("returns reset headers when the quota is exhausted", () => {
    expect(
      auditQuotaHeaders({
        ...allowedQuota,
        allowed: false,
        remaining: 0,
        used: 5,
        retryAfter: 7_200,
        resetAt: 1_800_007_200,
      })
    ).toEqual({
      "X-Audit-Quota-Limit": "5",
      "X-Audit-Quota-Remaining": "0",
      "X-Audit-Quota-Reset": "1800007200",
      "Retry-After": "7200",
    });
  });

  it("builds a structured body with plan, reset and upgrade metadata", () => {
    const resetAt = Math.floor(Date.UTC(2026, 11, 27, 0, 0, 0) / 1_000);
    const body = auditQuotaErrorBody({
      allowed: false,
      plan: "free",
      limit: 2,
      remaining: 0,
      used: 2,
      retryAfter: 3_600,
      resetAt,
    });
    expect(body.code).toBe("audit_quota_exceeded");
    expect(body.plan).toBe("free");
    expect(body.limit).toBe(2);
    expect(body.remaining).toBe(0);
    expect(body.used).toBe(2);
    expect(body.retryAfter).toBe(3_600);
    expect(body.resetAtUnix).toBe(resetAt);
    expect(body.resetAt).toBe("2026-12-27T00:00:00.000Z");
    expect(body.upgradeUrl).toBe("/pricing");
    expect(body.error).toContain("all 2 free audits");
    expect(body.error).toContain("1 hour");
  });

  it("formats the wait in human-friendly units", () => {
    expect(formatQuotaWait(1)).toBe("1 second");
    expect(formatQuotaWait(59)).toBe("59 seconds");
    expect(formatQuotaWait(60)).toBe("1 minute");
    expect(formatQuotaWait(3_600)).toBe("1 hour");
    expect(formatQuotaWait(86_400)).toBe("24 hours");
    expect(formatQuotaWait(86_399)).toBe("24 hours");
    expect(formatQuotaWait(89_000)).toBe("25 hours");
  });
});

describe("consumeAuditQuota plan limits", () => {
  const noon = Date.UTC(2026, 11, 26, 12, 0, 0);
  const nextMidnightSeconds = Math.floor(Date.UTC(2026, 11, 27, 0, 0, 0) / 1_000);

  it.each([
    ["free", 2],
    ["growth", 5],
    ["pro", 8],
  ] as const)("allows exactly %s plan's daily scans then denies with reset", async (plan, limit) => {
    const uid = unique(`quota-${plan}`);
    for (let index = 0; index < limit; index += 1) {
      const result = await consumeAuditQuota(uid, { plan, now: noon });
      expect(result.allowed).toBe(true);
      expect(result.plan).toBe(plan);
      expect(result.limit).toBe(limit);
      expect(result.used).toBe(index + 1);
      expect(result.remaining).toBe(limit - index - 1);
      expect(result.retryAfter).toBe(0);
      expect(result.resetAt).toBe(nextMidnightSeconds);
    }

    const denied = await consumeAuditQuota(uid, { plan, now: noon });
    expect(denied.allowed).toBe(false);
    expect(denied.limit).toBe(limit);
    expect(denied.remaining).toBe(0);
    expect(denied.used).toBe(limit);
    expect(denied.retryAfter).toBe(12 * 60 * 60);
    expect(denied.resetAt).toBe(nextMidnightSeconds);
  });

  it("tracks accounts independently and falls back to free for unknown plans", async () => {
    const a = unique("quota-a");
    const b = unique("quota-b");
    await consumeAuditQuota(a, { plan: "free", now: noon });
    await consumeAuditQuota(a, { plan: "free", now: noon });
    const denied = await consumeAuditQuota(a, { plan: "free", now: noon });
    expect(denied.allowed).toBe(false);

    const fresh = await consumeAuditQuota(b, {
      plan: "unknown" as never,
      now: noon,
    });
    expect(fresh.allowed).toBe(true);
    expect(fresh.plan).toBe("free");
    expect(fresh.limit).toBe(2);
    expect(fresh.remaining).toBe(1);
  });

  it("resets on the next UTC day", async () => {
    const uid = unique("quota-day");
    await consumeAuditQuota(uid, { plan: "free", now: noon });
    await consumeAuditQuota(uid, { plan: "free", now: noon });
    const sameDay = await consumeAuditQuota(uid, { plan: "free", now: noon + 60_000 });
    expect(sameDay.allowed).toBe(false);

    const nextDay = Date.UTC(2026, 11, 27, 0, 0, 1);
    const reset = await consumeAuditQuota(uid, { plan: "free", now: nextDay });
    expect(reset.allowed).toBe(true);
    expect(reset.remaining).toBe(1);
    expect(reset.resetAt).toBe(
      Math.floor(Date.UTC(2026, 11, 28, 0, 0, 0) / 1_000)
    );
  });
});

describe("peekAuditQuota", () => {
  const noon = Date.UTC(2026, 11, 26, 12, 0, 0);
  const nextDay = Date.UTC(2026, 11, 27, 0, 0, 1);

  it("reports zero for a fresh account and for an empty uid", async () => {
    expect(await peekAuditQuota(unique("peek-fresh"), noon)).toEqual({
      used: 0,
      backend: "memory",
    });
    expect(await peekAuditQuota("", noon)).toEqual({ used: 0, backend: "memory" });
  });

  it("reads today's usage without consuming any quota", async () => {
    const uid = unique("peek-used");
    await consumeAuditQuota(uid, { plan: "growth", now: noon });
    await consumeAuditQuota(uid, { plan: "growth", now: noon });

    const first = await peekAuditQuota(uid, noon);
    const second = await peekAuditQuota(uid, noon);
    expect(first).toEqual({ used: 2, backend: "memory" });
    expect(second).toEqual(first);

    // Still only two consumed: the next scan is the third of Standard's five.
    const third = await consumeAuditQuota(uid, { plan: "growth", now: noon });
    expect(third.allowed).toBe(true);
    expect(third.used).toBe(3);
    expect(third.remaining).toBe(2);
    expect(await peekAuditQuota(uid, noon)).toEqual({ used: 3, backend: "memory" });
  });

  it("reports raw usage that has exceeded the current plan limit", async () => {
    const uid = unique("peek-over");
    for (let index = 0; index < 4; index += 1) {
      await consumeAuditQuota(uid, { plan: "growth", now: noon });
    }
    const denied = await consumeAuditQuota(uid, { plan: "free", now: noon });
    expect(denied.allowed).toBe(false);
    // consumeAuditQuota clamps its reported usage to the limit; peek does not.
    expect(denied.used).toBe(2);
    expect(await peekAuditQuota(uid, noon)).toEqual({ used: 5, backend: "memory" });
  });

  it("resets with the UTC day", async () => {
    const uid = unique("peek-day");
    await consumeAuditQuota(uid, { plan: "free", now: noon });
    expect(await peekAuditQuota(uid, noon)).toEqual({ used: 1, backend: "memory" });
    expect(await peekAuditQuota(uid, nextDay)).toEqual({ used: 0, backend: "memory" });
  });
});
