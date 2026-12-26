import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const applyPlanMock = vi.hoisted(() => vi.fn());
const listLogsMock = vi.hoisted(() => vi.fn());
const resolveUidMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/plans/user-plan", () => ({
  applyUserPlanChange: applyPlanMock,
}));

vi.mock("@/lib/plans/audit-log-store", () => ({
  listPlanAuditLogs: listLogsMock,
}));

vi.mock("@/lib/admin/users", () => ({
  resolveUidByEmail: resolveUidMock,
}));

import { PATCH, POST, GET } from "@/app/api/admin/plans/route";
import {
  ADMIN_SESSION_COOKIE,
  createAdminSessionToken,
} from "@/lib/admin/auth";

const ADMIN_KEY = "test-admin-api-key";
const originalAdminKey = process.env.ADMIN_API_KEY;

function request(
  body: unknown,
  options: {
    method?: "POST" | "PATCH";
    authorization?: string | null;
    raw?: string;
    headers?: Record<string, string>;
  } = {}
): Request {
  const headers = new Headers({ "content-type": "application/json" });
  if (options.authorization !== null) {
    headers.set("authorization", `Bearer ${options.authorization ?? ADMIN_KEY}`);
  }
  for (const [name, value] of Object.entries(options.headers ?? {})) {
    headers.set(name, value);
  }
  return new Request("https://vexora.test/api/admin/plans", {
    method: options.method ?? "POST",
    headers,
    body: options.raw ?? JSON.stringify(body),
  });
}

function getRequest(
  query = "",
  headers: Record<string, string> = { authorization: `Bearer ${ADMIN_KEY}` }
): Request {
  return new Request(`https://vexora.test/api/admin/plans${query}`, {
    method: "GET",
    headers,
  });
}

function sessionCookie(): string {
  const token = createAdminSessionToken(ADMIN_KEY);
  return `${ADMIN_SESSION_COOKIE}=${token}`;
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
  listLogsMock.mockReset();
  listLogsMock.mockResolvedValue({ ok: true, logs: [] });
  resolveUidMock.mockReset();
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

describe("unified admin auth on plan routes", () => {
  it("accepts x-admin-key and records the admin_api actor", async () => {
    const response = await POST(
      request(
        { uid: "user-1", plan: "growth", extendDays: 30 },
        { authorization: null, headers: { "x-admin-key": ADMIN_KEY } }
      )
    );
    expect(response.status).toBe(200);
    expect(applyPlanMock.mock.calls[0][0]).toMatchObject({ actor: "admin_api" });
  });

  it("accepts a signed admin session cookie and records the admin_session actor", async () => {
    const response = await POST(
      request(
        { uid: "user-1", plan: "growth", extendDays: 30 },
        { authorization: null, headers: { cookie: sessionCookie() } }
      )
    );
    expect(response.status).toBe(200);
    expect(applyPlanMock.mock.calls[0][0]).toMatchObject({
      actor: "admin_session",
      source: "admin_plans",
    });
  });

  it("rejects a wrong x-admin-key or invalid cookie with 401", async () => {
    const invalidHeaders: Array<Record<string, string>> = [
      { "x-admin-key": "wrong-key" },
      { cookie: `${ADMIN_SESSION_COOKIE}=v1.9999999999999.nonce.signature` },
      { cookie: `${ADMIN_SESSION_COOKIE}=garbage` },
    ];
    for (const headers of invalidHeaders) {
      const response = await POST(
        request(
          { uid: "user-1", plan: "growth" },
          { authorization: null, headers }
        )
      );
      expect(response.status).toBe(401);
      expect(await response.json()).toMatchObject({ code: "unauthorized" });
    }
    expect(applyPlanMock).not.toHaveBeenCalled();
  });

  it("returns 503 before reading the body when admin auth is unconfigured", async () => {
    delete process.env.ADMIN_API_KEY;
    const response = await POST(
      request(null, { authorization: null, raw: "{not json" })
    );
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ code: "admin_not_configured" });
  });
});

describe("email targets, ticket refs and validation on /api/admin/plans", () => {
  const SUCCESS_EMAIL = { ...SUCCESS, uid: "uid-from-email" };

  it("resolves an email to a uid before assigning the plan", async () => {
    resolveUidMock.mockResolvedValue({ ok: true, uid: "uid-from-email" });
    applyPlanMock.mockResolvedValue(SUCCESS_EMAIL);

    const response = await POST(
      request({
        email: "  Owner@Example.com ",
        plan: "growth",
        extendDays: 30,
        ticketRef: "vx-fa6d97",
        note: "Local transfer received",
      })
    );

    expect(response.status).toBe(200);
    expect(resolveUidMock).toHaveBeenCalledWith("owner@example.com");
    expect(applyPlanMock.mock.calls[0][0]).toMatchObject({
      uid: "uid-from-email",
      plan: "growth",
      extendDays: 30,
      ticketRef: "VX-FA6D97",
      note: "Local transfer received",
      actor: "admin_api",
      source: "admin_plans",
      action: "extend",
    });
    expect((await response.json()) as unknown).toMatchObject({
      ok: true,
      uid: "uid-from-email",
      auditLogId: "audit-log-1",
    });
  });

  it("accepts the identifier alias for an email or a uid", async () => {
    resolveUidMock.mockResolvedValue({ ok: true, uid: "uid-alias" });
    await POST(request({ identifier: "person@example.com", plan: "pro" }));
    expect(resolveUidMock).toHaveBeenCalledWith("person@example.com");
    expect(applyPlanMock.mock.calls[0][0]).toMatchObject({
      uid: "uid-alias",
      plan: "pro",
    });

    await POST(request({ identifier: "plain-uid", plan: "pro" }));
    expect(resolveUidMock).toHaveBeenCalledTimes(1);
    expect(applyPlanMock.mock.calls[1][0]).toMatchObject({
      uid: "plain-uid",
      plan: "pro",
    });
  });

  it("propagates email lookup errors without writing the plan", async () => {
    resolveUidMock.mockResolvedValueOnce({
      ok: false,
      status: 404,
      code: "user_not_found",
      error: "No Vexora account uses that email address.",
    });
    const missing = await POST(
      request({ email: "missing@example.com", plan: "growth" })
    );
    expect(missing.status).toBe(404);
    expect(await missing.json()).toMatchObject({ code: "user_not_found" });

    resolveUidMock.mockResolvedValueOnce({
      ok: false,
      status: 503,
      code: "auth_lookup_failed",
      error: "Couldn't look up that email right now.",
    });
    const failed = await POST(
      request({ email: "user@example.com", plan: "growth" })
    );
    expect(failed.status).toBe(503);
    expect(await failed.json()).toMatchObject({ code: "auth_lookup_failed" });
    expect(applyPlanMock).not.toHaveBeenCalled();
  });

  it.each([
    [
      { uid: "user-1", email: "user@example.com", plan: "growth" },
      "invalid_identifier",
    ],
    [{ email: "not-an-email", plan: "growth" }, "invalid_email"],
    [{ uid: "user-1", plan: "growth", ticketRef: "VX-123" }, "invalid_ticket_ref"],
    [{ uid: "user-1", plan: "growth", ticketRef: 42 }, "invalid_ticket_ref"],
  ])("rejects invalid target/ticket input (%#)", async (body, code) => {
    const response = await POST(request(body));
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code });
    expect(applyPlanMock).not.toHaveBeenCalled();
    expect(resolveUidMock).not.toHaveBeenCalled();
  });
});

describe("GET /api/admin/plans audit logs", () => {
  const LOGS = [
    {
      id: "log-2",
      uid: "user-1",
      action: "extend",
      source: "admin_plans",
      actor: "admin_session",
      note: "PK transfer received",
      ticketRef: "VX-FA6D97",
      eventId: null,
      before: {
        plan: "free" as const,
        effectivePlan: "free" as const,
        planExpiresAt: null,
        billingProvider: "none" as const,
        expired: false,
      },
      after: {
        plan: "growth" as const,
        planExpiresAt: Date.UTC(2027, 0, 1),
        billingProvider: "manual" as const,
      },
      createdAt: Date.UTC(2026, 11, 20),
    },
  ];

  it("returns 401 when unauthenticated and never reads logs", async () => {
    const response = await GET(getRequest("", {}));
    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ code: "unauthorized" });
    expect(listLogsMock).not.toHaveBeenCalled();
  });

  it("returns recent logs with a session cookie, x-admin-key or bearer token", async () => {
    listLogsMock.mockResolvedValue({ ok: true, logs: LOGS });

    const viaCookie = await GET(
      getRequest("?limit=7", { cookie: sessionCookie() })
    );
    expect(viaCookie.status).toBe(200);
    expect(await viaCookie.json()).toEqual({ auditLogs: LOGS });
    expect(listLogsMock).toHaveBeenLastCalledWith({ limit: 7 });

    const viaHeader = await GET(
      getRequest("", { "x-admin-key": ADMIN_KEY })
    );
    expect(viaHeader.status).toBe(200);
    expect(listLogsMock).toHaveBeenLastCalledWith({ limit: 25 });

    const viaBearer = await GET(getRequest());
    expect(viaBearer.status).toBe(200);
  });

  it("validates the limit query parameter", async () => {
    for (const query of ["?limit=0", "?limit=abc", "?limit=101", "?limit=-1"]) {
      const response = await GET(getRequest(query));
      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ code: "invalid_limit" });
    }
    expect(listLogsMock).not.toHaveBeenCalled();

    const max = await GET(getRequest("?limit=100"));
    expect(max.status).toBe(200);
    expect(listLogsMock).toHaveBeenCalledWith({ limit: 100 });
  });

  it("returns 503 when the audit-log store fails", async () => {
    listLogsMock.mockResolvedValue({
      ok: false,
      status: 503,
      code: "audit_log_unavailable",
      error: "Couldn't load plan audit logs right now.",
    });
    const response = await GET(getRequest());
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ code: "audit_log_unavailable" });
  });
});
