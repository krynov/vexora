import { Redis } from "@upstash/redis";
import { formatQuotaWait } from "./quota-format";

export { formatQuotaWait };

/**
 * Free-plan audit quota for a verified account.
 *
 * Five scans, then a strict 24-hour cooldown that starts the moment the fifth
 * scan is charged. The cooldown is deliberately anchored to the last allowed
 * scan (not a rolling window from the first scan), so the message is always
 * "come back in 24 hours" once the limit is hit instead of a confusing partial
 * countdown. The key is the provider's immutable user id, never an email or a
 * browser value.
 *
 * When Upstash Redis is configured the counter is shared across every
 * serverless instance and incremented atomically. Without it an in-memory
 * fallback is used (per instance, documented residual risk).
 */
export const AUDIT_QUOTA_LIMIT = 5;
export const AUDIT_QUOTA_WINDOW_MS = 24 * 60 * 60 * 1_000;
const BLOCK_TTL_SECONDS = Math.ceil(AUDIT_QUOTA_WINDOW_MS / 1_000);
// Keep the counter a little longer than the block so a stale counter can never
// outlive its cooldown and silently deny the next cycle.
const COUNTER_TTL_SECONDS = BLOCK_TTL_SECONDS + 3_600;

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

function denied(retryAfter: number): AuditQuota {
  return {
    allowed: false,
    limit: AUDIT_QUOTA_LIMIT,
    remaining: 0,
    retryAfter: Math.max(1, Math.ceil(retryAfter)),
  };
}

function allowed(remaining: number): AuditQuota {
  return {
    allowed: true,
    limit: AUDIT_QUOTA_LIMIT,
    remaining: Math.max(0, remaining),
    retryAfter: 0,
  };
}

interface MemoryRecord {
  count: number;
  blockedUntil: number;
  expiresAt: number;
}

const memory = new Map<string, MemoryRecord>();

let redisClient: Redis | null | undefined;

function getRedis(): Redis | null {
  if (redisClient !== undefined) return redisClient;
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) {
    redisClient = null;
    return null;
  }
  try {
    redisClient = new Redis({ url, token });
  } catch {
    redisClient = null;
  }
  return redisClient;
}

/** Atomically reserve one scan for this account. */
export async function consumeAuditQuota(uid: string): Promise<AuditQuota> {
  const key = quotaKey(uid);
  const now = Date.now();
  const redis = getRedis();

  if (redis) {
    try {
      const blockedUntil = Number(await redis.get(`${key}:blocked`)) || 0;
      if (blockedUntil > now) {
        return denied((blockedUntil - now) / 1_000);
      }

      // A finished cooldown leaves the old counter behind; start a clean cycle.
      const current = Number(await redis.get(key)) || 0;
      if (current >= AUDIT_QUOTA_LIMIT) {
        await redis.del(key);
      }

      const count = await redis.incr(key);
      if (count === 1) {
        await redis.expire(key, COUNTER_TTL_SECONDS);
      }
      if (count === AUDIT_QUOTA_LIMIT) {
        await redis.set(`${key}:blocked`, now + AUDIT_QUOTA_WINDOW_MS, {
          ex: BLOCK_TTL_SECONDS,
        });
      }
      if (count > AUDIT_QUOTA_LIMIT) {
        // Concurrency safety: a racing request can push the counter past the
        // limit before the block key is visible.
        await redis.set(`${key}:blocked`, now + AUDIT_QUOTA_WINDOW_MS, {
          ex: BLOCK_TTL_SECONDS,
        });
        return denied(BLOCK_TTL_SECONDS);
      }

      return allowed(AUDIT_QUOTA_LIMIT - count);
    } catch {
      // Redis hiccup: fall back to memory rather than failing the request open.
    }
  }

  const record = memory.get(key);
  if (record && record.expiresAt > now) {
    if (record.blockedUntil > now) {
      return denied((record.blockedUntil - now) / 1_000);
    }
    if (record.count >= AUDIT_QUOTA_LIMIT) {
      record.count = 0;
    }
    record.count += 1;
    if (record.count === AUDIT_QUOTA_LIMIT) {
      record.blockedUntil = now + AUDIT_QUOTA_WINDOW_MS;
    }
    record.expiresAt = Math.max(record.expiresAt, now + AUDIT_QUOTA_WINDOW_MS + 3_600_000);
    return allowed(AUDIT_QUOTA_LIMIT - record.count);
  }

  memory.set(key, {
    count: 1,
    blockedUntil: 0,
    expiresAt: now + AUDIT_QUOTA_WINDOW_MS + 3_600_000,
  });
  return allowed(AUDIT_QUOTA_LIMIT - 1);
}
