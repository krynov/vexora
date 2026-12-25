import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { consumeAuditQuota } from "@/lib/audit/quota";
import { API_IP_RATE_LIMIT, consumeApiRateLimit } from "./rate-limit";

const isAdminAvailableMock = vi.hoisted(() => vi.fn());
const verifyApiKeyMock = vi.hoisted(() => vi.fn());
const listAuditSummariesMock = vi.hoisted(() => vi.fn());
const recordAuditMock = vi.hoisted(() => vi.fn());
const runAuditMock = vi.hoisted(() => vi.fn());
const readUserPlanMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/plans/user-plan", () => ({
  readUserPlan: readUserPlanMock,
  getEffectivePlan: async (uid: string) => (await readUserPlanMock(uid)).effectivePlan,
}));

vi.mock("@/lib/api-keys/keys", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api-keys/keys")>();
  return {
    ...actual,
    isAdminAvailable: isAdminAvailableMock,
    verifyApiKey: verifyApiKeyMock,
  };
});

vi.mock("@/lib/audit/history-store", () => ({
  listAuditSummaries: listAuditSummariesMock,
  recordAudit: recordAuditMock,
}));

vi.mock("@/lib/audit/engine", () => ({ runAudit: runAuditMock }));

vi.mock("@/lib/audit/guard", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/audit/guard")>();
  return { ...actual, assertPublicHttpUrl: vi.fn(async (url: string) => url) };
});

let GET: typeof import("@/app/api/v1/audits/route").GET;
let POST: typeof import("@/app/api/v1/audits/route").POST;

beforeAll(async () => {
  ({ GET, POST } = await import("@/app/api/v1/audits/route"));
});

let ipCounter = 0;
function freshIp(): string {
  ipCounter += 1;
  return `198.51.100.${ipCounter}`;
}

function authRequest(
  method: "GET" | "POST",
  options: { ip: string; key?: string; body?: unknown }
): Request {
  const headers = new Headers({ "x-forwarded-for": options.ip });
  if (options.key) headers.set("authorization", `Bearer ${options.key}`);
  if (method === "POST") headers.set("content-type", "application/json");
  return new Request("https://vexora.test/api/v1/audits", {
    method,
    headers,
    body: method === "POST" ? JSON.stringify(options.body ?? {}) : undefined,
  });
}

function verifiedKey(keyId: string) {
  return { keyId, uid: `uid-${keyId}`, email: "dev@example.com", name: "Test key" };
}

const SAMPLE_RESULT = {
  requestedUrl: "https://example.com/",
  finalUrl: "https://example.com/",
  hostname: "example.com",
  fetchedAt: "2026-01-01T00:00:00.000Z",
  responseTimeMs: 100,
  overallScore: 9,
  categories: [],
  fixes: [],
};

beforeEach(() => {
  isAdminAvailableMock.mockReturnValue(true);
  verifyApiKeyMock.mockReset();
  listAuditSummariesMock.mockReset();
  listAuditSummariesMock.mockResolvedValue([]);
  recordAuditMock.mockReset();
  recordAuditMock.mockResolvedValue({
    id: "audit-1",
    summary: { id: "audit-1", hostname: "example.com" },
  });
  runAuditMock.mockReset();
  runAuditMock.mockResolvedValue(SAMPLE_RESULT);
  readUserPlanMock.mockReset();
  readUserPlanMock.mockResolvedValue({
    uid: "user-1",
    effectivePlan: "free",
    plan: "free",
    expired: false,
  });
});

describe("GET /api/v1/audits", () => {
  it("returns 401 with per-IP rate headers when the API key is missing", async () => {
    const response = await GET(authRequest("GET", { ip: freshIp() }));
    expect(response.status).toBe(401);
    expect(response.headers.get("X-RateLimit-Limit")).toBe(String(API_IP_RATE_LIMIT));
    expect(response.headers.get("X-RateLimit-Remaining")).toBe(
      String(API_IP_RATE_LIMIT - 1)
    );
    expect(Number(response.headers.get("X-RateLimit-Reset"))).toBeGreaterThan(
      Math.floor(Date.now() / 1000)
    );
    expect((await response.json()).code).toBe("missing_api_key");
  });

  it("returns per-key rate-limit headers on success", async () => {
    const keyId = `get-ok-${Date.now()}`;
    verifyApiKeyMock.mockResolvedValue(verifiedKey(keyId));

    const response = await GET(authRequest("GET", { ip: freshIp(), key: "vx_live_ok" }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ audits: [] });
    expect(response.headers.get("X-RateLimit-Limit")).toBe("10");
    expect(response.headers.get("X-RateLimit-Remaining")).toBe("9");
    expect(Number(response.headers.get("X-RateLimit-Reset"))).toBeGreaterThan(
      Math.floor(Date.now() / 1000)
    );
  });

  it("returns 429 with Retry-After and standard headers once the key bucket is spent", async () => {
    const keyId = `get-blocked-${Date.now()}`;
    for (let index = 0; index < 10; index += 1) {
      await consumeApiRateLimit(keyId, "free");
    }
    verifyApiKeyMock.mockResolvedValue(verifiedKey(keyId));

    const response = await GET(authRequest("GET", { ip: freshIp(), key: "vx_live_ok" }));
    expect(response.status).toBe(429);
    expect(response.headers.get("X-RateLimit-Limit")).toBe("10");
    expect(response.headers.get("X-RateLimit-Remaining")).toBe("0");
    expect(Number(response.headers.get("Retry-After"))).toBeGreaterThanOrEqual(1);
    expect(Number(response.headers.get("X-RateLimit-Reset"))).toBeGreaterThan(
      Math.floor(Date.now() / 1000)
    );
    expect((await response.json()).code).toBe("rate_limited");
    expect(listAuditSummariesMock).not.toHaveBeenCalled();
  });
});

describe("POST /api/v1/audits", () => {
  it("returns burst and daily rate-limit headers on a successful scan", async () => {
    const keyId = `post-ok-${Date.now()}`;
    verifyApiKeyMock.mockResolvedValue(verifiedKey(keyId));

    const response = await POST(
      authRequest("POST", { ip: freshIp(), key: "vx_live_ok", body: { url: "https://example.com" } })
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.id).toBe("audit-1");
    expect(body.result.overallScore).toBe(9);
    expect(response.headers.get("X-Vexora-Audit-Id")).toBe("audit-1");
    expect(response.headers.get("X-RateLimit-Limit")).toBe("10");
    expect(response.headers.get("X-RateLimit-Remaining")).toBe("9");
    expect(response.headers.get("X-RateLimit-Daily-Limit")).toBe("2");
    expect(response.headers.get("X-RateLimit-Daily-Remaining")).toBe("1");
    expect(response.headers.get("X-Audit-Quota-Limit")).toBe("2");
    expect(response.headers.get("X-Audit-Quota-Remaining")).toBe("1");
    expect(Number(response.headers.get("X-RateLimit-Daily-Reset"))).toBeGreaterThan(
      Math.floor(Date.now() / 1000) + 3600
    );
  });

  it("returns 402 with the daily quota headers when the free daily cap is reached", async () => {
    const keyId = `post-daily-${Date.now()}`;
    const uid = `uid-${keyId}`;
    verifyApiKeyMock.mockResolvedValue(verifiedKey(keyId));
    for (let index = 0; index < 2; index += 1) {
      await consumeAuditQuota(uid, "free");
    }

    const response = await POST(
      authRequest("POST", { ip: freshIp(), key: "vx_live_ok", body: { url: "https://example.com" } })
    );
    expect(response.status).toBe(402);
    expect(response.headers.get("X-RateLimit-Limit")).toBe("10");
    expect(response.headers.get("X-RateLimit-Remaining")).toBe("9");
    expect(response.headers.get("X-RateLimit-Daily-Limit")).toBe("2");
    expect(response.headers.get("X-RateLimit-Daily-Remaining")).toBe("0");
    expect(response.headers.get("X-Audit-Quota-Limit")).toBe("2");
    expect(response.headers.get("X-Audit-Quota-Remaining")).toBe("0");
    expect(Number(response.headers.get("Retry-After"))).toBeGreaterThanOrEqual(1);
    expect(response.headers.get("X-Audit-Quota-Reset")).toBeTruthy();
    expect(Number(response.headers.get("X-RateLimit-Daily-Reset"))).toBeGreaterThan(
      Math.floor(Date.now() / 1000) + 3600
    );
    const body = (await response.json()) as {
      code?: string;
      plan?: string;
      limit?: number;
      remaining?: number;
      resetAt?: string;
      resetAtUnix?: number;
      upgradeUrl?: string;
      error?: string;
    };
    expect(body.code).toBe("audit_quota_exceeded");
    expect(body.plan).toBe("free");
    expect(body.limit).toBe(2);
    expect(body.remaining).toBe(0);
    expect(body.upgradeUrl).toBe("/pricing");
    expect(new Date(body.resetAt ?? "").getTime()).toBe((body.resetAtUnix ?? 0) * 1_000);
    expect(body.resetAtUnix ?? 0).toBeGreaterThan(Math.floor(Date.now() / 1000));
    expect(body.error).toMatch(/used all 2 free audits/i);
    expect(runAuditMock).not.toHaveBeenCalled();
  });

  it.each([
    ["growth", 30, 5],
    ["pro", 60, 8],
  ] as const)(
    "applies the owner's %s plan burst and daily limits",
    async (plan, burst, daily) => {
      const keyId = `post-plan-${plan}-${Date.now()}`;
      const uid = `uid-${keyId}`;
      verifyApiKeyMock.mockResolvedValue(verifiedKey(keyId));
      readUserPlanMock.mockResolvedValue({
        uid,
        effectivePlan: plan,
        plan,
        expired: false,
      });

      const first = await POST(
        authRequest("POST", { ip: freshIp(), key: "vx_live_ok", body: { url: "https://example.com" } })
      );
      expect(first.status).toBe(200);
      expect(first.headers.get("X-RateLimit-Limit")).toBe(String(burst));
      expect(first.headers.get("X-RateLimit-Remaining")).toBe(String(burst - 1));
      expect(first.headers.get("X-RateLimit-Daily-Limit")).toBe(String(daily));
      expect(first.headers.get("X-RateLimit-Daily-Remaining")).toBe(String(daily - 1));
      expect(first.headers.get("X-Audit-Quota-Limit")).toBe(String(daily));

      for (let index = 1; index < daily; index += 1) {
        await consumeAuditQuota(uid, plan);
      }
      const denied = await POST(
        authRequest("POST", { ip: freshIp(), key: "vx_live_ok", body: { url: "https://example.com" } })
      );
      expect(denied.status).toBe(402);
      expect(denied.headers.get("X-RateLimit-Limit")).toBe(String(burst));
      expect(denied.headers.get("X-RateLimit-Daily-Limit")).toBe(String(daily));
      expect(denied.headers.get("X-RateLimit-Daily-Remaining")).toBe("0");
      expect(denied.headers.get("X-Audit-Quota-Limit")).toBe(String(daily));
      const body = (await denied.json()) as {
        code?: string;
        plan?: string;
        limit?: number;
      };
      expect(body).toMatchObject({
        code: "audit_quota_exceeded",
        plan,
        limit: daily,
      });
    }
  );

  it("keeps rate-limit headers on validation errors", async () => {
    const keyId = `post-invalid-${Date.now()}`;
    verifyApiKeyMock.mockResolvedValue(verifiedKey(keyId));

    const response = await POST(
      authRequest("POST", { ip: freshIp(), key: "vx_live_ok", body: { url: "" } })
    );
    expect(response.status).toBe(400);
    expect((await response.json()).code).toBe("invalid_url");
    expect(response.headers.get("X-RateLimit-Limit")).toBe("10");
    expect(response.headers.get("X-RateLimit-Remaining")).toBe("9");
    expect(response.headers.get("X-RateLimit-Reset")).toBeTruthy();
  });
});
