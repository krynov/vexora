import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Firestore } from "firebase-admin/firestore";

const getAdminDbMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/firebase/admin", () => ({
  getAdminDb: getAdminDbMock,
}));

import {
  REDIS_PING_TIMEOUT_MS,
  WEBHOOK_EVENTS_COLLECTION,
  checkOpsHealth,
} from "./health";

const NOW = Date.UTC(2026, 11, 26, 12, 0, 0);

const REDIS_URL = "https://example-redis.upstash.io";
const REDIS_TOKEN = "redis-secret-token-value";
const WEBHOOK_SECRET = "whsec-super-secret-value";

function fullEnv(overrides: Record<string, string | undefined> = {}) {
  return {
    UPSTASH_REDIS_REST_URL: REDIS_URL,
    UPSTASH_REDIS_REST_TOKEN: REDIS_TOKEN,
    LEMONSQUEEZY_WEBHOOK_SECRET: WEBHOOK_SECRET,
    ...overrides,
  };
}

type FakeDbResult = { docs: Array<Record<string, unknown>> } | Error;

function fakeDb(result: FakeDbResult) {
  const calls: string[] = [];
  const db = {
    collection(name: string) {
      calls.push(`collection:${name}`);
      return {
        orderBy(field: string, direction: string) {
          calls.push(`orderBy:${field}:${direction}`);
          return {
            limit(count: number) {
              calls.push(`limit:${count}`);
              return {
                async get() {
                  if (result instanceof Error) throw result;
                  return {
                    docs: result.docs.map((data) => ({ data: () => data })),
                  };
                },
              };
            },
          };
        },
      };
    },
  };
  return { db: db as unknown as Firestore, calls };
}

beforeEach(() => {
  getAdminDbMock.mockReset();
  getAdminDbMock.mockResolvedValue(null);
});

describe("checkOpsHealth", () => {
  it("reports all three systems healthy and reads the latest webhook event", async () => {
    const { db, calls } = fakeDb({
      docs: [{ status: " processed ", receivedAt: NOW - 5_000, processedAt: NOW - 4_000 }],
    });
    const pingRedis = vi.fn(async () => true);

    const health = await checkOpsHealth({
      env: fullEnv(),
      now: NOW,
      db,
      pingRedis,
    });

    expect(pingRedis).toHaveBeenCalledWith(REDIS_URL, REDIS_TOKEN, REDIS_PING_TIMEOUT_MS);
    expect(calls).toEqual([
      `collection:${WEBHOOK_EVENTS_COLLECTION}`,
      "orderBy:receivedAt:desc",
      "limit:1",
    ]);
    expect(WEBHOOK_EVENTS_COLLECTION).toBe("webhookEvents");

    expect(health).toEqual({
      checkedAt: NOW,
      redis: { status: "ok", latencyMs: expect.any(Number) },
      webhook: {
        status: "ok",
        signingConfigured: true,
        lastEventAt: NOW - 5_000,
        lastEventStatus: "processed",
      },
      firestore: { status: "ok" },
    });
    const redis = health.redis as { latencyMs: number | null };
    expect(redis.latencyMs).not.toBeNull();
    expect(redis.latencyMs ?? -1).toBeGreaterThanOrEqual(0);

    // The payload never contains env values or secrets.
    const serialised = JSON.stringify(health);
    expect(serialised).not.toContain(REDIS_URL);
    expect(serialised).not.toContain(REDIS_TOKEN);
    expect(serialised).not.toContain(WEBHOOK_SECRET);
  });

  it("reports Redis as unconfigured when either env value is missing, without pinging", async () => {
    const pingRedis = vi.fn(async () => true);
    for (const overrides of [
      { UPSTASH_REDIS_REST_URL: undefined, UPSTASH_REDIS_REST_TOKEN: undefined },
      { UPSTASH_REDIS_REST_URL: REDIS_URL, UPSTASH_REDIS_REST_TOKEN: undefined },
      { UPSTASH_REDIS_REST_URL: undefined, UPSTASH_REDIS_REST_TOKEN: REDIS_TOKEN },
      { UPSTASH_REDIS_REST_URL: "   ", UPSTASH_REDIS_REST_TOKEN: "   " },
    ]) {
      const { db } = fakeDb({ docs: [] });
      const health = await checkOpsHealth({
        env: fullEnv(overrides),
        now: NOW,
        db,
        pingRedis,
      });
      expect(health.redis).toEqual({ status: "unconfigured", latencyMs: null });
    }
    expect(pingRedis).not.toHaveBeenCalled();
  });

  it("reports Redis degraded when the ping fails, throws or returns a non-PONG value", async () => {
    for (const pingRedis of [
      vi.fn(async () => false),
      vi.fn(async () => {
        throw new Error("timeout");
      }),
    ]) {
      const { db } = fakeDb({ docs: [] });
      const health = await checkOpsHealth({
        env: fullEnv(),
        now: NOW,
        db,
        pingRedis,
      });
      expect(health.redis).toEqual({ status: "degraded", latencyMs: null });
    }

    const failing = vi.fn(async () => {
      throw new Error("unreachable");
    });
    const { db } = fakeDb({ docs: [] });
    const health = await checkOpsHealth({
      env: fullEnv(),
      now: NOW,
      db,
      pingRedis: failing,
    });
    expect(health.redis.status).toBe("degraded");
    expect(health.redis.latencyMs).toBeNull();
  });

  it("treats a non-boolean truthy ping result as a failure", async () => {
    const { db } = fakeDb({ docs: [] });
    const health = await checkOpsHealth({
      env: fullEnv(),
      now: NOW,
      db,
      pingRedis: (async () => "PONG") as unknown as () => Promise<boolean>,
    });
    expect(health.redis).toEqual({ status: "degraded", latencyMs: null });
  });

  it("accepts either webhook secret variable and trims blank values", async () => {
    const { db } = fakeDb({ docs: [] });
    const pingRedis = vi.fn(async () => true);

    const fallback = await checkOpsHealth({
      env: {
        UPSTASH_REDIS_REST_URL: REDIS_URL,
        UPSTASH_REDIS_REST_TOKEN: REDIS_TOKEN,
        LEMON_SQUEEZY_WEBHOOK_SECRET: "fallback-secret",
      },
      now: NOW,
      db,
      pingRedis,
    });
    expect(fallback.webhook.signingConfigured).toBe(true);
    expect(fallback.webhook.status).toBe("ok");
    expect(JSON.stringify(fallback)).not.toContain("fallback-secret");

    for (const overrides of [
      { LEMONSQUEEZY_WEBHOOK_SECRET: undefined },
      { LEMONSQUEEZY_WEBHOOK_SECRET: "   " },
    ]) {
      const unconfigured = await checkOpsHealth({
        env: fullEnv(overrides),
        now: NOW,
        db,
        pingRedis,
      });
      expect(unconfigured.webhook).toEqual({
        status: "unconfigured",
        signingConfigured: false,
        lastEventAt: null,
        lastEventStatus: null,
      });
    }
  });

  it("recognizes KELVIQ_WEBHOOK_SECRET for the webhook signing check", async () => {
    const { db } = fakeDb({ docs: [] });
    const configured = await checkOpsHealth({
      env: {
        UPSTASH_REDIS_REST_URL: REDIS_URL,
        UPSTASH_REDIS_REST_TOKEN: REDIS_TOKEN,
        KELVIQ_WEBHOOK_SECRET: "kq_whsec_health_secret",
      },
      now: NOW,
      db,
      pingRedis: vi.fn(async () => true),
    });
    expect(configured.webhook.signingConfigured).toBe(true);
    expect(configured.webhook.status).toBe("ok");
    expect(JSON.stringify(configured)).not.toContain("kq_whsec_health_secret");

    const blank = await checkOpsHealth({
      env: {
        UPSTASH_REDIS_REST_URL: REDIS_URL,
        UPSTASH_REDIS_REST_TOKEN: REDIS_TOKEN,
        KELVIQ_WEBHOOK_SECRET: "   ",
      },
      now: NOW,
      db,
      pingRedis: vi.fn(async () => true),
    });
    expect(blank.webhook).toEqual({
      status: "unconfigured",
      signingConfigured: false,
      lastEventAt: null,
      lastEventStatus: null,
    });
  });

  it("reports Firestore and the webhook pipeline as unconfigured when no database is available", async () => {
    const nullDb = await checkOpsHealth({
      env: fullEnv(),
      now: NOW,
      db: null,
      pingRedis: vi.fn(async () => true),
    });
    expect(nullDb.firestore).toEqual({ status: "unconfigured" });
    expect(nullDb.webhook).toMatchObject({
      status: "degraded",
      signingConfigured: true,
      lastEventAt: null,
      lastEventStatus: null,
    });

    // Without signing configured the webhook is simply unconfigured.
    const noSigning = await checkOpsHealth({
      env: { UPSTASH_REDIS_REST_URL: REDIS_URL, UPSTASH_REDIS_REST_TOKEN: REDIS_TOKEN },
      now: NOW,
      db: null,
      pingRedis: vi.fn(async () => true),
    });
    expect(noSigning.webhook.status).toBe("unconfigured");
    expect(noSigning.firestore.status).toBe("unconfigured");
  });

  it("reports Firestore degraded and webhook degraded when the latest event read fails", async () => {
    const { db } = fakeDb(new Error("permission denied"));
    const health = await checkOpsHealth({
      env: fullEnv(),
      now: NOW,
      db,
      pingRedis: vi.fn(async () => true),
    });

    expect(health.firestore).toEqual({ status: "degraded" });
    expect(health.webhook).toEqual({
      status: "degraded",
      signingConfigured: true,
      lastEventAt: null,
      lastEventStatus: null,
    });
    expect(health.redis.status).toBe("ok");
    // The raw Firestore error text is not surfaced in the payload.
    expect(JSON.stringify(health)).not.toContain("permission denied");
  });

  it("still reports Firestore ok with no events stored yet", async () => {
    const { db } = fakeDb({ docs: [] });
    const health = await checkOpsHealth({
      env: fullEnv(),
      now: NOW,
      db,
      pingRedis: vi.fn(async () => true),
    });
    expect(health.firestore).toEqual({ status: "ok" });
    expect(health.webhook).toEqual({
      status: "ok",
      signingConfigured: true,
      lastEventAt: null,
      lastEventStatus: null,
    });
  });

  it("normalises the latest event status and falls back to processedAt for its timestamp", async () => {
    const { db } = fakeDb({
      docs: [
        { status: `  ${"x".repeat(60)}  `, receivedAt: "bad", processedAt: NOW - 1_000 },
      ],
    });
    const health = await checkOpsHealth({
      env: fullEnv(),
      now: NOW,
      db,
      pingRedis: vi.fn(async () => true),
    });
    expect(health.webhook.lastEventAt).toBe(NOW - 1_000);
    expect(health.webhook.lastEventStatus).toBe("x".repeat(40));

    const blank = fakeDb({ docs: [{ status: "   ", receivedAt: -5 }] });
    const blankHealth = await checkOpsHealth({
      env: fullEnv(),
      now: NOW,
      db: blank.db,
      pingRedis: vi.fn(async () => true),
    });
    expect(blankHealth.webhook.lastEventAt).toBeNull();
    expect(blankHealth.webhook.lastEventStatus).toBeNull();
  });

  it("uses getAdminDb by default and treats a missing or failing lookup as unconfigured", async () => {
    const { db } = fakeDb({ docs: [{ status: "processed", receivedAt: NOW - 10 }] });
    getAdminDbMock.mockResolvedValueOnce(db);

    const env = fullEnv();
    const health = await checkOpsHealth({
      env,
      now: NOW,
      pingRedis: vi.fn(async () => true),
    });
    expect(getAdminDbMock).toHaveBeenCalledTimes(1);
    expect(health.firestore.status).toBe("ok");
    expect(health.webhook.lastEventAt).toBe(NOW - 10);

    getAdminDbMock.mockRejectedValueOnce(new Error("credentials missing"));
    const failing = await checkOpsHealth({
      env,
      now: NOW,
      pingRedis: vi.fn(async () => true),
    });
    expect(failing.firestore).toEqual({ status: "unconfigured" });
    expect(failing.webhook.status).toBe("degraded");
  });

  it("defaults checkedAt to the current clock", async () => {
    const before = Date.now();
    const health = await checkOpsHealth({
      env: { LEMONSQUEEZY_WEBHOOK_SECRET: WEBHOOK_SECRET },
      db: null,
    });
    const after = Date.now();
    expect(health.checkedAt).toBeGreaterThanOrEqual(before);
    expect(health.checkedAt).toBeLessThanOrEqual(after);
    expect(health.redis).toEqual({ status: "unconfigured", latencyMs: null });
  });
});
