import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { OpsHealth } from "@/lib/admin/health-types";

const checkOpsHealthMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/admin/health", () => ({
  checkOpsHealth: checkOpsHealthMock,
}));

import { GET } from "@/app/api/admin/health/route";
import {
  ADMIN_SESSION_COOKIE,
  createAdminSessionToken,
} from "@/lib/admin/auth";

const KEY = "test-health-admin-key";
const originalKey = process.env.ADMIN_API_KEY;

const HEALTH: OpsHealth = {
  checkedAt: Date.UTC(2026, 11, 26, 12, 0, 0),
  redis: { status: "ok", latencyMs: 18 },
  webhook: {
    status: "ok",
    signingConfigured: true,
    lastEventAt: Date.UTC(2026, 11, 26, 11, 0, 0),
    lastEventStatus: "processed",
  },
  firestore: { status: "ok" },
};

function request(headers: Record<string, string> = {}): Request {
  return new Request("https://vexora.test/api/admin/health", {
    method: "GET",
    headers,
  });
}

function sessionCookie(token = createAdminSessionToken(KEY)): Record<string, string> {
  return { cookie: `${ADMIN_SESSION_COOKIE}=${token}` };
}

beforeEach(() => {
  process.env.ADMIN_API_KEY = KEY;
  checkOpsHealthMock.mockReset();
  checkOpsHealthMock.mockResolvedValue(HEALTH);
});

afterEach(() => {
  if (originalKey === undefined) delete process.env.ADMIN_API_KEY;
  else process.env.ADMIN_API_KEY = originalKey;
});

describe("GET /api/admin/health", () => {
  it("returns 503 with admin_not_configured when ADMIN_API_KEY is missing", async () => {
    delete process.env.ADMIN_API_KEY;

    const response = await GET(request({ authorization: `Bearer ${KEY}` }));
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(503);
    expect(body).toMatchObject({ code: "admin_not_configured" });
    expect(body.error).toContain("ADMIN_API_KEY missing");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(checkOpsHealthMock).not.toHaveBeenCalled();
  });

  it("returns 401 for missing, malformed or wrong credentials", async () => {
    const expired = createAdminSessionToken(KEY, { now: Date.now() - 9 * 3_600_000 });

    const attempts: Array<Record<string, string>> = [
      {},
      { authorization: "Bearer wrong-key" },
      { authorization: `Basic ${KEY}` },
      { authorization: "Bearer " },
      { "x-admin-key": "wrong-key" },
      { "x-admin-key": "" },
      sessionCookie("not-a-real-token"),
      sessionCookie(expired),
      { cookie: `${ADMIN_SESSION_COOKIE}=${createAdminSessionToken("other-key")}` },
    ];

    for (const headers of attempts) {
      const response = await GET(request(headers));
      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({
        error: "Unauthorized.",
        code: "unauthorized",
      });
      expect(response.headers.get("cache-control")).toBe("no-store");
    }
    expect(checkOpsHealthMock).not.toHaveBeenCalled();
  });

  it("returns health for a Bearer key, x-admin-key header or session cookie", async () => {
    const attempts: Array<Record<string, string>> = [
      { authorization: `Bearer ${KEY}` },
      { "x-admin-key": KEY },
      sessionCookie(),
    ];

    for (const headers of attempts) {
      checkOpsHealthMock.mockClear();
      const response = await GET(request(headers));
      const body = (await response.json()) as Record<string, unknown>;

      expect(response.status).toBe(200);
      expect(body).toEqual({ ok: true, health: HEALTH });
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(response.headers.get("x-content-type-options")).toBe("nosniff");
      expect(checkOpsHealthMock).toHaveBeenCalledOnce();
      expect(checkOpsHealthMock).toHaveBeenCalledWith();
      expect(JSON.stringify(body)).not.toContain(KEY);
    }
  });

  it("returns whatever statuses the health check reports", async () => {
    const degraded: OpsHealth = {
      checkedAt: HEALTH.checkedAt,
      redis: { status: "degraded", latencyMs: null },
      webhook: {
        status: "unconfigured",
        signingConfigured: false,
        lastEventAt: null,
        lastEventStatus: null,
      },
      firestore: { status: "unconfigured" },
    };
    checkOpsHealthMock.mockResolvedValueOnce(degraded);

    const response = await GET(request({ authorization: `Bearer ${KEY}` }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, health: degraded });
  });
});
