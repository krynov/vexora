import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { API_IP_RATE_LIMIT } from "./rate-limit";

const verifyApiKeyMock = vi.hoisted(() => vi.fn());
const isAdminAvailableMock = vi.hoisted(() => vi.fn());
const readUserPlanMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/plans/user-plan", () => ({
  readUserPlan: readUserPlanMock,
  getEffectivePlan: async (uid: string) => (await readUserPlanMock(uid)).effectivePlan,
}));

vi.mock("@/lib/api-keys/keys", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api-keys/keys")>();
  return {
    ...actual,
    verifyApiKey: verifyApiKeyMock,
    isAdminAvailable: isAdminAvailableMock,
  };
});

import {
  apiRateLimited,
  authenticateDeveloperApi,
  enforceApiIpRateLimit,
} from "./api-guard";

let ipCounter = 10;
function freshIp(): string {
  ipCounter += 1;
  return `203.0.113.${ipCounter % 250 || 1}-${Date.now() % 1000}`.split("-")[0];
}

function request(ip: string, token?: string): Request {
  const headers = new Headers({ "x-forwarded-for": ip });
  if (token) headers.set("authorization", `Bearer ${token}`);
  return new Request("https://vexora.test/api/v1/audits", { headers });
}

const VERIFIED_KEY = {
  keyId: "abcdef1234567890",
  uid: "user-1",
  email: "dev@example.com",
  name: "CI key",
};

beforeEach(() => {
  verifyApiKeyMock.mockReset();
  isAdminAvailableMock.mockReset();
  isAdminAvailableMock.mockReturnValue(true);
  readUserPlanMock.mockReset();
  readUserPlanMock.mockResolvedValue({
    uid: "user-1",
    effectivePlan: "free",
    plan: "free",
    expired: false,
  });
});

afterEach(() => {
  verifyApiKeyMock.mockReset();
  isAdminAvailableMock.mockReset();
});

describe("authenticateDeveloperApi", () => {
  it("returns 503 when the API is not enabled", async () => {
    isAdminAvailableMock.mockReturnValue(false);
    const result = await authenticateDeveloperApi(request(freshIp()));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.response.status).toBe(503);
    expect((await result.response.json()).code).toBe("api_disabled");
  });

  it("returns a 401 with per-IP rate headers when the key is missing", async () => {
    const ip = freshIp();
    const result = await authenticateDeveloperApi(request(ip));
    expect(result.ok).toBe(false);
    if (result.ok) return;

    expect(result.response.status).toBe(401);
    expect(result.response.headers.get("X-RateLimit-Limit")).toBe(String(API_IP_RATE_LIMIT));
    expect(result.response.headers.get("X-RateLimit-Remaining")).toBe(
      String(API_IP_RATE_LIMIT - 1)
    );
    const reset = Number(result.response.headers.get("X-RateLimit-Reset"));
    expect(reset).toBeGreaterThan(Math.floor(Date.now() / 1000));
    expect(result.response.headers.get("Retry-After")).toBeNull();
    expect((await result.response.json()).code).toBe("missing_api_key");
    expect(verifyApiKeyMock).not.toHaveBeenCalled();
  });

  it("counts invalid keys against the IP fallback bucket", async () => {
    const ip = freshIp();
    verifyApiKeyMock.mockResolvedValue(null);

    const first = await authenticateDeveloperApi(request(ip, "vx_live_bad_key"));
    expect(first.ok).toBe(false);
    if (first.ok) return;
    expect(first.response.status).toBe(401);
    expect(first.response.headers.get("X-RateLimit-Remaining")).toBe(
      String(API_IP_RATE_LIMIT - 1)
    );
    expect((await first.response.json()).code).toBe("invalid_api_key");

    const second = await authenticateDeveloperApi(request(ip, "vx_live_bad_key"));
    expect(second.ok).toBe(false);
    if (second.ok) return;
    expect(second.response.headers.get("X-RateLimit-Remaining")).toBe(
      String(API_IP_RATE_LIMIT - 2)
    );
  });

  it("authenticates a valid key against the per-key bucket without spending IP tokens", async () => {
    const ip = freshIp();
    verifyApiKeyMock.mockResolvedValue(VERIFIED_KEY);

    // One failed attempt first, so we can see the IP bucket move only on failure.
    await authenticateDeveloperApi(request(ip));
    const result = await authenticateDeveloperApi(request(ip, "vx_live_good_key"));
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.key.keyId).toBe(VERIFIED_KEY.keyId);
    expect(result.plan).toBe("free");
    expect(result.rate.limit).toBe(10);
    expect(result.rate.remaining).toBe(9);
    expect(result.headers["X-RateLimit-Limit"]).toBe("10");
    expect(result.headers["X-RateLimit-Remaining"]).toBe("9");
    expect(Number(result.headers["X-RateLimit-Reset"])).toBeGreaterThan(
      Math.floor(Date.now() / 1000)
    );

    const after = await authenticateDeveloperApi(request(ip));
    expect(after.ok).toBe(false);
    if (after.ok) return;
    expect(after.response.headers.get("X-RateLimit-Remaining")).toBe(
      String(API_IP_RATE_LIMIT - 2)
    );
  });

  it.each([
    ["growth", 30],
    ["pro", 60],
  ] as const)("uses the owner's %s plan burst limit", async (plan, limit) => {
    readUserPlanMock.mockResolvedValue({
      uid: VERIFIED_KEY.uid,
      effectivePlan: plan,
      plan,
      expired: false,
    });
    verifyApiKeyMock.mockResolvedValue({
      ...VERIFIED_KEY,
      keyId: `plan-${plan}-${Date.now()}`,
    });

    const result = await authenticateDeveloperApi(
      request(freshIp(), "vx_live_good_key")
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.plan).toBe(plan);
    expect(result.rate.limit).toBe(limit);
    expect(result.rate.remaining).toBe(limit - 1);
    expect(result.headers["X-RateLimit-Limit"]).toBe(String(limit));
  });

  it("falls back to free when the plan lookup fails", async () => {
    readUserPlanMock.mockRejectedValue(new Error("firestore down"));
    verifyApiKeyMock.mockResolvedValue({
      ...VERIFIED_KEY,
      keyId: `plan-fail-${Date.now()}`,
    });

    const result = await authenticateDeveloperApi(
      request(freshIp(), "vx_live_good_key")
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.plan).toBe("free");
    expect(result.rate.limit).toBe(10);
  });

  it("returns 503 when key verification itself fails", async () => {
    verifyApiKeyMock.mockRejectedValue(new Error("firestore down"));
    const result = await authenticateDeveloperApi(request(freshIp(), "vx_live_good_key"));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.response.status).toBe(503);
    expect((await result.response.json()).code).toBe("api_unavailable");
  });

  it("blocks repeated failed attempts with 429 and Retry-After once the IP bucket is spent", async () => {
    const ip = freshIp();
    verifyApiKeyMock.mockResolvedValue(null);

    for (let index = 0; index < API_IP_RATE_LIMIT; index += 1) {
      const result = await authenticateDeveloperApi(request(ip, "vx_live_bad_key"));
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.response.status).toBe(401);
    }

    const blocked = await authenticateDeveloperApi(request(ip, "vx_live_bad_key"));
    expect(blocked.ok).toBe(false);
    if (blocked.ok) return;
    expect(blocked.response.status).toBe(429);
    expect(blocked.response.headers.get("X-RateLimit-Limit")).toBe(String(API_IP_RATE_LIMIT));
    expect(blocked.response.headers.get("X-RateLimit-Remaining")).toBe("0");
    expect(Number(blocked.response.headers.get("Retry-After"))).toBeGreaterThanOrEqual(1);
    expect(Number(blocked.response.headers.get("X-RateLimit-Reset"))).toBeGreaterThan(
      Math.floor(Date.now() / 1000)
    );
    const body = await blocked.response.json();
    expect(body.code).toBe("rate_limited");
    // A blocked attempt never reaches Firestore.
    expect(verifyApiKeyMock).toHaveBeenCalledTimes(API_IP_RATE_LIMIT);
  });
});

describe("enforceApiIpRateLimit", () => {
  it("limits session-authenticated routes per IP and reports standard headers", async () => {
    const ip = freshIp();
    for (let index = 0; index < API_IP_RATE_LIMIT; index += 1) {
      const gate = await enforceApiIpRateLimit(request(ip));
      expect(gate.ok).toBe(true);
      if (!gate.ok) return;
      expect(gate.headers["X-RateLimit-Limit"]).toBe(String(API_IP_RATE_LIMIT));
      expect(gate.headers["X-RateLimit-Remaining"]).toBe(
        String(API_IP_RATE_LIMIT - index - 1)
      );
    }

    const blocked = await enforceApiIpRateLimit(request(ip));
    expect(blocked.ok).toBe(false);
    if (blocked.ok) return;
    expect(blocked.response.status).toBe(429);
    expect(blocked.response.headers.get("X-RateLimit-Remaining")).toBe("0");
    expect(Number(blocked.response.headers.get("Retry-After"))).toBeGreaterThanOrEqual(1);
  });

  it("builds a 429 response carrying the supplied code and headers", () => {
    const response = apiRateLimited(
      { allowed: false, limit: 200, remaining: 0, retryAfter: 3600, reset: 1_900_000_000 },
      { code: "daily_limit", message: "Daily limit reached.", headers: { "X-Test": "1" } }
    );
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("3600");
    expect(response.headers.get("X-RateLimit-Limit")).toBe("200");
    expect(response.headers.get("X-RateLimit-Remaining")).toBe("0");
    expect(response.headers.get("X-RateLimit-Reset")).toBe("1900000000");
    expect(response.headers.get("X-Test")).toBe("1");
  });
});
