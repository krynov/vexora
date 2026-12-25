import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  API_DAILY_LIMIT,
  API_IP_RATE_LIMIT,
  API_RATE_LIMIT,
  consumeApiDailyQuota,
  consumeApiRateLimit,
} from "./rate-limit";

const isAdminAvailableMock = vi.hoisted(() => vi.fn());
const verifyApiKeyMock = vi.hoisted(() => vi.fn());
const listAuditSummariesMock = vi.hoisted(() => vi.fn());
const recordAuditMock = vi.hoisted(() => vi.fn());
const runAuditMock = vi.hoisted(() => vi.fn());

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
    expect(response.headers.get("X-RateLimit-Limit")).toBe(String(API_RATE_LIMIT));
    expect(response.headers.get("X-RateLimit-Remaining")).toBe(String(API_RATE_LIMIT - 1));
    expect(Number(response.headers.get("X-RateLimit-Reset"))).toBeGreaterThan(
      Math.floor(Date.now() / 1000)
    );
  });

  it("returns 429 with Retry-After and standard headers once the key bucket is spent", async () => {
    const keyId = `get-blocked-${Date.now()}`;
    for (let index = 0; index < API_RATE_LIMIT; index += 1) {
      await consumeApiRateLimit(keyId);
    }
    verifyApiKeyMock.mockResolvedValue(verifiedKey(keyId));

    const response = await GET(authRequest("GET", { ip: freshIp(), key: "vx_live_ok" }));
    expect(response.status).toBe(429);
    expect(response.headers.get("X-RateLimit-Limit")).toBe(String(API_RATE_LIMIT));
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
    expect(response.headers.get("X-RateLimit-Limit")).toBe(String(API_RATE_LIMIT));
    expect(response.headers.get("X-RateLimit-Remaining")).toBe(String(API_RATE_LIMIT - 1));
    expect(response.headers.get("X-RateLimit-Daily-Limit")).toBe(String(API_DAILY_LIMIT));
    expect(response.headers.get("X-RateLimit-Daily-Remaining")).toBe(
      String(API_DAILY_LIMIT - 1)
    );
    expect(Number(response.headers.get("X-RateLimit-Daily-Reset"))).toBeGreaterThan(
      Math.floor(Date.now() / 1000) + 3600
    );
  });

  it("returns 429 with the daily quota headers when the daily cap is reached", async () => {
    const keyId = `post-daily-${Date.now()}`;
    for (let index = 0; index < API_DAILY_LIMIT; index += 1) {
      await consumeApiDailyQuota(keyId);
    }
    verifyApiKeyMock.mockResolvedValue(verifiedKey(keyId));

    const response = await POST(
      authRequest("POST", { ip: freshIp(), key: "vx_live_ok", body: { url: "https://example.com" } })
    );
    expect(response.status).toBe(429);
    expect(response.headers.get("X-RateLimit-Limit")).toBe(String(API_DAILY_LIMIT));
    expect(response.headers.get("X-RateLimit-Remaining")).toBe("0");
    expect(response.headers.get("X-RateLimit-Daily-Limit")).toBe(String(API_DAILY_LIMIT));
    expect(Number(response.headers.get("Retry-After"))).toBeGreaterThanOrEqual(1);
    expect(Number(response.headers.get("X-RateLimit-Reset"))).toBeGreaterThan(
      Math.floor(Date.now() / 1000) + 3600
    );
    const body = await response.json();
    expect(body.code).toBe("daily_limit");
    expect(runAuditMock).not.toHaveBeenCalled();
  });

  it("keeps rate-limit headers on validation errors", async () => {
    const keyId = `post-invalid-${Date.now()}`;
    verifyApiKeyMock.mockResolvedValue(verifiedKey(keyId));

    const response = await POST(
      authRequest("POST", { ip: freshIp(), key: "vx_live_ok", body: { url: "" } })
    );
    expect(response.status).toBe(400);
    expect((await response.json()).code).toBe("invalid_url");
    expect(response.headers.get("X-RateLimit-Limit")).toBe(String(API_RATE_LIMIT));
    expect(response.headers.get("X-RateLimit-Remaining")).toBe(String(API_RATE_LIMIT - 1));
    expect(response.headers.get("X-RateLimit-Reset")).toBeTruthy();
  });
});
