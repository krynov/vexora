import { Redis } from "@upstash/redis";
import {
  dailyAuditLimit,
  DAY_MS,
  normalizePlanId,
  type PlanId,
} from "@/lib/plans/config";
import { formatQuotaWait } from "./quota-format";

export { formatQuotaWait };

/**
 * Daily audit quota for a verified account.
 *
 * Limits are plan-based: free 2/day, growth 5/day, pro 8/day. The counter is
 * keyed by the provider's immutable user id and the current UTC day, so web
 * audits, battle scans and Developer API scans share one daily allowance and
 * reset cleanly at 00:00 UTC. The reset timestamp is returned in headers and
 * structured 402 bodies.
 *
 * When Upstash Redis is configured the counter is shared across every
 * serverless instance and incremented atomically. Without it an in-memory
 * fallback is used (per instance, documented residual risk).
 */

/** Default (free-plan) daily limit kept as a convenience export. */
export const AUDIT_QUOTA_LIMIT = dailyAuditLimit("free");
export const AUDIT_QUOTA_WINDOW_MS = DAY_MS;
const QUOTA_BUFFER_SECONDS = 3_600;

export interface AuditQuota {
  allowed: boolean;
  plan: PlanId;
  limit: number;
  remaining: number;
  used: number;
  /** Seconds until the next UTC-day reset; positive on denial, 0 when allowed. */
  retryAfter: number;
  /** Unix timestamp in seconds when the daily quota resets. */
  resetAt: number;
}

export function quotaKey(uid: string): string {
  return `audit:quota:${uid}`;
}

export function quotaDayKey(uid: string, now: number): string {
  return `${quotaKey(uid)}:${new Date(now).toISOString().slice(0, 10)}`;
}

export function quotaWindow(now: number): {
  dayKey: string;
  resetAtMs: number;
  resetAt: number;
  retryAfter: number;
} {
  const date = new Date(now);
  const resetAtMs = Date.UTC(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate() + 1
  );
  return {
    dayKey: date.toISOString().slice(0, 10),
    resetAtMs,
    resetAt: Math.ceil(resetAtMs / 1_000),
    retryAfter: Math.max(1, Math.ceil((resetAtMs - now) / 1_000)),
  };
}

export function auditQuotaHeaders(quota: AuditQuota): Record<string, string> {
  const headers: Record<string, string> = {
    "X-Audit-Quota-Limit": String(quota.limit),
    "X-Audit-Quota-Remaining": String(Math.max(0, quota.remaining)),
  };
  if (!quota.allowed) {
    headers["X-Audit-Quota-Reset"] = String(quota.resetAt);
    headers["Retry-After"] = String(Math.max(1, quota.retryAfter));
  }
  return headers;
}

export interface AuditQuotaErrorBody {
  error: string;
  code: "audit_quota_exceeded";
  plan: PlanId;
  limit: number;
  remaining: 0;
  used: number;
  retryAfter: number;
  resetAt: string;
  resetAtUnix: number;
  upgradeUrl: "/pricing";
  [key: string]: string | number;
}

/** Structured body returned with 402 when the daily audit allowance is spent. */
export function auditQuotaErrorBody(quota: AuditQuota): AuditQuotaErrorBody {
  const resetIso = new Date(quota.resetAt * 1_000).toISOString();
  return {
    error: `You've used all ${quota.limit} ${quota.plan} audits for today. Your quota resets at ${resetIso} (in ${formatQuotaWait(
      quota.retryAfter
    )}).`,
    code: "audit_quota_exceeded",
    plan: quota.plan,
    limit: quota.limit,
    remaining: 0,
    used: quota.used,
    retryAfter: quota.retryAfter,
    resetAt: resetIso,
    resetAtUnix: quota.resetAt,
    upgradeUrl: "/pricing",
  };
}

function result(
  plan: PlanId,
  limit: number,
  count: number,
  resetAt: number,
  now: number
): AuditQuota {
  const allowed = count <= limit;
  const window = quotaWindow(now);
  return {
    allowed,
    plan,
    limit,
    remaining: allowed ? Math.max(0, limit - count) : 0,
    used: Math.min(Math.max(0, count), limit),
    retryAfter: allowed ? 0 : window.retryAfter,
    resetAt,
  };
}

interface MemoryRecord {
  count: number;
  resetAtMs: number;
}

const memory = new Map<string, MemoryRecord>();
const MEMORY_SOFT_LIMIT = 5_000;

function pruneMemory(now: number): void {
  if (memory.size <= MEMORY_SOFT_LIMIT) return;
  for (const [key, record] of memory) {
    if (record.resetAtMs <= now) memory.delete(key);
  }
  if (memory.size <= MEMORY_SOFT_LIMIT) return;
  const excess = memory.size - MEMORY_SOFT_LIMIT + 500;
  let removed = 0;
  for (const key of memory.keys()) {
    memory.delete(key);
    removed += 1;
    if (removed >= excess) break;
  }
}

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

export interface AuditQuotaOptions {
  plan?: PlanId;
  now?: number;
}

/**
 * Atomically reserve one audit for this account and plan. The plan is resolved
 * by the caller from Firestore (auto-downgrading expired paid plans).
 */
export async function consumeAuditQuota(
  uid: string,
  planOrOptions: PlanId | AuditQuotaOptions = "free",
  nowArg?: number
): Promise<AuditQuota> {
  const options: AuditQuotaOptions =
    typeof planOrOptions === "string"
      ? { plan: planOrOptions, now: nowArg }
      : planOrOptions;
  const plan = normalizePlanId(options.plan);
  const limit = dailyAuditLimit(plan);
  const now = options.now ?? Date.now();
  const window = quotaWindow(now);
  const key = quotaDayKey(uid, now);
  const redis = getRedis();

  if (redis) {
    try {
      const count = Number(await redis.incr(key));
      if (count === 1) {
        const ttl = Math.max(60, Math.ceil((window.resetAtMs - now) / 1_000) + QUOTA_BUFFER_SECONDS);
        await redis.expire(key, ttl);
      }
      return result(plan, limit, count, window.resetAt, now);
    } catch {
      // Redis hiccup: fall back to memory rather than failing the request open.
    }
  }

  const existing = memory.get(key);
  const record =
    existing && existing.resetAtMs > now
      ? existing
      : { count: 0, resetAtMs: window.resetAtMs };
  record.count += 1;
  pruneMemory(now);
  memory.set(key, record);
  return result(plan, limit, record.count, window.resetAt, now);
}

export interface AuditQuotaPeek {
  /** Raw audits recorded today (may exceed the current plan limit). */
  used: number;
  /** `redis` when the shared counter answered, otherwise the memory fallback. */
  backend: "redis" | "memory";
}

/**
 * Read-only view of today's shared audit usage for an account. Never
 * increments or reserves anything; falls back to the in-memory counter when
 * Upstash Redis is unconfigured or unreachable (matching `consumeAuditQuota`).
 */
export async function peekAuditQuota(
  uid: string,
  now: number = Date.now()
): Promise<AuditQuotaPeek> {
  if (!uid) return { used: 0, backend: "memory" };
  const key = quotaDayKey(uid, now);
  const redis = getRedis();

  if (redis) {
    try {
      const raw = await redis.get(key);
      const count = typeof raw === "number" ? raw : Number(raw);
      return {
        used: Number.isFinite(count) && count > 0 ? Math.trunc(count) : 0,
        backend: "redis",
      };
    } catch {
      // Redis hiccup: report the local fallback counter instead of failing.
    }
  }

  const record = memory.get(key);
  const used =
    record && record.resetAtMs > now && Number.isFinite(record.count)
      ? Math.max(0, Math.trunc(record.count))
      : 0;
  return { used, backend: "memory" };
}
