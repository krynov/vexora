import { describe, expect, it } from "vitest";
import {
  API_DAILY_LIMIT,
  API_IP_RATE_LIMIT,
  API_RATE_LIMIT,
  API_RATE_WINDOW_SECONDS,
  apiDailyQuotaHeaders,
  apiRateLimitHeaders,
  consumeApiDailyQuota,
  consumeApiIpRateLimit,
  consumeApiRateLimit,
  peekApiIpRateLimit,
} from "./rate-limit";

function unique(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

describe("API rate limit", () => {
  it("allows the full window then blocks with a retry hint and reset time", async () => {
    const keyId = unique("test");
    const before = Math.floor(Date.now() / 1000);

    const first = await consumeApiRateLimit(keyId);
    expect(first.allowed).toBe(true);
    expect(first.limit).toBe(API_RATE_LIMIT);
    expect(first.remaining).toBe(API_RATE_LIMIT - 1);
    expect(first.reset).toBeGreaterThanOrEqual(before + API_RATE_WINDOW_SECONDS - 1);
    expect(first.reset).toBeLessThanOrEqual(before + API_RATE_WINDOW_SECONDS + 2);

    for (let index = 1; index < API_RATE_LIMIT; index += 1) {
      const result = await consumeApiRateLimit(keyId);
      expect(result.allowed).toBe(true);
    }

    const blocked = await consumeApiRateLimit(keyId);
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.retryAfter).toBeGreaterThan(0);
    expect(blocked.reset).toBe(first.reset);
  });

  it("tracks keys independently", async () => {
    const a = unique("test-a");
    const b = unique("test-b");

    await consumeApiRateLimit(a);
    const result = await consumeApiRateLimit(b);
    expect(result.remaining).toBe(API_RATE_LIMIT - 1);
  });

  it("enforces the daily scan cap separately from the burst window", async () => {
    const keyId = unique("test-daily");

    for (let index = 0; index < API_DAILY_LIMIT; index += 1) {
      const result = await consumeApiDailyQuota(keyId);
      expect(result.allowed).toBe(true);
    }

    const blocked = await consumeApiDailyQuota(keyId);
    expect(blocked.allowed).toBe(false);
    expect(blocked.limit).toBe(API_DAILY_LIMIT);
    expect(blocked.retryAfter).toBeGreaterThan(0);
    expect(blocked.reset).toBeGreaterThan(Math.floor(Date.now() / 1000));

    // The burst counter is a different bucket and is still fresh.
    const burst = await consumeApiRateLimit(keyId);
    expect(burst.allowed).toBe(true);
  });

  it("limits by IP with the fallback budget and keeps IPs independent", async () => {
    const ipA = `203.0.113.${Math.floor(Math.random() * 200) + 1}`;
    const ipB = `198.51.100.${Math.floor(Math.random() * 200) + 1}`;

    const first = await consumeApiIpRateLimit(ipA);
    expect(first.allowed).toBe(true);
    expect(first.limit).toBe(API_IP_RATE_LIMIT);
    expect(first.remaining).toBe(API_IP_RATE_LIMIT - 1);

    for (let index = 1; index < API_IP_RATE_LIMIT; index += 1) {
      const result = await consumeApiIpRateLimit(ipA);
      expect(result.allowed).toBe(true);
    }

    const blocked = await consumeApiIpRateLimit(ipA);
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.retryAfter).toBeGreaterThan(0);

    const other = await consumeApiIpRateLimit(ipB);
    expect(other.allowed).toBe(true);
    expect(other.remaining).toBe(API_IP_RATE_LIMIT - 1);
  });

  it("peeks at the IP bucket without spending tokens and reports exhaustion", async () => {
    const ip = unique("peek");

    const fresh = await peekApiIpRateLimit(ip);
    expect(fresh.allowed).toBe(true);
    expect(fresh.remaining).toBe(API_IP_RATE_LIMIT);
    expect(fresh.retryAfter).toBe(0);

    for (let index = 0; index < API_IP_RATE_LIMIT; index += 1) {
      await consumeApiIpRateLimit(ip);
    }

    const spent = await peekApiIpRateLimit(ip);
    expect(spent.allowed).toBe(false);
    expect(spent.remaining).toBe(0);
    expect(spent.retryAfter).toBeGreaterThan(0);
    expect(spent.reset).toBeGreaterThan(Math.floor(Date.now() / 1000));

    // Peeking never consumes: the next consume is still the one that blocks.
    const blocked = await consumeApiIpRateLimit(ip);
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
  });

  it("builds standard headers and adds Retry-After only when blocked", () => {
    const reset = Math.floor(Date.now() / 1000) + 60;
    const allowed = apiRateLimitHeaders({
      allowed: true,
      limit: 60,
      remaining: 59,
      retryAfter: 0,
      reset,
    });
    expect(allowed).toEqual({
      "X-RateLimit-Limit": "60",
      "X-RateLimit-Remaining": "59",
      "X-RateLimit-Reset": String(reset),
    });
    expect(allowed["Retry-After"]).toBeUndefined();

    const blocked = apiRateLimitHeaders({
      allowed: false,
      limit: 30,
      remaining: 0,
      retryAfter: 12,
      reset,
    });
    expect(blocked).toEqual({
      "X-RateLimit-Limit": "30",
      "X-RateLimit-Remaining": "0",
      "X-RateLimit-Reset": String(reset),
      "Retry-After": "12",
    });

    expect(apiDailyQuotaHeaders({
      allowed: true,
      limit: 200,
      remaining: 199,
      retryAfter: 0,
      reset,
    })).toEqual({
      "X-RateLimit-Daily-Limit": "200",
      "X-RateLimit-Daily-Remaining": "199",
      "X-RateLimit-Daily-Reset": String(reset),
    });
  });
});
