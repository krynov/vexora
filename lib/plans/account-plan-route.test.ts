import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const verifyMock = vi.hoisted(() => vi.fn());
const readPlanMock = vi.hoisted(() => vi.fn());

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
  readUserPlan: readPlanMock,
}));

let GET: typeof import("@/app/api/account/plan/route").GET;

beforeAll(async () => {
  ({ GET } = await import("@/app/api/account/plan/route"));
});

beforeEach(() => {
  verifyMock.mockReset();
  readPlanMock.mockReset();
});

function request(): Request {
  return new Request("https://vexora.test/api/account/plan", {
    method: "GET",
    headers: { authorization: "Bearer token" },
  });
}

describe("GET /api/account/plan", () => {
  it("returns the active paid plan with expiry and limits", async () => {
    const expiresAt = Date.UTC(2026, 1, 15, 0, 0, 0);
    verifyMock.mockResolvedValue({
      uid: "user-1",
      email: "user@example.com",
      emailVerified: true,
    });
    readPlanMock.mockResolvedValue({
      uid: "user-1",
      plan: "pro",
      effectivePlan: "pro",
      storedPlan: "pro",
      planExpiresAt: expiresAt,
      billingProvider: "lemonsqueezy",
      expired: false,
      expiredPlan: null,
      configured: true,
    });

    const response = await GET(request());
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({
      uid: "user-1",
      email: "user@example.com",
      plan: "pro",
      effectivePlan: "pro",
      storedPlan: "pro",
      planExpiresAt: expiresAt,
      planExpiresAtIso: "2026-02-15T00:00:00.000Z",
      billingProvider: "lemonsqueezy",
      expired: false,
      limits: { auditsPerDay: 8, apiRequestsPerMinute: 60 },
    });
    expect(readPlanMock).toHaveBeenCalledWith("user-1");
  });

  it("returns the free plan limits and a null ISO expiry", async () => {
    verifyMock.mockResolvedValue({
      uid: "user-2",
      email: "free@example.com",
      emailVerified: true,
    });
    readPlanMock.mockResolvedValue({
      uid: "user-2",
      plan: "free",
      effectivePlan: "free",
      storedPlan: "free",
      planExpiresAt: null,
      billingProvider: "none",
      expired: false,
      expiredPlan: null,
      configured: true,
    });

    const response = await GET(request());
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      plan: "free",
      planExpiresAt: null,
      planExpiresAtIso: null,
      limits: { auditsPerDay: 2, apiRequestsPerMinute: 10 },
    });
  });

  it("maps auth failures to 401 and unexpected auth outages to 503", async () => {
    const { AuthVerificationError } = await import("@/lib/auth/token");
    verifyMock.mockRejectedValueOnce(
      new AuthVerificationError("Sign in to continue.", 401)
    );
    const unauthorized = await GET(request());
    expect(unauthorized.status).toBe(401);
    expect(await unauthorized.json()).toMatchObject({
      error: "Sign in to continue.",
      code: "unauthorized",
    });
    expect(readPlanMock).not.toHaveBeenCalled();

    verifyMock.mockRejectedValueOnce(new Error("auth offline"));
    const unavailable = await GET(request());
    expect(unavailable.status).toBe(503);
    expect(await unavailable.json()).toMatchObject({ code: "auth_unavailable" });
  });
});
