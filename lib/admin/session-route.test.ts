import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  ADMIN_SESSION_COOKIE,
  createAdminSessionToken,
  verifyAdminSessionToken,
} from "./auth";
import { DELETE, GET, POST } from "@/app/api/admin/session/route";

const KEY = "test-session-admin-key";
const originalKey = process.env.ADMIN_API_KEY;

beforeEach(() => {
  process.env.ADMIN_API_KEY = KEY;
});

afterEach(() => {
  if (originalKey === undefined) delete process.env.ADMIN_API_KEY;
  else process.env.ADMIN_API_KEY = originalKey;
});

function postRequest(
  body: unknown,
  headers: Record<string, string> = {}
): Request {
  return new Request("https://vexora.test/api/admin/session", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

function cookieValue(response: Response): string {
  const header = response.headers.get("set-cookie") ?? "";
  const match = new RegExp(`${ADMIN_SESSION_COOKIE}=([^;]+)`).exec(header);
  return match?.[1] ?? "";
}

describe("POST /api/admin/session", () => {
  it("exchanges the admin key for an HttpOnly SameSite=Lax session cookie", async () => {
    const response = await POST(postRequest({ key: KEY }));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({ ok: true, authenticated: true });
    expect(typeof body.expiresAt).toBe("number");
    expect(JSON.stringify(body)).not.toContain(KEY);

    const setCookie = response.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain(`${ADMIN_SESSION_COOKIE}=`);
    expect(setCookie).toMatch(/HttpOnly/i);
    expect(setCookie).toMatch(/SameSite=Lax/i);
    expect(setCookie).toMatch(/Path=\//i);
    expect(setCookie).toMatch(/Max-Age=28800/i);
    expect(setCookie).not.toMatch(/Secure/i);

    const token = cookieValue(response);
    expect(token).not.toBe("");
    expect(verifyAdminSessionToken(token, KEY)).toMatchObject({ valid: true });
  });

  it("accepts a key header as well as a JSON body", async () => {
    const bearer = await POST(
      new Request("https://vexora.test/api/admin/session", {
        method: "POST",
        headers: { authorization: `Bearer ${KEY}` },
      })
    );
    expect(bearer.status).toBe(200);

    const header = await POST(
      new Request("https://vexora.test/api/admin/session", {
        method: "POST",
        headers: { "x-admin-key": KEY },
      })
    );
    expect(header.status).toBe(200);
  });

  it("rejects a wrong key with 401 and sets no cookie", async () => {
    const response = await POST(postRequest({ key: "wrong-key" }));
    expect(response.status).toBe(401);
    expect(response.headers.get("set-cookie")).toBeNull();
    expect(await response.json()).toMatchObject({ code: "unauthorized" });

    const empty = await POST(postRequest({}));
    expect(empty.status).toBe(401);
  });

  it("rejects malformed JSON bodies", async () => {
    const response = await POST(postRequest("{not json"));
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "invalid_json" });
  });

  it("returns 503 when ADMIN_API_KEY is not configured", async () => {
    delete process.env.ADMIN_API_KEY;
    const response = await POST(postRequest({ key: KEY }));
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({
      authenticated: false,
      code: "admin_not_configured",
    });
    expect(response.headers.get("set-cookie")).toBeNull();
  });
});

describe("GET /api/admin/session", () => {
  it("reports signed-out state with 200 when no cookie is present", async () => {
    const response = await GET(
      new Request("https://vexora.test/api/admin/session")
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ authenticated: false });
  });

  it("reports an authenticated session from the cookie", async () => {
    const token = createAdminSessionToken(KEY);
    const response = await GET(
      new Request("https://vexora.test/api/admin/session", {
        headers: { cookie: `${ADMIN_SESSION_COOKIE}=${token}` },
      })
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      authenticated: true,
      method: "session",
    });
  });

  it("returns 503 when admin auth is not configured", async () => {
    delete process.env.ADMIN_API_KEY;
    const response = await GET(
      new Request("https://vexora.test/api/admin/session")
    );
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({
      authenticated: false,
      code: "admin_not_configured",
    });
  });
});

describe("DELETE /api/admin/session", () => {
  it("expires the admin session cookie", async () => {
    const response = await DELETE();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, authenticated: false });
    const setCookie = response.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain(`${ADMIN_SESSION_COOKIE}=;`);
    expect(setCookie).toMatch(/Max-Age=0/i);
    expect(setCookie).toMatch(/Expires=Thu, 01 Jan 1970/i);
  });
});
