import { describe, expect, it } from "vitest";
import {
  AUDIT_QUOTA_LIMIT,
  AUDIT_QUOTA_WINDOW_MS,
  auditQuotaHeaders,
  formatQuotaWait,
  quotaKey,
} from "./quota";

describe("audit quota", () => {
  it("uses a strict 24-hour cooldown after five scans per account", () => {
    expect(AUDIT_QUOTA_LIMIT).toBe(5);
    expect(AUDIT_QUOTA_WINDOW_MS).toBe(24 * 60 * 60 * 1_000);
  });

  it("keys the quota by immutable user id", () => {
    expect(quotaKey("abc123")).toBe("audit:quota:abc123");
  });

  it("returns quota headers without Retry-After when a scan is allowed", () => {
    expect(
      auditQuotaHeaders({ allowed: true, limit: 5, remaining: 3, retryAfter: 0 })
    ).toEqual({
      "X-Audit-Quota-Limit": "5",
      "X-Audit-Quota-Remaining": "3",
    });
  });

  it("returns reset headers when the quota is exhausted", () => {
    expect(
      auditQuotaHeaders({ allowed: false, limit: 5, remaining: 0, retryAfter: 7200 })
    ).toEqual({
      "X-Audit-Quota-Limit": "5",
      "X-Audit-Quota-Remaining": "0",
      "X-Audit-Quota-Reset": "7200",
      "Retry-After": "7200",
    });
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
