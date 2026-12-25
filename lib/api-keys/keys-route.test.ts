import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { API_IP_RATE_LIMIT, consumeApiIpRateLimit } from "./rate-limit";

const isAdminAvailableMock = vi.hoisted(() => vi.fn());
const listApiKeysMock = vi.hoisted(() => vi.fn());
const createApiKeyMock = vi.hoisted(() => vi.fn());
const revokeApiKeyMock = vi.hoisted(() => vi.fn());
const verifyRequestUserMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/api-keys/keys", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api-keys/keys")>();
  return {
    ...actual,
    isAdminAvailable: isAdminAvailableMock,
    listApiKeys: listApiKeysMock,
    createApiKey: createApiKeyMock,
    revokeApiKey: revokeApiKeyMock,
  };
});

vi.mock("@/lib/auth/token", () => ({
  AuthVerificationError: class AuthVerificationError extends Error {
    status: number;
    constructor(message: string, status = 401) {
      super(message);
      this.status = status;
    }
  },
  verifyRequestUser: verifyRequestUserMock,
}));

let GET: typeof import("@/app/api/v1/keys/route").GET;
let POST: typeof import("@/app/api/v1/keys/route").POST;
let DELETE: typeof import("@/app/api/v1/keys/[id]/route").DELETE;

beforeAll(async () => {
  ({ GET, POST } = await import("@/app/api/v1/keys/route"));
  ({ DELETE } = await import("@/app/api/v1/keys/[id]/route"));
});

let ipCounter = 0;
function freshIp(): string {
  ipCounter += 1;
  return `192.0.2.${ipCounter}`;
}

function request(
  method: "GET" | "POST" | "DELETE",
  ip: string,
  body?: unknown
): Request {
  const headers = new Headers({
    "x-forwarded-for": ip,
    authorization: "Bearer firebase-id-token",
  });
  if (method === "POST") headers.set("content-type", "application/json");
  return new Request("https://vexora.test/api/v1/keys", {
    method,
    headers,
    body: method === "POST" ? JSON.stringify(body ?? {}) : undefined,
  });
}

const USER = { uid: "user-1", email: "owner@example.com", emailVerified: true };

beforeEach(() => {
  isAdminAvailableMock.mockReturnValue(true);
  verifyRequestUserMock.mockReset();
  verifyRequestUserMock.mockResolvedValue(USER);
  listApiKeysMock.mockReset();
  listApiKeysMock.mockResolvedValue([]);
  createApiKeyMock.mockReset();
  createApiKeyMock.mockResolvedValue({
    keyId: "abcdef1234567890",
    name: "CI",
    prefix: "vx_live_abc",
    createdAt: 1,
    lastUsedAt: null,
    revokedAt: null,
    key: "vx_live_abcdef1234567890_secret",
  });
  revokeApiKeyMock.mockReset();
  revokeApiKeyMock.mockResolvedValue(true);
});

describe("rate limiting on /api/v1/keys", () => {
  it("includes per-IP headers on successful key list responses", async () => {
    const response = await GET(request("GET", freshIp()));
    expect(response.status).toBe(200);
    expect(response.headers.get("X-RateLimit-Limit")).toBe(String(API_IP_RATE_LIMIT));
    expect(response.headers.get("X-RateLimit-Remaining")).toBe(
      String(API_IP_RATE_LIMIT - 1)
    );
    expect(Number(response.headers.get("X-RateLimit-Reset"))).toBeGreaterThan(
      Math.floor(Date.now() / 1000)
    );
    expect(response.headers.get("Retry-After")).toBeNull();
  });

  it("returns 429 with Retry-After once a session IP is over budget", async () => {
    const ip = freshIp();
    for (let index = 0; index < API_IP_RATE_LIMIT; index += 1) {
      await consumeApiIpRateLimit(ip);
    }

    const response = await GET(request("GET", ip));
    expect(response.status).toBe(429);
    expect(response.headers.get("X-RateLimit-Limit")).toBe(String(API_IP_RATE_LIMIT));
    expect(response.headers.get("X-RateLimit-Remaining")).toBe("0");
    expect(Number(response.headers.get("Retry-After"))).toBeGreaterThanOrEqual(1);
    expect(Number(response.headers.get("X-RateLimit-Reset"))).toBeGreaterThan(
      Math.floor(Date.now() / 1000)
    );
    expect((await response.json()).code).toBe("rate_limited");
    expect(verifyRequestUserMock).not.toHaveBeenCalled();
  });

  it("rate limits key creation per IP before touching Firestore", async () => {
    const ip = freshIp();
    for (let index = 0; index < API_IP_RATE_LIMIT; index += 1) {
      await consumeApiIpRateLimit(ip);
    }

    const response = await POST(request("POST", ip, { name: "CI" }));
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBeTruthy();
    expect(listApiKeysMock).not.toHaveBeenCalled();
    expect(createApiKeyMock).not.toHaveBeenCalled();
  });

  it("rate limits key revocation per IP and sends headers on success", async () => {
    const blockedIp = freshIp();
    for (let index = 0; index < API_IP_RATE_LIMIT; index += 1) {
      await consumeApiIpRateLimit(blockedIp);
    }
    const blocked = await DELETE(request("DELETE", blockedIp), {
      params: Promise.resolve({ id: "abcdef1234567890" }),
    });
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("Retry-After")).toBeTruthy();
    expect(revokeApiKeyMock).not.toHaveBeenCalled();

    const ok = await DELETE(request("DELETE", freshIp()), {
      params: Promise.resolve({ id: "abcdef1234567890" }),
    });
    expect(ok.status).toBe(200);
    expect(ok.headers.get("X-RateLimit-Limit")).toBe(String(API_IP_RATE_LIMIT));
    expect(ok.headers.get("X-RateLimit-Remaining")).toBe(String(API_IP_RATE_LIMIT - 1));
    expect(await ok.json()).toEqual({ ok: true });
  });
});
