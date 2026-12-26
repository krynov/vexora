import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const verifyMock = vi.hoisted(() => vi.fn());
const planMock = vi.hoisted(() => vi.fn());
const runAuditMock = vi.hoisted(() =>
  vi.fn(async (url: string) => ({
    requestedUrl: url,
    finalUrl: url,
    hostname: new URL(url).hostname,
    fetchedAt: "2026-01-01T00:00:00.000Z",
    responseTimeMs: 100,
    overallScore: url.includes("1.1.1.1") ? 9.2 : 7.4,
    categories: [
      {
        id: "seo",
        title: "SEO",
        description: "",
        score: url.includes("1.1.1.1") ? 10 : 6,
        passed: 0,
        total: 0,
        items: [],
      },
    ],
    fixes: [],
  }))
);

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

vi.mock("@/lib/plans/user-plan", () => ({
  readUserPlan: planMock,
  getEffectivePlan: async (uid: string) => (await planMock(uid)).effectivePlan,
}));

vi.mock("@/lib/audit/engine", () => ({ runAudit: runAuditMock }));

vi.mock("@/lib/audit/guard", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./guard")>();
  return {
    ...actual,
    rateLimit: limitMock,
    assertPublicHttpUrl: async (url: string) => url,
  };
});

let POST: typeof import("@/app/api/battle/route").POST;

beforeAll(async () => {
  ({ POST } = await import("@/app/api/battle/route"));
});

beforeEach(() => {
  planMock.mockReset();
  planMock.mockResolvedValue({ effectivePlan: "free" });
});

function request(
  url = "https://1.1.1.1/",
  competitorUrl = "https://8.8.8.8/",
  captchaToken?: string
) {
  return new Request("http://localhost/api/battle", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(
      captchaToken ? { url, competitorUrl, captchaToken } : { url, competitorUrl }
    ),
  });
}

const verifiedUser = {
  uid: "battle-user",
  email: "verified@example.com",
  emailVerified: true as const,
  provider: "firebase" as const,
};

describe("POST /api/battle", () => {
  it("rejects signed-out requests with 401", async () => {
    const { AuthVerificationError } = await import("@/lib/auth/token");
    verifyMock.mockRejectedValueOnce(new AuthVerificationError("Sign in to run an audit.", 401));
    const response = await POST(request());
    expect(response.status).toBe(401);
    expect(runAuditMock).not.toHaveBeenCalled();
  });

  it("runs both sites, returns a winner and charges one quota slot", async () => {
    verifyMock.mockResolvedValue({ ...verifiedUser, uid: `battle-${Date.now()}` });
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(response.headers.get("x-audit-quota-limit")).toBe("2");
    expect(response.headers.get("x-audit-quota-remaining")).toBe("1");

    const body = (await response.json()) as {
      summary: { winner: string; lead: number };
    };
    expect(body.summary.winner).toBe("yours");
    expect(body.summary.lead).toBe(1.8);
    expect(runAuditMock).toHaveBeenCalledTimes(2);
  });

  it("rejects identical hosts without spending quota", async () => {
    verifyMock.mockResolvedValue({ ...verifiedUser, uid: `battle-same-${Date.now()}` });
    const callsBefore = runAuditMock.mock.calls.length;
    const response = await POST(request("https://1.1.1.1/", "https://1.1.1.1/other"));
    expect(response.status).toBe(400);
    expect(runAuditMock.mock.calls.length).toBe(callsBefore);
  });

  it("stops the third free-plan battle for the same account with a structured 402", async () => {
    verifyMock.mockResolvedValue({ ...verifiedUser, uid: `battle-quota-${Date.now()}` });
    for (let attempt = 0; attempt < 2; attempt += 1) {
      expect((await POST(request())).status).toBe(200);
    }
    const third = await POST(request());
    expect(third.status).toBe(402);
    expect(third.headers.get("retry-after")).toBeTruthy();
    expect(third.headers.get("x-audit-quota-reset")).toBeTruthy();
    const body = (await third.json()) as {
      code?: string;
      plan?: string;
      limit?: number;
      upgradeUrl?: string;
    };
    expect(body).toMatchObject({
      code: "audit_quota_exceeded",
      plan: "free",
      limit: 2,
      upgradeUrl: "/pricing",
    });
  });

  it("charges Standard battles against the 5/day allowance", async () => {
    const uid = `battle-growth-${Date.now()}`;
    verifyMock.mockResolvedValue({ ...verifiedUser, uid });
    planMock.mockResolvedValue({ effectivePlan: "growth" });
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const response = await POST(request());
      expect(response.status).toBe(200);
      expect(response.headers.get("x-audit-quota-limit")).toBe("5");
    }
    const sixth = await POST(request());
    expect(sixth.status).toBe(402);
    expect((await sixth.json())).toMatchObject({
      code: "audit_quota_exceeded",
      plan: "growth",
      limit: 5,
    });
  });
});

describe("POST /api/battle bot verification", () => {
  const originalSecret = process.env.TURNSTILE_SECRET_KEY;

  afterEach(() => {
    if (originalSecret === undefined) delete process.env.TURNSTILE_SECRET_KEY;
    else process.env.TURNSTILE_SECRET_KEY = originalSecret;
    vi.unstubAllGlobals();
  });

  it("rejects a battle with no token when configured", async () => {
    process.env.TURNSTILE_SECRET_KEY = "secret";
    vi.stubGlobal("fetch", vi.fn());
    verifyMock.mockResolvedValue({ ...verifiedUser, uid: `battle-captcha-missing-${Date.now()}` });
    const before = runAuditMock.mock.calls.length;

    const response = await POST(request());

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "captcha_required" });
    expect(runAuditMock.mock.calls.length).toBe(before);
  });

  it("accepts a token verified for the battle action", async () => {
    process.env.TURNSTILE_SECRET_KEY = "secret";
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ success: true, action: "battle" }), {
        status: 200,
      })
    );
    vi.stubGlobal("fetch", fetchMock);
    verifyMock.mockResolvedValue({ ...verifiedUser, uid: `battle-captcha-valid-${Date.now()}` });

    const response = await POST(request("https://1.1.1.1/", "https://8.8.8.8/", "token-battle"));

    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledOnce();
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect((init.body as URLSearchParams).get("response")).toBe("token-battle");
  });

  it("rejects a token minted for a different action", async () => {
    process.env.TURNSTILE_SECRET_KEY = "secret";
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ success: true, action: "audit" }), {
          status: 200,
        })
      )
    );
    verifyMock.mockResolvedValue({ ...verifiedUser, uid: `battle-captcha-wrong-${Date.now()}` });
    const before = runAuditMock.mock.calls.length;

    const response = await POST(request("https://1.1.1.1/", "https://8.8.8.8/", "token-audit"));

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "captcha_failed" });
    expect(runAuditMock.mock.calls.length).toBe(before);
  });
});
