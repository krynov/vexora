import { describe, expect, it } from "vitest";
import {
  apiRateLimitForPlan,
  dailyAuditLimit,
  PLAN_LIMITS,
} from "@/lib/plans/config";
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
  it("exposes plan-based limits with Pro as the legacy max", () => {
    expect(PLAN_LIMITS.free.apiRequestsPerMinute).toBe(10);
    expect(PLAN_LIMITS.growth.apiRequestsPerMinute).toBe(30);
    expect(PLAN_LIMITS.pro.apiRequestsPerMinute).toBe(60);
    expect(apiRateLimitForPlan("free")).toBe(10);
    expect(apiRateLimitForPlan("growth")).toBe(30);
    expect(apiRateLimitForPlan("pro")).toBe(60);
    expect(apiRateLimitForPlan("unknown")).toBe(10);
    expect(API_RATE_LIMIT).toBe(60);
    expect(API_DAILY_LIMIT).toBe(8);
    expect(dailyAuditLimit("growth")).toBe(5);
  });

  it.each([
    ["free", 10],
    ["growth", 30],
    ["pro", 60],
  ] as const)("allows the full %s plan window then blocks with a retry hint and reset time", async (plan, limit) => {
    const keyId = unique(`test-${plan}`);
    const before = Math.floor(Date.now() / 1000);

    const first = await consumeApiRateLimit(keyId, plan);
    expect(first.allowed).toBe(true);
    expect(first.limit).toBe(limit);
    expect(first.remaining).toBe(limit - 1);
    expect(first.reset).toBeGreaterThanOrEqual(before + API_RATE_WINDOW_SECONDS - 1);
    expect(first.reset).toBeLessThanOrEqual(before + API_RATE_WINDOW_SECONDS + 2);

    for (let index = 1; index < limit; index += 1) {
      const result = await consumeApiRateLimit(keyId, plan);
      expect(result.allowed).toBe(true);
      expect(result.remaining).toBe(limit - index - 1);
    }

    const blocked = await consumeApiRateLimit(keyId, plan);
    expect(blocked.allowed).toBe(false);
    expect(blocked.limit).toBe(limit);
    expect(blocked.remaining).toBe(0);
    expect(blocked.retryAfter).toBeGreaterThan(0);
    expect(blocked.reset).toBe(first.reset);
  });

  it("defaults unknown/missing plans to the free burst limit", async () => {
    const keyId = unique("test-default");
    const first = await consumeApiRateLimit(keyId);
    expect(first.limit).toBe(10);
    const fallback = await consumeApiRateLimit(unique("test-unknown"), "enterprise");
    expect(fallback.limit).toBe(10);
  });

  it("tracks keys independently", async () => {
    const a = unique("test-a");
    const b = unique("test-b");

    await consumeApiRateLimit(a, "growth");
    const result = await consumeApiRateLimit(b, "growth");
    expect(result.remaining).toBe(PLAN_LIMITS.growth.apiRequestsPerMinute - 1);
  });

  it("enforces the plan daily counter separately from the burst window", async () => {
    const keyId = unique("test-daily");
    const limit = dailyAuditLimit("growth");

    for (let index = 0; index < limit; index += 1) {
      const result = await consumeApiDailyQuota(keyId, "growth");
      expect(result.allowed).toBe(true);
      expect(result.limit).toBe(limit);
    }

    const blocked = await consumeApiDailyQuota(keyId, "growth");
    expect(blocked.allowed).toBe(false);
    expect(blocked.limit).toBe(limit);
    expect(blocked.retryAfter).toBeGreaterThan(0);
    expect(blocked.reset).toBeGreaterThan(Math.floor(Date.now() / 1000));

    // The burst counter is a different bucket and is still fresh.
    const burst = await consumeApiRateLimit(keyId, "growth");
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
      limit: 8,
      remaining: 7,
      retryAfter: 0,
      reset,
    })).toEqual({
      "X-RateLimit-Daily-Limit": "8",
      "X-RateLimit-Daily-Remaining": "7",
      "X-RateLimit-Daily-Reset": String(reset),
    });
  });
});
