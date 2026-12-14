import { describe, expect, it } from "vitest";
import { API_DAILY_LIMIT, API_RATE_LIMIT, consumeApiDailyQuota, consumeApiRateLimit } from "./rate-limit";

describe("API rate limit", () => {
  it("allows the full window then blocks with a retry hint", async () => {
    const keyId = `test-${Date.now()}-${Math.random().toString(36).slice(2)}`;

    const first = await consumeApiRateLimit(keyId);
    expect(first.allowed).toBe(true);
    expect(first.limit).toBe(API_RATE_LIMIT);
    expect(first.remaining).toBe(API_RATE_LIMIT - 1);

    for (let index = 1; index < API_RATE_LIMIT; index += 1) {
      const result = await consumeApiRateLimit(keyId);
      expect(result.allowed).toBe(true);
    }

    const blocked = await consumeApiRateLimit(keyId);
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.retryAfter).toBeGreaterThan(0);
  });

  it("tracks keys independently", async () => {
    const a = `test-a-${Date.now()}`;
    const b = `test-b-${Date.now()}`;

    await consumeApiRateLimit(a);
    const result = await consumeApiRateLimit(b);
    expect(result.remaining).toBe(API_RATE_LIMIT - 1);
  });

  it("enforces the daily scan cap separately from the burst window", async () => {
    const keyId = `test-daily-${Date.now()}-${Math.random().toString(36).slice(2)}`;

    for (let index = 0; index < API_DAILY_LIMIT; index += 1) {
      const result = await consumeApiDailyQuota(keyId);
      expect(result.allowed).toBe(true);
    }

    const blocked = await consumeApiDailyQuota(keyId);
    expect(blocked.allowed).toBe(false);
    expect(blocked.limit).toBe(API_DAILY_LIMIT);
    expect(blocked.retryAfter).toBeGreaterThan(0);

    // The burst counter is a different bucket and is still fresh.
    const burst = await consumeApiRateLimit(keyId);
    expect(burst.allowed).toBe(true);
  });
});
