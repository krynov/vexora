import { Redis } from "@upstash/redis";

/**
 * Per-key limits for the developer API.
 *
 * The public API is authenticated with an API key rather than a browser
 * session, so it needs its own limiter. Upstash Redis is shared across
 * serverless instances; without it a per-instance memory counter is used.
 *
 * Two buckets: a short burst window (60/minute) and a daily cap so a single
 * leaked key can't run unbounded paid scans.
 */

export const API_RATE_LIMIT = 60;
export const API_RATE_WINDOW_SECONDS = 60;
export const API_DAILY_LIMIT = 200;
export const API_DAILY_WINDOW_SECONDS = 86_400;

export interface ApiRateLimit {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfter: number;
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

function result(count: number, limit: number, retryAfter = 0): ApiRateLimit {
  return {
    allowed: count <= limit,
    limit,
    remaining: Math.max(0, limit - count),
    retryAfter,
  };
}

async function consumeCounter(
  bucket: string,
  limit: number,
  windowSeconds: number
): Promise<ApiRateLimit> {
  const redis = getRedis();

  if (redis) {
    try {
      const count = await redis.incr(bucket);
      if (count === 1) {
        await redis.expire(bucket, windowSeconds);
      }
      if (count > limit) {
        const ttl = Number(await redis.ttl(bucket));
        return result(count, limit, ttl > 0 ? ttl : windowSeconds);
      }
      return result(count, limit);
    } catch {
      // Redis hiccup: fall back to memory rather than fail open.
    }
  }

  const now = Date.now();
  const window = memory.get(bucket);
  if (!window || window.resetAt <= now) {
    memory.set(bucket, { count: 1, resetAt: now + windowSeconds * 1_000 });
    return result(1, limit);
  }

  window.count += 1;
  const retryAfter = Math.max(1, Math.ceil((window.resetAt - now) / 1_000));
  return result(window.count, limit, retryAfter);
}

/** Short burst window: 60 requests per minute per key. */
export async function consumeApiRateLimit(keyId: string): Promise<ApiRateLimit> {
  return consumeCounter(`api:ratelimit:${keyId}`, API_RATE_LIMIT, API_RATE_WINDOW_SECONDS);
}

/** Daily scan cap: 200 audits per key per day. */
export async function consumeApiDailyQuota(keyId: string): Promise<ApiRateLimit> {
  return consumeCounter(`api:daily:${keyId}`, API_DAILY_LIMIT, API_DAILY_WINDOW_SECONDS);
}
