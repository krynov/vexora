import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const applyPlanMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/plans/user-plan", () => ({
  applyUserPlanChange: applyPlanMock,
}));

import { PATCH, POST } from "@/app/api/admin/plans/route";

const ADMIN_KEY = "test-admin-api-key";
const originalAdminKey = process.env.ADMIN_API_KEY;

function request(
  body: unknown,
  options: { method?: "POST" | "PATCH"; authorization?: string | null; raw?: string } = {}
): Request {
  const headers = new Headers({ "content-type": "application/json" });
  if (options.authorization !== null) {
    headers.set("authorization", `Bearer ${options.authorization ?? ADMIN_KEY}`);
  }
  return new Request("https://vexora.test/api/admin/plans", {
    method: options.method ?? "POST",
    headers,
    body: options.raw ?? JSON.stringify(body),
  });
}

const SUCCESS = {
  ok: true as const,
  uid: "user-1",
  action: "extend",
  plan: "growth" as const,
  planExpiresAt: Date.UTC(2026, 1, 1),
  billingProvider: "manual",
  previous: {
    plan: "free" as const,
    effectivePlan: "free" as const,
    planExpiresAt: null,
    billingProvider: "none",
    expired: false,
  },
  logId: "audit-log-1",
};

beforeEach(() => {
  process.env.ADMIN_API_KEY = ADMIN_KEY;
  applyPlanMock.mockReset();
  applyPlanMock.mockResolvedValue(SUCCESS);
});

afterEach(() => {
  if (originalAdminKey === undefined) delete process.env.ADMIN_API_KEY;
  else process.env.ADMIN_API_KEY = originalAdminKey;
});

describe("POST /api/admin/plans auth and validation", () => {
  it("returns 503 when ADMIN_API_KEY is not configured", async () => {
    delete process.env.ADMIN_API_KEY;
    const response = await POST(request({ uid: "user-1", plan: "growth" }));
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ code: "admin_not_configured" });
    expect(applyPlanMock).not.toHaveBeenCalled();
  });

  it("returns 401 for missing, malformed or wrong bearer tokens", async () => {
    for (const authorization of [null, "wrong-key", "Basic abc", ""]) {
      const response = await POST(
        request({ uid: "user-1", plan: "growth" }, { authorization })
      );
      expect(response.status).toBe(401);
      expect(await response.json()).toMatchObject({ code: "unauthorized" });
    }
    expect(applyPlanMock).not.toHaveBeenCalled();
  });

  it("rejects invalid JSON and oversized/invalid bodies", async () => {
    const invalidJson = await POST(
      request(null, { raw: "{not json" })
    );
    expect(invalidJson.status).toBe(400);
    expect(await invalidJson.json()).toMatchObject({ code: "invalid_json" });

    const tooLarge = await POST(request(null, { raw: "x".repeat(17_000) }));
    expect(tooLarge.status).toBe(413);
    expect(await tooLarge.json()).toMatchObject({ code: "payload_too_large" });
  });

  it.each([
    [{ uid: "bad/uid", plan: "growth" }, "invalid_uid"],
    [{ uid: "..", plan: "growth" }, "invalid_uid"],
    [{ uid: "user-1", plan: "enterprise" }, "invalid_plan"],
    [{ uid: "user-1", plan: "growth", extendDays: 0 }, "invalid_extend_days"],
    [{ uid: "user-1", plan: "growth", extendDays: 1.5 }, "invalid_extend_days"],
    [{ uid: "user-1", plan: "growth", extendDays: 3_651 }, "invalid_extend_days"],
    [
      { uid: "user-1", plan: "growth", planExpiresAt: "2020-01-01T00:00:00.000Z" },
      "expiry_in_past",
    ],
    [
      {
        uid: "user-1",
        plan: "growth",
        planExpiresAt: new Date(Date.now() + 86_400_000).toISOString(),
        extendDays: 30,
      },
      "conflicting_expiry",
    ],
    [
      { uid: "user-1", plan: "growth", planExpiresAt: "not a date" },
      "invalid_expiry",
    ],
  ])("rejects invalid plan input (%#)", async (body, code) => {
    const response = await POST(request(body));
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code });
    expect(applyPlanMock).not.toHaveBeenCalled();
  });
});

describe("POST/PATCH /api/admin/plans assignments", () => {
  it("assigns/extend a plan and forwards actor/source/audit fields", async () => {
    const response = await POST(
      request({
        uid: " user-1 ",
        plan: "growth",
        extendDays: 30,
        billingProvider: "Crypto",
        note: "  PK transfer received  ",
      })
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      ok: true,
      uid: "user-1",
      action: "extend",
      plan: "growth",
      planExpiresAt: SUCCESS.planExpiresAt,
      billingProvider: "manual",
      previous: SUCCESS.previous,
      auditLogId: "audit-log-1",
    });
    const arg = applyPlanMock.mock.calls[0][0] as Record<string, unknown>;
    expect(arg).toMatchObject({
      uid: "user-1",
      plan: "growth",
      extendDays: 30,
      billingProvider: "crypto",
      note: "PK transfer received",
      actor: "admin_api",
      source: "admin_plans",
      action: "extend",
    });
    expect(arg.planExpiresAt).toBeUndefined();
  });

  it("uses an explicit future expiry and derives the assign action", async () => {
    const expiry = new Date(Date.now() + 10 * 86_400_000).toISOString();
    applyPlanMock.mockResolvedValue({ ...SUCCESS, action: "assign" });

    const response = await POST(
      request({ uid: "user-2", plan: "pro", planExpiresAt: expiry })
    );
    expect(response.status).toBe(200);
    const arg = applyPlanMock.mock.calls[0][0] as Record<string, unknown>;
    expect(arg).toMatchObject({
      uid: "user-2",
      plan: "pro",
      planExpiresAt: Date.parse(expiry),
      action: "assign",
    });
    expect(arg.billingProvider).toBe("manual");
  });

  it("maps plan free to a downgrade with no provider", async () => {
    applyPlanMock.mockResolvedValue({
      ...SUCCESS,
      action: "downgrade",
      plan: "free",
      planExpiresAt: null,
      billingProvider: "none",
    });
    const response = await PATCH(
      request(
        { uid: "user-3", plan: "free" },
        { method: "PATCH", authorization: ADMIN_KEY }
      )
    );
    expect(response.status).toBe(200);
    const arg = applyPlanMock.mock.calls[0][0] as Record<string, unknown>;
    expect(arg).toMatchObject({
      uid: "user-3",
      plan: "free",
      billingProvider: "none",
      action: "downgrade",
    });
  });

  it("supports the userId alias", async () => {
    await POST(request({ userId: "user-alias", plan: "growth" }));
    expect(applyPlanMock).toHaveBeenCalledWith(
      expect.objectContaining({ uid: "user-alias", plan: "growth" })
    );
  });

  it("propagates Firestore availability and validation errors from the helper", async () => {
    applyPlanMock.mockResolvedValue({
      ok: false,
      status: 503,
      code: "plan_store_unavailable",
      error: "Plan storage isn't configured on this deployment (Firebase Admin SDK missing).",
    });
    const unavailable = await POST(request({ uid: "user-1", plan: "growth" }));
    expect(unavailable.status).toBe(503);
    expect(await unavailable.json()).toMatchObject({
      code: "plan_store_unavailable",
    });

    applyPlanMock.mockResolvedValue({
      ok: false,
      status: 400,
      code: "invalid_uid",
      error: "Bad uid",
    });
    const invalid = await POST(request({ uid: "user-1", plan: "growth" }));
    expect(invalid.status).toBe(400);
    expect(await invalid.json()).toMatchObject({ code: "invalid_uid" });
  });
});
