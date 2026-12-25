import { createHash } from "node:crypto";
import { Redis } from "@upstash/redis";
import {
  apiRateLimitForPlan,
  dailyAuditLimit,
  normalizePlanId,
  type PlanId,
} from "@/lib/plans/config";

/**
 * Rate limits for the developer API.
 *
 * The public API is authenticated with an API key rather than a browser
 * session, so it has its own limiter:
 *
 * - Per API key: plan-based requests per 60s burst window (free 10/min,
 *   growth 30/min, pro 60/min). The daily audit allowance (2/5/8) is enforced
 *   separately by the shared per-account audit quota on POST /api/v1/audits.
 * - Per IP fallback: 30 requests per 60s for calls that have no valid API key
 *   (missing/invalid/revoked keys) and for the session-authenticated key
 *   management endpoints (`/api/v1/keys`). This slows down key guessing and
 *   stops unauthenticated abuse.
 *
 * Upstash Redis is shared across serverless instances; without it a
 * per-instance memory counter is used. The same `UPSTASH_REDIS_REST_URL` /
 * `UPSTASH_REDIS_REST_TOKEN` pair as the audit quota is used, so an existing
 * Upstash Redis database (for example `vexora-redis`) is reused automatically.
 *
 * TODO(production): set `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`
 * in Vercel. The in-memory fallback is per serverless instance, so cold
 * instances can reset a bucket and each instance has its own budget.
 */

/** Highest plan burst limit; use `apiRateLimitForPlan(plan)` for enforcement. */
export const API_RATE_LIMIT = apiRateLimitForPlan("pro");
export const API_RATE_WINDOW_SECONDS = 60;
/** Highest plan daily audit limit (legacy export); enforcement shares quota.ts. */
export const API_DAILY_LIMIT = dailyAuditLimit("pro");
export const API_DAILY_WINDOW_SECONDS = 86_400;
export const API_IP_RATE_LIMIT = 30;
export const API_IP_WINDOW_SECONDS = 60;

export interface ApiRateLimit {
  /** Whether this request is within the budget. */
  allowed: boolean;
  /** Requests allowed in the current window. */
  limit: number;
  /** Requests left in the current window (never negative). */
  remaining: number;
  /** Seconds to wait before retrying (0 when allowed unless carried by a window). */
  retryAfter: number;
  /** Unix timestamp in seconds when the current window resets. */
  reset: number;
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

interface MemoryWindow {
  count: number;
  resetAt: number;
}

const memory = new Map<string, MemoryWindow>();
const MEMORY_SOFT_LIMIT = 5_000;

/**
 * Keep the in-memory fallback bounded if many distinct keys/IPs arrive. Only
 * expired entries are dropped; if the map is still too large the oldest
 * insertions are evicted first.
 */
function pruneMemory(now: number): void {
  if (memory.size <= MEMORY_SOFT_LIMIT) return;
  for (const [key, window] of memory) {
    if (window.resetAt <= now) memory.delete(key);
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

function result(
  count: number,
  limit: number,
  retryAfter: number,
  reset: number
): ApiRateLimit {
  return {
    allowed: count <= limit,
    limit,
    remaining: Math.max(0, limit - count),
    retryAfter,
    reset,
  };
}

function peekResult(
  count: number,
  limit: number,
  retryAfter: number,
  reset: number
): ApiRateLimit {
  return {
    allowed: count < limit,
    limit,
    remaining: Math.max(0, limit - count),
    retryAfter: count < limit ? 0 : retryAfter,
    reset,
  };
}

/** Peek at a counter without consuming a token (used to short-circuit blocked callers). */
async function peekCounter(
  bucket: string,
  limit: number,
  windowSeconds: number
): Promise<ApiRateLimit> {
  const redis = getRedis();

  if (redis) {
    try {
      const stored = Number((await redis.get(bucket)) ?? 0);
      const count = Number.isFinite(stored) && stored > 0 ? stored : 0;
      let ttl = Number(await redis.ttl(bucket));
      if (!Number.isFinite(ttl) || ttl <= 0) {
        // No active window yet (or an immortal key); treat as a fresh window.
        ttl = windowSeconds;
        return peekResult(0, limit, 0, Math.ceil(Date.now() / 1000) + ttl);
      }
      const reset = Math.ceil(Date.now() / 1000) + ttl;
      return peekResult(count, limit, ttl, reset);
    } catch {
      // Redis hiccup: fall back to memory rather than fail open.
    }
  }

  const now = Date.now();
  const window = memory.get(bucket);
  if (!window || window.resetAt <= now) {
    const resetAt = now + windowSeconds * 1_000;
    return peekResult(0, limit, 0, Math.ceil(resetAt / 1_000));
  }
  const retryAfter = Math.max(1, Math.ceil((window.resetAt - now) / 1_000));
  return peekResult(window.count, limit, retryAfter, Math.ceil(window.resetAt / 1_000));
}

async function consumeCounter(
  bucket: string,
  limit: number,
  windowSeconds: number
): Promise<ApiRateLimit> {
  const redis = getRedis();

  if (redis) {
    try {
      const count = Number(await redis.incr(bucket));
      if (count === 1) {
        await redis.expire(bucket, windowSeconds);
      }
      let ttl = Number(await redis.ttl(bucket));
      if (!Number.isFinite(ttl) || ttl <= 0) {
        // A previous expire may not have landed; repair it rather than leaving
        // an immortal counter behind.
        await redis.expire(bucket, windowSeconds).catch(() => {});
        ttl = windowSeconds;
      }
      const reset = Math.ceil(Date.now() / 1000) + ttl;
      return result(count, limit, count > limit ? ttl : 0, reset);
    } catch {
      // Redis hiccup: fall back to memory rather than fail open.
    }
  }

  const now = Date.now();
  pruneMemory(now);
  const window = memory.get(bucket);
  if (!window || window.resetAt <= now) {
    const resetAt = now + windowSeconds * 1_000;
    memory.set(bucket, { count: 1, resetAt });
    return result(1, limit, 0, Math.ceil(resetAt / 1_000));
  }

  window.count += 1;
  const retryAfter = Math.max(1, Math.ceil((window.resetAt - now) / 1_000));
  const reset = Math.ceil(window.resetAt / 1_000);
  return result(window.count, limit, window.count > limit ? retryAfter : 0, reset);
}

/** Short burst window: plan-based requests per minute per API key. */
export async function consumeApiRateLimit(
  keyId: string,
  plan: PlanId | string = "free"
): Promise<ApiRateLimit> {
  const limit = apiRateLimitForPlan(normalizePlanId(plan));
  return consumeCounter(`api:ratelimit:${keyId}`, limit, API_RATE_WINDOW_SECONDS);
}

/**
 * Legacy per-key daily counter. Public audit scans now share the account's
 * plan daily quota via `consumeAuditQuota` in `lib/audit/quota.ts`.
 */
export async function consumeApiDailyQuota(
  keyId: string,
  plan: PlanId | string = "free"
): Promise<ApiRateLimit> {
  const limit = dailyAuditLimit(normalizePlanId(plan));
  return consumeCounter(`api:daily:${keyId}`, limit, API_DAILY_WINDOW_SECONDS);
}

function ipBucket(ip: string): string {
  const hashed = createHash("sha256").update(ip).digest("hex").slice(0, 32);
  return `api:ip:${hashed}`;
}

/**
 * Per-IP fallback: 30 requests per minute. The IP is hashed before it becomes
 * a Redis key so raw addresses are not stored alongside counters.
 */
export async function consumeApiIpRateLimit(ip: string): Promise<ApiRateLimit> {
  return consumeCounter(ipBucket(ip), API_IP_RATE_LIMIT, API_IP_WINDOW_SECONDS);
}

/**
 * Read the IP fallback bucket without spending a token. Lets a request with an
 * already-exhausted IP budget fail fast with 429 before any key lookup
 * (Firestore) happens.
 */
export async function peekApiIpRateLimit(ip: string): Promise<ApiRateLimit> {
  return peekCounter(ipBucket(ip), API_IP_RATE_LIMIT, API_IP_WINDOW_SECONDS);
}

/**
 * Standard rate-limit headers for every developer API response. `Retry-After`
 * is only present on a 429; `X-RateLimit-Reset` is a Unix timestamp (seconds).
 */
export function apiRateLimitHeaders(rate: ApiRateLimit): Record<string, string> {
  const headers: Record<string, string> = {
    "X-RateLimit-Limit": String(rate.limit),
    "X-RateLimit-Remaining": String(rate.remaining),
    "X-RateLimit-Reset": String(rate.reset),
  };
  if (!rate.allowed) {
    headers["Retry-After"] = String(Math.max(1, Math.ceil(rate.retryAfter)));
  }
  return headers;
}

/** Extra headers describing the daily scan cap; only used by scan endpoints. */
export function apiDailyQuotaHeaders(rate: ApiRateLimit): Record<string, string> {
  return {
    "X-RateLimit-Daily-Limit": String(rate.limit),
    "X-RateLimit-Daily-Remaining": String(rate.remaining),
    "X-RateLimit-Daily-Reset": String(rate.reset),
  };
}
