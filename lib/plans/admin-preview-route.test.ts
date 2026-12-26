import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NormalizedPlanRecord } from "@/lib/plans/config";

const peekUserPlanMock = vi.hoisted(() => vi.fn());
const peekAuditQuotaMock = vi.hoisted(() => vi.fn());
const resolveUidByEmailMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/plans/user-plan", () => ({
  peekUserPlan: peekUserPlanMock,
}));

vi.mock("@/lib/audit/quota", () => ({
  peekAuditQuota: peekAuditQuotaMock,
}));

vi.mock("@/lib/admin/users", () => ({
  resolveUidByEmail: resolveUidByEmailMock,
}));

import { GET } from "@/app/api/admin/plans/preview/route";
import {
  ADMIN_SESSION_COOKIE,
  createAdminSessionToken,
} from "@/lib/admin/auth";
import { DAY_MS } from "@/lib/plans/config";

const KEY = "test-preview-admin-key";
const originalKey = process.env.ADMIN_API_KEY;
const NOW = Date.UTC(2026, 11, 26, 12, 0, 0); // 2026-12-26 12:00 UTC
const NEXT_MIDNIGHT = Date.UTC(2026, 11, 27, 0, 0, 0);
const EXPIRES_AT = Date.UTC(2026, 12, 2, 17, 0, 0); // 7 days + 5h ahead

function request(
  query: string,
  headers: Record<string, string> = { authorization: `Bearer ${KEY}` }
): Request {
  return new Request(`https://vexora.test/api/admin/plans/preview${query}`, {
    method: "GET",
    headers,
  });
}

function sessionCookie(): Record<string, string> {
  return { cookie: `${ADMIN_SESSION_COOKIE}=${createAdminSessionToken(KEY)}` };
}

function peekOk(
  normalized: Partial<NormalizedPlanRecord> = {},
  userExists = true
) {
  const record: NormalizedPlanRecord = {
    plan: "growth",
    storedPlan: "growth",
    planExpiresAt: EXPIRES_AT,
    billingProvider: "manual",
    expired: false,
    expiredPlan: null,
    ...normalized,
  };
  return {
    ok: true as const,
    userExists,
    snapshot: {
      uid: "user-1",
      plan: record.plan,
      effectivePlan: record.plan,
      storedPlan: record.expired || record.plan === "free" ? "free" : record.storedPlan,
      planExpiresAt: record.plan === "free" ? null : record.planExpiresAt,
      billingProvider: record.billingProvider,
      expired: record.expired,
      expiredPlan: record.expiredPlan,
      configured: true,
    },
    normalized: record,
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  process.env.ADMIN_API_KEY = KEY;

  peekUserPlanMock.mockReset();
  peekUserPlanMock.mockResolvedValue(peekOk());
  peekAuditQuotaMock.mockReset();
  peekAuditQuotaMock.mockResolvedValue({ used: 2, backend: "redis" });
  resolveUidByEmailMock.mockReset();
  resolveUidByEmailMock.mockResolvedValue({ ok: true, uid: "resolved-uid" });
});

afterEach(() => {
  vi.useRealTimers();
  if (originalKey === undefined) delete process.env.ADMIN_API_KEY;
  else process.env.ADMIN_API_KEY = originalKey;
});

describe("GET /api/admin/plans/preview auth", () => {
  it("returns 503 when ADMIN_API_KEY is not configured", async () => {
    delete process.env.ADMIN_API_KEY;

    const response = await GET(request("?uid=user-1"));
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(503);
    expect(body).toMatchObject({ code: "admin_not_configured" });
    expect(body.error).toContain("ADMIN_API_KEY missing");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(peekUserPlanMock).not.toHaveBeenCalled();
    expect(peekAuditQuotaMock).not.toHaveBeenCalled();
    expect(resolveUidByEmailMock).not.toHaveBeenCalled();
  });

  it("returns 401 for missing, malformed or wrong credentials", async () => {
    const expired = createAdminSessionToken(KEY, { now: NOW - 9 * 3_600_000 });
    const attempts: Array<Record<string, string>> = [
      {},
      { authorization: "Bearer wrong-key" },
      { authorization: `Basic ${KEY}` },
      { "x-admin-key": "wrong-key" },
      { cookie: `${ADMIN_SESSION_COOKIE}=${expired}` },
      { cookie: `${ADMIN_SESSION_COOKIE}=garbage` },
    ];

    for (const headers of attempts) {
      const response = await GET(request("?uid=user-1", headers));
      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({
        error: "Unauthorized.",
        code: "unauthorized",
      });
      expect(response.headers.get("cache-control")).toBe("no-store");
    }
    expect(peekUserPlanMock).not.toHaveBeenCalled();
    expect(peekAuditQuotaMock).not.toHaveBeenCalled();
  });
});

describe("GET /api/admin/plans/preview validation", () => {
  it.each([
    ["", "invalid_identifier", "Enter a user uid or email address to preview."],
    ["?identifier=", "invalid_identifier", "Enter a user uid or email address to preview."],
    ["?email=not-an-email", "invalid_email", "Enter a valid email address."],
    [
      "?identifier=bad%2Fuid",
      "invalid_uid",
      "A valid user uid or email is required (no slashes, max 128 chars).",
    ],
  ])("returns 400 for query %j", async (query, code, error) => {
    const response = await GET(request(query));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error, code });
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(peekUserPlanMock).not.toHaveBeenCalled();
    expect(resolveUidByEmailMock).not.toHaveBeenCalled();
  });
});

describe("GET /api/admin/plans/preview lookup", () => {
  it("previews a uid directly without touching the Auth email lookup", async () => {
    const response = await GET(request("?uid=user-1"));
    const body = (await response.json()) as { ok: boolean; preview: Record<string, unknown> };

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(body).toEqual({
      ok: true,
      preview: {
        identifier: "user-1",
        identifierKind: "uid",
        uid: "user-1",
        userExists: true,
        plan: "growth",
        storedPlan: "growth",
        planExpiresAt: EXPIRES_AT,
        daysRemaining: 8, // 7 days + 5 hours rounds up
        expired: false,
        billingProvider: "manual",
        quota: {
          dayKey: "2026-12-26",
          used: 2,
          limit: 5,
          remaining: 3,
          resetAt: NEXT_MIDNIGHT,
          backend: "redis",
        },
        checkedAt: NOW,
      },
    });
    expect(resolveUidByEmailMock).not.toHaveBeenCalled();
    expect(peekUserPlanMock).toHaveBeenCalledWith("user-1", { now: NOW });
    expect(peekAuditQuotaMock).toHaveBeenCalledWith("user-1", NOW);
  });

  it("accepts the identifier parameter for a uid and a session cookie for auth", async () => {
    const response = await GET(request("?identifier=user-1", sessionCookie()));
    expect(response.status).toBe(200);
    expect(peekUserPlanMock).toHaveBeenCalledWith("user-1", { now: NOW });
    expect(resolveUidByEmailMock).not.toHaveBeenCalled();

    peekUserPlanMock.mockClear();
    const header = await GET(
      request("?uid=user-1", { "x-admin-key": KEY })
    );
    expect(header.status).toBe(200);
    expect(peekUserPlanMock).toHaveBeenCalledWith("user-1", { now: NOW });
  });

  it("resolves an email to its uid before peeking the plan and quota", async () => {
    resolveUidByEmailMock.mockResolvedValueOnce({ ok: true, uid: "resolved-uid" });

    const response = await GET(request("?email=Ada%40Example.com"));
    const body = (await response.json()) as { preview: Record<string, unknown> };

    expect(response.status).toBe(200);
    expect(resolveUidByEmailMock).toHaveBeenCalledWith("ada@example.com");
    expect(peekUserPlanMock).toHaveBeenCalledWith("resolved-uid", { now: NOW });
    expect(peekAuditQuotaMock).toHaveBeenCalledWith("resolved-uid", NOW);
    expect(body.preview).toMatchObject({
      identifier: "ada@example.com",
      identifierKind: "email",
      uid: "resolved-uid",
    });
  });

  it("also resolves identifiers that contain @ as emails", async () => {
    resolveUidByEmailMock.mockResolvedValueOnce({ ok: true, uid: "resolved-uid" });

    const response = await GET(request("?identifier=Ada%40Example.com"));
    expect(response.status).toBe(200);
    expect(resolveUidByEmailMock).toHaveBeenCalledWith("ada@example.com");
    expect(peekUserPlanMock).toHaveBeenCalledWith("resolved-uid", { now: NOW });
  });

  it.each([
    [
      404,
      "user_not_found",
      "No Vexora account uses that email address.",
    ],
    [
      503,
      "auth_unavailable",
      "Account lookup isn't configured on this deployment (Firebase Admin SDK missing).",
    ],
    [
      503,
      "auth_lookup_failed",
      "Couldn't look up that email right now. Try again in a moment.",
    ],
    [400, "invalid_email", "Enter a valid email address."],
  ] as const)(
    "propagates email lookup failure %i %s without peeking storage",
    async (status, code, error) => {
      resolveUidByEmailMock.mockResolvedValueOnce({
        ok: false,
        status,
        code,
        error,
      });

      const response = await GET(request("?email=ada%40example.com"));
      expect(response.status).toBe(status);
      expect(await response.json()).toEqual({ error, code });
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(peekUserPlanMock).not.toHaveBeenCalled();
      expect(peekAuditQuotaMock).not.toHaveBeenCalled();
    }
  );

  it("does not query Auth or Redis when the plan store is unavailable", async () => {
    peekUserPlanMock.mockResolvedValueOnce({
      ok: false,
      status: 503,
      code: "plan_store_unavailable",
      error:
        "Plan storage isn't configured on this deployment (Firebase Admin SDK missing).",
    });

    const response = await GET(request("?uid=user-1"));
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({
      code: "plan_store_unavailable",
      error:
        "Plan storage isn't configured on this deployment (Firebase Admin SDK missing).",
    });
    expect(peekAuditQuotaMock).not.toHaveBeenCalled();
  });

  it("propagates a plan read failure with 503", async () => {
    peekUserPlanMock.mockResolvedValueOnce({
      ok: false,
      status: 503,
      code: "plan_read_failed",
      error: "Couldn't read this user's plan right now. Try again in a moment.",
    });

    const response = await GET(request("?uid=user-1"));
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({
      code: "plan_read_failed",
      error: "Couldn't read this user's plan right now. Try again in a moment.",
    });
    expect(peekAuditQuotaMock).not.toHaveBeenCalled();
  });
});

describe("GET /api/admin/plans/preview payloads", () => {
  it("reports an expired paid plan as Free with its stored plan/expiry and Free quota", async () => {
    const expiredAt = NOW - 2 * DAY_MS;
    peekUserPlanMock.mockResolvedValueOnce(
      peekOk(
        {
          plan: "free",
          storedPlan: "pro",
          planExpiresAt: expiredAt,
          billingProvider: "lemonsqueezy",
          expired: true,
          expiredPlan: "pro",
        },
        true
      )
    );
    peekAuditQuotaMock.mockResolvedValueOnce({ used: 3, backend: "memory" });

    const response = await GET(request("?uid=user-expired"));
    const body = (await response.json()) as { ok: boolean; preview: Record<string, unknown> };

    expect(response.status).toBe(200);
    expect(body.preview).toEqual({
      identifier: "user-expired",
      identifierKind: "uid",
      uid: "user-expired",
      userExists: true,
      plan: "free",
      storedPlan: "pro",
      planExpiresAt: expiredAt,
      daysRemaining: 0,
      expired: true,
      billingProvider: "lemonsqueezy",
      quota: {
        dayKey: "2026-12-26",
        used: 3,
        limit: 2,
        remaining: 0,
        resetAt: NEXT_MIDNIGHT,
        backend: "memory",
      },
      checkedAt: NOW,
    });
  });

  it("handles an account with no user document and a Free plan", async () => {
    peekUserPlanMock.mockResolvedValueOnce(
      peekOk(
        {
          plan: "free",
          storedPlan: "free",
          planExpiresAt: null,
          billingProvider: "none",
          expired: false,
        },
        false
      )
    );
    peekAuditQuotaMock.mockResolvedValueOnce({ used: 0, backend: "memory" });

    const response = await GET(request("?uid=brand-new"));
    const body = (await response.json()) as { preview: Record<string, unknown> };

    expect(response.status).toBe(200);
    expect(body.preview).toMatchObject({
      identifier: "brand-new",
      uid: "brand-new",
      userExists: false,
      plan: "free",
      storedPlan: "free",
      planExpiresAt: null,
      daysRemaining: null,
      expired: false,
      billingProvider: "none",
      quota: {
        dayKey: "2026-12-26",
        used: 0,
        limit: 2,
        remaining: 2,
        resetAt: NEXT_MIDNIGHT,
        backend: "memory",
      },
      checkedAt: NOW,
    });
  });

  it("applies the Pro daily limit to the previewed quota", async () => {
    peekUserPlanMock.mockResolvedValueOnce(
      peekOk({
        plan: "pro",
        storedPlan: "pro",
        planExpiresAt: null,
        billingProvider: "lemonsqueezy",
      })
    );
    peekAuditQuotaMock.mockResolvedValueOnce({ used: 6, backend: "redis" });

    const response = await GET(request("?uid=user-pro"));
    const body = (await response.json()) as { preview: { quota: Record<string, unknown> } };

    expect(response.status).toBe(200);
    expect(body.preview.quota).toEqual({
      dayKey: "2026-12-26",
      used: 6,
      limit: 8,
      remaining: 2,
      resetAt: NEXT_MIDNIGHT,
      backend: "redis",
    });
  });

  it("returns only the preview envelope and never mutates storage", async () => {
    const response = await GET(request("?uid=user-1"));
    const body = (await response.json()) as Record<string, unknown>;

    expect(Object.keys(body).sort()).toEqual(["ok", "preview"]);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    // The read-only peek is used; the write path is never imported or called.
    expect(peekUserPlanMock).toHaveBeenCalledOnce();
    expect(peekAuditQuotaMock).toHaveBeenCalledOnce();
  });
});
