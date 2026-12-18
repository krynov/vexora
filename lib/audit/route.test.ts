import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const verifyMock = vi.hoisted(() => vi.fn());
const runAuditMock = vi.hoisted(() => vi.fn(async () => ({ overallScore: 9.1 })));
const limitMock = vi.hoisted(() => {
  const buckets = new Map<string, { count: number; resetAt: number }>();
  return vi.fn(async (key: string, limit = 10, windowMs = 60_000) => {
    const now = Date.now();
    const bucket = buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      return { allowed: true, retryAfter: 0, remaining: limit - 1 };
    }
    if (bucket.count >= limit) {
      return {
        allowed: false,
        retryAfter: Math.ceil((bucket.resetAt - now) / 1_000),
        remaining: 0,
      };
    }
    bucket.count += 1;
    return { allowed: true, retryAfter: 0, remaining: limit - bucket.count };
  });
});

vi.mock("@/lib/auth/token", () => ({
  AuthVerificationError: class AuthVerificationError extends Error {
    status: number;
    constructor(message: string, status: number) {
      super(message);
      this.status = status;
    }
  },
  verifyRequestUser: verifyMock,
}));

vi.mock("@/lib/audit/engine", () => ({ runAudit: runAuditMock }));

vi.mock("@/lib/audit/guard", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./guard")>();
  return { ...actual, rateLimit: limitMock };
});

let POST: typeof import("@/app/api/audit/route").POST;

beforeAll(async () => {
  ({ POST } = await import("@/app/api/audit/route"));
});

function request(url = "https://1.1.1.1/", captchaToken?: string) {
  return new Request("http://localhost/api/audit", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(captchaToken ? { url, captchaToken } : { url }),
  });
}

describe("POST /api/audit account quota", () => {
  it("allows exactly five scans per account and rejects the sixth", async () => {
    const uid = `route-quota-${Date.now()}-${Math.random()}`;
    verifyMock.mockResolvedValue({
      uid,
      email: "verified@example.com",
      emailVerified: true,
      provider: "firebase",
    });

    const statuses: number[] = [];
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const response = await POST(request());
      statuses.push(response.status);
      if (attempt === 0) {
        expect(response.headers.get("x-audit-quota-limit")).toBe("5");
        expect(response.headers.get("x-audit-quota-remaining")).toBe("4");
      }
      if (attempt === 4) {
        expect(response.headers.get("x-audit-quota-remaining")).toBe("0");
      }
      if (attempt === 5) {
        expect(response.headers.get("retry-after")).toBeTruthy();
        const body = (await response.json()) as { error?: string; remaining?: number };
        expect(body.error).toMatch(/used all 5 free audits/i);
        expect(body.remaining).toBe(0);
      }
    }

    expect(statuses).toEqual([200, 200, 200, 200, 200, 429]);
    expect(runAuditMock).toHaveBeenCalledTimes(5);
  });
});

describe("POST /api/audit bot verification", () => {
  const originalSecret = process.env.TURNSTILE_SECRET_KEY;
  const verifiedUser = {
    email: "verified@example.com",
    emailVerified: true,
    provider: "firebase",
  };

  afterEach(() => {
    if (originalSecret === undefined) delete process.env.TURNSTILE_SECRET_KEY;
    else process.env.TURNSTILE_SECRET_KEY = originalSecret;
    vi.unstubAllGlobals();
  });

  it("rejects a request with no token when configured, before quota", async () => {
    process.env.TURNSTILE_SECRET_KEY = "secret";
    vi.stubGlobal("fetch", vi.fn());
    verifyMock.mockResolvedValue({
      ...verifiedUser,
      uid: `captcha-missing-${Date.now()}`,
    });
    const before = runAuditMock.mock.calls.length;

    const response = await POST(request());

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "captcha_required" });
    expect(runAuditMock.mock.calls.length).toBe(before);
    expect(response.headers.get("x-audit-quota-remaining")).toBeNull();
  });

  it("verifies the token with Cloudflare, pinned to the audit action", async () => {
    process.env.TURNSTILE_SECRET_KEY = "secret";
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ success: true, action: "audit" }), {
        status: 200,
      })
    );
    vi.stubGlobal("fetch", fetchMock);
    verifyMock.mockResolvedValue({
      ...verifiedUser,
      uid: `captcha-valid-${Date.now()}`,
    });

    const response = await POST(request("https://1.1.1.1/", "token-abc"));

    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain("challenges.cloudflare.com/turnstile/v0/siteverify");
    const form = init.body as URLSearchParams;
    expect(form.get("secret")).toBe("secret");
    expect(form.get("response")).toBe("token-abc");
  });

  it("rejects a declined token without spending quota", async () => {
    process.env.TURNSTILE_SECRET_KEY = "secret";
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ success: false }), { status: 200 })
      )
    );
    verifyMock.mockResolvedValue({
      ...verifiedUser,
      uid: `captcha-declined-${Date.now()}`,
    });
    const before = runAuditMock.mock.calls.length;

    const response = await POST(request("https://1.1.1.1/", "bad-token"));

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "captcha_failed" });
    expect(runAuditMock.mock.calls.length).toBe(before);
  });

  it("returns 503 when Cloudflare cannot be reached", async () => {
    process.env.TURNSTILE_SECRET_KEY = "secret";
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    verifyMock.mockResolvedValue({
      ...verifiedUser,
      uid: `captcha-offline-${Date.now()}`,
    });

    const response = await POST(request("https://1.1.1.1/", "token-abc"));

    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ code: "captcha_unavailable" });
  });
});
