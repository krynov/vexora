import { rateLimit } from "@/lib/audit/guard";

/**
 * Free-plan audit quota for a verified account.
 *
 * Five scans per rolling 24 hours. The key is the provider's immutable user id,
 * never an email address or browser value, so a user cannot reset the counter
 * by editing localStorage or signing in from a new tab. When Upstash Redis is
 * configured the counter is shared across every serverless instance; without
 * it the in-memory fallback is per instance (documented residual risk).
 */
export const AUDIT_QUOTA_LIMIT = 5;
export const AUDIT_QUOTA_WINDOW_MS = 24 * 60 * 60 * 1_000;

export interface AuditQuota {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfter: number;
}

export function quotaKey(uid: string): string {
  return `audit:quota:${uid}`;
}

export function auditQuotaHeaders(quota: AuditQuota): Record<string, string> {
  const headers: Record<string, string> = {
    "X-Audit-Quota-Limit": String(quota.limit),
    "X-Audit-Quota-Remaining": String(Math.max(0, quota.remaining)),
  };
  if (!quota.allowed && quota.retryAfter > 0) {
    headers["X-Audit-Quota-Reset"] = String(quota.retryAfter);
    headers["Retry-After"] = String(quota.retryAfter);
  }
  return headers;
}

export function formatQuotaWait(seconds: number): string {
  const safe = Math.max(1, Math.ceil(seconds));
  if (safe >= 3_600) {
    const hours = Math.ceil(safe / 3_600);
    return `${hours} hour${hours === 1 ? "" : "s"}`;
  }
  if (safe >= 60) {
    const minutes = Math.ceil(safe / 60);
    return `${minutes} minute${minutes === 1 ? "" : "s"}`;
  }
  return `${safe} second${safe === 1 ? "" : "s"}`;
}

/** Atomically reserve one scan for this account. */
export async function consumeAuditQuota(uid: string): Promise<AuditQuota> {
  const result = await rateLimit(quotaKey(uid), AUDIT_QUOTA_LIMIT, AUDIT_QUOTA_WINDOW_MS);
  return {
    allowed: result.allowed,
    limit: AUDIT_QUOTA_LIMIT,
    remaining: Math.max(0, result.remaining),
    retryAfter: Math.max(0, result.retryAfter),
  };
}
